/**
 * Postgres 仓储：计划（`plans`）与用户任务（`user_tasks` / `task_status_events`）。
 *
 * 事务语义对齐内存实现：`savePlanBundle` 与 `applyWrites` 一次调用落在同一事务内
 * （`withTx`），旧 active 计划先置 superseded，再写新计划与任务、追加审计事件。
 * 一人一任务一行：`UNIQUE(user_id, task_id)`，重算只更新不重复插入。
 */
import type { DbTransaction } from '@cm/db';
import { and, desc, eq, requireDb, schema, withTx, toArray, toNumber } from './_context';
import type {
  ApplyWritesResult,
  PlanBundle,
  PlanRecord,
  PlanTaskRepository,
  TaskApplyValues,
  TaskStatusEventRecord,
  TaskWrite,
  TemplateSnapshot,
  UserTaskRecord,
} from '../types';

type PlanRow = typeof schema.plans.$inferSelect;
type TaskRow = typeof schema.userTasks.$inferSelect;

function rowToPlan(row: PlanRow): PlanRecord {
  return {
    id: row.id,
    user_id: row.userId,
    anchor_date: row.anchorDate,
    window_days: row.windowDays,
    engine_version: row.engineVersion,
    input_hash: row.inputHash,
    status: row.status as PlanRecord['status'],
    summary: (row.summary ?? {}) as Record<string, unknown>,
    generated_at: row.generatedAt,
  };
}

function rowToTask(row: TaskRow): UserTaskRecord {
  return {
    id: row.id,
    user_id: row.userId,
    plan_id: row.planId,
    task_id: row.taskId,
    task_version: row.taskVersion,
    template_snapshot: row.templateSnapshot as unknown as TemplateSnapshot,
    status: row.status as UserTaskRecord['status'],
    applicability: row.applicability as UserTaskRecord['applicability'],
    applicability_reason: toArray(row.applicabilityReason),
    in_plan: row.inPlan,
    origin: row.origin as UserTaskRecord['origin'],
    stage: row.stage as UserTaskRecord['stage'],
    due_at: row.dueAt,
    due_source: row.dueSource,
    user_pinned_due: row.userPinnedDue,
    blocked_by: toArray(row.blockedBy),
    priority_score: toNumber(row.priorityScore, 0),
    started_at: row.startedAt,
    completed_at: row.completedAt,
    completed_by: row.completedBy,
    not_applicable_at: row.notApplicableAt,
    not_applicable_reason: row.notApplicableReason,
    postpone_count: row.postponeCount,
    row_version: row.rowVersion,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

/** 按列表展示顺序：优先级降序 → 到期日升序（无日期排后）→ task_id。 */
function compareForList(left: UserTaskRecord, right: UserTaskRecord): number {
  if (right.priority_score !== left.priority_score) {
    return right.priority_score - left.priority_score;
  }
  const leftDue = left.due_at === null ? Number.POSITIVE_INFINITY : left.due_at.getTime();
  const rightDue = right.due_at === null ? Number.POSITIVE_INFINITY : right.due_at.getTime();
  if (leftDue !== rightDue) {
    return leftDue - rightDue;
  }
  return left.task_id.localeCompare(right.task_id);
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}

/** 把 apply 部分更新映射到列对象（PATCH 语义：仅出现的键覆盖）。 */
function applyToColumns(apply: TaskApplyValues, at: Date, nextRowVersion: number) {
  const columns: Record<string, unknown> = { rowVersion: nextRowVersion, updatedAt: at };
  if (apply.status !== undefined) columns.status = apply.status;
  if (apply.applicability !== undefined) columns.applicability = apply.applicability;
  if (apply.applicability_reason !== undefined) columns.applicabilityReason = apply.applicability_reason;
  if (apply.in_plan !== undefined) columns.inPlan = apply.in_plan;
  if (apply.stage !== undefined && apply.stage !== null) columns.stage = apply.stage;
  if (apply.due_at !== undefined) columns.dueAt = apply.due_at;
  if (apply.due_source !== undefined) columns.dueSource = apply.due_source;
  if (apply.user_pinned_due !== undefined) columns.userPinnedDue = apply.user_pinned_due;
  if (apply.blocked_by !== undefined) columns.blockedBy = apply.blocked_by;
  if (apply.priority_score !== undefined) columns.priorityScore = apply.priority_score;
  if (apply.started_at !== undefined) columns.startedAt = apply.started_at;
  if (apply.completed_at !== undefined) columns.completedAt = apply.completed_at;
  if (apply.completed_by !== undefined) columns.completedBy = apply.completed_by;
  if (apply.not_applicable_at !== undefined) columns.notApplicableAt = apply.not_applicable_at;
  if (apply.not_applicable_reason !== undefined) columns.notApplicableReason = apply.not_applicable_reason;
  if (apply.postpone_count !== undefined) columns.postponeCount = apply.postpone_count;
  if (apply.plan_id !== undefined) columns.planId = apply.plan_id;
  if (apply.task_version !== undefined) columns.taskVersion = apply.task_version;
  if (apply.template_snapshot !== undefined) columns.templateSnapshot = apply.template_snapshot;
  return columns;
}

export class PostgresPlanTaskRepository implements PlanTaskRepository {
  async listTasks(userId: string): Promise<UserTaskRecord[]> {
    const db = requireDb();
    const rows = await db
      .select()
      .from(schema.userTasks)
      .where(eq(schema.userTasks.userId, userId));
    return rows.map(rowToTask).sort(compareForList);
  }

  async findTaskByTaskId(userId: string, taskId: string): Promise<UserTaskRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.userTasks)
      .where(and(eq(schema.userTasks.userId, userId), eq(schema.userTasks.taskId, taskId)))
      .limit(1);
    return row === undefined ? null : rowToTask(row);
  }

  async findByUserTaskId(userId: string, id: string): Promise<UserTaskRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.userTasks)
      .where(and(eq(schema.userTasks.userId, userId), eq(schema.userTasks.id, id)))
      .limit(1);
    return row === undefined ? null : rowToTask(row);
  }

  async getPlan(id: string): Promise<PlanRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.plans)
      .where(eq(schema.plans.id, id))
      .limit(1);
    return row === undefined ? null : rowToPlan(row);
  }

  async getActivePlan(userId: string): Promise<PlanRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.plans)
      .where(and(eq(schema.plans.userId, userId), eq(schema.plans.status, 'active')))
      .orderBy(desc(schema.plans.generatedAt))
      .limit(1);
    return row === undefined ? null : rowToPlan(row);
  }

  async getLatestPlan(userId: string): Promise<PlanRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.plans)
      .where(eq(schema.plans.userId, userId))
      .orderBy(desc(schema.plans.generatedAt))
      .limit(1);
    return row === undefined ? null : rowToPlan(row);
  }

  async savePlanBundle(
    bundle: PlanBundle,
    at: Date,
  ): Promise<{ plan: PlanRecord; result: ApplyWritesResult }> {
    return withTx(async (tx) => {
      const userId = bundle.plan.user_id;

      // 1) 旧 active → superseded
      await tx
        .update(schema.plans)
        .set({ status: 'superseded' })
        .where(and(eq(schema.plans.userId, userId), eq(schema.plans.status, 'active')));

      // 2) 新计划
      const planInsert = {
        userId,
        anchorDate: bundle.plan.anchor_date,
        windowDays: bundle.plan.window_days,
        engineVersion: bundle.plan.engine_version,
        inputHash: bundle.plan.input_hash,
        status: 'active',
        summary: bundle.plan.summary,
        generatedAt: at,
      } as typeof schema.plans.$inferInsert;
      const [planRow] = await tx.insert(schema.plans).values(planInsert).returning();

      // 3) 任务写入 + 事件（同一事务）
      const result = await this.applyWritesTx(tx, userId, bundle.tasks, at, planRow.id);
      return { plan: rowToPlan(planRow), result };
    });
  }

  async applyWrites(
    userId: string,
    writes: TaskWrite[],
    at: Date,
    options?: { plan_id?: string | null },
  ): Promise<ApplyWritesResult> {
    return withTx((tx) => this.applyWritesTx(tx, userId, writes, at, options?.plan_id ?? null));
  }

  async listEvents(userId: string, userTaskId?: string): Promise<TaskStatusEventRecord[]> {
    const db = requireDb();
    const rows = await db
      .select()
      .from(schema.taskStatusEvents)
      .where(
        userTaskId === undefined
          ? eq(schema.taskStatusEvents.userId, userId)
          : and(eq(schema.taskStatusEvents.userId, userId), eq(schema.taskStatusEvents.userTaskId, userTaskId)),
      )
      .orderBy(schema.taskStatusEvents.createdAt);
    return rows.map((row) => ({
      id: row.id,
      user_task_id: row.userTaskId,
      user_id: row.userId,
      from_status: row.fromStatus as TaskStatusEventRecord['from_status'],
      to_status: row.toStatus as TaskStatusEventRecord['to_status'],
      action: row.action as TaskStatusEventRecord['action'],
      actor: row.actor as TaskStatusEventRecord['actor'],
      reason: row.reason,
      override_blocked: row.overrideBlocked,
      metadata: (row.metadata ?? {}) as Record<string, unknown>,
      created_at: row.createdAt,
    }));
  }

  /** 事务内任务写入核心（被 savePlanBundle 与 applyWrites 共用）。 */
  private async applyWritesTx(
    tx: DbTransaction,
    userId: string,
    writes: readonly TaskWrite[],
    at: Date,
    planId: string | null,
  ): Promise<ApplyWritesResult> {
    const changed: string[] = [];
    const unlocked: string[] = [];

    for (const write of writes) {
      const [existing] = await tx
        .select()
        .from(schema.userTasks)
        .where(and(eq(schema.userTasks.userId, userId), eq(schema.userTasks.taskId, write.task_id)))
        .limit(1);

      if (existing === undefined) {
        if (!write.create || write.snapshot === undefined) {
          // 更新一条不存在的任务：跳过，绝不制造幽灵行
          continue;
        }
        const taskInsert = {
          userId,
          planId,
          taskId: write.task_id,
          taskVersion: write.snapshot.version,
          templateSnapshot: write.snapshot,
          status: write.apply.status ?? 'needs_confirmation',
          applicability: write.apply.applicability ?? 'needs_confirmation',
          applicabilityReason: write.apply.applicability_reason ?? [],
          inPlan: write.apply.in_plan ?? true,
          origin: 'template',
          stage: write.apply.stage ?? write.snapshot.stage,
          dueAt: write.apply.due_at ?? null,
          dueSource: write.apply.due_source ?? null,
          userPinnedDue: write.apply.user_pinned_due ?? false,
          blockedBy: write.apply.blocked_by ?? [],
          priorityScore: write.apply.priority_score ?? 0,
          startedAt: write.apply.started_at ?? null,
          completedAt: write.apply.completed_at ?? null,
          completedBy: write.apply.completed_by ?? null,
          notApplicableAt: write.apply.not_applicable_at ?? null,
          notApplicableReason: write.apply.not_applicable_reason ?? null,
          postponeCount: write.apply.postpone_count ?? 0,
          rowVersion: 1,
          createdAt: at,
          updatedAt: at,
        } as unknown as typeof schema.userTasks.$inferInsert;
        const [created] = await tx.insert(schema.userTasks).values(taskInsert).returning();
        await this.appendEventsTx(tx, rowToTask(created), write.events, at);
        changed.push(created.taskId);
        continue;
      }

      const wasBlocked = existing.blockedBy.length > 0;
      const columns = applyToColumns(write.apply, at, existing.rowVersion + 1);
      if (write.apply.plan_id === undefined && planId !== null) {
        columns.planId = planId;
      }
      const [updated] = await tx
        .update(schema.userTasks)
        .set(columns)
        .where(and(eq(schema.userTasks.userId, userId), eq(schema.userTasks.taskId, write.task_id)))
        .returning();

      if (updated === undefined) {
        continue;
      }
      const updatedTask = rowToTask(updated);
      if (wasBlocked && updatedTask.blocked_by.length === 0) {
        unlocked.push(updatedTask.task_id);
      }
      changed.push(updatedTask.task_id);
      await this.appendEventsTx(tx, updatedTask, write.events, at);
    }

    return { changed_task_ids: dedupe(changed), unlocked_task_ids: dedupe(unlocked) };
  }

  private async appendEventsTx(
    tx: DbTransaction,
    task: UserTaskRecord,
    events: readonly Omit<TaskWrite['events'][number], 'user_task_id' | 'user_id'>[],
    at: Date,
  ): Promise<void> {
    if (events.length === 0) {
      return;
    }
    await tx.insert(schema.taskStatusEvents).values(
      events.map((event) => ({
        userTaskId: task.id,
        userId: task.user_id,
        fromStatus: event.from_status,
        toStatus: event.to_status,
        action: event.action,
        actor: event.actor,
        reason: event.reason,
        overrideBlocked: event.override_blocked,
        metadata: event.metadata,
        createdAt: at,
      })),
    );
  }
}

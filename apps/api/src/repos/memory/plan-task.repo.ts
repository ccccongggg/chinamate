/**
 * 内存实现：计划（`plans`）与用户任务（`user_tasks` / `task_status_events`）。
 *
 * 事务语义：`savePlanBundle` 与 `applyWrites` 是**单个同步块**，中途不 await，
 * 因此不会出现「计划已换新、任务还是旧引用」的半成品状态（PG 实现用 `withTx`）。
 *
 * 三条不可违背的规则（docs/02 §4.1 ③）：
 * 1. 一人一任务一行：键是 `(user_id, task_id)`，重算只更新不重复插入；
 * 2. 任务离开计划时 `in_plan=false`，**不删除**（历史不消失，重算可复活）；
 * 3. 状态变更必须留审计事件（append-only）。
 */
import { randomUUID } from 'node:crypto';
import type {
  ApplyWritesResult,
  PlanBundle,
  PlanRecord,
  PlanTaskRepository,
  TaskEventInput,
  TaskStatusEventRecord,
  TaskWrite,
  UserTaskRecord,
} from '../types';
import { taskKey } from './store';
import type { MemoryStore } from './store';

/** 按列表展示顺序排序：优先级降序 → 到期日升序（无日期排后）→ task_id。 */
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

function cloneTask(task: UserTaskRecord): UserTaskRecord {
  return {
    ...task,
    template_snapshot: {
      ...task.template_snapshot,
      title: { ...task.template_snapshot.title },
      description: { ...task.template_snapshot.description },
      steps: task.template_snapshot.steps.map((step) => ({ ...step })),
      materials: task.template_snapshot.materials.map((material) => ({ ...material })),
      completion_criteria: task.template_snapshot.completion_criteria.map((item) => ({ ...item })),
      source_ids: [...task.template_snapshot.source_ids],
    },
    applicability_reason: task.applicability_reason.map((reason) => ({ ...reason })),
    blocked_by: [...task.blocked_by],
  };
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}

/** 内存实现：计划与任务。 */
export class MemoryPlanTaskRepository implements PlanTaskRepository {
  constructor(private readonly store: MemoryStore) {}

  async listTasks(userId: string): Promise<UserTaskRecord[]> {
    const tasks: UserTaskRecord[] = [];
    for (const [key, value] of this.store.tasks.entries()) {
      if (key.startsWith(`${userId}|`)) {
        tasks.push(cloneTask(value));
      }
    }
    return tasks.sort(compareForList);
  }

  async findTaskByTaskId(userId: string, taskId: string): Promise<UserTaskRecord | null> {
    const task = this.store.tasks.get(taskKey(userId, taskId));
    return task === undefined ? null : cloneTask(task);
  }

  async findByUserTaskId(userId: string, id: string): Promise<UserTaskRecord | null> {
    const direct = this.store.tasks.get(taskKey(userId, id));
    if (direct !== undefined) {
      return cloneTask(direct);
    }
    for (const [key, value] of this.store.tasks.entries()) {
      if (key.startsWith(`${userId}|`) && value.id === id) {
        return cloneTask(value);
      }
    }
    return null;
  }

  async getPlan(id: string): Promise<PlanRecord | null> {
    const plan = this.store.plans.get(id);
    return plan === undefined ? null : { ...plan, summary: { ...plan.summary } };
  }

  async getActivePlan(userId: string): Promise<PlanRecord | null> {
    const activeId = this.store.activePlan.get(userId);
    if (activeId === undefined) {
      return null;
    }
    return this.getPlan(activeId);
  }

  async getLatestPlan(userId: string): Promise<PlanRecord | null> {
    let latest: PlanRecord | null = null;
    for (const plan of this.store.plans.values()) {
      if (plan.user_id !== userId) {
        continue;
      }
      if (latest === null || plan.generated_at.getTime() > latest.generated_at.getTime()) {
        latest = plan;
      }
    }
    return latest === null ? null : { ...latest, summary: { ...latest.summary } };
  }

  async savePlanBundle(
    bundle: PlanBundle,
    at: Date,
  ): Promise<{ plan: PlanRecord; result: ApplyWritesResult }> {
    const userId = bundle.plan.user_id;

    // 1) 旧 active → superseded（物理保证「同一用户只有一个 active 计划」）
    const previousActiveId = this.store.activePlan.get(userId);
    if (previousActiveId !== undefined) {
      const previous = this.store.plans.get(previousActiveId);
      if (previous !== undefined) {
        previous.status = 'superseded';
      }
    }

    // 2) 新计划
    const plan: PlanRecord = {
      ...bundle.plan,
      id: bundle.plan.id ?? randomUUID(),
      summary: { ...bundle.plan.summary },
    };
    this.store.plans.set(plan.id, plan);
    this.store.activePlan.set(userId, plan.id);

    // 3) 任务写入 + 事件（同一同步块 = 同一事务）
    const result = this.applyWritesSync(userId, bundle.tasks, at, plan.id);

    return { plan: { ...plan, summary: { ...plan.summary } }, result };
  }

  async applyWrites(
    userId: string,
    writes: TaskWrite[],
    at: Date,
    options?: { plan_id?: string | null },
  ): Promise<ApplyWritesResult> {
    return this.applyWritesSync(userId, writes, at, options?.plan_id ?? null);
  }

  async listEvents(userId: string, userTaskId?: string): Promise<TaskStatusEventRecord[]> {
    return this.store.events
      .filter(
        (event) =>
          event.user_id === userId && (userTaskId === undefined || event.user_task_id === userTaskId),
      )
      .map((event) => ({ ...event, metadata: { ...event.metadata } }));
  }

  /** 同步写入核心（被 `savePlanBundle` 与 `applyWrites` 共用）。 */
  private applyWritesSync(
    userId: string,
    writes: readonly TaskWrite[],
    at: Date,
    planId: string | null,
  ): ApplyWritesResult {
    const changed: string[] = [];
    const unlocked: string[] = [];

    for (const write of writes) {
      const key = taskKey(userId, write.task_id);
      const existing = this.store.tasks.get(key);

      if (existing === undefined) {
        if (!write.create || write.snapshot === undefined) {
          // 更新一条不存在的任务：上游 diff 与库不一致，跳过（绝不制造幽灵行）
          continue;
        }
        const created: UserTaskRecord = {
          id: randomUUID(),
          user_id: userId,
          plan_id: planId,
          task_id: write.task_id,
          task_version: write.snapshot.version,
          template_snapshot: write.snapshot,
          status: write.apply.status ?? 'needs_confirmation',
          applicability: write.apply.applicability ?? 'needs_confirmation',
          applicability_reason: write.apply.applicability_reason ?? [],
          in_plan: write.apply.in_plan ?? true,
          origin: 'template',
          stage: write.apply.stage ?? write.snapshot.stage,
          due_at: write.apply.due_at ?? null,
          due_source: write.apply.due_source ?? null,
          user_pinned_due: write.apply.user_pinned_due ?? false,
          blocked_by: write.apply.blocked_by ?? [],
          priority_score: write.apply.priority_score ?? 0,
          started_at: write.apply.started_at ?? null,
          completed_at: write.apply.completed_at ?? null,
          completed_by: write.apply.completed_by ?? null,
          not_applicable_at: write.apply.not_applicable_at ?? null,
          not_applicable_reason: write.apply.not_applicable_reason ?? null,
          postpone_count: write.apply.postpone_count ?? 0,
          row_version: 1,
          created_at: at,
          updated_at: at,
        };
        this.store.tasks.set(key, created);
        changed.push(created.task_id);
        this.appendEvents(created, write.events, at);
        continue;
      }

      const wasBlocked = existing.blocked_by.length > 0;
      this.mergeApply(existing, write.apply, at);
      if (write.apply.plan_id === undefined && planId !== null) {
        existing.plan_id = planId;
      }
      if (wasBlocked && existing.blocked_by.length === 0) {
        unlocked.push(existing.task_id);
      }
      changed.push(existing.task_id);
      this.appendEvents(existing, write.events, at);
    }

    return { changed_task_ids: dedupe(changed), unlocked_task_ids: dedupe(unlocked) };
  }

  private mergeApply(task: UserTaskRecord, apply: TaskWrite['apply'], at: Date): void {
    if (apply.status !== undefined) {
      task.status = apply.status;
    }
    if (apply.applicability !== undefined) {
      task.applicability = apply.applicability;
    }
    if (apply.applicability_reason !== undefined) {
      task.applicability_reason = apply.applicability_reason.map((reason) => ({ ...reason }));
    }
    if (apply.in_plan !== undefined) {
      task.in_plan = apply.in_plan;
    }
    if (apply.stage !== undefined && apply.stage !== null) {
      task.stage = apply.stage;
    }
    if (apply.due_at !== undefined) {
      task.due_at = apply.due_at;
    }
    if (apply.due_source !== undefined) {
      task.due_source = apply.due_source;
    }
    if (apply.user_pinned_due !== undefined) {
      task.user_pinned_due = apply.user_pinned_due;
    }
    if (apply.blocked_by !== undefined) {
      task.blocked_by = [...apply.blocked_by];
    }
    if (apply.priority_score !== undefined) {
      task.priority_score = apply.priority_score;
    }
    if (apply.started_at !== undefined) {
      task.started_at = apply.started_at;
    }
    if (apply.completed_at !== undefined) {
      task.completed_at = apply.completed_at;
    }
    if (apply.completed_by !== undefined) {
      task.completed_by = apply.completed_by;
    }
    if (apply.not_applicable_at !== undefined) {
      task.not_applicable_at = apply.not_applicable_at;
    }
    if (apply.not_applicable_reason !== undefined) {
      task.not_applicable_reason = apply.not_applicable_reason;
    }
    if (apply.postpone_count !== undefined) {
      task.postpone_count = apply.postpone_count;
    }
    if (apply.plan_id !== undefined) {
      task.plan_id = apply.plan_id;
    }
    if (apply.task_version !== undefined) {
      task.task_version = apply.task_version;
    }
    if (apply.template_snapshot !== undefined) {
      task.template_snapshot = apply.template_snapshot;
    }
    task.row_version += 1;
    task.updated_at = at;
  }

  private appendEvents(
    task: UserTaskRecord,
    events: readonly Omit<TaskEventInput, 'user_task_id' | 'user_id'>[],
    at: Date,
  ): void {
    for (const event of events) {
      this.store.events.push({
        id: this.store.eventSeq.next,
        user_task_id: task.id,
        user_id: task.user_id,
        from_status: event.from_status,
        to_status: event.to_status,
        action: event.action,
        actor: event.actor,
        reason: event.reason,
        override_blocked: event.override_blocked,
        metadata: { ...event.metadata },
        created_at: at,
      });
      this.store.eventSeq.next += 1;
    }
  }
}

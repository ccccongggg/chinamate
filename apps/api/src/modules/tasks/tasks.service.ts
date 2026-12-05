/**
 * 任务服务（列表 / 详情 / 状态变更 / 延期）。
 *
 * 三条铁律（docs/02 §2.3）：
 * 1. **`allowed_actions` 由服务端算**：前端只能照着渲染按钮，不能自拼动作列表
 *    （否则「界面允许点、服务端拒绝」必然发生）。
 * 2. **状态只能通过 `action` 变更**：不接受「直接 PATCH status」这种绕过状态机的写法。
 * 3. **每次变更必写 `task_status_events`**：用户改了什么、何时改的、有没有越过前置，
 *    必须可追溯（`completed_by='user_override_blocked'`）。
 *
 * 错误码映射（与 docs/02 §5.2 一致）：
 * - 非法迁移 → 409 `ILLEGAL_TRANSITION` + `allowed_actions`
 * - `complete` 未带 `confirmed:true` → 400 `VALIDATION_FAILED`
 * - 前置未完成 → 422 `PRECONDITION_BLOCKED` + `can_override:true`
 */
import {
  PostponeResponseSchema,
  TaskDetailSchema,
  TaskListResponseSchema,
  TaskStatusSchema,
  type Locale,
  type PostponeRequest,
  type PostponeResponse,
  type StatusPatch,
  type TaskCategory,
  type TaskDetail,
  type TaskFacets,
  type TaskListResponse,
  type TaskStage,
  type TaskStatus,
  type TaskUpdateResponse,
} from '@cm/contracts';
import { conflict, illegalTransition, notFound, preconditionBlocked, validationFailed } from '../../errors';
import type {
  KnowledgeSourceRecord,
  Repository,
  TaskApplyValues,
  TaskEventInput,
  TaskStatusValue,
  TaskWrite,
  UserTaskRecord,
} from '../../repos/types';
import { PlansService } from '../plans/plans.service';
import { allowedTaskActions, addDays, runTransition, todayDateOnly } from '../rules/engine-adapter';
import { toTaskDetail, toTaskListItem, type PresenterContext } from './task-presenter';

/** 列表查询（未经校验的原始 query）。 */
export interface TaskQueryInput {
  status?: string | string[];
  category?: string | string[];
  stage?: string | string[];
  priority?: string | string[] | number | number[];
  sort?: string;
  cursor?: string;
  limit?: number;
  include_excluded?: string | boolean;
}

/** 归一化后的查询条件。 */
export interface TaskQueryNormalized {
  statuses?: TaskStatus[];
  categories?: TaskCategory[];
  stages?: TaskStage[];
  priorities?: number[];
  sort: 'priority' | 'due' | 'created';
  cursor: string | null;
  limit: number;
  includeExcluded: boolean;
}

const DEFAULT_LIMIT = 20;

/** 把 `a,b` / `a[]=x&a[]=y` / 单值 三种写法统一成字符串数组。 */
function splitMulti(value: string | string[] | number | number[] | undefined): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const raw = Array.isArray(value) ? value : String(value).split(',');
  const cleaned = raw
    .map((item) => String(item).trim())
    .filter((item) => item.length > 0);
  return cleaned.length === 0 ? undefined : cleaned;
}

/** 校验并归一化列表查询参数。 */
export function normalizeTaskQuery(input: TaskQueryInput): TaskQueryNormalized {
  const statuses = splitMulti(input.status)?.map((value) => {
    const parsed = TaskStatusSchema.safeParse(value);
    if (!parsed.success) {
      throw validationFailed(`Unknown task status: ${value}`, { allowed: TaskStatusSchema.options });
    }
    return parsed.data;
  });

  const categories = splitMulti(input.category)?.map((value) => {
    const parsed = ['admin', 'travel', 'life', 'arrival', 'study'].includes(value);
    if (!parsed) {
      throw validationFailed(`Unknown task category: ${value}`, {
        allowed: ['admin', 'travel', 'life', 'arrival', 'study'],
      });
    }
    return value as TaskCategory;
  });

  const stages = splitMulti(input.stage)?.map((value) => {
    const allowed = ['pre_departure_far', 'pre_departure_mid', 'pre_departure_near', 'arrival'];
    if (!allowed.includes(value)) {
      throw validationFailed(`Unknown task stage: ${value}`, { allowed });
    }
    return value as TaskStage;
  });

  const priorities = splitMulti(input.priority)?.map((value) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      throw validationFailed(`priority must be an integer between 1 and 5, got ${value}`);
    }
    return parsed;
  });

  const sort = input.sort ?? 'priority';
  if (sort !== 'priority' && sort !== 'due' && sort !== 'created') {
    throw validationFailed(`Unknown sort: ${sort}`, { allowed: ['priority', 'due', 'created'] });
  }

  const limit = input.limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw validationFailed('limit must be an integer between 1 and 100.', { limit });
  }

  return {
    ...(statuses === undefined ? {} : { statuses }),
    ...(categories === undefined ? {} : { categories }),
    ...(stages === undefined ? {} : { stages }),
    ...(priorities === undefined ? {} : { priorities }),
    sort,
    cursor: input.cursor === undefined || input.cursor.length === 0 ? null : input.cursor,
    limit,
    includeExcluded: input.include_excluded === true || input.include_excluded === 'true',
  };
}

/** 任务服务。 */
export class TasksService {
  constructor(
    private readonly repo: Repository,
    private readonly plans: PlansService,
  ) {}

  /* ------------------------------------------------------------------ */
  /* 列表 / 详情                                                         */
  /* ------------------------------------------------------------------ */

  async list(userId: string, query: TaskQueryNormalized): Promise<TaskListResponse> {
    const profile = await this.repo.profiles.ensure(userId, new Date());
    const locale = profile.ui_locale;
    const ctx = await this.presenterContext(locale);

    const all = await this.repo.plans.listTasks(userId);
    const base = query.includeExcluded ? all : all.filter((task) => task.in_plan);

    const facets = this.buildFacets(all);

    const filtered = base
      .filter((task) => (query.statuses === undefined ? true : query.statuses.includes(task.status as TaskStatus)))
      .filter((task) =>
        query.categories === undefined ? true : query.categories.includes(task.template_snapshot.category as TaskCategory),
      )
      .filter((task) =>
        query.stages === undefined ? true : query.stages.includes((task.stage ?? task.template_snapshot.stage) as TaskStage),
      )
      .filter((task) =>
        query.priorities === undefined ? true : query.priorities.includes(task.template_snapshot.priority_base),
      );

    const sorted = [...filtered].sort((left, right) => this.compareForSort(left, right, query.sort));
    const paged = this.applyCursor(sorted, query);

    return TaskListResponseSchema.parse({
      items: paged.items.map((task) => toTaskListItem(task, ctx)),
      next_cursor: paged.nextCursor,
      facets,
    });
  }

  async detail(userId: string, idOrTaskId: string): Promise<TaskDetail> {
    const task = await this.resolveTask(userId, idOrTaskId);
    const profile = await this.repo.profiles.ensure(userId, new Date());
    const ctx = await this.presenterContext(profile.ui_locale);
    return TaskDetailSchema.parse(toTaskDetail(task, ctx));
  }

  /* ------------------------------------------------------------------ */
  /* 状态变更                                                            */
  /* ------------------------------------------------------------------ */

  async patch(userId: string, idOrTaskId: string, patch: StatusPatch): Promise<TaskUpdateResponse> {
    const now = new Date();
    const task = await this.resolveTask(userId, idOrTaskId);
    this.assertVersion(task, patch.expected_version);

    if (patch.action === 'postpone') {
      throw validationFailed('Use POST /api/v1/tasks/{id}/postpone to postpone a task.', {
        endpoint: 'POST /api/v1/tasks/{id}/postpone',
      });
    }

    const today = todayDateOnly(now);
    const missingFields = (task.applicability_reason ?? []).flatMap((reason) => reason.missing_fields ?? []);
    const transition = runTransition({
      from: task.status,
      action: patch.action,
      confirmed: patch.confirmed,
      reason: patch.reason ?? patch.note ?? null,
      blockedBy: task.blocked_by,
      overrideBlocked: patch.override === true || patch.override_blocked === true,
      missingFields,
      today,
      applicability: task.applicability,
    });

    if (!transition.ok) {
      const allowed = allowedTaskActions(task.status);
      switch (transition.reason) {
        case 'CONFIRMATION_REQUIRED':
          throw validationFailed(
            `Action "${patch.action}" requires explicit confirmation: send { "confirmed": true }.`,
            { allowed_actions: allowed, message_key: transition.messageKey },
          );
        case 'PRECONDITION_BLOCKED':
          throw preconditionBlocked(
            `Prerequisite task(s) not completed: ${task.blocked_by.join(', ')}. Send { "override": true } to proceed anyway.`,
            {
              blocked_by: [...task.blocked_by],
              can_override: transition.canOverride === true,
              message_key: transition.messageKey,
            },
          );
        case 'ILLEGAL_TRANSITION':
        default:
          throw illegalTransition(
            `Action "${patch.action}" is not allowed from status "${task.status}".`,
            { allowed_actions: allowed, message_key: transition.messageKey },
          );
      }
    }

    const nextStatus = transition.next as TaskStatusValue;
    const apply: TaskApplyValues = { status: nextStatus };
    switch (patch.action) {
      case 'start':
        apply.started_at = now;
        break;
      case 'complete':
        apply.completed_at = now;
        apply.completed_by = transition.overrodeBlocked ? 'user_override_blocked' : 'user';
        break;
      case 'mark_not_applicable':
        apply.not_applicable_at = now;
        apply.not_applicable_reason = patch.reason ?? patch.note ?? 'user_marked_not_applicable';
        break;
      case 'reopen':
        apply.completed_at = null;
        apply.completed_by = null;
        apply.started_at = now;
        break;
      case 'reactivate':
        apply.not_applicable_at = null;
        apply.not_applicable_reason = null;
        break;
      case 'confirm_applicable':
        // 用户确认「适用」后状态转为 to_do；`applicability` 保持规则判定值，
        // 避免下一次重算把用户的确认又翻回 needs_confirmation（来回抖动比不动更糟）
        break;
      default:
        break;
    }

    const event: Omit<TaskEventInput, 'user_task_id' | 'user_id'> = {
      from_status: task.status,
      to_status: nextStatus,
      action: patch.action,
      actor: 'user',
      reason: patch.reason ?? patch.note ?? null,
      override_blocked: transition.overrodeBlocked,
      metadata: {
        message_key: transition.messageKey,
        expected_version: patch.expected_version ?? null,
        confirmed: patch.confirmed,
        override: patch.override === true || patch.override_blocked === true,
      },
    };

    const write: TaskWrite = { task_id: task.task_id, create: false, apply, events: [event] };
    const activePlan = await this.repo.plans.getActivePlan(userId);
    await this.repo.plans.applyWrites(userId, [write], now, {
      plan_id: activePlan === null ? null : activePlan.id,
    });

    // 只有会影响依赖/解锁的动作才触发重算，避免「点开始」也重排整个计划
    const trigger =
      patch.action === 'complete'
        ? ('prerequisite_completed' as const)
        : patch.action === 'mark_not_applicable'
          ? ('prerequisite_not_applicable' as const)
          : patch.action === 'reopen' || patch.action === 'reactivate'
            ? ('profile_changed' as const)
            : null;

    let replanSummary: TaskUpdateResponse['replan'] = undefined;
    let notificationShift: TaskUpdateResponse['notifications'] = undefined;
    let updated = await this.repo.plans.findTaskByTaskId(userId, task.task_id);
    if (updated === null) {
      throw notFound(`Task ${task.task_id} disappeared during the update.`);
    }

    if (trigger !== null) {
      const result = await this.plans.recompute(userId, trigger);
      replanSummary = this.plans.buildReplanSummary(trigger, result);
      const reloaded = await this.repo.plans.findTaskByTaskId(userId, task.task_id);
      if (reloaded !== null) {
        updated = reloaded;
      }
      notificationShift = await this.plans.syncNotifications(userId, now);
    }

    const profile = await this.repo.profiles.ensure(userId, now);
    const ctx = await this.presenterContext(profile.ui_locale);

    return {
      task: TaskDetailSchema.parse(toTaskDetail(updated, ctx)),
      ...(replanSummary === undefined ? {} : { replan: replanSummary }),
      ...(notificationShift === undefined ? {} : { notifications: notificationShift }),
    };
  }

  /* ------------------------------------------------------------------ */
  /* 延期                                                                */
  /* ------------------------------------------------------------------ */

  async postpone(userId: string, idOrTaskId: string, body: PostponeRequest): Promise<PostponeResponse> {
    const now = new Date();
    const task = await this.resolveTask(userId, idOrTaskId);
    this.assertVersion(task, body.expected_version);

    const today = todayDateOnly(now);
    const days = body.days ?? this.daysFromPostponeTo(task, body.postpone_to, today);
    PlansService.assertPostponeDays(days);

    const currentDue = task.due_at === null ? today : task.due_at.toISOString().slice(0, 10);
    const nextDueDate = addDays(currentDue, days);
    const nextDue = new Date(`${nextDueDate}T00:00:00.000Z`);

    // 走一次状态机：终态任务（completed / not_applicable）不允许延期（409 + allowed_actions）
    const transition = runTransition({
      from: task.status,
      action: 'postpone',
      confirmed: false,
      blockedBy: task.blocked_by,
      overrideBlocked: false,
      postponeTo: nextDueDate,
      today,
      applicability: task.applicability,
    });
    if (!transition.ok) {
      throw illegalTransition(`Cannot postpone a task in status "${task.status}".`, {
        allowed_actions: allowedTaskActions(task.status),
        message_key: transition.messageKey,
      });
    }

    const write: TaskWrite = {
      task_id: task.task_id,
      create: false,
      apply: {
        // 状态不变：延期不是状态迁移（PRD：延期不该让任务"回退"）
        due_at: nextDue,
        due_source: 'user_set',
        user_pinned_due: true,
        postpone_count: task.postpone_count + 1,
      },
      events: [
        {
          from_status: task.status,
          to_status: task.status,
          action: 'postpone',
          actor: 'user',
          reason: body.reason ?? null,
          override_blocked: false,
          metadata: {
            days,
            from_due: task.due_at === null ? null : task.due_at.toISOString(),
            to_due: nextDue.toISOString(),
          },
        },
      ],
    };

    const activePlan = await this.repo.plans.getActivePlan(userId);
    await this.repo.plans.applyWrites(userId, [write], now, {
      plan_id: activePlan === null ? null : activePlan.id,
    });

    // 重算：`postpone` 作用域只改 due/priority，不动适用性（docs/02 §6.9）
    const result = await this.plans.recompute(userId, 'postpone');

    const tasks = await this.repo.plans.listTasks(userId);
    const dependents = tasks
      .filter((item) => item.task_id !== task.task_id)
      .filter((item) => result.changed_task_ids.includes(item.task_id))
      .filter((item) => item.in_plan)
      .map((item) => ({
        task_id: item.task_id,
        due_at: item.due_at === null ? null : item.due_at.toISOString(),
      }));

    const updated = await this.repo.plans.findTaskByTaskId(userId, task.task_id);
    if (updated === null) {
      throw notFound(`Task ${task.task_id} disappeared during postpone.`);
    }
    const profile = await this.repo.profiles.ensure(userId, now);
    const ctx = await this.presenterContext(profile.ui_locale);

    const notificationShift = await this.plans.syncNotifications(userId, now);

    return PostponeResponseSchema.parse({
      task: toTaskDetail(updated, ctx),
      recalculated_dependents: dependents,
      rescheduled_notifications: notificationShift.rescheduled,
    });
  }

  /* ------------------------------------------------------------------ */
  /* 内部                                                                */
  /* ------------------------------------------------------------------ */

  /** 按 user_task id 或 task id（`T03`）定位任务。 */
  private async resolveTask(userId: string, idOrTaskId: string): Promise<UserTaskRecord> {
    const byTaskId = await this.repo.plans.findTaskByTaskId(userId, idOrTaskId);
    if (byTaskId !== null) {
      return byTaskId;
    }
    const byUserTaskId = await this.repo.plans.findByUserTaskId(userId, idOrTaskId);
    if (byUserTaskId !== null) {
      return byUserTaskId;
    }
    throw notFound(`Task ${idOrTaskId} does not exist.`);
  }

  private assertVersion(task: UserTaskRecord, expected: number | undefined): void {
    if (expected !== undefined && expected !== task.row_version) {
      throw conflict('Task was modified by another request.', {
        expected_version: expected,
        current_version: task.row_version,
      });
    }
  }

  private daysFromPostponeTo(task: UserTaskRecord, postponeTo: string | undefined, today: string): number {
    if (postponeTo === undefined) {
      throw validationFailed('days is required when postpone_to is not provided.');
    }
    const base = task.due_at === null ? today : task.due_at.toISOString().slice(0, 10);
    const diff = Math.round(
      (new Date(`${postponeTo}T00:00:00.000Z`).getTime() - new Date(`${base}T00:00:00.000Z`).getTime()) /
        86_400_000,
    );
    if (!Number.isFinite(diff) || diff < 1) {
      throw validationFailed('postpone_to must be later than the current due date.', {
        postpone_to: postponeTo,
        current_due: base,
      });
    }
    return Math.min(30, diff);
  }

  private async presenterContext(locale: Locale): Promise<PresenterContext> {
    const sources = await this.repo.knowledge.listSources();
    return { locale, sources: new Map<string, KnowledgeSourceRecord>(sources.map((source) => [source.source_id, source])) };
  }

  private buildFacets(all: readonly UserTaskRecord[]): TaskFacets {
    const inPlan = all.filter((task) => task.in_plan);
    return {
      needs_confirmation: inPlan.filter((task) => task.status === 'needs_confirmation').length,
      to_do: inPlan.filter((task) => task.status === 'to_do').length,
      in_progress: inPlan.filter((task) => task.status === 'in_progress').length,
      completed: inPlan.filter((task) => task.status === 'completed').length,
      not_applicable: inPlan.filter((task) => task.status === 'not_applicable').length,
    };
  }

  private compareForSort(
    left: UserTaskRecord,
    right: UserTaskRecord,
    sort: 'priority' | 'due' | 'created',
  ): number {
    if (sort === 'due') {
      const leftDue = left.due_at === null ? Number.POSITIVE_INFINITY : left.due_at.getTime();
      const rightDue = right.due_at === null ? Number.POSITIVE_INFINITY : right.due_at.getTime();
      if (leftDue !== rightDue) {
        return leftDue - rightDue;
      }
      return right.priority_score - left.priority_score;
    }
    if (sort === 'created') {
      return right.created_at.getTime() - left.created_at.getTime();
    }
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

  /** 游标分页（keyset）：只依赖排序键 + 主键，插入新数据不会跳项。 */
  private applyCursor(
    sorted: readonly UserTaskRecord[],
    query: TaskQueryNormalized,
  ): { items: UserTaskRecord[]; nextCursor: string | null } {
    let startIndex = 0;
    if (query.cursor !== null) {
      const decoded = decodeCursor(query.cursor);
      if (decoded === null) {
        throw validationFailed('Invalid cursor.', { cursor: query.cursor });
      }
      const index = sorted.findIndex((task) => {
        const key = this.sortKey(task, query.sort);
        return key === decoded.key && task.id === decoded.id;
      });
      startIndex = index >= 0 ? index + 1 : sorted.length;
    }

    const page = sorted.slice(startIndex, startIndex + query.limit);
    const hasMore = startIndex + query.limit < sorted.length;
    const last = page[page.length - 1];
    const nextCursor =
      hasMore && last !== undefined ? encodeCursor(this.sortKey(last, query.sort), last.id) : null;
    return { items: page, nextCursor };
  }

  /** 排序键（数值越大越靠前；`due` 用负数把「越早越前」统一成同一方向）。 */
  private sortKey(task: UserTaskRecord, sort: 'priority' | 'due' | 'created'): number {
    if (sort === 'due') {
      return task.due_at === null ? Number.MAX_SAFE_INTEGER : -task.due_at.getTime();
    }
    if (sort === 'created') {
      return task.created_at.getTime();
    }
    return Math.round(task.priority_score * 1_000_000);
  }
}

function encodeCursor(key: number, id: string): string {
  return Buffer.from(`${key}|${id}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { key: number; id: string } | null {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const separator = raw.indexOf('|');
    if (separator <= 0) {
      return null;
    }
    const key = Number(raw.slice(0, separator));
    const id = raw.slice(separator + 1);
    if (!Number.isFinite(key) || id.length === 0) {
      return null;
    }
    return { key, id };
  } catch {
    return null;
  }
}

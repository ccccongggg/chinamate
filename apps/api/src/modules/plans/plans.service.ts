/**
 * 计划服务（生成 / 重算 / 首页聚合）。
 *
 * 这是 API 层唯一「同时碰到规则引擎与事务」的地方，因此三条纪律写死在注释里：
 * 1. **引擎纯计算**：`evaluatePlanPass` 只产出 `PlanResult`，绝不落库；
 *    「落到哪张表、写哪些事件」由本文件决定（便于将来换存储或加审计）。
 * 2. **一次写入 = 一个事务**：`savePlanBundle` / `applyWrites` 是仓储层的单事务方法，
 *    计划、任务、状态事件同生共死（docs/02 §6.7 的硬要求）。
 * 3. **终态不可改写**：`completed` / `not_applicable` 的重算由 rule-engine 的 `replan`
 *    保证不改写，本层不得「顺手」覆盖状态。
 */
import {
  PlanResponseSchema,
  type Locale,
  type PlanCounts,
  type PlanGenerateRequest,
  type PlanResponse,
  type PlanTask,
  type PlanWarning,
  type ReplanSummary,
  type TaskFacets,
} from '@cm/contracts';
import type { AppConfig } from '../../config';
import { notFound, validationFailed } from '../../errors';
import type {
  KnowledgeSourceRecord,
  PlanRecord,
  Repository,
  TaskApplyValues,
  TaskEventInput,
  TaskStatusValue,
  TaskWrite,
  UserTaskRecord,
} from '../../repos/types';
import { NotificationsService } from '../notifications/notifications.service';
import { asCategory, asStage, toTaskListItem, type PresenterContext } from '../tasks/task-presenter';
import { HomeSummarySchema, type HomeSummary } from './home-summary';
import {
  buildPatches,
  dateOnlyToIso,
  daysBetween,
  evaluatePlanPass,
  localized,
  normalizeDueSource,
  profileFingerprint,
  templatesVersion,
  toContractReasons,
  todayDateOnly,
  toTemplateSnapshot,
  getTemplate,
  type ContractTaskAction,
  type Decision,
  type PlanPassInput,
  type ReplanTrigger,
} from '../rules/engine-adapter';

/** 重算触发源（对外暴露的子集，与 rule-engine 的 `ReplanTrigger` 对应）。 */
export type RecomputeTrigger =
  | 'arrival_date_changed'
  | 'prerequisite_not_applicable'
  | 'prerequisite_completed'
  | 'profile_changed'
  | 'postpone'
  | 'initial';

/** 重算结果摘要（供 `PATCH /profile`、`PATCH /tasks/{id}` 回包）。 */
export interface RecomputeResult {
  changed_task_ids: string[];
  unlocked_task_ids: string[];
  counts: { completed: number; total: number; needs_confirmation: number };
}

/** 一次计划写入的中间产物（便于测试断言，不对外暴露）。 */
export interface PlanPassOutcome {
  decisions: Decision[];
  writes: TaskWrite[];
  engineVersion: string;
  inputHash: string;
  counts: { total: number; applies: number; needsConfirmation: number; notApplies: number; inPlan: number };
  warnings: PlanWarning[];
}

/** 计划服务依赖。 */
export interface PlansServiceDeps {
  repo: Repository;
  notifications: NotificationsService;
  config: AppConfig;
}

/** 计划服务。 */
export class PlansService {
  private readonly repo: Repository;
  private readonly notifications: NotificationsService;
  private readonly cfg: AppConfig;

  constructor(deps: PlansServiceDeps) {
    this.repo = deps.repo;
    this.notifications = deps.notifications;
    this.cfg = deps.config;
  }

  /* ------------------------------------------------------------------ */
  /* 生成                                                                */
  /* ------------------------------------------------------------------ */

  /**
   * 生成/重算计划。
   *
   * `input_hash` 命中且未 `force` 时直接返回当前计划：这是「同一个人反复点生成」
   * 不该产生 11 条新状态事件的基本要求。
   */
  async generate(userId: string, request: PlanGenerateRequest): Promise<PlanResponse> {
    const now = new Date();
    const profile = await this.repo.profiles.ensure(userId, now);
    const locale = profile.ui_locale;
    const metaRows = await this.repo.profiles.listFieldMeta(userId);
    const existing = await this.repo.plans.listTasks(userId);
    const sources = await this.loadSources();

    const outcome = this.computePass({
      userId,
      profile,
      metaRows,
      existing,
      sources,
      now,
      trigger: request.reason === 'profile_changed' ? 'profile_changed' : 'initial',
    });

    const activePlan = await this.repo.plans.getActivePlan(userId);
    const fingerprint = profileFingerprint(profile, metaRows, templatesVersion());
    // 跳过重算的判据是「档案 + 模板版本没变」，不看任务状态：
    // 用户点了一次「开始」不该让整份计划重建（会平白多出 11 条事件与一条通知）
    const storedFingerprint = activePlan?.summary['profile_fingerprint'];
    const canReuse =
      request.force !== true &&
      activePlan !== null &&
      storedFingerprint === fingerprint &&
      existing.length > 0;
    if (canReuse && activePlan !== null) {
      const tasks = await this.repo.plans.listTasks(userId);
      return this.presentPlan(activePlan, tasks, locale, outcome.decisions);
    }

    const summary: Record<string, unknown> = {
      total: outcome.counts.total,
      applies: outcome.counts.applies,
      needs_confirmation: outcome.counts.needsConfirmation,
      not_applies: outcome.counts.notApplies,
      in_plan: outcome.counts.inPlan,
      profile_fingerprint: fingerprint,
      warnings: outcome.warnings,
    };

    const saved = await this.repo.plans.savePlanBundle(
      {
        plan: {
          user_id: userId,
          anchor_date: profile.arrival_date,
          window_days: this.cfg.planWindowDays,
          engine_version: outcome.engineVersion,
          input_hash: outcome.inputHash,
          status: 'active',
          summary,
          generated_at: now,
        },
        tasks: outcome.writes,
      },
      now,
    );

    const tasks = await this.repo.plans.listTasks(userId);
    await this.notifications.notifyPlanGenerated(
      userId,
      saved.plan.id,
      { total: outcome.counts.inPlan, needs_confirmation: outcome.counts.needsConfirmation },
      now,
    );
    await this.syncTaskNotifications(userId, tasks, now);

    return this.presentPlan(saved.plan, tasks, locale, outcome.decisions);
  }

  /* ------------------------------------------------------------------ */
  /* 重算（档案变更 / 状态变更 / 延期）                                   */
  /* ------------------------------------------------------------------ */

  /**
   * 不换计划、只应用补丁的重算。
   *
   * 返回 `changed_task_ids`，让「改抵达日 → 哪些任务被重排了」对前端可见
   * （PRD：用户需要理解变化，而不是页面数字悄悄变了）。
   */
  async recompute(userId: string, trigger: RecomputeTrigger): Promise<RecomputeResult> {
    const now = new Date();
    const profile = await this.repo.profiles.ensure(userId, now);
    const metaRows = await this.repo.profiles.listFieldMeta(userId);
    const existing = await this.repo.plans.listTasks(userId);
    if (existing.length === 0) {
      return {
        changed_task_ids: [],
        unlocked_task_ids: [],
        counts: { completed: 0, total: 0, needs_confirmation: 0 },
      };
    }

    const sources = await this.loadSources();
    const outcome = this.computePass({ userId, profile, metaRows, existing, sources, now, trigger });

    const activePlan = await this.repo.plans.getActivePlan(userId);
    const result = await this.repo.plans.applyWrites(userId, outcome.writes, now, {
      plan_id: activePlan === null ? null : activePlan.id,
    });

    const tasks = await this.repo.plans.listTasks(userId);
    await this.syncTaskNotifications(userId, tasks, now);

    const inPlan = tasks.filter((task) => task.in_plan);
    return {
      changed_task_ids: result.changed_task_ids,
      unlocked_task_ids: result.unlocked_task_ids,
      counts: {
        completed: inPlan.filter((task) => task.status === 'completed').length,
        total: inPlan.filter((task) => task.status !== 'not_applicable').length,
        needs_confirmation: inPlan.filter((task) => task.status === 'needs_confirmation').length,
      },
    };
  }

  /* ------------------------------------------------------------------ */
  /* 读取                                                                */
  /* ------------------------------------------------------------------ */

  /** 当前计划（无计划返回 `null`，路由层转 404）。 */
  async currentPlan(userId: string): Promise<PlanResponse | null> {
    const profile = await this.repo.profiles.ensure(userId, new Date());
    const plan = await this.repo.plans.getActivePlan(userId);
    if (plan === null) {
      return null;
    }
    const tasks = await this.repo.plans.listTasks(userId);
    return this.presentPlan(plan, tasks, profile.ui_locale);
  }

  /** 首页聚合。 */
  async homeSummary(userId: string): Promise<HomeSummary> {
    const now = new Date();
    const profile = await this.repo.profiles.ensure(userId, now);
    const locale = profile.ui_locale;
    const tasks = await this.repo.plans.listTasks(userId);
    const activePlan = await this.repo.plans.getActivePlan(userId);
    const sources = await this.loadSources();
    const ctx: PresenterContext = { locale, sources };

    const inPlan = tasks.filter((task) => task.in_plan);
    const counted = inPlan.filter((task) => task.status !== 'not_applicable');
    const completed = inPlan.filter((task) => task.status === 'completed').length;

    const today = todayDateOnly(now);
    const arrivalDate = profile.arrival_date;
    const daysLeft = arrivalDate === null ? null : daysBetween(today, arrivalDate);

    // next_task：优先 in_progress（用户已经开始），其次按优先级/到期日取第一条可做任务
    const actionable = inPlan.filter(
      (task) => task.status === 'to_do' || task.status === 'in_progress' || task.status === 'needs_confirmation',
    );
    const nextTask =
      actionable.find((task) => task.status === 'in_progress') ?? actionable[0] ?? null;

    const dueSoon = inPlan
      .filter((task) => task.status === 'to_do' || task.status === 'in_progress')
      .filter((task) => {
        if (task.due_at === null) {
          return false;
        }
        const days = daysBetween(today, task.due_at.toISOString().slice(0, 10));
        return days >= 0 && days <= 7;
      })
      .slice(0, 3);

    const unreadNotifications = await this.notifications.countUnread(userId);

    let emptyState: HomeSummary['empty_state'] = null;
    if (activePlan === null && inPlan.length === 0) {
      emptyState = arrivalDate === null ? 'no_arrival_date' : 'no_plan';
    } else if (arrivalDate === null) {
      emptyState = 'no_arrival_date';
    }

    return HomeSummarySchema.parse({
      greeting: this.buildGreeting(locale),
      arrival_date: arrivalDate,
      days_left: daysLeft,
      progress: { completed, total: counted.length },
      next_task: nextTask === null ? null : toTaskListItem(nextTask, ctx),
      due_soon: dueSoon.map((task) => toTaskListItem(task, ctx)),
      unread_notifications: unreadNotifications,
      empty_state: emptyState,
    });
  }

  /* ------------------------------------------------------------------ */
  /* 内部                                                                */
  /* ------------------------------------------------------------------ */

  /** 供任务服务在延期后刷新提醒（公开，避免 service 直接操作通知仓储）。 */
  async syncNotifications(
    userId: string,
    now: Date = new Date(),
  ): Promise<{ cancelled: number; rescheduled: number }> {
    const tasks = await this.repo.plans.listTasks(userId);
    return this.syncTaskNotifications(userId, tasks, now);
  }

  /* ------------------------------------------------------------------ */
  /* 内部                                                                */
  /* ------------------------------------------------------------------ */

  /** 任务状态 → 提醒同步（取消失效提醒 + 补临期提醒）。 */
  private async syncTaskNotifications(
    userId: string,
    tasks: readonly UserTaskRecord[],
    now: Date,
  ): Promise<{ cancelled: number; rescheduled: number }> {
    return this.notifications.syncForTasks(
      userId,
      tasks.map((task) => ({
        task_id: task.task_id,
        status: task.status,
        in_plan: task.in_plan,
        due_at: task.due_at,
        title: task.template_snapshot.title,
      })),
      now,
    );
  }

  private buildGreeting(locale: Locale): string {
    return locale === 'zh' ? '你好，今天也陪你一起准备' : 'Welcome back — let us get you ready';
  }

  /** 加载来源目录（来源很少，一次读全表；PG 实现会换成 `IN (...)` 查询）。 */
  private async loadSources(): Promise<Map<string, KnowledgeSourceRecord>> {
    const sources = await this.repo.knowledge.listSources();
    return new Map(sources.map((source) => [source.source_id, source]));
  }

  /** 跑一次「求值 → diff → 写入指令」的纯计算。 */
  private computePass(input: {
    userId: string;
    profile: PlanPassInput['profile'];
    metaRows: PlanPassInput['metaRows'];
    existing: UserTaskRecord[];
    sources: Map<string, KnowledgeSourceRecord>;
    now: Date;
    trigger: RecomputeTrigger;
  }): PlanPassOutcome {
    const verifiedSourceIds = [...input.sources.values()]
      .filter((source) => source.verification_status === 'verified' && source.last_verified_at !== null)
      .map((source) => source.source_id);

    const result = evaluatePlanPass({
      profile: input.profile,
      metaRows: input.metaRows,
      existingTasks: input.existing,
      now: input.now,
      windowDays: this.cfg.planWindowDays,
      verifiedSourceIds,
    });

    const patches = buildPatches(
      input.existing,
      result.decisions,
      input.trigger as ReplanTrigger,
      { allowReactivateOnProfileChange: input.trigger === 'profile_changed' },
    );

    const writes = this.toWrites(patches, result.decisions);
    const warnings: PlanWarning[] = result.warnings.map((warning) => ({
      code: warning.code,
      level: warning.level,
      affected_task_ids: warning.taskIds,
      // 引擎只给 i18n key（不返回人话文案），因此这里透传 key
      message: warning.messageKey,
    }));

    return {
      decisions: result.decisions,
      writes,
      engineVersion: result.engineVersion,
      inputHash: result.inputHash,
      counts: result.counts,
      warnings,
    };
  }

  /** `TaskPatch[]` → 仓储写入指令（含模板快照与事件）。 */
  private toWrites(patches: ReturnType<typeof buildPatches>, decisions: readonly Decision[]): TaskWrite[] {
    const decisionByTaskId = new Map(decisions.map((decision) => [decision.taskId, decision]));
    const writes: TaskWrite[] = [];

    for (const patch of patches) {
      const decision = decisionByTaskId.get(patch.taskId);
      const template = getTemplate(patch.taskId);
      if (template === null && patch.create) {
        // 模板不存在却要建任务：内容缺陷，跳过并留日志（绝不建"空白任务"）
        console.warn(`[cm/api] skip creating task ${patch.taskId}: template not found`);
        continue;
      }

      const apply: TaskApplyValues = {};
      if (patch.set.status !== undefined) {
        apply.status = patch.set.status as TaskStatusValue;
      }
      if (patch.set.applicability !== undefined) {
        apply.applicability = patch.set.applicability;
      }
      if (patch.set.inPlan !== undefined) {
        apply.in_plan = patch.set.inPlan;
      }
      if (patch.set.blockedBy !== undefined) {
        apply.blocked_by = [...patch.set.blockedBy];
      }
      if (patch.set.priorityScore !== undefined) {
        apply.priority_score = patch.set.priorityScore;
      }
      if (patch.set.dueAt !== undefined) {
        apply.due_at = patch.set.dueAt === null ? null : toDate(patch.set.dueAt);
      }
      if (patch.set.dueSource !== undefined) {
        apply.due_source = normalizeDueSource(patch.set.dueSource);
      }
      if (decision !== undefined) {
        apply.applicability_reason = toContractReasons(decision.reasons);
      }

      const events: Omit<TaskEventInput, 'user_task_id' | 'user_id'>[] = patch.events.map((event) => ({
        from_status: event.from as TaskStatusValue | null,
        to_status: event.to as TaskStatusValue,
        action: event.action,
        actor: 'rule_engine',
        reason: event.reason,
        override_blocked: false,
        metadata: { trigger: event.reason },
      }));

      writes.push({
        task_id: patch.taskId,
        create: patch.create,
        ...(patch.create && template !== null ? { snapshot: toTemplateSnapshot(template) } : {}),
        apply,
        events,
      });
    }

    return writes;
  }

  /** 计划 + 任务 → `PlanResponse`（对外契约，最后统一 parse 一次）。 */
  private presentPlan(
    plan: PlanRecord,
    tasks: readonly UserTaskRecord[],
    locale: Locale,
    decisions?: readonly Decision[],
  ): PlanResponse {
    const order = new Map<string, number>();
    if (decisions !== undefined) {
      decisions.forEach((decision, index) => order.set(decision.taskId, index));
    }
    const sorted = [...tasks].sort((left, right) => {
      const leftOrder = order.get(left.task_id) ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = order.get(right.task_id) ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }
      return left.task_id.localeCompare(right.task_id);
    });

    const counts: PlanCounts = {
      total: sorted.length,
      applies: sorted.filter((task) => task.applicability === 'applies').length,
      needs_confirmation: sorted.filter((task) => task.applicability === 'needs_confirmation').length,
      not_applies: sorted.filter((task) => task.applicability === 'not_applies').length,
    };

    const rawWarnings = plan.summary['warnings'];
    const warnings: PlanWarning[] = Array.isArray(rawWarnings)
      ? rawWarnings
          .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
          .map((item) => ({
            code: String(item['code'] ?? 'UNKNOWN'),
            level: item['level'] === 'error' ? 'error' : item['level'] === 'warning' ? 'warning' : 'info',
            affected_task_ids: Array.isArray(item['affected_task_ids'])
              ? (item['affected_task_ids'] as unknown[]).filter((id): id is string => typeof id === 'string')
              : [],
            ...(typeof item['message'] === 'string' ? { message: item['message'] } : {}),
          }))
      : [];

    return PlanResponseSchema.parse({
      plan_id: plan.id,
      generated_at: plan.generated_at.toISOString(),
      arrival_date: plan.anchor_date,
      window_days: plan.window_days,
      engine_version: plan.engine_version,
      tasks: sorted.map((task) => toPlanTask(task, locale)),
      warnings,
      counts,
    });
  }

  /** 任务状态变更后的重算摘要（`TaskUpdateResponse.replan`）。 */
  buildReplanSummary(trigger: string, result: RecomputeResult): ReplanSummary {
    const facets: TaskFacets = {
      completed: result.counts.completed,
    };
    return {
      trigger,
      updated_task_ids: result.changed_task_ids,
      unlocked_task_ids: result.unlocked_task_ids,
      counts: facets,
    };
  }

  /** 状态变更后需要给前端展示的一句话（i18n key，不是人话文案）。 */
  static actionMessageKey(action: ContractTaskAction, status: TaskStatusValue): string {
    return `transition.ok.${action}.${status}`;
  }

  /** 供任务服务校验「计划是否已生成」。 */
  async requireActivePlan(userId: string): Promise<PlanRecord> {
    const plan = await this.repo.plans.getActivePlan(userId);
    if (plan === null) {
      throw notFound('No active plan. Call POST /plans/generate first.', { user_id: userId });
    }
    return plan;
  }

  /** 供任务服务在延期时校验 `days`。 */
  static assertPostponeDays(days: number): void {
    if (!Number.isInteger(days) || days < 1 || days > 30) {
      throw validationFailed('days must be an integer between 1 and 30.', { days });
    }
  }
}

/** `YYYY-MM-DD` → `Date`（UTC 零点，与 `due_at` 的 ISO 语义一致）。 */
function toDate(dateOnly: string): Date {
  const iso = dateOnlyToIso(dateOnly);
  if (iso === null) {
    throw validationFailed(`Invalid date: ${dateOnly}`);
  }
  return new Date(iso);
}

/** 任务行 → `PlanTask`（生成响应体）。 */
export function toPlanTask(task: UserTaskRecord, locale: Locale): PlanTask {
  const snapshot = task.template_snapshot;
  return {
    id: task.id,
    task_id: task.task_id,
    version: task.task_version,
    title: localized(snapshot.title, locale),
    category: asCategory(snapshot.category),
    stage: asStage(snapshot.stage),
    priority: Math.min(5, Math.max(1, snapshot.priority_base)),
    priority_score: Math.min(1, Math.max(0, task.priority_score)),
    due_at: task.due_at === null ? null : task.due_at.toISOString(),
    due_source: normalizeDueSource(task.due_source),
    applicability: task.applicability,
    applicability_reason: task.applicability_reason,
    blocked_by: [...task.blocked_by],
    risk_level: snapshot.risk_level,
  };
}


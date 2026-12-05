/**
 * 计划生成主入口 `evaluatePlan`。
 *
 * 纯函数：输入相同必然得到完全相同的输出（含顺序与 `inputHash`）。
 * 无 IO / 无系统时间 / 无随机数 —— 时间一律由 `ctx.now` 注入。
 *
 * 流程（架构文档 §6.7）：
 * 1. trigger 过滤
 * 2. 三态适用性
 * 3. 拓扑排序 + 环检测
 * 4. 日期分配 + 夹紧
 * 5. blocked_by
 * 6. 优先级打分 + 稳定排序
 */
import { evaluateApplicability } from './applicability';
import { assignDueDates } from './date-plan';
import { computeBlockedBy, computeDownstreamCounts, topologicalSort } from './dependency';
import { todayFromNow } from './dates';
import {
  collectFields,
  createPredicateScope,
  evaluatePredicate,
  isUnknownField,
  toMissingFieldName,
} from './predicate';
import { applyPriorities, resolvePriorityConfig } from './priority';
import { createWarning, ENGINE_REASON_KEYS } from './reasons';
import type {
  Applicability,
  ApplicabilityReason,
  Decision,
  EngineContext,
  EvaluationWarning,
  PlanCounts,
  PlanInput,
  PlanResult,
  SourceAvailabilityIndex,
  TaskStatus,
  TemplateV1,
} from './types';

/** 引擎版本（写进 `plans.engine_version`，便于回溯"当时用的是哪套规则"）。 */
export const ENGINE_VERSION = 'rule-engine@1.0.0';

/** 默认规划窗口（PRD 8.1）。 */
export const DEFAULT_WINDOW_DAYS = 30;

/**
 * 稳定序列化：对象键排序后递归输出。
 *
 * 保证"同一个档案必然得到同一个 hash"，不受对象字面量书写顺序影响。
 */
export function stableStringify(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : 'null';
  }
  if (typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const parts = keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${parts.join(',')}}`;
}

function fnv1a(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function hashText(text: string): string {
  const left = fnv1a(text, 0x811c9dc5).toString(16).padStart(8, '0');
  const right = fnv1a(text, 0x9e3779b9).toString(16).padStart(8, '0');
  return `${left}${right}`;
}

/**
 * 计算输入指纹。
 *
 * 对相同输入稳定；对任一输入字段（含模板内容）敏感。
 */
export function computeInputHash(input: PlanInput, today: string, windowDays: number): string {
  return hashText(
    stableStringify({
      today,
      windowDays,
      profile: input.profile,
      templates: input.templates,
      existingTasks: input.existingTasks ?? [],
    }),
  );
}

function buildTriggerReason(template: TemplateV1, scope: ReturnType<typeof createPredicateScope>): ApplicabilityReason {
  const missingFields = collectFields(template.trigger_conditions)
    .filter((field) => isUnknownField(field, scope))
    .map((field) => toMissingFieldName(field));
  return {
    ruleId: 'TRIGGER',
    verdict: 'needs_confirmation',
    reasonKey: ENGINE_REASON_KEYS.missingInfo,
    missingFields,
  };
}

function buildStatusMap(input: PlanInput): Map<string, TaskStatus> {
  const statusByTask = new Map<string, TaskStatus>();
  for (const [taskId, state] of Object.entries(input.profile.taskStates ?? {})) {
    statusByTask.set(taskId, state.status);
  }
  // 已存在的用户任务状态优先（它是真正的当前事实）
  for (const existing of input.existingTasks ?? []) {
    statusByTask.set(existing.taskId, existing.status);
  }
  return statusByTask;
}

function countDecisions(decisions: readonly Decision[]): PlanCounts {
  let applies = 0;
  let needsConfirmation = 0;
  let notApplies = 0;
  let inPlan = 0;
  for (const decision of decisions) {
    if (decision.applicability === 'applies') {
      applies += 1;
    } else if (decision.applicability === 'needs_confirmation') {
      needsConfirmation += 1;
    } else {
      notApplies += 1;
    }
    if (decision.inPlan) {
      inPlan += 1;
    }
  }
  return { total: decisions.length, applies, needsConfirmation, notApplies, inPlan };
}

interface ApplicabilityOutcome {
  applicability: Applicability;
  reasons: ApplicabilityReason[];
  missingFields: string[];
  inPlan: boolean;
}

/**
 * 合并 trigger 过滤与三态适用性。
 *
 * - trigger FALSE → 不生成（`not_applies` + `inPlan=false`）
 * - trigger UNKNOWN 且规则判定为 applies → 降级为 `needs_confirmation`（缺信息不等于适用）
 * - 规则判定 not_applies → `inPlan=false`（决策仍返回，供 UI 展示"为什么不做"）
 */
function resolveOutcome(
  template: TemplateV1,
  scope: ReturnType<typeof createPredicateScope>,
  sourceIndex: SourceAvailabilityIndex,
): ApplicabilityOutcome {
  const evaluated = evaluateApplicability(template, scope, sourceIndex);
  const triggerTruth = evaluatePredicate(template.trigger_conditions, scope);

  if (triggerTruth === 'FALSE') {
    return {
      applicability: 'not_applies',
      reasons: [
        {
          ruleId: 'TRIGGER',
          verdict: 'not_applies',
          reasonKey: ENGINE_REASON_KEYS.triggerNotMet,
          missingFields: [],
        },
      ],
      missingFields: [],
      inPlan: false,
    };
  }

  if (evaluated.applicability === 'not_applies') {
    return {
      applicability: 'not_applies',
      reasons: evaluated.reasons,
      missingFields: evaluated.missingFields,
      inPlan: false,
    };
  }

  if (triggerTruth === 'UNKNOWN' && evaluated.applicability === 'applies') {
    const triggerReason = buildTriggerReason(template, scope);
    return {
      applicability: 'needs_confirmation',
      reasons: [triggerReason, ...evaluated.reasons],
      missingFields: triggerReason.missingFields,
      inPlan: true,
    };
  }

  return {
    applicability: evaluated.applicability,
    reasons: evaluated.reasons,
    missingFields: evaluated.missingFields,
    inPlan: true,
  };
}

/**
 * 生成计划。
 *
 * @param input 档案快照 + 模板 + 已有任务
 * @param ctx 上下文（`now` 必填，其余可选）
 * @throws {TemplateGraphCycleError} 模板依赖图存在环（内容缺陷，必须告警而不是降级）
 */
export function evaluatePlan(input: PlanInput, ctx: EngineContext): PlanResult {
  const today = todayFromNow(ctx.now);
  const windowDays = ctx.windowDays ?? DEFAULT_WINDOW_DAYS;
  const sourceIndex: SourceAvailabilityIndex = ctx.sourceIndex ?? { verifiedSourceIds: [] };
  const pinnedDue = ctx.pinnedDue ?? {};
  const priorityConfig = resolvePriorityConfig(ctx.priorityConfig);
  const scope = createPredicateScope(input.profile, today, windowDays);

  const warnings: EvaluationWarning[] = [];
  const templateById = new Map<string, TemplateV1>();
  const triggerNotMetIds: string[] = [];
  const highRiskPendingIds: string[] = [];

  // 1) + 2) trigger 过滤与三态适用性
  const decisions: Decision[] = input.templates.map((template, index) => {
    templateById.set(template.template_id, template);
    const outcome = resolveOutcome(template, scope, sourceIndex);

    if (outcome.applicability === 'not_applies' && outcome.reasons[0]?.ruleId === 'TRIGGER') {
      triggerNotMetIds.push(template.template_id);
    }
    if (template.risk_level === 'high') {
      const verified = sourceIndex.verifiedSourceIds;
      const hasVerifiedSource = template.source_ids.some((sourceId) => verified.includes(sourceId));
      if (!hasVerifiedSource) {
        highRiskPendingIds.push(template.template_id);
      }
    }

    return {
      taskId: template.template_id,
      templateVersion: template.version,
      title: { ...template.title },
      category: template.category,
      stage: template.stage,
      riskLevel: template.risk_level,
      priorityBase: template.priority_base,
      applicability: outcome.applicability,
      reasons: outcome.reasons.map((reason) => ({ ...reason, missingFields: [...reason.missingFields] })),
      missingFields: [...outcome.missingFields],
      dueAt: null,
      dueSource: null,
      priorityScore: 0,
      blockedBy: [],
      prerequisiteIds: [...template.prerequisite_ids],
      inPlan: outcome.inPlan,
      templateOrder: index,
    };
  });

  // 3) 拓扑排序（环 → 抛错）
  const ordered = [
    ...topologicalSort(decisions),
    ...decisions.filter((decision) => !decision.inPlan),
  ];

  // 4) blocked_by（独立于排序计算）
  const applicabilityByTask = new Map(decisions.map((decision) => [decision.taskId, decision.applicability]));
  const statusByTask = buildStatusMap(input);
  const accessors = {
    statusOf: (taskId: string): TaskStatus | undefined => statusByTask.get(taskId),
    applicabilityOf: (taskId: string): Applicability | undefined =>
      applicabilityByTask.get(taskId) ?? input.profile.taskStates?.[taskId]?.applicability,
  };
  for (const decision of ordered) {
    decision.blockedBy = decision.inPlan ? computeBlockedBy(decision, accessors) : [];
  }

  // 5) 日期分配
  const dated = assignDueDates({
    ordered,
    templateById,
    anchor: input.profile.arrivalDate,
    today,
    pinnedDue,
    sourceIndex,
  });
  warnings.push(...dated.warnings);

  // 6) 优先级
  const downstreamCounts = computeDownstreamCounts(dated.decisions);
  const finalDecisions = applyPriorities({
    decisions: dated.decisions,
    downstreamCounts,
    anchor: input.profile.arrivalDate,
    today,
    config: priorityConfig,
  });

  if (triggerNotMetIds.length > 0) {
    warnings.push(createWarning('TRIGGER_NOT_MET', triggerNotMetIds));
  }
  if (highRiskPendingIds.length > 0) {
    warnings.push(createWarning('HIGH_RISK_SOURCE_PENDING_REVIEW', highRiskPendingIds));
  }

  return {
    decisions: finalDecisions,
    warnings,
    counts: countDecisions(finalDecisions),
    engineVersion: ENGINE_VERSION,
    inputHash: computeInputHash(input, today, windowDays),
  };
}

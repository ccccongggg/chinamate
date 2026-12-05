/**
 * 优先级打分与稳定排序（架构文档 §6.6）。
 *
 * 为什么用加权而不是规则优先级链：加权可以平滑，避免"两类任务优先级打架"时出现
 * 不确定顺序；权重集中在一处，产品调整只改配置。
 *
 * 排序必须**完全确定**：同一个档案必然得到同一个顺序（否则快照测试没法写）。
 */
import { diffDays } from './dates';
import { NEAR_DEPARTURE_DAYS } from './predicate';
import type { Decision, PriorityConfig, PriorityConfigOverride, PriorityWeights, PriorityWeightsOverride, Stage } from './types';

/** 无截止日时的紧急度（中低）。 */
const NO_DUE_URGENCY = 0.3;

/** 阶段贴近度。 */
const STAGE_WEIGHTS: Record<Stage, number> = {
  pre_departure_far: 0.2,
  pre_departure_mid: 0.5,
  pre_departure_near: 0.85,
  arrival: 1,
};

/** 默认权重（落在 `app_config`，可灰度调整）。 */
export const DEFAULT_PRIORITY_CONFIG: PriorityConfig = {
  weightsNear: { base: 0.3, urgency: 0.4, blocking: 0.18, stage: 0.12 },
  weightsFar: { base: 0.4, urgency: 0.3, blocking: 0.2, stage: 0.1 },
  nearDepartureDays: NEAR_DEPARTURE_DAYS,
  maxBase: 3,
  maxDownstream: 3,
  urgencyWindowDays: 14,
  needsConfirmationPenalty: 0.15,
  blockedPenalty: 0.1,
};

function clamp01(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function mergeWeights(base: PriorityWeights, override?: PriorityWeightsOverride): PriorityWeights {
  if (override === undefined) {
    return { ...base };
  }
  return {
    base: override.base ?? base.base,
    urgency: override.urgency ?? base.urgency,
    blocking: override.blocking ?? base.blocking,
    stage: override.stage ?? base.stage,
  };
}

/** 把部分配置补全成完整配置。 */
export function resolvePriorityConfig(partial?: PriorityConfigOverride): PriorityConfig {
  if (partial === undefined) {
    return {
      ...DEFAULT_PRIORITY_CONFIG,
      weightsNear: { ...DEFAULT_PRIORITY_CONFIG.weightsNear },
      weightsFar: { ...DEFAULT_PRIORITY_CONFIG.weightsFar },
    };
  }
  return {
    weightsNear: mergeWeights(DEFAULT_PRIORITY_CONFIG.weightsNear, partial.weightsNear),
    weightsFar: mergeWeights(DEFAULT_PRIORITY_CONFIG.weightsFar, partial.weightsFar),
    nearDepartureDays: partial.nearDepartureDays ?? DEFAULT_PRIORITY_CONFIG.nearDepartureDays,
    maxBase: partial.maxBase ?? DEFAULT_PRIORITY_CONFIG.maxBase,
    maxDownstream: partial.maxDownstream ?? DEFAULT_PRIORITY_CONFIG.maxDownstream,
    urgencyWindowDays: partial.urgencyWindowDays ?? DEFAULT_PRIORITY_CONFIG.urgencyWindowDays,
    needsConfirmationPenalty:
      partial.needsConfirmationPenalty ?? DEFAULT_PRIORITY_CONFIG.needsConfirmationPenalty,
    blockedPenalty: partial.blockedPenalty ?? DEFAULT_PRIORITY_CONFIG.blockedPenalty,
  };
}

/** 单任务打分输入。 */
export interface PriorityInput {
  decision: Decision;
  /** 该任务解锁的下游任务数（含间接）。 */
  downstreamCount: number;
  /** 抵达日 `YYYY-MM-DD`。 */
  anchor: string | null;
  /** 今天 `YYYY-MM-DD`。 */
  today: string;
  config: PriorityConfig;
}

/**
 * 计算优先级分数（0..1，保留 3 位小数）。
 *
 * 临近出发（≤ `nearDepartureDays`）时切换到"时间敏感"权重：
 * 紧急度权重上调、基数权重下调（PRD 10.2"用户临近出发 → 提升时间敏感且适用任务的展示优先级"）。
 */
export function computePriority(input: PriorityInput): number {
  const { decision, config } = input;

  const base = clamp01((decision.priorityBase - 1) / Math.max(1, config.maxBase - 1));

  const daysLeft = decision.dueAt === null ? null : diffDays(decision.dueAt, input.today);
  const urgency =
    daysLeft === null
      ? NO_DUE_URGENCY
      : clamp01((config.urgencyWindowDays - daysLeft) / config.urgencyWindowDays);

  const blocking = clamp01(input.downstreamCount / Math.max(1, config.maxDownstream));
  const stageProximity = STAGE_WEIGHTS[decision.stage];

  const anchorDaysLeft = input.anchor === null ? null : diffDays(input.anchor, input.today);
  const isNearDeparture = anchorDaysLeft !== null && anchorDaysLeft <= config.nearDepartureDays;
  const weights = isNearDeparture ? config.weightsNear : config.weightsFar;

  const raw =
    weights.base * base +
    weights.urgency * urgency +
    weights.blocking * blocking +
    weights.stage * stageProximity;

  const penalty =
    (decision.applicability === 'needs_confirmation' ? config.needsConfirmationPenalty : 0) +
    (decision.blockedBy.length > 0 ? config.blockedPenalty : 0);

  return round3(clamp01(raw - penalty));
}

/**
 * 稳定排序：priority desc → priority_base desc → 模板定义顺序 asc → taskId asc。
 *
 * 最后两级纯粹是为了让测试输出可复现。
 */
export function sortByPriority(decisions: readonly Decision[]): Decision[] {
  return [...decisions].sort((left, right) => {
    if (left.priorityScore !== right.priorityScore) {
      return right.priorityScore - left.priorityScore;
    }
    if (left.priorityBase !== right.priorityBase) {
      return right.priorityBase - left.priorityBase;
    }
    if (left.templateOrder !== right.templateOrder) {
      return left.templateOrder - right.templateOrder;
    }
    if (left.taskId === right.taskId) {
      return 0;
    }
    return left.taskId < right.taskId ? -1 : 1;
  });
}

/** 批量打分 + 排序的输入。 */
export interface ApplyPrioritiesInput {
  decisions: readonly Decision[];
  downstreamCounts: ReadonlyMap<string, number>;
  anchor: string | null;
  today: string;
  config: PriorityConfig;
}

/**
 * 批量打分并排序（返回新数组）。
 *
 * 不进入计划的任务固定给 0 分，排在最后。
 */
export function applyPriorities(input: ApplyPrioritiesInput): Decision[] {
  const scored = input.decisions.map((decision) => {
    const next: Decision = { ...decision };
    next.priorityScore = next.inPlan
      ? computePriority({
          decision: next,
          downstreamCount: input.downstreamCounts.get(next.taskId) ?? 0,
          anchor: input.anchor,
          today: input.today,
          config: input.config,
        })
      : 0;
    return next;
  });
  return sortByPriority(scored);
}

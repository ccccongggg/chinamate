/**
 * `@cm/rule-engine` 公共 API。
 *
 * 这是一个**纯函数包**：全部导出都是纯计算，不读系统时间、不做 IO。
 * 唯一的"外部世界"入口是 `evaluatePlan(input, ctx)` 的 `ctx`。
 */
export * from './types';

export {
  addDays,
  diffDays,
  formatDateOnly,
  isDateOnly,
  maxDate,
  parseDateOnly,
  todayFromNow,
} from './dates';

export {
  FIELD_REF_PATTERN,
  TEMPLATE_ID_PATTERN,
  TemplateValidationError,
  applicabilityRuleSchema,
  assertParsedTemplateMatchesType,
  comparisonSchema,
  dueRuleSchema,
  localizedTextSchema,
  parseTemplate,
  predicateSchema,
  reminderRuleSchema,
  safeParseTemplate,
  templateSchema,
} from './dsl';
export type { TemplateV1Parsed } from './dsl';

export {
  NEAR_DEPARTURE_DAYS,
  collectFields,
  createPredicateScope,
  evaluateComparison,
  evaluatePredicate,
  isUnknownField,
  resolveField,
  toMissingFieldName,
} from './predicate';
export type { PredicateScope, ResolvedField } from './predicate';

export {
  DEFAULT_APPLICABLE_REASON,
  HIGH_RISK_SOURCE_REASON,
  evaluateApplicability,
} from './applicability';
export type { ApplicabilityResult } from './applicability';

export {
  TemplateGraphCycleError,
  buildPrerequisiteMap,
  computeBlockedBy,
  computeDownstreamCounts,
  findCycle,
  isApplicabilitySatisfied,
  isSatisfied,
  topologicalSort,
} from './dependency';
export type { TaskStateAccessors } from './dependency';

export { assignDueDates } from './date-plan';
export type { DueDateInput, DueDateResult } from './date-plan';

export {
  DEFAULT_PRIORITY_CONFIG,
  applyPriorities,
  computePriority,
  resolvePriorityConfig,
  sortByPriority,
} from './priority';
export type { ApplyPrioritiesInput, PriorityInput } from './priority';

export { DEFAULT_WINDOW_DAYS, ENGINE_VERSION, computeInputHash, evaluatePlan, stableStringify } from './plan';

export {
  ALL_TASK_ACTIONS,
  ALL_TASK_STATUSES,
  CONFIRMATION_REQUIRED_ACTIONS,
  USER_TASK_ACTIONS,
  allowedActions,
  allowedUserActions,
  assertTransition,
  canTransition,
  isKnownTaskAction,
  isStructurallyAllowed,
  isTerminalForSystem,
  isUserTaskAction,
} from './state-machine';

export { allPrerequisitesSatisfied, attachUserTaskIds, replan } from './replan';
export type { ReplanOptions } from './replan';

export {
  ENGINE_REASON_KEYS,
  ENGINE_WARNING_KEYS,
  ENGINE_WARNING_LEVELS,
  createWarning,
  toContractReason,
  toContractReasons,
  toI18nKey,
} from './reasons';
export type { ContractApplicabilityReason } from './reasons';

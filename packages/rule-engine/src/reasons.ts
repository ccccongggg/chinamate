/**
 * 原因/告警 key 映射。
 *
 * 规则引擎**不返回人话文案**（架构文档 §6.1 硬约定 3）：所有解释输出 i18n key，
 * 加语言不用改规则，并且能强制"每个拒绝/待确认都有解释文案"。
 */
import type { ApplicabilityReason, EvaluationWarning, WarningCode } from './types';

/** 引擎内建的 `reason_key`（模板里也可自定义 `reason.*`）。 */
export const ENGINE_REASON_KEYS = {
  defaultApplicable: 'reason.default_applicable',
  highRiskNoVerifiedSource: 'reason.high_risk_no_verified_source',
  triggerNotMet: 'reason.trigger_not_met',
  missingInfo: 'reason.missing_info',
  prerequisiteBlocked: 'reason.prerequisite_blocked',
} as const;

/** 告警 → i18n key。 */
export const ENGINE_WARNING_KEYS: Record<WarningCode, string> = {
  NO_ARRIVAL_DATE: 'warning.no_arrival_date',
  WINDOW_ALREADY_PASSED: 'warning.window_already_passed',
  OFFICIAL_SOURCE_UNVERIFIED: 'warning.official_source_unverified',
  HIGH_RISK_SOURCE_PENDING_REVIEW: 'warning.high_risk_source_pending_review',
  CLAMPED_AFTER_PREREQUISITE: 'warning.clamped_after_prerequisite',
  MISSING_PREREQUISITE_DUE: 'warning.missing_prerequisite_due',
  TRIGGER_NOT_MET: 'warning.trigger_not_met',
};

/** 告警默认级别。 */
export const ENGINE_WARNING_LEVELS: Record<WarningCode, EvaluationWarning['level']> = {
  NO_ARRIVAL_DATE: 'info',
  WINDOW_ALREADY_PASSED: 'warning',
  OFFICIAL_SOURCE_UNVERIFIED: 'warning',
  HIGH_RISK_SOURCE_PENDING_REVIEW: 'warning',
  CLAMPED_AFTER_PREREQUISITE: 'info',
  MISSING_PREREQUISITE_DUE: 'info',
  TRIGGER_NOT_MET: 'info',
};

/** 构造一条告警。 */
export function createWarning(
  code: WarningCode,
  taskIds: readonly string[] = [],
  level: EvaluationWarning['level'] = ENGINE_WARNING_LEVELS[code],
): EvaluationWarning {
  return {
    code,
    level,
    taskIds: [...taskIds],
    messageKey: ENGINE_WARNING_KEYS[code],
  };
}

/**
 * 把引擎输出的 `reason_key` 转成前端 i18n key。
 *
 * 模板里的 `reason_key` 本身已是 i18n key，这里只做兼容性归一化
 * （例如历史内容里出现过 `not_applicable.no_school` 这种非 `reason.` 前缀的写法）。
 */
export function toI18nKey(reasonKey: string): string {
  if (reasonKey.startsWith('reason.')) {
    return reasonKey;
  }
  return `reason.${reasonKey}`;
}

/* -------------------------------------------------------------------------- */
/* 契约形状投影（`applicability_reason` / `applicability_reason[]`）            */
/* -------------------------------------------------------------------------- */

/** 契约 `ApplicabilityReasonSchema` 的形状（snake_case，供 API 直接回给前端）。 */
export interface ContractApplicabilityReason {
  reason_key: string;
  kind: 'rule' | 'policy' | 'missing_info';
  field?: string;
  missing_fields?: string[];
  action?: 'complete_profile';
}

/**
 * 单条原因 → 契约形状。
 *
 * 语义约定：
 * - 有 `missing_fields` → `kind='missing_info'` + `action='complete_profile'`（前端渲染成"补齐信息"入口）
 * - 缺信息但无字段（如高风险无核验来源）→ `kind='policy'`
 * - 其余 → `kind='rule'`
 *
 * **可选键只在有值时出现**：契约里这些字段是 `optional()`，给 `null` 会被拒。
 */
export function toContractReason(reason: ApplicabilityReason): ContractApplicabilityReason {
  const missing = [...reason.missingFields];
  const kind: ContractApplicabilityReason['kind'] =
    missing.length > 0 ? 'missing_info' : reason.reasonKey.includes('high_risk') ? 'policy' : 'rule';

  return {
    reason_key: toI18nKey(reason.reasonKey),
    kind,
    ...(reason.field === undefined ? {} : { field: reason.field }),
    ...(missing.length > 0 ? { missing_fields: missing, action: 'complete_profile' as const } : {}),
  };
}

/** 批量投影（`applicability_reason` 数组字段直接用这个）。 */
export function toContractReasons(
  reasons: readonly ApplicabilityReason[],
): ContractApplicabilityReason[] {
  return reasons.map((reason) => toContractReason(reason));
}

/**
 * 三态适用性求值。
 *
 * 优先级（架构文档 §6.3）：
 * `not_applies` 压制 → `needs_confirmation` → `applies`
 *
 * 关键设计：缺信息时**降级为待确认，而不是判为不适用**。
 * 判为不适用会让任务从用户视野里消失（"签证任务不见了"），是产品级事故。
 */
import {
  collectFields,
  evaluatePredicate,
  isUnknownField,
  toMissingFieldName,
  type PredicateScope,
} from './predicate';
import type {
  Applicability,
  ApplicabilityReason,
  ApplicabilityRuleDef,
  SourceAvailabilityIndex,
  TemplateV1,
} from './types';

/** 适用性求值结果。 */
export interface ApplicabilityResult {
  applicability: Applicability;
  /** 只含 key 与字段名，绝不含人话文案。 */
  reasons: ApplicabilityReason[];
  /** 需要用户补充的字段名（已去前缀）。 */
  missingFields: string[];
}

/** 默认适用原因（未命中任何规则时）。 */
export const DEFAULT_APPLICABLE_REASON: ApplicabilityReason = {
  ruleId: 'DEFAULT',
  verdict: 'applies',
  reasonKey: 'reason.default_applicable',
  missingFields: [],
};

/** 高风险模板缺少已核验来源时的系统原因。 */
export const HIGH_RISK_SOURCE_REASON: ApplicabilityReason = {
  ruleId: 'SYSTEM-HIGH-RISK-SOURCE',
  verdict: 'needs_confirmation',
  reasonKey: 'reason.high_risk_no_verified_source',
  missingFields: [],
};

function unique(values: readonly string[]): string[] {
  const result: string[] = [];
  for (const value of values) {
    if (!result.includes(value)) {
      result.push(value);
    }
  }
  return result;
}

/**
 * 把规则求值结果转成结构化原因。
 *
 * @param rule 规则定义
 * @param verdict 判定出的结论
 * @param scope 求值作用域
 * @param includeUnknownFields 是否把求值中无法确定的字段补进 `missingFields`
 */
function toReason(
  rule: ApplicabilityRuleDef,
  verdict: Applicability,
  scope: PredicateScope,
  includeUnknownFields: boolean,
): ApplicabilityReason {
  const declared = rule.missing_fields ?? [];
  const derived = includeUnknownFields
    ? collectFields(rule.when)
        .filter((field) => isUnknownField(field, scope))
        .map((field) => toMissingFieldName(field))
    : [];
  const missingFields = unique([...declared, ...derived]);
  // 契约里 `field` 是 optional：只在能指出具体字段时才出现（给 null 会被 zod 拒）
  const primaryField = missingFields[0];
  return {
    ruleId: rule.id,
    verdict,
    reasonKey: rule.reason_key,
    missingFields,
    ...(primaryField === undefined ? {} : { field: primaryField }),
  };
}

function collectMissingFields(reasons: readonly ApplicabilityReason[]): string[] {
  return unique(reasons.flatMap((reason) => reason.missingFields));
}

/**
 * 求值一个模板的三态适用性。
 *
 * @param template 任务模板
 * @param scope 求值作用域（档案 + 今天 + 窗口）
 * @param sourceIndex 来源可用性索引（由调用方从 knowledge_sources 注入）
 */
export function evaluateApplicability(
  template: TemplateV1,
  scope: PredicateScope,
  sourceIndex: SourceAvailabilityIndex,
): ApplicabilityResult {
  const reasons: ApplicabilityReason[] = [];
  let forcedNeedsConfirmation = false;

  // 0) 高风险模板：无适用范围内的已核验来源 → 强制降级为待确认。
  //    任务仍然生成（避免"静默消失"），只是不允许呈现为确定事实。
  if (template.requires_verified_source === true) {
    const verified = sourceIndex.verifiedSourceIds;
    const hasVerifiedSource = template.source_ids.some((sourceId) => verified.includes(sourceId));
    if (!hasVerifiedSource) {
      reasons.push({ ...HIGH_RISK_SOURCE_REASON, missingFields: [] });
      forcedNeedsConfirmation = true;
    }
  }

  const evaluated = template.applicability_rules.map((rule) => ({
    rule,
    truth: evaluatePredicate(rule.when, scope),
  }));

  // 1) not_applies 是决定性的：命中即返回
  const notAppliesHits = evaluated.filter((item) => item.rule.verdict === 'not_applies' && item.truth === 'TRUE');
  if (notAppliesHits.length > 0) {
    return {
      applicability: 'not_applies',
      reasons: notAppliesHits.map((item) => toReason(item.rule, 'not_applies', scope, false)),
      missingFields: [],
    };
  }

  // 2) needs_confirmation：显式命中 或 求值为 UNKNOWN（缺信息 → 安全侧）
  const confirmHits = evaluated.filter(
    (item) => item.rule.verdict === 'needs_confirmation' && (item.truth === 'TRUE' || item.truth === 'UNKNOWN'),
  );
  const appliesRules = evaluated.filter((item) => item.rule.verdict === 'applies');
  const unknownApplies = appliesRules.filter((item) => item.truth === 'UNKNOWN');
  const failingApplies = appliesRules.filter((item) => item.truth === 'FALSE');

  if (confirmHits.length > 0 || forcedNeedsConfirmation || unknownApplies.length > 0) {
    for (const item of confirmHits) {
      // 命中的规则一律补上"它引用但当前无法确定的字段"，
      // 这样 `not exists X` 命中也能源出 `missing_fields: ['X']`。
      reasons.push(toReason(item.rule, 'needs_confirmation', scope, true));
    }
    for (const item of unknownApplies) {
      reasons.push(toReason(item.rule, 'needs_confirmation', scope, true));
    }
    return {
      applicability: 'needs_confirmation',
      reasons,
      missingFields: collectMissingFields(reasons),
    };
  }

  // 3) applies 规则明确失败 → 适用条件不成立 → 不适用
  if (failingApplies.length > 0) {
    const notAppliesReasons = failingApplies.map((item) => toReason(item.rule, 'not_applies', scope, false));
    return { applicability: 'not_applies', reasons: notAppliesReasons, missingFields: [] };
  }

  // 4) 默认适用
  return {
    applicability: 'applies',
    reasons: [{ ...DEFAULT_APPLICABLE_REASON, missingFields: [] }],
    missingFields: [],
  };
}

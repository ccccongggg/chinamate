import { describe, expect, it } from 'vitest';

import {
  ENGINE_REASON_KEYS,
  ENGINE_WARNING_KEYS,
  ENGINE_WARNING_LEVELS,
  createWarning,
  toContractReason,
  toContractReasons,
  toI18nKey,
} from '../src/reasons';
import type { ApplicabilityReason, WarningCode } from '../src/types';

const ALL_CODES = Object.keys(ENGINE_WARNING_KEYS) as WarningCode[];

describe('reasons — 只返回 key，不返回文案', () => {
  it('每个告警码都有 i18n key 与级别', () => {
    expect(ALL_CODES.length).toBeGreaterThanOrEqual(7);
    for (const code of ALL_CODES) {
      expect(ENGINE_WARNING_KEYS[code]).toMatch(/^warning\.[a-z_]+$/);
      expect(['info', 'warning', 'error']).toContain(ENGINE_WARNING_LEVELS[code]);
    }
  });

  it('createWarning 使用默认级别并可覆盖', () => {
    const warning = createWarning('NO_ARRIVAL_DATE', ['T01', 'T02']);
    expect(warning).toEqual({
      code: 'NO_ARRIVAL_DATE',
      level: 'info',
      taskIds: ['T01', 'T02'],
      messageKey: 'warning.no_arrival_date',
    });

    const escalated = createWarning('NO_ARRIVAL_DATE', [], 'error');
    expect(escalated.level).toBe('error');
    expect(escalated.taskIds).toEqual([]);
  });

  it('createWarning 返回 taskIds 副本（不共享引用）', () => {
    const ids = ['T03'];
    const warning = createWarning('OFFICIAL_SOURCE_UNVERIFIED', ids);
    warning.taskIds.push('T04');
    expect(ids).toEqual(['T03']);
  });

  it('toI18nKey 兼容缺前缀的历史写法', () => {
    expect(toI18nKey('reason.default_applicable')).toBe('reason.default_applicable');
    expect(toI18nKey('not_applicable.no_school')).toBe('reason.not_applicable.no_school');
  });

  it('内建 reason key 都是合法的 i18n key', () => {
    for (const key of Object.values(ENGINE_REASON_KEYS)) {
      expect(key).toMatch(/^reason\.[a-z_]+$/);
    }
  });
});

describe('reasons — 契约形状投影（applicability_reason）', () => {
  const missingInfoReason: ApplicabilityReason = {
    ruleId: 'T03-R1',
    verdict: 'needs_confirmation',
    reasonKey: 'reason.needs_confirmation.visa_status_unverified',
    missingFields: ['visa_status'],
    field: 'visa_status',
  };

  const ruleReason: ApplicabilityReason = {
    ruleId: 'T06-R1',
    verdict: 'not_applies',
    reasonKey: 'reason.not_applies.accommodation_already_secured',
    missingFields: [],
  };

  const policyReason: ApplicabilityReason = {
    ruleId: 'SYSTEM-HIGH-RISK-SOURCE',
    verdict: 'needs_confirmation',
    reasonKey: 'reason.high_risk_no_verified_source',
    missingFields: [],
  };

  it('缺信息 → kind=missing_info + action=complete_profile + field', () => {
    expect(toContractReason(missingInfoReason)).toEqual({
      reason_key: 'reason.needs_confirmation.visa_status_unverified',
      kind: 'missing_info',
      field: 'visa_status',
      missing_fields: ['visa_status'],
      action: 'complete_profile',
    });
  });

  it('高风险无来源 → kind=policy（提示"政策类，需看来源"）', () => {
    expect(toContractReason(policyReason)).toEqual({
      reason_key: 'reason.high_risk_no_verified_source',
      kind: 'policy',
    });
  });

  it('普通规则判定 → kind=rule，且不含 field / missing_fields / action 键', () => {
    const projected = toContractReason(ruleReason);
    expect(projected).toEqual({
      reason_key: 'reason.not_applies.accommodation_already_secured',
      kind: 'rule',
    });
    // 契约里这些键是 optional()，给 null 会被 zod 拒 —— 必须"不存在"
    expect('field' in projected).toBe(false);
    expect('missing_fields' in projected).toBe(false);
    expect('action' in projected).toBe(false);
  });

  it('批量投影保持顺序', () => {
    const projected = toContractReasons([missingInfoReason, ruleReason, policyReason]);
    expect(projected.map((reason) => reason.kind)).toEqual(['missing_info', 'rule', 'policy']);
    expect(projected).toHaveLength(3);
  });

  it('历史缺前缀的 reason_key 会被补成合法 i18n key', () => {
    expect(
      toContractReason({
        ruleId: 'X',
        verdict: 'not_applies',
        reasonKey: 'not_applicable.no_school',
        missingFields: [],
      }).reason_key,
    ).toBe('reason.not_applicable.no_school');
  });
});

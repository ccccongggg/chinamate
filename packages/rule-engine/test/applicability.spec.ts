import { describe, expect, it } from 'vitest';

import {
  DEFAULT_APPLICABLE_REASON,
  evaluateApplicability,
} from '../src/applicability';
import { createPredicateScope } from '../src/predicate';
import type { Predicate, SourceAvailabilityIndex, TemplateV1 } from '../src/types';
import { TODAY, field, makeProfile, makeTemplate } from './helpers';

const NO_SOURCES: SourceAvailabilityIndex = { verifiedSourceIds: [] };
const VERIFIED: SourceAvailabilityIndex = { verifiedSourceIds: ['SRC_MFA_VISA'] };

function scopeOf(fields: Record<string, ReturnType<typeof field>> = {}) {
  return createPredicateScope(makeProfile({ fields }), TODAY, 30);
}

const PRESENT: Predicate = { op: 'exists', field: 'profile.target_school_id' };
const NULL_VALUE: Predicate = { op: 'exists', field: 'profile.null_slot' };
const MISSING: Predicate = { op: 'exists', field: 'profile.not_a_field' };

const NULL_FIELDS = { 'profile.null_slot': field(null, 'unknown') };

describe('applicability — 三态优先级', () => {
  it('没有任何规则时默认适用，并给出 default 原因', () => {
    const template = makeTemplate({ template_id: 'T01' });
    const result = evaluateApplicability(template, scopeOf(), NO_SOURCES);
    expect(result.applicability).toBe('applies');
    expect(result.reasons).toEqual([DEFAULT_APPLICABLE_REASON]);
    expect(result.missingFields).toEqual([]);
  });

  it('not_applies 压制 needs_confirmation（两条规则同时命中时以不适用为准）', () => {
    const template = makeTemplate({
      template_id: 'T06',
      applicability_rules: [
        { id: 'T06-R1', when: PRESENT, verdict: 'not_applies', reason_key: 'reason.not_applies.a' },
        { id: 'T06-R2', when: PRESENT, verdict: 'needs_confirmation', reason_key: 'reason.needs_confirmation.b' },
      ],
    });
    const result = evaluateApplicability(template, scopeOf(), NO_SOURCES);
    expect(result.applicability).toBe('not_applies');
    expect(result.reasons.map((reason) => reason.ruleId)).toEqual(['T06-R1']);
  });

  it('not_applies 只对 TRUE 生效，UNKNOWN 不触发', () => {
    const template = makeTemplate({
      template_id: 'T02',
      applicability_rules: [
        { id: 'T02-R1', when: MISSING, verdict: 'not_applies', reason_key: 'reason.not_applies.x' },
      ],
    });
    const result = evaluateApplicability(template, scopeOf(), NO_SOURCES);
    expect(result.applicability).toBe('applies');
  });

  it('needs_confirmation 显式命中 → 待确认，并保留声明的 missing_fields', () => {
    const template = makeTemplate({
      template_id: 'T01',
      applicability_rules: [
        {
          id: 'T01-R1',
          when: PRESENT,
          verdict: 'needs_confirmation',
          reason_key: 'reason.needs_confirmation.admission',
          missing_fields: ['has_admission_offer'],
        },
      ],
    });
    const result = evaluateApplicability(template, scopeOf(), NO_SOURCES);
    expect(result.applicability).toBe('needs_confirmation');
    expect(result.reasons[0]?.missingFields).toEqual(['has_admission_offer']);
    expect(result.missingFields).toEqual(['has_admission_offer']);
  });

  it('needs_confirmation 规则求值为 UNKNOWN（缺信息）→ 降级为待确认并派生缺失字段', () => {
    const template = makeTemplate({
      template_id: 'T03',
      applicability_rules: [
        {
          id: 'T03-R1',
          when: { not: { op: 'exists', field: 'profile.study_level' } },
          verdict: 'needs_confirmation',
          reason_key: 'reason.needs_confirmation.study_level',
        },
      ],
    });
    const result = evaluateApplicability(
      template,
      createPredicateScope(
        makeProfile({ fields: { 'profile.study_level': field(null, 'unknown') } }),
        TODAY,
      ),
      NO_SOURCES,
    );
    expect(result.applicability).toBe('needs_confirmation');
    expect(result.missingFields).toEqual(['study_level']);
  });

  it('applies 规则求值为 UNKNOWN → 降级为待确认（缺信息不等于适用）', () => {
    const template = makeTemplate({
      template_id: 'T04',
      applicability_rules: [
        { id: 'T04-R1', when: MISSING, verdict: 'applies', reason_key: 'reason.applies.x' },
      ],
    });
    const result = evaluateApplicability(template, scopeOf(), NO_SOURCES);
    expect(result.applicability).toBe('needs_confirmation');
    expect(result.reasons[0]?.ruleId).toBe('T04-R1');
  });

  it('applies 规则明确求值为 FALSE → 判定不适用', () => {
    const template = makeTemplate({
      template_id: 'T07',
      applicability_rules: [
        { id: 'T07-R1', when: NULL_VALUE, verdict: 'applies', reason_key: 'reason.applies.x' },
      ],
    });
    const result = evaluateApplicability(template, scopeOf(NULL_FIELDS), NO_SOURCES);
    expect(result.applicability).toBe('not_applies');
    expect(result.reasons[0]?.verdict).toBe('not_applies');
  });

  it('provenance=inferred 的字段不参与判定 → 待确认', () => {
    const template = makeTemplate({
      template_id: 'T08',
      applicability_rules: [
        {
          id: 'T08-R1',
          when: { op: 'eq', field: 'profile.target_city_id', value: 'CITY_BJ' },
          verdict: 'applies',
          reason_key: 'reason.applies.city',
          missing_fields: ['target_city_id'],
        },
      ],
    });
    const inferredScope = createPredicateScope(
      makeProfile({ fields: { 'profile.target_city_id': field('CITY_BJ', 'inferred') } }),
      TODAY,
    );
    const result = evaluateApplicability(template, inferredScope, NO_SOURCES);
    expect(result.applicability).toBe('needs_confirmation');
    expect(result.missingFields).toContain('target_city_id');
  });

  it('missing_fields 去重合并（声明 + 派生）', () => {
    const template = makeTemplate({
      template_id: 'T09',
      applicability_rules: [
        {
          id: 'T09-R1',
          when: { op: 'in', field: 'profile.visa_status', value: ['approved'] },
          verdict: 'needs_confirmation',
          reason_key: 'reason.needs_confirmation.visa',
          missing_fields: ['visa_status', 'visa_type'],
        },
      ],
    });
    const scope = createPredicateScope(
      makeProfile({ fields: { 'profile.visa_status': field(null, 'unknown') } }),
      TODAY,
    );
    const result = evaluateApplicability(template, scope, NO_SOURCES);
    expect(result.missingFields).toEqual(['visa_status', 'visa_type']);
  });
});

describe('applicability — 高风险来源门禁', () => {
  const highRisk = (overrides: Partial<TemplateV1> = {}): TemplateV1 =>
    makeTemplate({
      template_id: 'T03',
      risk_level: 'high',
      requires_verified_source: true,
      source_ids: ['SRC_MFA_VISA'],
      ...overrides,
    });

  it('无已核验来源 → 强制降级为待确认（任务仍生成，不静默消失）', () => {
    const result = evaluateApplicability(highRisk(), scopeOf(), NO_SOURCES);
    expect(result.applicability).toBe('needs_confirmation');
    expect(result.reasons[0]).toMatchObject({
      ruleId: 'SYSTEM-HIGH-RISK-SOURCE',
      reasonKey: 'reason.high_risk_no_verified_source',
    });
  });

  it('有已核验来源 → 不影响判定，走默认适用', () => {
    const result = evaluateApplicability(highRisk(), scopeOf(), VERIFIED);
    expect(result.applicability).toBe('applies');
    expect(result.reasons).toEqual([DEFAULT_APPLICABLE_REASON]);
  });

  it('not_applies 规则仍然压制高风险门禁', () => {
    const template = highRisk({
      applicability_rules: [
        { id: 'T03-R1', when: PRESENT, verdict: 'not_applies', reason_key: 'reason.not_applies.x' },
      ],
    });
    const result = evaluateApplicability(template, scopeOf(), NO_SOURCES);
    expect(result.applicability).toBe('not_applies');
  });

  it('requires_verified_source=false 时不做来源门禁', () => {
    const template = makeTemplate({
      template_id: 'T10',
      risk_level: 'high',
      source_ids: ['SRC_X'],
      requires_verified_source: false,
    });
    expect(evaluateApplicability(template, scopeOf(), NO_SOURCES).applicability).toBe('applies');
  });
});

import { describe, expect, it } from 'vitest';

import {
  TemplateValidationError,
  applicabilityRuleSchema,
  comparisonSchema,
  dueRuleSchema,
  localizedTextSchema,
  parseTemplate,
  predicateSchema,
  reminderRuleSchema,
  safeParseTemplate,
  templateSchema,
} from '../src/dsl';
import { makeTemplate } from './helpers';

function validTemplate() {
  return makeTemplate({
    template_id: 'T03',
    risk_level: 'high',
    requires_verified_source: true,
    source_ids: ['SRC_MFA_VISA'],
    prerequisite_ids: ['T01'],
    applicability_rules: [
      {
        id: 'T03-R1',
        when: { any: [{ op: 'exists', field: 'profile.visa_status' }, { not: { op: 'truthy', field: 'profile.visa_type' } }] },
        verdict: 'needs_confirmation',
        reason_key: 'reason.needs_confirmation.visa',
        missing_fields: ['visa_status'],
      },
    ],
    due_rule: { kind: 'official_window', source_id: 'SRC_MFA_VISA', days_before_anchor: 30, tolerance_days: 2 },
  });
}

/** 把模板转成可随意破坏的普通对象。 */
function asMutable(value: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

describe('dsl — 合法模板', () => {
  it('11 个模板级别的合法输入都能解析，并补齐默认值', () => {
    const parsed = parseTemplate(validTemplate());
    expect(parsed.status).toBe('active');
    expect(parsed.requires_verified_source).toBe(true);
    expect(parsed.materials).toEqual([]);
  });

  it('requires_verified_source 默认 false', () => {
    const input = asMutable(makeTemplate({ template_id: 'T09' }));
    delete input.requires_verified_source;
    expect(parseTemplate(input).requires_verified_source).toBe(false);
  });

  it('materials.required 默认为 true', () => {
    const input = asMutable(
      makeTemplate({
        template_id: 'T09',
        materials: [{ en: 'Passport', zh: '护照', required: true }],
      }),
    );
    const materials = input.materials as Array<Record<string, unknown>>;
    delete materials[0]!.required;
    expect(parseTemplate(input).materials[0]?.required).toBe(true);
  });

  it('5 种 due_rule 都能解析', () => {
    expect(dueRuleSchema.parse({ kind: 'unknown' })).toEqual({ kind: 'unknown' });
    expect(
      dueRuleSchema.parse({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -28 }),
    ).toMatchObject({ kind: 'anchor_offset' });
    expect(dueRuleSchema.parse({ kind: 'fixed_offset', offset_days: 7 })).toMatchObject({
      kind: 'fixed_offset',
    });
    expect(
      dueRuleSchema.parse({ kind: 'after_prerequisite', prerequisite_id: 'T03', offset_days: 2 }),
    ).toMatchObject({ kind: 'after_prerequisite' });
    expect(
      dueRuleSchema.parse({ kind: 'official_window', source_id: 'SRC_MFA_VISA', days_before_anchor: 30 }),
    ).toMatchObject({ kind: 'official_window' });
  });

  it('嵌套谓词（all/any/not）可递归解析', () => {
    const parsed = predicateSchema.parse({
      all: [
        { op: 'exists', field: 'profile.target_school_id' },
        { any: [{ op: 'eq', field: 'profile.visa_status', value: 'approved' }, { not: { op: 'truthy', field: 'profile.x' } }] },
        { op: 'in', field: 'profile.study_level', value: ['master', 'phd'] },
      ],
    });
    expect('all' in parsed).toBe(true);
  });

  it('提醒规则：on_due 必须是 0 天', () => {
    expect(
      reminderRuleSchema.parse({ kind: 'on_due', days: 0, channel: 'in_app', mergeable: false }),
    ).toMatchObject({ kind: 'on_due' });
    expect(
      reminderRuleSchema.safeParse({ kind: 'on_due', days: 2, channel: 'in_app', mergeable: false }).success,
    ).toBe(false);
    expect(
      reminderRuleSchema.parse({ kind: 'before_due', days: 7, channel: 'push', mergeable: true }),
    ).toMatchObject({ days: 7 });
  });

  it('双语字段校验', () => {
    expect(localizedTextSchema.parse({ en: 'Hi', zh: '你好' })).toEqual({ en: 'Hi', zh: '你好' });
    expect(localizedTextSchema.safeParse({ en: 'Hi' }).success).toBe(false);
    expect(localizedTextSchema.safeParse({ en: 'Hi', zh: '' }).success).toBe(false);
  });
});

describe('dsl — 拒绝半坏模板', () => {
  const cases: Array<{ name: string; mutate: (input: Record<string, unknown>) => void }> = [
    { name: 'template_id 不合规', mutate: (input) => { input.template_id = 'X01'; } },
    { name: 'version < 1', mutate: (input) => { input.version = 0; } },
    { name: '缺少 title', mutate: (input) => { delete input.title; } },
    { name: 'priority_base 越界', mutate: (input) => { input.priority_base = 5; } },
    { name: 'risk_level 非法', mutate: (input) => { input.risk_level = 'critical'; } },
    { name: 'due_rule kind 非法', mutate: (input) => { input.due_rule = { kind: 'someday' }; } },
    { name: 'steps 为空', mutate: (input) => { input.steps = []; } },
    { name: 'completion_criteria 为空', mutate: (input) => { input.completion_criteria = []; } },
    {
      name: 'prerequisite_ids 重复',
      mutate: (input) => { input.prerequisite_ids = ['T01', 'T01']; },
    },
    {
      name: '高风险模板没有 source_ids',
      mutate: (input) => { input.risk_level = 'high'; input.source_ids = []; },
    },
    {
      name: 'requires_verified_source 但没有 source_ids',
      mutate: (input) => { input.requires_verified_source = true; input.source_ids = []; },
    },
    {
      name: '依赖自己',
      mutate: (input) => { input.prerequisite_ids = [input.template_id as string]; },
    },
    {
      name: '规则 id 重复',
      mutate: (input) => {
        input.applicability_rules = [
          { id: 'T03-R1', when: { op: 'exists', field: 'profile.a' }, verdict: 'applies', reason_key: 'reason.a' },
          { id: 'T03-R1', when: { op: 'exists', field: 'profile.b' }, verdict: 'applies', reason_key: 'reason.b' },
        ];
      },
    },
    {
      name: '规则 id 不以模板号开头',
      mutate: (input) => {
        input.applicability_rules = [
          { id: 'T04-R1', when: { op: 'exists', field: 'profile.a' }, verdict: 'applies', reason_key: 'reason.a' },
        ];
      },
    },
    {
      name: 'reason_key 不是 i18n key',
      mutate: (input) => {
        input.applicability_rules = [
          { id: 'T03-R1', when: { op: 'exists', field: 'profile.a' }, verdict: 'applies', reason_key: '文案随便写' },
        ];
      },
    },
    {
      name: '字段引用未加命名空间',
      mutate: (input) => {
        input.trigger_conditions = { op: 'exists', field: 'target_school_id' };
      },
    },
    { name: '出现未知字段（防止拼写错误）', mutate: (input) => { input.titel = { en: 'x', zh: 'x' }; } },
  ];

  it.each(cases)('$name', ({ mutate }) => {
    const input = asMutable(validTemplate());
    mutate(input);
    expect(() => parseTemplate(input)).toThrow(TemplateValidationError);
    expect(safeParseTemplate(input).success).toBe(false);
  });

  it('校验错误里带模板号与字段路径，便于定位内容问题', () => {
    const input = asMutable(validTemplate());
    input.steps = [];
    try {
      parseTemplate(input);
    } catch (error) {
      const validationError = error as TemplateValidationError;
      expect(validationError.name).toBe('TemplateValidationError');
      expect(validationError.message).toContain('T03');
      expect(validationError.issues.length).toBeGreaterThan(0);
    }
  });

  it('非对象输入不崩溃（label 退化为 unknown）', () => {
    expect(() => parseTemplate(null)).toThrow(TemplateValidationError);
    expect(() => parseTemplate('T03')).toThrow(/unknown/);
  });
});

describe('dsl — 子 schema 可独立校验', () => {
  it('comparisonSchema 校验算子与字段名', () => {
    expect(comparisonSchema.parse({ op: 'lte', field: 'derived.days_to_arrival', value: 7 })).toMatchObject({
      op: 'lte',
    });
    expect(comparisonSchema.safeParse({ op: 'like', field: 'profile.a', value: 'x' }).success).toBe(false);
    expect(comparisonSchema.safeParse({ op: 'eq', field: 'Profile.A', value: 'x' }).success).toBe(false);
  });

  it('applicabilityRuleSchema 校验 verdict 与原因 key', () => {
    expect(
      applicabilityRuleSchema.parse({
        id: 'T05-R1',
        when: { op: 'exists', field: 'profile.visa_type' },
        verdict: 'not_applies',
        reason_key: 'reason.not_applies.x',
      }),
    ).toMatchObject({ verdict: 'not_applies' });
    expect(
      applicabilityRuleSchema.safeParse({
        id: 'T05-R1',
        when: { op: 'exists', field: 'profile.visa_type' },
        verdict: 'maybe',
        reason_key: 'reason.x',
      }).success,
    ).toBe(false);
  });

  it('templateSchema 可以直接被消费方复用', () => {
    expect(templateSchema.safeParse(validTemplate()).success).toBe(true);
  });
});

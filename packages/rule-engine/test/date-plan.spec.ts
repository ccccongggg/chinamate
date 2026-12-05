import { describe, expect, it } from 'vitest';

import { assignDueDates } from '../src/date-plan';
import type { Decision, DueRule, SourceAvailabilityIndex, TemplateV1 } from '../src/types';
import { ARRIVAL, TODAY, makeDecision, makeTemplate } from './helpers';

const NO_SOURCES: SourceAvailabilityIndex = { verifiedSourceIds: [] };
const MFA_VERIFIED: SourceAvailabilityIndex = { verifiedSourceIds: ['SRC_MFA_VISA'] };

function decide(taskId: string, overrides: Partial<Decision> = {}): Decision {
  return makeDecision({ taskId, inPlan: true, ...overrides });
}

function run(options: {
  templates: TemplateV1[];
  decisions: Decision[];
  anchor?: string | null;
  pinnedDue?: Record<string, string>;
  sourceIndex?: SourceAvailabilityIndex;
}) {
  return assignDueDates({
    ordered: options.decisions,
    templateById: new Map(options.templates.map((template) => [template.template_id, template])),
    anchor: options.anchor === undefined ? ARRIVAL : options.anchor,
    today: TODAY,
    pinnedDue: options.pinnedDue ?? {},
    sourceIndex: options.sourceIndex ?? NO_SOURCES,
  });
}

function single(dueRule: DueRule, overrides: Partial<TemplateV1> = {}): TemplateV1 {
  return makeTemplate({ template_id: 'T07', due_rule: dueRule, ...overrides });
}

function codes(warnings: Array<{ code: string }>): string[] {
  return warnings.map((warning) => warning.code);
}

describe('date-plan — 6 档 due_source 全覆盖', () => {
  it('official：官方时限 + 来源已核验', () => {
    const template = single({ kind: 'official_window', source_id: 'SRC_MFA_VISA', days_before_anchor: 30 });
    const result = run({
      templates: [template],
      decisions: [decide('T07')],
      sourceIndex: MFA_VERIFIED,
    });
    expect(result.decisions[0]?.dueSource).toBe('official');
    expect(result.decisions[0]?.dueAt).toBe('2027-07-21'); // ARRIVAL - 30
    expect(result.warnings).toEqual([]);
  });

  it('user_set：用户锁定日期优先，模板不覆盖', () => {
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 });
    const result = run({
      templates: [template],
      decisions: [decide('T07')],
      pinnedDue: { T07: '2027-08-01' },
    });
    expect(result.decisions[0]?.dueSource).toBe('user_set');
    expect(result.decisions[0]?.dueAt).toBe('2027-08-01');
  });

  it('template_default：抵达前 N 天（建议值）', () => {
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -25 });
    const result = run({ templates: [template], decisions: [decide('T07')] });
    expect(result.decisions[0]?.dueSource).toBe('template_default');
    expect(result.decisions[0]?.dueAt).toBe('2027-07-26'); // ARRIVAL - 25
  });

  it('anchor_derived：抵达当天 / 抵达后', () => {
    const templates = [
      makeTemplate({
        template_id: 'T07',
        due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: 0 },
      }),
      makeTemplate({
        template_id: 'T08',
        due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: 1 },
      }),
    ];
    const result = run({ templates, decisions: [decide('T07'), decide('T08', { templateOrder: 1 })] });
    expect(result.decisions[0]?.dueSource).toBe('anchor_derived');
    expect(result.decisions[0]?.dueAt).toBe(ARRIVAL);
    expect(result.decisions[1]?.dueSource).toBe('anchor_derived');
    expect(result.decisions[1]?.dueAt).toBe('2027-08-21');
  });

  it('dependency_derived：前置 due + offset', () => {
    const templates = [
      makeTemplate({
        template_id: 'T04',
        due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -20 },
      }),
      makeTemplate({
        template_id: 'T05',
        prerequisite_ids: ['T04'],
        due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T04', offset_days: 3 },
      }),
    ];
    const result = run({
      templates,
      decisions: [
        decide('T04'),
        decide('T05', { prerequisiteIds: ['T04'], templateOrder: 1 }),
      ],
    });
    expect(result.decisions[0]?.dueAt).toBe('2027-07-31');
    expect(result.decisions[1]?.dueSource).toBe('dependency_derived');
    expect(result.decisions[1]?.dueAt).toBe('2027-08-03');
  });

  it('null：due_rule=unknown 时不给日期', () => {
    const template = single({ kind: 'unknown' });
    const result = run({ templates: [template], decisions: [decide('T07')] });
    expect(result.decisions[0]?.dueAt).toBeNull();
    expect(result.decisions[0]?.dueSource).toBeNull();
  });

  it('fixed_offset：唯一与锚点无关的规则', () => {
    const template = single({ kind: 'fixed_offset', offset_days: 7 });
    const withAnchor = run({ templates: [template], decisions: [decide('T07')] });
    expect(withAnchor.decisions[0]?.dueSource).toBe('template_default');
    expect(withAnchor.decisions[0]?.dueAt).toBe('2027-07-08');

    const withoutAnchor = run({ templates: [template], decisions: [decide('T07')], anchor: null });
    expect(withoutAnchor.decisions[0]?.dueAt).toBe('2027-07-08');
    expect(withoutAnchor.warnings).toEqual([]);
  });
});

describe('date-plan — 无依据不给日期', () => {
  it('无抵达日 → due_at=null 且带 NO_ARRIVAL_DATE 告警', () => {
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 });
    const result = run({ templates: [template], decisions: [decide('T07')], anchor: null });
    expect(result.decisions[0]?.dueAt).toBeNull();
    expect(result.decisions[0]?.dueSource).toBeNull();
    expect(codes(result.warnings)).toContain('NO_ARRIVAL_DATE');
  });

  it('无抵达日时 official 规则也不产出日期', () => {
    const template = single({ kind: 'official_window', source_id: 'SRC_MFA_VISA', days_before_anchor: 30 });
    const result = run({
      templates: [template],
      decisions: [decide('T07')],
      anchor: null,
      sourceIndex: MFA_VERIFIED,
    });
    expect(result.decisions[0]?.dueAt).toBeNull();
    expect(codes(result.warnings)).toContain('NO_ARRIVAL_DATE');
  });

  it('官方来源未核验 → 不产出日期并告警', () => {
    const template = single({ kind: 'official_window', source_id: 'SRC_MFA_VISA', days_before_anchor: 30 });
    const result = run({ templates: [template], decisions: [decide('T07')] });
    expect(result.decisions[0]?.dueAt).toBeNull();
    expect(result.decisions[0]?.dueSource).toBeNull();
    expect(codes(result.warnings)).toContain('OFFICIAL_SOURCE_UNVERIFIED');
  });

  it('前置没有日期时依赖规则不产出日期', () => {
    const templates = [
      makeTemplate({ template_id: 'T04', due_rule: { kind: 'unknown' } }),
      makeTemplate({
        template_id: 'T05',
        due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T04', offset_days: 2 },
      }),
    ];
    const result = run({ templates, decisions: [decide('T04'), decide('T05', { templateOrder: 1 })] });
    expect(result.decisions[1]?.dueAt).toBeNull();
    expect(codes(result.warnings)).toContain('MISSING_PREREQUISITE_DUE');
  });
});

describe('date-plan — 不产出过去日期', () => {
  it('窗口已过时顺延到明天并带 WINDOW_ALREADY_PASSED', () => {
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -25 });
    const result = run({
      templates: [template],
      decisions: [decide('T07')],
      anchor: '2027-07-05', // ARRIVAL - 25 = 2027-06-10，已过去
    });
    expect(result.decisions[0]?.dueAt).toBe('2027-07-02');
    expect(result.decisions[0]?.dueSource).toBe('template_default');
    expect(codes(result.warnings)).toContain('WINDOW_ALREADY_PASSED');
  });

  it('当天截止不算过去日期（保持今天）', () => {
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: 0 });
    const result = run({ templates: [template], decisions: [decide('T07')], anchor: TODAY });
    expect(result.decisions[0]?.dueAt).toBe(TODAY);
    expect(codes(result.warnings)).not.toContain('WINDOW_ALREADY_PASSED');
  });

  it('依赖规则的过去日期同样顺延', () => {
    const templates = [
      makeTemplate({
        template_id: 'T04',
        due_rule: { kind: 'fixed_offset', offset_days: 0 },
      }),
      makeTemplate({
        template_id: 'T05',
        due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T04', offset_days: 0 },
      }),
    ];
    const result = run({
      templates,
      decisions: [decide('T04'), decide('T05', { templateOrder: 1 })],
      anchor: '2027-07-02',
    });
    expect(result.decisions[0]?.dueAt).toBe(TODAY);
    expect(result.decisions[1]?.dueAt).toBe(TODAY);
  });
});

describe('date-plan — 单调性夹紧', () => {
  it('后置早于前置时夹紧到前置 + 1 天', () => {
    const templates = [
      makeTemplate({
        template_id: 'T04',
        due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -5 },
      }),
      makeTemplate({
        template_id: 'T05',
        prerequisite_ids: ['T04'],
        due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 },
      }),
    ];
    const result = run({
      templates,
      decisions: [decide('T04'), decide('T05', { prerequisiteIds: ['T04'], templateOrder: 1 })],
    });
    expect(result.decisions[0]?.dueAt).toBe('2027-08-15');
    expect(result.decisions[1]?.dueAt).toBe('2027-08-16');
    expect(result.decisions[1]?.dueSource).toBe('dependency_derived');
    expect(codes(result.warnings)).toContain('CLAMPED_AFTER_PREREQUISITE');
  });

  it('official 与 user_set 不被夹紧', () => {
    const templates = [
      makeTemplate({
        template_id: 'T04',
        due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -2 },
      }),
      makeTemplate({
        template_id: 'T05',
        prerequisite_ids: ['T04'],
        due_rule: { kind: 'official_window', source_id: 'SRC_MFA_VISA', days_before_anchor: 30 },
      }),
    ];
    const result = run({
      templates,
      decisions: [decide('T04'), decide('T05', { prerequisiteIds: ['T04'], templateOrder: 1 })],
      sourceIndex: MFA_VERIFIED,
    });
    expect(result.decisions[1]?.dueSource).toBe('official');
    expect(result.decisions[1]?.dueAt).toBe('2027-07-21');
    expect(codes(result.warnings)).not.toContain('CLAMPED_AFTER_PREREQUISITE');
  });
});

describe('date-plan — 边界与防御', () => {
  it('不进入计划的任务不给日期', () => {
    const result = run({ templates: [single({ kind: 'unknown' })], decisions: [decide('T07', { inPlan: false })] });
    expect(result.decisions[0]?.dueAt).toBeNull();
  });

  it('模板缺失时不抛错、不给日期', () => {
    const result = run({ templates: [], decisions: [decide('T09')] });
    expect(result.decisions[0]?.dueAt).toBeNull();
  });

  it('pinned 值非法时忽略，回退到模板规则', () => {
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 });
    const result = run({
      templates: [template],
      decisions: [decide('T07')],
      pinnedDue: { T07: '2027-13-45' },
    });
    expect(result.decisions[0]?.dueSource).toBe('template_default');
  });

  it('非法锚点日期不产出日期也不抛错', () => {
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 });
    const result = run({ templates: [template], decisions: [decide('T07')], anchor: '2027-02-30' });
    expect(result.decisions[0]?.dueAt).toBeNull();
  });

  it('不修改入参（纯函数）', () => {
    const decision = decide('T07');
    const template = single({ kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 });
    run({ templates: [template], decisions: [decision] });
    expect(decision.dueAt).toBeNull();
  });
});

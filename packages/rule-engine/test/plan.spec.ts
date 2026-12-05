import { describe, expect, it } from 'vitest';

import { assertTransition } from '../src/state-machine';
import { ENGINE_VERSION, computeInputHash, evaluatePlan, stableStringify } from '../src/plan';
import { replan } from '../src/replan';
import type {
  Decision,
  EngineContext,
  ExistingTask,
  ProfileSnapshot,
  TemplateV1,
} from '../src/types';
import { ARRIVAL, NOW, TODAY, field, makeExisting, makeProfile, makeTemplate } from './helpers';

/* -------------------------------------------------------------------------- */
/* 与 11 个真实模板同构的合成模板集（RE-01..RE-08 用它跑端到端）                 */
/* -------------------------------------------------------------------------- */

function templateSet(): TemplateV1[] {
  return [
    makeTemplate({
      template_id: 'T01',
      category: 'admin',
      stage: 'pre_departure_far',
      risk_level: 'medium',
      priority_base: 2,
      trigger_conditions: { op: 'exists', field: 'profile.target_school_id' },
      due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -25 },
      applicability_rules: [
        {
          id: 'T01-R1',
          when: { not: { op: 'exists', field: 'profile.has_admission_offer' } },
          verdict: 'needs_confirmation',
          reason_key: 'reason.needs_confirmation.admission_offer',
          missing_fields: ['has_admission_offer'],
        },
      ],
      source_ids: ['SRC_UNIVERSITY_ISO'],
    }),
    makeTemplate({
      template_id: 'T02',
      category: 'admin',
      stage: 'pre_departure_far',
      risk_level: 'medium',
      priority_base: 2,
      trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
      due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -28 },
      applicability_rules: [
        {
          id: 'T02-R1',
          when: { not: { op: 'exists', field: 'profile.passport_valid_6m' } },
          verdict: 'needs_confirmation',
          reason_key: 'reason.needs_confirmation.passport_validity',
          missing_fields: ['passport_valid_6m'],
        },
      ],
      source_ids: ['SRC_PASSPORT_AUTHORITY'],
    }),
    makeTemplate({
      template_id: 'T03',
      category: 'admin',
      stage: 'pre_departure_far',
      risk_level: 'high',
      priority_base: 3,
      prerequisite_ids: ['T01', 'T02'],
      requires_verified_source: true,
      source_ids: ['SRC_MFA_VISA', 'SRC_EMBASSY_LOCAL'],
      due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -28 },
      applicability_rules: [
        {
          id: 'T03-R1',
          when: { not: { op: 'in', field: 'profile.visa_status', value: ['approved'] } },
          verdict: 'needs_confirmation',
          reason_key: 'reason.needs_confirmation.visa_status_unverified',
          missing_fields: ['visa_status'],
        },
      ],
    }),
    makeTemplate({
      template_id: 'T04',
      category: 'admin',
      stage: 'pre_departure_mid',
      risk_level: 'high',
      priority_base: 3,
      prerequisite_ids: ['T03'],
      requires_verified_source: true,
      source_ids: ['SRC_EMBASSY_LOCAL'],
      due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T03', offset_days: 2 },
    }),
    makeTemplate({
      template_id: 'T05',
      category: 'admin',
      stage: 'pre_departure_mid',
      risk_level: 'high',
      priority_base: 3,
      prerequisite_ids: ['T04'],
      requires_verified_source: true,
      source_ids: ['SRC_VISA_PORTAL'],
      due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T04', offset_days: 3 },
    }),
    makeTemplate({
      template_id: 'T06',
      category: 'life',
      stage: 'pre_departure_mid',
      risk_level: 'medium',
      priority_base: 2,
      prerequisite_ids: ['T01'],
      trigger_conditions: {
        any: [
          { op: 'exists', field: 'profile.target_city_id' },
          { op: 'exists', field: 'profile.target_school_id' },
        ],
      },
      due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -20 },
      applicability_rules: [
        {
          id: 'T06-R1',
          when: { op: 'eq', field: 'profile.accommodation_status', value: 'secured' },
          verdict: 'not_applies',
          reason_key: 'reason.not_applies.accommodation_secured',
        },
        {
          id: 'T06-R2',
          when: { not: { op: 'exists', field: 'profile.accommodation_status' } },
          verdict: 'needs_confirmation',
          reason_key: 'reason.needs_confirmation.accommodation_unknown',
          missing_fields: ['accommodation_status'],
        },
      ],
      source_ids: ['SRC_UNIVERSITY_HOUSING'],
    }),
    makeTemplate({
      template_id: 'T11',
      category: 'admin',
      stage: 'pre_departure_near',
      risk_level: 'medium',
      priority_base: 2,
      prerequisite_ids: ['T03', 'T04', 'T05', 'T06'],
      due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -3 },
    }),
  ];
}

function ctx(overrides: Partial<EngineContext> = {}): EngineContext {
  return { now: NOW, ...overrides };
}

function byId(decisions: readonly Decision[], taskId: string): Decision {
  const found = decisions.find((decision) => decision.taskId === taskId);
  if (found === undefined) {
    throw new Error(`decision ${taskId} not found`);
  }
  return found;
}

function profileWithout(keys: string[], overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  const base = makeProfile(overrides);
  const fields = { ...base.fields };
  for (const key of keys) {
    fields[key] = field(null, 'unknown');
  }
  return { ...base, fields };
}

/* -------------------------------------------------------------------------- */
/* RE-01 … RE-08（PRD 10.2）                                                   */
/* -------------------------------------------------------------------------- */

describe('RE-01 用户未填写学校', () => {
  it('不生成依赖学校信息的具体学校任务，且不伪造官方事实', () => {
    const result = evaluatePlan(
      { profile: profileWithout(['profile.target_school_id']), templates: templateSet() },
      ctx(),
    );

    const t01 = byId(result.decisions, 'T01');
    expect(t01.inPlan).toBe(false);
    expect(t01.applicability).toBe('not_applies');
    expect(t01.reasons[0]?.reasonKey).toBe('reason.trigger_not_met');

    // 没有任何任务被标成"官方截止日"（学校信息缺失时更不能冒充确定事实）
    expect(result.decisions.some((decision) => decision.dueSource === 'official')).toBe(false);
    // 其他任务照常生成，签证任务依然可见
    expect(byId(result.decisions, 'T03').inPlan).toBe(true);
    expect(result.warnings.some((warning) => warning.code === 'TRIGGER_NOT_MET')).toBe(true);
  });
});

describe('RE-02 用户未填写抵达日期', () => {
  it('不显示错误倒计时，仍生成任务，所有截止日为 null', () => {
    const result = evaluatePlan(
      { profile: makeProfile({ arrivalDate: null }), templates: templateSet() },
      ctx(),
    );

    expect(result.counts.total).toBe(7);
    for (const decision of result.decisions.filter((item) => item.inPlan)) {
      expect(decision.dueAt).toBeNull();
      expect(decision.dueSource).toBeNull();
    }
    expect(result.warnings.some((warning) => warning.code === 'NO_ARRIVAL_DATE')).toBe(true);
  });
});

describe('RE-03 用户已安排住宿', () => {
  it('不重复要求安排住宿（任务转不适用但仍在决策里，可核对细节）', () => {
    const result = evaluatePlan(
      {
        profile: makeProfile({ fields: { 'profile.accommodation_status': field('secured') } }),
        templates: templateSet(),
      },
      ctx(),
    );

    const t06 = byId(result.decisions, 'T06');
    expect(t06.applicability).toBe('not_applies');
    expect(t06.inPlan).toBe(false);
    expect(t06.reasons[0]?.reasonKey).toBe('reason.not_applies.accommodation_secured');
  });
});

describe('RE-04 签证状态未确认', () => {
  it('显示待确认，绝不假设已获批', () => {
    const result = evaluatePlan(
      {
        profile: profileWithout(['profile.visa_status']),
        templates: templateSet(),
      },
      ctx(),
    );

    const t03 = byId(result.decisions, 'T03');
    expect(t03.applicability).toBe('needs_confirmation');
    expect(t03.applicability).not.toBe('applies');
    expect(t03.missingFields).toContain('visa_status');
    expect(result.warnings.some((warning) => warning.code === 'HIGH_RISK_SOURCE_PENDING_REVIEW')).toBe(true);
  });

  it('高风险模板有已核验来源时不再被强制降级', () => {
    const result = evaluatePlan(
      {
        profile: makeProfile({ fields: { 'profile.visa_status': field('approved') } }),
        templates: templateSet(),
      },
      ctx({ sourceIndex: { verifiedSourceIds: ['SRC_MFA_VISA', 'SRC_EMBASSY_LOCAL', 'SRC_VISA_PORTAL'] } }),
    );
    expect(byId(result.decisions, 'T03').applicability).toBe('applies');
  });
});

describe('RE-05 用户修改抵达日期', () => {
  it('重算相关任务时间', () => {
    const templates = templateSet();
    const early = evaluatePlan({ profile: makeProfile({ arrivalDate: ARRIVAL }), templates }, ctx());
    const late = evaluatePlan(
      { profile: makeProfile({ arrivalDate: '2027-09-10' }), templates },
      ctx(),
    );
    // T03 原始值 = 抵达日 - 28，但必须不早于前置 T01(-25) → 被夹紧到 T01 + 1
    expect(byId(early.decisions, 'T03').dueAt).toBe('2027-07-27');
    expect(byId(early.decisions, 'T03').dueSource).toBe('dependency_derived');
    expect(byId(late.decisions, 'T03').dueAt).toBe('2027-08-17');
    expect(early.inputHash).not.toBe(late.inputHash);
  });

  it('保留已完成状态（replan 不产生任何 T01 补丁）', () => {
    const existing: ExistingTask[] = [
      makeExisting({ userTaskId: 'ut_01', taskId: 'T01', status: 'completed', dueAt: '2027-07-26' }),
    ];
    const next = evaluatePlan(
      { profile: makeProfile({ arrivalDate: '2027-09-10' }), templates: templateSet(), existingTasks: existing },
      ctx(),
    );
    const patches = replan(existing, next.decisions, 'arrival_date_changed');
    expect(patches.some((patch) => patch.taskId === 'T01')).toBe(false);
  });
});

describe('RE-06 任务标记不适用', () => {
  it('重新评估后续依赖，不机械取消所有关联任务', () => {
    const existing: ExistingTask[] = [
      makeExisting({ userTaskId: 'ut_06', taskId: 'T06', status: 'not_applicable', applicability: 'not_applies' }),
      makeExisting({
        userTaskId: 'ut_11',
        taskId: 'T11',
        status: 'to_do',
        blockedBy: ['T03', 'T04', 'T05', 'T06'],
      }),
    ];
    const next = evaluatePlan(
      {
        profile: makeProfile({ fields: { 'profile.accommodation_status': field('secured') } }),
        templates: templateSet(),
        existingTasks: existing,
      },
      ctx(),
    );

    expect(byId(next.decisions, 'T11').inPlan).toBe(true);
    expect(byId(next.decisions, 'T11').blockedBy).not.toContain('T06');

    const patches = replan(existing, next.decisions, 'prerequisite_not_applicable');
    expect(patches.some((patch) => patch.set.status === 'not_applicable')).toBe(false);
    const t11Patch = patches.find((patch) => patch.taskId === 'T11');
    expect(t11Patch?.set.blockedBy).not.toContain('T06');
  });
});

describe('RE-07 用户临近出发', () => {
  it('提升时间敏感且适用任务的展示优先级', () => {
    const templates = templateSet();
    const far = evaluatePlan({ profile: makeProfile({ arrivalDate: '2027-09-20' }), templates }, ctx());
    const near = evaluatePlan({ profile: makeProfile({ arrivalDate: '2027-07-05' }), templates }, ctx());

    expect(byId(near.decisions, 'T05').priorityScore).toBeGreaterThan(
      byId(far.decisions, 'T05').priorityScore,
    );
    // 排序始终是分数降序
    const scores = near.decisions.map((decision) => decision.priorityScore);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });
});

describe('RE-08 前置任务未完成', () => {
  it('依赖任务不被错误标记为可完成', () => {
    const existing: ExistingTask[] = [
      makeExisting({ userTaskId: 'ut_04', taskId: 'T04', status: 'to_do' }),
    ];
    const result = evaluatePlan(
      { profile: makeProfile(), templates: templateSet(), existingTasks: existing },
      ctx(),
    );

    const t05 = byId(result.decisions, 'T05');
    expect(t05.blockedBy).toEqual(['T04']);

    const transition = assertTransition({
      from: 'to_do',
      action: 'complete',
      confirmed: true,
      blockedBy: t05.blockedBy,
    });
    expect(transition).toMatchObject({ ok: false, reason: 'PRECONDITION_BLOCKED', canOverride: true });
  });
});

/* -------------------------------------------------------------------------- */
/* 纯函数性质                                                                  */
/* -------------------------------------------------------------------------- */

describe('evaluatePlan — 纯函数与可复现性', () => {
  it('同一输入两次运行结果完全一致', () => {
    const input = { profile: makeProfile(), templates: templateSet() };
    const first = evaluatePlan(input, ctx());
    const second = evaluatePlan(input, ctx());
    expect(first).toEqual(second);
  });

  it('不修改入参', () => {
    const input = { profile: makeProfile(), templates: templateSet() };
    const snapshot = JSON.stringify(input);
    evaluatePlan(input, ctx());
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it('引擎版本与计数自洽', () => {
    const result = evaluatePlan({ profile: makeProfile(), templates: templateSet() }, ctx());
    expect(result.engineVersion).toBe(ENGINE_VERSION);
    expect(result.counts.total).toBe(result.decisions.length);
    expect(
      result.counts.applies + result.counts.needsConfirmation + result.counts.notApplies,
    ).toBe(result.counts.total);
    expect(result.counts.inPlan).toBe(
      result.decisions.filter((decision) => decision.inPlan).length,
    );
  });

  it('接受的 now 可以是 Date 或 ISO 字符串', () => {
    const input = { profile: makeProfile(), templates: templateSet() };
    const fromString = evaluatePlan(input, ctx());
    const fromDate = evaluatePlan(input, ctx({ now: new Date('2027-07-01T00:00:00.000Z') }));
    expect(fromDate.inputHash).toBe(fromString.inputHash);
  });
});

describe('computeInputHash — 稳定且敏感', () => {
  const base = { profile: makeProfile(), templates: templateSet() };

  it('相同输入 hash 相同', () => {
    expect(computeInputHash(base, TODAY, 30)).toBe(computeInputHash(base, TODAY, 30));
  });

  it('任一字段变化都会改变 hash', () => {
    const changedProfile = { ...makeProfile(), arrivalDate: '2027-09-10' };
    expect(computeInputHash({ ...base, profile: changedProfile }, TODAY, 30)).not.toBe(
      computeInputHash(base, TODAY, 30),
    );

    const changedTemplates = templateSet();
    (changedTemplates[0] as TemplateV1).version = 2;
    expect(computeInputHash({ ...base, templates: changedTemplates }, TODAY, 30)).not.toBe(
      computeInputHash(base, TODAY, 30),
    );
  });

  it('today / windowDays 参与 hash', () => {
    expect(computeInputHash(base, '2027-07-02', 30)).not.toBe(computeInputHash(base, TODAY, 30));
    expect(computeInputHash(base, TODAY, 60)).not.toBe(computeInputHash(base, TODAY, 30));
  });

  it('对象键顺序不影响 hash', () => {
    expect(stableStringify({ a: 1, b: 2 })).toBe(stableStringify({ b: 2, a: 1 }));
  });

  it('stableStringify 覆盖各类标量与嵌套', () => {
    expect(stableStringify(null)).toBe('null');
    expect(stableStringify(1.5)).toBe('1.5');
    expect(stableStringify(Number.POSITIVE_INFINITY)).toBe('null');
    expect(stableStringify('x')).toBe('"x"');
    expect(stableStringify(true)).toBe('true');
    expect(stableStringify([1, { a: 2 }])).toBe('[1,{"a":2}]');
    expect(stableStringify(undefined)).toBe('null');
  });
});

/**
 * 测试夹具构造器。
 *
 * 所有测试都通过这里构造输入，保证"同一档案必然得到同一输出"这条性质可验证。
 */
import type {
  ApplicabilityReason,
  Decision,
  ExistingTask,
  FieldValue,
  PlanInput,
  ProfileSnapshot,
  TaskStateSnapshot,
  TemplateV1,
} from '../src/types';

/** 固定"现在"，测试里不使用 fake timer。 */
export const NOW = '2027-07-01T00:00:00.000Z';
/** 对应 `NOW` 的今天。 */
export const TODAY = '2027-07-01';
/** 标准的抵达日（距今天 50 天）。 */
export const ARRIVAL = '2027-08-20';

export const CTX = { now: NOW };

/** 构造一个字段值。 */
export function field(value: unknown, provenance: FieldValue['provenance'] = 'user_confirmed'): FieldValue {
  return { value, provenance };
}

/** 一个"信息齐全"的档案。 */
export function makeProfile(
  options: {
    arrivalDate?: string | null;
    fields?: Record<string, FieldValue>;
    taskStates?: Record<string, TaskStateSnapshot>;
  } = {},
): ProfileSnapshot {
  const defaults: Record<string, FieldValue> = {
    'profile.plan_to_study_in_china': field(true),
    'profile.target_school_id': field('SCH_001'),
    'profile.target_city_id': field('CITY_BJ'),
    'profile.nationality': field('NG'),
    'profile.current_country': field('NG'),
    'profile.study_level': field('master'),
    'profile.visa_type': field('X1'),
    'profile.visa_status': field('not_started'),
    'profile.accommodation_status': field('undecided'),
    'profile.passport_valid_6m': field(true),
    'profile.has_admission_offer': field(true),
  };
  const profile: ProfileSnapshot = {
    userId: 'u_test',
    arrivalDate: options.arrivalDate === undefined ? ARRIVAL : options.arrivalDate,
    fields: { ...defaults, ...(options.fields ?? {}) },
  };
  if (options.taskStates !== undefined) {
    profile.taskStates = options.taskStates;
  }
  return profile;
}

/** 最小可用的合法模板，用覆盖项改写具体字段。 */
export function makeTemplate(overrides: Partial<TemplateV1> & { template_id: string }): TemplateV1 {
  const base: TemplateV1 = {
    template_id: overrides.template_id,
    version: 1,
    status: 'active',
    title: { en: `Title ${overrides.template_id}`, zh: `标题 ${overrides.template_id}` },
    description: { en: 'Description', zh: '说明' },
    category: 'admin',
    stage: 'pre_departure_far',
    risk_level: 'low',
    priority_base: 2,
    trigger_conditions: { op: 'exists', field: 'profile.plan_to_study_in_china' },
    applicability_rules: [],
    due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 },
    prerequisite_ids: [],
    steps: [
      { en: 'Do the first thing', zh: '做第一件事' },
      { en: 'Do the second thing', zh: '做第二件事' },
    ],
    materials: [],
    source_ids: [],
    completion_criteria: [{ en: 'Done', zh: '完成' }],
    reminder_rules: [],
  };
  return { ...base, ...overrides };
}

/** 构造一个决策（默认进入计划、适用）。 */
export function makeDecision(overrides: Partial<Decision> & { taskId: string }): Decision {
  const base: Decision = {
    taskId: overrides.taskId,
    templateVersion: 1,
    title: { en: `Title ${overrides.taskId}`, zh: `标题 ${overrides.taskId}` },
    category: 'admin',
    stage: 'pre_departure_far',
    riskLevel: 'low',
    priorityBase: 2,
    applicability: 'applies',
    reasons: [{ ruleId: 'DEFAULT', verdict: 'applies', reasonKey: 'reason.default_applicable', missingFields: [] }],
    missingFields: [],
    dueAt: null,
    dueSource: null,
    priorityScore: 0,
    blockedBy: [],
    prerequisiteIds: [],
    inPlan: true,
    templateOrder: 0,
  };
  return { ...base, ...overrides };
}

/** 构造一个已存在的用户任务。 */
export function makeExisting(overrides: Partial<ExistingTask> & { userTaskId: string; taskId: string }): ExistingTask {
  const base: ExistingTask = {
    userTaskId: overrides.userTaskId,
    taskId: overrides.taskId,
    status: 'to_do',
    applicability: 'applies',
    dueAt: null,
    dueSource: null,
    blockedBy: [],
    priorityScore: 0,
    userPinnedDue: false,
  };
  return { ...base, ...overrides };
}

/** 一个导致 `needs_confirmation` 的原因。 */
export const NEEDS_CONFIRMATION_REASON: ApplicabilityReason = {
  ruleId: 'T01-R1',
  verdict: 'needs_confirmation',
  reasonKey: 'reason.needs_confirmation.test',
  missingFields: ['study_level'],
};

/** 组装 `PlanInput`。 */
export function makePlanInput(
  templates: TemplateV1[],
  profile: ProfileSnapshot = makeProfile(),
  existingTasks: ExistingTask[] = [],
): PlanInput {
  return { profile, templates, existingTasks };
}

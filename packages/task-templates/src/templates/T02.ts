import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T02 检查护照有效性。
 *
 * 触发条件（PRD §7）：计划赴华。
 * 日期依据：抵达前 28 天 —— 护照有效期有问题要最早暴露（建议值）。
 */
export const T02: TemplateV1 = {
  template_id: 'T02',
  version: 1,
  title: {
    en: 'Check that your passport is valid long enough',
    zh: '检查护照有效期',
  },
  description: {
    en: 'Most Chinese visa categories require a passport valid for at least six months beyond your intended stay. Check yours now so a renewal does not block the visa.',
    zh: '多数中国签证类别要求护照有效期覆盖预计停留期后再加至少 6 个月。现在检查，避免换发护照卡住签证。',
  },
  category: 'admin',
  stage: 'pre_departure_far',
  risk_level: 'medium',
  priority_base: 2,
  estimated_minutes: 30,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T02-R1',
      when: { op: 'eq', field: 'profile.plan_to_study_in_china', value: false },
      verdict: 'not_applies',
      reason_key: 'reason.not_applies.not_planning_to_study_in_china',
    },
    {
      id: 'T02-R2',
      when: { not: { op: 'exists', field: 'profile.passport_valid_6m' } },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.passport_validity_unknown',
      missing_fields: ['passport_valid_6m'],
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -28 },
  prerequisite_ids: [],
  steps: [
    {
      en: 'Check the expiry date on your passport and count the remaining validity in months.',
      zh: '查看护照上的有效期，并计算剩余有效月数。',
    },
    {
      en: 'Confirm on the official visa channel that your remaining validity meets the requirement for your visa category.',
      zh: '在官方签证渠道确认你的剩余有效期满足所申请签证类别的要求。',
    },
    {
      en: 'If it is too short, start a passport renewal immediately and note the new passport number later.',
      zh: '若有效期不足，立即启动护照换发，之后补录新护照号码。',
    },
  ],
  materials: [
    { en: 'Passport information page', zh: '护照资料页', required: true },
    { en: 'Renewal appointment receipt (if renewing)', zh: '换发预约凭证（如需换发）', required: false },
  ],
  source_ids: ['SRC_PASSPORT_AUTHORITY'],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'passport_validity_checked',
      en: 'You know the remaining validity of your passport in months.',
      zh: '你已确认护照剩余有效期（按月）。',
    },
    {
      key: 'requirement_met_or_action_started',
      en: 'Either the requirement is met, or a renewal has been started.',
      zh: '要么满足要求，要么已经开始换发。',
    },
  ],
  reminder_rules: [
    { id: 'R-T02-B7', kind: 'before_due', days: 7, channel: 'in_app', mergeable: true },
    { id: 'R-T02-D0', kind: 'on_due', days: 0, channel: 'push', mergeable: false },
  ],
  last_reviewed_at: null,
};

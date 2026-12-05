import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T06 确认住宿安排（依赖 T01）。
 *
 * 触发条件（PRD §7）：目标城市或学校明确。
 * 已安排住宿时判定为"不适用"，不再重复要求；任务详情仍可查阅以核对细节。
 */
export const T06: TemplateV1 = {
  template_id: 'T06',
  version: 1,
  title: {
    en: 'Confirm your accommodation',
    zh: '确认住宿安排',
  },
  description: {
    en: 'Either secure on-campus housing through the school housing office, or confirm a private option with a written contract. Do not transfer money to a landlord you cannot verify.',
    zh: '要么通过学校住宿办公室拿到校内宿舍，要么以书面合同确认校外房源。不要向无法核实的房东转账。',
  },
  category: 'life',
  stage: 'pre_departure_mid',
  risk_level: 'medium',
  priority_base: 2,
  estimated_minutes: 120,
  trigger_conditions: {
    any: [
      { op: 'exists', field: 'profile.target_city_id' },
      { op: 'exists', field: 'profile.target_school_id' },
    ],
  },
  applicability_rules: [
    {
      id: 'T06-R1',
      when: { op: 'eq', field: 'profile.accommodation_status', value: 'secured' },
      verdict: 'not_applies',
      reason_key: 'reason.not_applies.accommodation_already_secured',
    },
    {
      id: 'T06-R2',
      when: { not: { op: 'exists', field: 'profile.accommodation_status' } },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.accommodation_unknown',
      missing_fields: ['accommodation_status'],
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -20 },
  prerequisite_ids: ['T01'],
  steps: [
    {
      en: 'Ask the school housing office whether on-campus accommodation is guaranteed for your intake and how to accept it.',
      zh: '向学校住宿办公室确认你所入学批次是否保证校内住宿，以及如何接受。',
    },
    {
      en: 'If you look off campus, verify the landlord and the property, and keep a written contract before paying.',
      zh: '若考虑校外房源，先核实房东与房源，付款前保留书面合同。',
    },
    {
      en: 'Record the address, check-in date and a local contact in the app.',
      zh: '在应用中记录地址、入住日期和一位本地联系人。',
    },
  ],
  materials: [
    { en: 'Housing offer or contract', zh: '住宿确认或合同', required: true },
    { en: 'Address and check-in instructions', zh: '地址与入住指引', required: true },
    { en: 'Local contact (school housing office or landlord)', zh: '本地联系人（学校住宿办或房东）', required: true },
  ],
  source_ids: ['SRC_UNIVERSITY_HOUSING'],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'accommodation_confirmed',
      en: 'You have a confirmed place to stay for your first nights in China.',
      zh: '你在抵达后的最初几天已有确定的住处。',
    },
    {
      key: 'contract_kept',
      en: 'A written confirmation or contract is saved.',
      zh: '已保存书面确认或合同。',
    },
  ],
  reminder_rules: [
    { id: 'R-T06-B7', kind: 'before_due', days: 7, channel: 'in_app', mergeable: true },
    { id: 'R-T06-D0', kind: 'on_due', days: 0, channel: 'in_app', mergeable: true },
  ],
  last_reviewed_at: null,
};

import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T11 完成出发前检查清单。
 *
 * 触发条件（PRD §7）：接近出发日期且相关任务已生成。
 * 依赖 T01—T10 —— 只有前面的适用任务都处理完（完成或不适用），清单才解锁。
 */
export const T11: TemplateV1 = {
  template_id: 'T11',
  version: 1,
  title: {
    en: 'Finish your pre-departure checklist',
    zh: '完成出发前检查清单',
  },
  description: {
    en: 'A final pass over everything that must be true before you board: documents in hand luggage, addresses written down, and people who know when you arrive.',
    zh: '登机前最后过一遍：证件在随身行李中、地址已写下、有人知道你的抵达时间。',
  },
  category: 'admin',
  stage: 'pre_departure_near',
  risk_level: 'medium',
  priority_base: 2,
  estimated_minutes: 45,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T11-R1',
      when: { op: 'eq', field: 'profile.plan_to_study_in_china', value: false },
      verdict: 'not_applies',
      reason_key: 'reason.not_applies.not_planning_to_study_in_china',
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -3 },
  prerequisite_ids: ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10'],
  steps: [
    {
      en: 'Put passport, visa, admission letter and insurance documents in your hand luggage, not checked baggage.',
      zh: '把护照、签证、录取通知书和保险文件放进随身行李，不要托运。',
    },
    {
      en: 'Write down your accommodation address and the school / housing contact in Chinese, offline.',
      zh: '把住宿地址与学校／住宿联系人用中文写下来，确保离线可查。',
    },
    {
      en: 'Tell your school and one family member your flight number and arrival time.',
      zh: '把航班号与抵达时间告知学校和一位家人。',
    },
    {
      en: 'Re-check that every applicable task above is completed or explicitly marked not applicable.',
      zh: '再确认以上所有适用任务都已完成为已明确标记为不适用。',
    },
  ],
  materials: [
    { en: 'Passport with valid visa', zh: '贴有有效签证的护照', required: true },
    { en: 'Printed admission letter', zh: '打印版录取通知书', required: true },
    { en: 'Accommodation address and contact (in Chinese)', zh: '住宿地址与联系人（中文）', required: true },
    { en: 'Travel insurance certificate', zh: '旅行保险凭证', required: false },
  ],
  source_ids: [],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'documents_in_hand_luggage',
      en: 'All critical documents are in your hand luggage.',
      zh: '所有关键证件都在随身行李中。',
    },
    {
      key: 'contacts_informed',
      en: 'Your school and family know your arrival details.',
      zh: '学校与家人已知道你的抵达信息。',
    },
  ],
  reminder_rules: [
    { id: 'R-T11-B3', kind: 'before_due', days: 3, channel: 'push', mergeable: false },
    { id: 'R-T11-B1', kind: 'before_due', days: 1, channel: 'push', mergeable: false },
    { id: 'R-T11-D0', kind: 'on_due', days: 0, channel: 'in_app', mergeable: false },
  ],
  last_reviewed_at: null,
};

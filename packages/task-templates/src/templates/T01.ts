import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T01 确认录取与入学要求。
 *
 * 触发条件（PRD §7）：已有目标学校或录取信息。
 * 日期依据：抵达前 25 天 —— 一切的前置，越早越好（建议值，不是官方时限）。
 */
export const T01: TemplateV1 = {
  template_id: 'T01',
  version: 1,
  title: {
    en: 'Confirm your admission and enrollment requirements',
    zh: '确认录取与入学要求',
  },
  description: {
    en: 'Confirm with the international student office that your admission is final, and write down the registration date, venue, required documents and a contact person.',
    zh: '向学校国际学生办公室确认录取已生效，并记录报到时间、地点、所需材料和联系人。',
  },
  category: 'admin',
  stage: 'pre_departure_far',
  risk_level: 'medium',
  priority_base: 2,
  estimated_minutes: 60,
  trigger_conditions: { op: 'exists', field: 'profile.target_school_id' },
  applicability_rules: [
    {
      id: 'T01-R1',
      when: { not: { op: 'exists', field: 'profile.has_admission_offer' } },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.admission_offer_unconfirmed',
      missing_fields: ['has_admission_offer'],
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -25 },
  prerequisite_ids: [],
  steps: [
    {
      en: 'Open the official admission letter or the university portal and check the programme, intake and student status.',
      zh: '打开正式录取通知或学校系统，核对专业、入学批次和学籍状态。',
    },
    {
      en: 'Write down the registration date, venue and reporting deadline from the international student office.',
      zh: '记录国际学生办公室给出的报到日期、地点和报到截止时间。',
    },
    {
      en: 'Save the contact details (email / phone) of the international student office or your programme coordinator.',
      zh: '保存国际学生办公室或项目协调人的联系方式（邮箱／电话）。',
    },
  ],
  materials: [
    { en: 'Official admission letter', zh: '正式录取通知书', required: true },
    { en: 'Passport (information page)', zh: '护照资料页', required: true },
    { en: 'Programme and intake details', zh: '专业与入学批次信息', required: true },
  ],
  source_ids: ['SRC_UNIVERSITY_ISO'],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'admission_confirmed',
      en: 'You have confirmed the admission is final with the school.',
      zh: '你已向学校确认录取已生效。',
    },
    {
      key: 'registration_logged',
      en: 'Registration date and venue are recorded in the app or your notes.',
      zh: '报到时间与地点已记录在应用或笔记中。',
    },
  ],
  reminder_rules: [
    { id: 'R-T01-B7', kind: 'before_due', days: 7, channel: 'in_app', mergeable: true },
    { id: 'R-T01-D0', kind: 'on_due', days: 0, channel: 'push', mergeable: false },
  ],
  last_reviewed_at: null,
};

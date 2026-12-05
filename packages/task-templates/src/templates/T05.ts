import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T05 办理签证并跟进进度（高风险，依赖 T04）。
 *
 * 触发条件（PRD §7）：T04 材料准备完成。
 * 完成标准是"用户确认获批或当前申请阶段完成"，不能由系统推断。
 */
export const T05: TemplateV1 = {
  template_id: 'T05',
  version: 1,
  title: {
    en: 'Submit your visa application and track progress',
    zh: '办理签证并跟进进度',
  },
  description: {
    en: 'Submit through the official channel (or attend the appointment), keep the receipt number, and check the application status through the official system only.',
    zh: '通过官方渠道递交申请（或按预约到场），保留回执编号，并只通过官方系统查询进度。',
  },
  category: 'admin',
  stage: 'pre_departure_mid',
  risk_level: 'high',
  priority_base: 3,
  estimated_minutes: 180,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T05-R1',
      when: { not: { op: 'exists', field: 'profile.visa_status' } },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.visa_status_unknown',
      missing_fields: ['visa_status'],
    },
  ],
  due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T04', offset_days: 3 },
  prerequisite_ids: ['T04'],
  steps: [
    {
      en: 'Book the appointment or submit online through the official application system.',
      zh: '通过官方申请系统预约到场或在线递交。',
    },
    {
      en: 'Keep the receipt / application number and the biometric appointment confirmation.',
      zh: '保存回执／申请编号与生物信息采集预约确认。',
    },
    {
      en: 'Check the status only through the official system, and record the last checked time.',
      zh: '只通过官方系统查询进度，并记录最近查询时间。',
    },
    {
      en: 'When approved, verify the visa number, validity window and number of entries before you book anything else.',
      zh: '获批后先核对签证编号、有效期和入境次数，再安排其他行程。',
    },
  ],
  materials: [
    { en: 'Appointment confirmation', zh: '预约确认单', required: true },
    { en: 'Application receipt number', zh: '申请回执编号', required: true },
    { en: 'Visa approval notice (after approval)', zh: '签证获批通知（获批后）', required: false },
  ],
  source_ids: ['SRC_VISA_PORTAL'],
  requires_verified_source: true,
  completion_criteria: [
    {
      key: 'application_submitted',
      en: 'You have submitted the application and kept the receipt number.',
      zh: '你已递交申请并保存回执编号。',
    },
    {
      key: 'stage_confirmed',
      en: 'You confirm the visa is approved, or that the current application stage is finished.',
      zh: '你确认签证已获批，或当前申请阶段已完成。',
    },
  ],
  reminder_rules: [
    { id: 'R-T05-B3', kind: 'before_due', days: 3, channel: 'in_app', mergeable: true },
    { id: 'R-T05-D0', kind: 'on_due', days: 0, channel: 'push', mergeable: false },
    { id: 'R-T05-A3', kind: 'after_due', days: 3, channel: 'in_app', mergeable: true },
  ],
  last_reviewed_at: null,
};

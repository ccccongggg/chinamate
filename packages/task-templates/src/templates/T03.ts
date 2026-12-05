import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T03 核实签证与入境要求（高风险）。
 *
 * 触发条件（PRD §7）：具备国籍、所在地、学习目的等核验信息。
 * 高风险：必须展示官方来源与核验状态；无已核验来源时强制降级为"待确认"。
 * 本模板**不写任何具体国家的政策条件**（DSL 硬约定 2），政策一律来自 knowledge_sources。
 */
export const T03: TemplateV1 = {
  template_id: 'T03',
  version: 1,
  title: {
    en: 'Verify your visa and entry requirements',
    zh: '核实签证与入境要求',
  },
  description: {
    en: 'Find the official channel that applies to your nationality, where you apply from, and your study purpose. Record the exact requirement and the official application entry point.',
    zh: '找到适用于你的国籍、申请所在地和学习目的的官方渠道，记录准确要求和官方办理入口。',
  },
  category: 'admin',
  stage: 'pre_departure_far',
  risk_level: 'high',
  priority_base: 3,
  estimated_minutes: 90,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T03-R1',
      when: {
        any: [
          { not: { op: 'exists', field: 'profile.nationality' } },
          { not: { op: 'exists', field: 'profile.current_country' } },
          { not: { op: 'exists', field: 'profile.study_level' } },
        ],
      },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.identity_incomplete',
      missing_fields: ['nationality', 'current_country', 'study_level'],
    },
    {
      id: 'T03-R2',
      when: { not: { op: 'in', field: 'profile.visa_status', value: ['approved'] } },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.visa_status_unverified',
      missing_fields: ['visa_status'],
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -28 },
  prerequisite_ids: ['T01', 'T02'],
  steps: [
    {
      en: 'Open the official visa channel of the Chinese embassy or consulate that serves where you apply from.',
      zh: '打开负责你申请所在地的中国使领馆官方签证渠道。',
    },
    {
      en: 'Select your visa category based on your study purpose and read the requirement list for your nationality.',
      zh: '根据学习目的选择签证类别，并阅读适用于你国籍的材料要求清单。',
    },
    {
      en: 'Record the official entry point (application form, appointment system) and the stated processing time.',
      zh: '记录官方办理入口（申请表、预约系统）以及官方公布的办理时长。',
    },
    {
      en: 'Note the last checked date of each source so you can tell whether it is still current.',
      zh: '记录每个来源的最近核验日期，以便判断信息是否仍然有效。',
    },
  ],
  materials: [
    { en: 'Passport information page', zh: '护照资料页', required: true },
    { en: 'Admission letter or JW202 / JW201 form', zh: '录取通知书或 JW202／JW201 表', required: true },
    { en: 'Proof of where you apply from', zh: '申请所在地证明', required: true },
  ],
  source_ids: ['SRC_MFA_VISA', 'SRC_EMBASSY_LOCAL'],
  requires_verified_source: true,
  completion_criteria: [
    {
      key: 'official_requirement_recorded',
      en: 'The applicable requirement and its official source are recorded, with the last verified date.',
      zh: '已记录适用要求及其官方来源，并附最近核验日期。',
    },
    {
      key: 'official_entry_point_known',
      en: 'You know the official application entry point you will use.',
      zh: '你已知道将使用的官方办理入口。',
    },
  ],
  reminder_rules: [
    { id: 'R-T03-B7', kind: 'before_due', days: 7, channel: 'push', mergeable: false },
    { id: 'R-T03-D0', kind: 'on_due', days: 0, channel: 'push', mergeable: false },
    { id: 'R-T03-A2', kind: 'after_due', days: 2, channel: 'in_app', mergeable: true },
  ],
  last_reviewed_at: null,
};

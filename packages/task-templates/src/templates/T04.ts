import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T04 准备签证申请材料（高风险，依赖 T03）。
 *
 * 触发条件（PRD §7）：T03 已核实适用要求。
 * 关键约束：材料清单只能来自官方渠道，不能由系统"推测"。
 */
export const T04: TemplateV1 = {
  template_id: 'T04',
  version: 1,
  title: {
    en: 'Prepare your visa application documents',
    zh: '准备签证申请材料',
  },
  description: {
    en: 'Work through the official checklist for your visa category. Mark each item as ready only when you have the actual document, not just a plan to get it.',
    zh: '按你所申请签证类别的官方清单逐项准备。只有真正拿到材料才标记为就绪，仅有计划不算。',
  },
  category: 'admin',
  stage: 'pre_departure_mid',
  risk_level: 'high',
  priority_base: 3,
  estimated_minutes: 240,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T04-R1',
      when: { not: { op: 'exists', field: 'profile.visa_type' } },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.visa_type_unknown',
      missing_fields: ['visa_type'],
    },
  ],
  due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T03', offset_days: 2 },
  prerequisite_ids: ['T03'],
  steps: [
    {
      en: 'Copy the official document checklist from the verified source into your own list.',
      zh: '把已核验来源中的官方材料清单抄成自己的清单。',
    },
    {
      en: 'Check each document against the official requirements: validity period, signature, translation, notarisation.',
      zh: '逐份核对官方要求：有效期、签字、翻译、公证等。',
    },
    {
      en: 'Prepare one extra copy of each document and keep digital scans in one folder.',
      zh: '每份材料多准备一份复印件，并把扫描件放在同一个文件夹。',
    },
  ],
  materials: [
    { en: 'Visa application form (official version)', zh: '签证申请表（官方版本）', required: true },
    { en: 'Recent passport photo meeting the official photo standard', zh: '符合官方照片标准的近期证件照', required: true },
    { en: 'Admission letter / JW202 or JW201 form', zh: '录取通知书／JW202 或 JW201 表', required: true },
    { en: 'Proof of financial support', zh: '资金证明', required: true },
    { en: 'Medical examination record (if required for your category)', zh: '体检记录（如你所属类别要求）', required: false },
  ],
  source_ids: ['SRC_EMBASSY_LOCAL', 'SRC_VISA_PORTAL'],
  requires_verified_source: true,
  completion_criteria: [
    {
      key: 'checklist_complete',
      en: 'Every item on the official checklist is physically ready.',
      zh: '官方清单上的每一项材料都已实际备齐。',
    },
    {
      key: 'copies_ready',
      en: 'Scans and one extra copy of each document are ready.',
      zh: '每份材料的扫描件与一份复印件都已备好。',
    },
  ],
  reminder_rules: [
    { id: 'R-T04-B7', kind: 'before_due', days: 7, channel: 'push', mergeable: false },
    { id: 'R-T04-B1', kind: 'before_due', days: 1, channel: 'in_app', mergeable: true },
    { id: 'R-T04-D0', kind: 'on_due', days: 0, channel: 'push', mergeable: false },
  ],
  last_reviewed_at: null,
};

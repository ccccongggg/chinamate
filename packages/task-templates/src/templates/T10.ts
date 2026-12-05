import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T10 准备支付方式。
 *
 * 触发条件（PRD §7）：计划在中国生活。
 */
export const T10: TemplateV1 = {
  template_id: 'T10',
  version: 1,
  title: {
    en: 'Prepare how you will pay for things',
    zh: '准备支付方式',
  },
  description: {
    en: 'Mobile payment is the default in most daily situations in China. Set up at least one usable payment method before you arrive, and keep a cash backup for the first days.',
    zh: '在中国日常消费大多使用移动支付。抵达前至少准备一种可用支付方式，并为最初几天准备现金备用。',
  },
  category: 'life',
  stage: 'pre_departure_near',
  risk_level: 'low',
  priority_base: 1,
  estimated_minutes: 40,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T10-R1',
      when: { op: 'eq', field: 'profile.plan_to_study_in_china', value: false },
      verdict: 'not_applies',
      reason_key: 'reason.not_applies.not_planning_to_study_in_china',
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 },
  prerequisite_ids: [],
  steps: [
    {
      en: 'Check on the official payment provider pages whether your card and nationality are supported.',
      zh: '在支付机构官方页面确认你的银行卡与国籍是否受支持。',
    },
    {
      en: 'Set up the payment app and complete identity verification before you fly.',
      zh: '起飞前完成支付应用的安装与身份验证。',
    },
    {
      en: 'Bring a small amount of cash and a backup card for the first days.',
      zh: '为最初几天准备少量现金与一张备用银行卡。',
    },
  ],
  materials: [
    { en: 'Bank card that supports international payments', zh: '支持国际支付的银行卡', required: true },
    { en: 'Payment app with completed verification', zh: '已完成验证的支付应用', required: true },
    { en: 'Small amount of cash', zh: '少量现金', required: false },
  ],
  source_ids: ['SRC_PAYMENT_PROVIDER'],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'payment_method_ready',
      en: 'At least one payment method is verified and works at home before you fly.',
      zh: '至少一种支付方式已完成验证，并在出发前确认可用。',
    },
    {
      key: 'backup_ready',
      en: 'You have a cash and card backup for the first days.',
      zh: '最初几天已有现金与银行卡备用。',
    },
  ],
  reminder_rules: [
    { id: 'R-T10-B3', kind: 'before_due', days: 3, channel: 'in_app', mergeable: true },
    { id: 'R-T10-D0', kind: 'on_due', days: 0, channel: 'in_app', mergeable: true },
  ],
  last_reviewed_at: null,
};

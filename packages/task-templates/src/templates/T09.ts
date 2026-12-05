import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T09 准备通信方式。
 *
 * 触发条件（PRD §7）：计划抵达中国。
 */
export const T09: TemplateV1 = {
  template_id: 'T09',
  version: 1,
  title: {
    en: 'Prepare how you will stay connected',
    zh: '准备通信方式',
  },
  description: {
    en: 'Decide whether you will use roaming, eSIM or a local SIM after landing, and make sure your phone supports it and you can pay for it.',
    zh: '决定落地后使用漫游、eSIM 还是本地手机卡，并确认手机支持且你能完成支付。',
  },
  category: 'life',
  stage: 'pre_departure_near',
  risk_level: 'low',
  priority_base: 1,
  estimated_minutes: 30,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T09-R1',
      when: { op: 'eq', field: 'profile.plan_to_study_in_china', value: false },
      verdict: 'not_applies',
      reason_key: 'reason.not_applies.not_planning_to_study_in_china',
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -10 },
  prerequisite_ids: [],
  steps: [
    {
      en: 'Check whether your phone supports dual SIM / eSIM and which bands local operators use.',
      zh: '确认手机是否支持双卡或 eSIM，以及本地运营商使用的频段。',
    },
    {
      en: 'Decide your first-72-hours plan (roaming, eSIM, or airport SIM counter) and note where to buy it.',
      zh: '确定落地前 72 小时的通信方案（漫游、eSIM 或机场卡柜台），并记录购买地点。',
    },
    {
      en: 'Install the apps you will need for messaging and payments before you fly.',
      zh: '起飞前先安装好通信与支付所需的常用应用。',
    },
  ],
  materials: [
    { en: 'Unlocked phone', zh: '无网络锁的手机', required: true },
    { en: 'Local SIM or eSIM plan details', zh: '本地手机卡或 eSIM 方案详情', required: false },
  ],
  source_ids: ['SRC_TELECOM_OPERATOR'],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'connectivity_decided',
      en: 'You know how you will be reachable in the first days after arrival.',
      zh: '你知道抵达后最初几天如何保持可联系。',
    },
  ],
  reminder_rules: [
    { id: 'R-T09-B3', kind: 'before_due', days: 3, channel: 'in_app', mergeable: true },
    { id: 'R-T09-D0', kind: 'on_due', days: 0, channel: 'in_app', mergeable: true },
  ],
  last_reviewed_at: null,
};

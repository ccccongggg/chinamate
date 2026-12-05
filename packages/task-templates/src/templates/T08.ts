import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T08 规划抵达后的交通（依赖 T06 / T07）。
 *
 * 触发条件（PRD §7）：抵达机场及目的地信息基本明确。
 */
export const T08: TemplateV1 = {
  template_id: 'T08',
  version: 1,
  title: {
    en: 'Plan how to get from the airport to your accommodation',
    zh: '规划抵达后的交通',
  },
  description: {
    en: 'Decide in advance how you will get from the arrival airport to your accommodation, including a fallback for late arrivals.',
    zh: '提前决定从抵达机场到住处的交通方式，并为深夜抵达准备备选方案。',
  },
  category: 'arrival',
  stage: 'arrival',
  risk_level: 'low',
  priority_base: 1,
  estimated_minutes: 45,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T08-R1',
      when: {
        any: [
          { not: { op: 'exists', field: 'profile.target_city_id' } },
          { not: { op: 'exists', field: 'profile.arrival_date' } },
        ],
      },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.arrival_route_incomplete',
      missing_fields: ['target_city_id', 'arrival_date'],
    },
  ],
  due_rule: { kind: 'after_prerequisite', prerequisite_id: 'T07', offset_days: 1 },
  prerequisite_ids: ['T06', 'T07'],
  steps: [
    {
      en: 'Look up the official airport / metro / rail options from the arrival airport to your address.',
      zh: '在官方渠道查询从抵达机场到住处的机场巴士、地铁或铁路方案。',
    },
    {
      en: 'Estimate travel time and cost, and note the last service time of the day.',
      zh: '估算耗时与费用，并记录当天末班时间。',
    },
    {
      en: 'Prepare a fallback (official taxi queue or a booked pickup) in case your flight lands late.',
      zh: '准备备选方案（官方出租车排队点或预约接机），以防航班深夜落地。',
    },
  ],
  materials: [
    { en: 'Accommodation address in Chinese', zh: '住宿地址（中文）', required: true },
    { en: 'Screenshot of the chosen route and price', zh: '所选路线与价格的截图', required: false },
  ],
  source_ids: ['SRC_AIRPORT_TRANSIT'],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'route_decided',
      en: 'You know exactly which route you will take on arrival day.',
      zh: '你已确定抵达当天要走的具体路线。',
    },
    {
      key: 'fallback_ready',
      en: 'A fallback exists for a late or delayed arrival.',
      zh: '针对深夜或延误抵达已有备选方案。',
    },
  ],
  reminder_rules: [
    { id: 'R-T08-B3', kind: 'before_due', days: 3, channel: 'in_app', mergeable: true },
    { id: 'R-T08-D0', kind: 'on_due', days: 0, channel: 'in_app', mergeable: true },
  ],
  last_reviewed_at: null,
};

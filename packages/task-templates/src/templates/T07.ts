import type { TemplateV1 } from '@cm/rule-engine';

/**
 * T07 确认航班信息。
 *
 * 触发条件（PRD §7）：预计抵达日期已知 —— 但"不知道抵达日"不该让任务消失，
 * 因此触发条件只用"计划赴华"，抵达日缺失时通过 needs_confirmation 追问。
 */
export const T07: TemplateV1 = {
  template_id: 'T07',
  version: 1,
  title: {
    en: 'Confirm your flight details',
    zh: '确认航班信息',
  },
  description: {
    en: 'Book or confirm the flight and record the arrival airport, arrival time and flight number, so later tasks (airport transfer, SIM card) can be planned.',
    zh: '订好或确认航班，并记录抵达机场、抵达时间和航班号，便于后续安排接机与通信。',
  },
  category: 'travel',
  stage: 'pre_departure_mid',
  risk_level: 'medium',
  priority_base: 2,
  estimated_minutes: 60,
  trigger_conditions: { op: 'eq', field: 'profile.plan_to_study_in_china', value: true },
  applicability_rules: [
    {
      id: 'T07-R1',
      when: { not: { op: 'exists', field: 'profile.arrival_date' } },
      verdict: 'needs_confirmation',
      reason_key: 'reason.needs_confirmation.arrival_date_unknown',
      missing_fields: ['arrival_date'],
    },
  ],
  due_rule: { kind: 'anchor_offset', anchor: 'arrival_date', offset_days: -14 },
  prerequisite_ids: [],
  steps: [
    {
      en: 'Book or confirm the ticket and check the baggage allowance and transit visa rules for your route.',
      zh: '订票或确认机票，核对行李额度与中转地的过境签证要求。',
    },
    {
      en: 'Record arrival airport, terminal, arrival time and flight number.',
      zh: '记录抵达机场、航站楼、抵达时间和航班号。',
    },
    {
      en: 'Save the airline confirmation in the same folder as your visa and admission documents.',
      zh: '把航司确认单与签证、录取材料放在同一个文件夹。',
    },
  ],
  materials: [
    { en: 'Ticket or booking confirmation', zh: '机票或订票确认单', required: true },
    { en: 'Flight number and arrival time', zh: '航班号与抵达时间', required: true },
  ],
  source_ids: ['SRC_AIRLINE_OFFICIAL'],
  requires_verified_source: false,
  completion_criteria: [
    {
      key: 'flight_confirmed',
      en: 'You have a confirmed ticket, or have explicitly recorded that the flight is not booked yet.',
      zh: '你已确认机票，或明确记录了"尚未订票"。',
    },
    {
      key: 'arrival_details_recorded',
      en: 'Arrival airport, time and flight number are recorded.',
      zh: '抵达机场、时间与航班号已记录。',
    },
  ],
  reminder_rules: [
    { id: 'R-T07-B7', kind: 'before_due', days: 7, channel: 'in_app', mergeable: true },
    { id: 'R-T07-D0', kind: 'on_due', days: 0, channel: 'in_app', mergeable: true },
  ],
  last_reviewed_at: null,
};

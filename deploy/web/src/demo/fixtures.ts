/**
 * ============================================================================
 * ⚠️ DEMO-ONLY / 临时演示假数据 —— 后端接通后整个 `src/demo/` 目录删除
 * ============================================================================
 *
 * 本文件所有内容都是"写死的死数据"，唯一目的：
 *   让队友在不启动 API 的情况下，也能看到完整前端与用户路径（首页→任务→
 *   详情→助手→通知→探索→设置→引导），并知道每个界面最终是什么效果。
 *
 * 【为什么集中在这里】
 *   - 假数据只此一份，不进真实代码路径、不做业务判断；
 *   - 真实链路在 `NEXT_PUBLIC_DEMO_MODE=0` 时完全不受影响；
 *   - 删除方式：删掉整个 `src/demo/` 目录 + `fetcher.ts` 里那几行拦截即可。
 *
 * 【铁律提醒】
 *   - 这些是假数据，形状在 `handler.ts` 里经 @cm/contracts 的 zod 校验；
 *   - 故意保留 unverified / demo-seed 状态，不伪装成已核验事实；
 *   - 业务判定字段（applicability / allowed_actions）在这里是写死的样例，
 *     真实环境永远由服务端规则引擎产出，前端不得自行计算。
 */

/** 双语文本。演示数据专用形状，渲染前由 `pick()` 收敛成单语字符串。 */
export type L = { en: string; zh: string };

/** DEMO-ONLY：把双语文本收敛为当前 URL 语言。仅在收到请求时调用（避免 SSR 期求值）。 */
export function pick(value: L, zh: boolean): string {
  return zh ? value.zh : value.en;
}

export const ARRIVAL_OFFSET_DAYS = 45;

const DAY = 24 * 60 * 60 * 1000;
/** DEMO-ONLY：相对今天的日期，保证任何时候打开倒计时都合理。 */
const at = (offsetDays: number, hour = 9): string => {
  const d = new Date(Date.now() + offsetDays * DAY);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
};
const day = (offsetDays: number): string => at(offsetDays).slice(0, 10);

/** DEMO-ONLY：官方来源链接（具体政策要求一律以官方页面为准，勿当真）。 */
export const SOURCES = {
  iso: {
    source_id: 'SRC_UNIVERSITY_ISO',
    title: { en: 'Tsinghua International Students Office', zh: '清华大学国际学生办公室' } as L,
    url: 'https://www.tsinghua.edu.cn/en/',
    publisher: { en: 'Tsinghua University', zh: '清华大学' } as L,
    last_verified_at: at(-20),
    verification_status: 'verified',
    verified_by: 'demo-seed',
  },
  passport: {
    source_id: 'SRC_PASSPORT_AUTHORITY',
    title: { en: 'National Immigration Administration', zh: '国家移民管理局' } as L,
    url: 'https://www.nia.gov.cn/',
    publisher: { en: 'NIA', zh: '国家移民管理局' } as L,
    last_verified_at: at(-35),
    verification_status: 'verified',
    verified_by: 'demo-seed',
  },
  mfa: {
    source_id: 'SRC_MFA_VISA',
    title: { en: 'Ministry of Foreign Affairs — Visa', zh: '外交部领事服务网' } as L,
    url: 'https://cs.mfa.gov.cn/',
    publisher: { en: 'MFA', zh: '外交部' } as L,
    last_verified_at: null,
    verification_status: 'unverified',
    verified_by: null,
  },
  embassy: {
    source_id: 'SRC_EMBASSY_LOCAL',
    title: { en: 'Chinese Embassy — Consular Section', zh: '中国驻外使馆领事部' } as L,
    url: 'https://www.mfa.gov.cn/',
    publisher: { en: 'MFA', zh: '外交部' } as L,
    last_verified_at: null,
    verification_status: 'unverified',
    verified_by: null,
  },
};

/** DEMO-ONLY：档案。done=true 让首页直接展示完整效果，不走空态。 */
export const demoProfile = {
  profile: {
    nationality: 'Nigeria',
    nationality_code: 'NG',
    current_location: 'Lagos',
    current_country_code: 'NG',
    current_city: 'Lagos',
    target_city_id: 'beijing',
    target_school_id: 'tsinghua',
    arrival_date: day(ARRIVAL_OFFSET_DAYS),
    ui_locale: 'en',
    ai_locale: 'en',
    visa_status: 'applying',
    visa_type: 'X1',
    accommodation_status: 'unknown',
    has_flight: false,
    flight_status: 'not_booked',
    study_level: 'master',
    program_type: 'degree',
    timezone: 'Africa/Lagos',
    onboarding_stage: 3,
    onboarding_completed_at: at(-3),
    row_version: 4,
  },
  fields: [
    { field: 'nationality', source: 'user_input', confidence: 'confirmed', updated_at: at(-12), confirmed_at: at(-12), raw_input: 'Nigeria' },
    { field: 'target_city_id', source: 'user_input', confidence: 'confirmed', updated_at: at(-11), confirmed_at: at(-11), raw_input: 'beijing' },
    { field: 'arrival_date', source: 'user_input', confidence: 'confirmed', updated_at: at(-10), confirmed_at: at(-10), raw_input: day(ARRIVAL_OFFSET_DAYS) },
  ],
  done: true,
  missing_recommended_fields: [],
};

/** DEMO-ONLY：城市/学校。is_active=true 仅为让引导页可选，非真实核验状态。 */
export const demoConfig = {
  cities: [
    { id: 'beijing', name_en: 'Beijing', name_zh: '北京', country_code: 'CN', timezone: 'Asia/Shanghai', is_active: true },
    { id: 'shanghai', name_en: 'Shanghai', name_zh: '上海', country_code: 'CN', timezone: 'Asia/Shanghai', is_active: true },
    { id: 'guangzhou', name_en: 'Guangzhou', name_zh: '广州', country_code: 'CN', timezone: 'Asia/Shanghai', is_active: true },
  ],
  schools: [
    { id: 'tsinghua', city_id: 'beijing', name_en: 'Tsinghua University', name_zh: '清华大学', intl_office_url: 'https://www.tsinghua.edu.cn/en/', verification_status: 'unverified', last_verified_at: null, is_active: true },
    { id: 'fudan', city_id: 'shanghai', name_en: 'Fudan University', name_zh: '复旦大学', intl_office_url: 'https://www.fudan.edu.cn/en/', verification_status: 'unverified', last_verified_at: null, is_active: true },
  ],
  locales: ['en', 'zh'],
};

/** DEMO-ONLY：单条任务（双语）。 */
export type DemoTask = {
  id: string;
  task_id: string;
  title: L;
  description: L;
  category: string;
  stage: string;
  status: string;
  applicability: string;
  priority_score: number;
  due_at: string | null;
  due_source: string;
  is_blocked: boolean;
  blocked_by: string[];
  risk_level: string;
  has_unverified_source: boolean;
  row_version: number;
  updated_at: string;
};

const task = (
  id: string,
  title: L,
  description: L,
  extra: Partial<DemoTask>,
): DemoTask => ({
  id,
  task_id: id.replace(/^ut_/, ''),
  title,
  description,
  category: 'admin',
  stage: 'pre_departure_mid',
  status: 'to_do',
  applicability: 'applies',
  priority_score: 0.5,
  due_at: null,
  due_source: 'anchor_derived',
  is_blocked: false,
  blocked_by: [],
  risk_level: 'low',
  has_unverified_source: false,
  row_version: 1,
  updated_at: at(-1),
  ...extra,
});

/** DEMO-ONLY：11 个任务，覆盖各状态/分类/风险，用于演示完整用户路径。 */
export const demoTasks: DemoTask[] = [
  task('ut_01',
    { en: 'Confirm your admission and enrollment requirements', zh: '确认录取与入学要求' },
    { en: 'Check the admission letter and confirm the enrollment steps with your program.', zh: '核对录取通知书，并向项目方确认入学手续。' },
    { status: 'completed', priority_score: 0.72, due_at: at(-12), category: 'study', stage: 'pre_departure_far' }),
  task('ut_02',
    { en: 'Check that your passport is valid long enough', zh: '检查护照有效期' },
    { en: 'Make sure your passport meets the validity window required for your visa application.', zh: '确认护照有效期满足签证申请所需的时间窗口。' },
    { status: 'completed', priority_score: 0.78, due_at: at(-9), category: 'admin', stage: 'pre_departure_far' }),
  task('ut_03',
    { en: 'Verify your visa and entry requirements', zh: '核实签证与入境要求' },
    { en: 'Find the official channel for your nationality, study purpose and application location. Record the requirement and its official entry point.', zh: '找到适用于你国籍、学习目的与申请所在地的官方渠道，记录要求与官方办理入口。' },
    { status: 'in_progress', priority_score: 0.95, due_at: at(3), category: 'admin', stage: 'pre_departure_far', risk_level: 'high', has_unverified_source: true }),
  task('ut_04',
    { en: 'Prepare your visa application documents', zh: '准备签证申请材料' },
    { en: 'Collect the documents listed by the official source before you submit.', zh: '按官方来源列出的清单准备材料。' },
    { priority_score: 0.86, due_at: at(5), category: 'admin', stage: 'pre_departure_mid', risk_level: 'high', has_unverified_source: true, is_blocked: true, blocked_by: ['ut_03'] }),
  task('ut_05',
    { en: 'Submit your visa application and track progress', zh: '办理签证并跟进进度' },
    { en: 'Submit through the official entry point and keep a record of the application status.', zh: '通过官方入口递交，并保留办理进度记录。' },
    { priority_score: 0.81, due_at: at(12), category: 'admin', stage: 'pre_departure_mid', risk_level: 'high', has_unverified_source: true }),
  task('ut_06',
    { en: 'Confirm your accommodation', zh: '确认住宿安排' },
    { en: 'Decide whether you need on-campus or off-campus housing and confirm the arrangement.', zh: '确定校内或校外住宿并落实安排。' },
    { applicability: 'needs_confirmation', priority_score: 0.64, due_at: at(20), category: 'life', stage: 'pre_departure_mid', risk_level: 'medium' }),
  task('ut_07',
    { en: 'Confirm your flight details', zh: '确认航班信息' },
    { en: 'Book and confirm your flight, including baggage allowance.', zh: '预订并确认航班，包括行李额度。' },
    { priority_score: 0.7, due_at: at(4), category: 'travel', stage: 'pre_departure_mid', risk_level: 'medium' }),
  task('ut_08',
    { en: 'Plan how to get from the airport to your accommodation', zh: '规划抵达后的交通' },
    { en: 'Choose a transport option from the airport to your accommodation on arrival day.', zh: '选择抵达当天从机场到住处的交通方式。' },
    { priority_score: 0.55, due_at: at(2), category: 'arrival', stage: 'arrival', risk_level: 'low' }),
  task('ut_09',
    { en: 'Prepare how you will stay connected', zh: '准备通信方式' },
    { en: 'Decide how you will get a local number or data plan after arrival.', zh: '确定抵达后如何获得本地号码或流量套餐。' },
    { priority_score: 0.4, due_at: at(30), category: 'life', stage: 'pre_departure_near', risk_level: 'low' }),
  task('ut_10',
    { en: 'Prepare how you will pay for things', zh: '准备支付方式' },
    { en: 'Set up a payment method that works for you in China.', zh: '准备在中国可用的支付方式。' },
    { applicability: 'not_applies', status: 'not_applicable', priority_score: 0.3, due_at: at(30), category: 'life', stage: 'pre_departure_near', risk_level: 'low' }),
  task('ut_11',
    { en: 'Finish your pre-departure checklist', zh: '完成出发前检查清单' },
    { en: 'A final pass over documents, packing and arrival essentials.', zh: '最后核对证件、行李与抵达必需品。' },
    { priority_score: 0.45, due_at: at(40), category: 'admin', stage: 'pre_departure_near', risk_level: 'medium' }),
];

/** DEMO-ONLY：按状态给出允许动作（模拟服务端状态机的返回值）。 */
export function allowedActionsFor(status: string): string[] {
  switch (status) {
    case 'to_do': return ['start', 'postpone', 'mark_not_applicable', 'ask_assistant'];
    case 'in_progress': return ['complete', 'postpone', 'mark_not_applicable', 'ask_assistant'];
    case 'needs_confirmation': return ['confirm_applicable', 'mark_not_applicable', 'ask_assistant'];
    case 'completed': return ['reopen', 'ask_assistant'];
    case 'not_applicable': return ['reactivate', 'ask_assistant'];
    default: return ['ask_assistant'];
  }
}

/** DEMO-ONLY：通知（含一条 web_push 失败，展示"只进站内"的诚实降级）。 */
export type DemoNotification = {
  id: string;
  type: string;
  category: string;
  priority: string;
  title: L;
  body: L;
  task_id: string | null;
  deep_link: string | null;
  scheduled_at: string;
  sent_at: string | null;
  read_at: string | null;
  status: string;
  channels: { channel: string; status: string; last_error: string | null; sent_at: string | null }[];
  is_digest: boolean;
};

export const demoNotifications: DemoNotification[] = [
  {
    id: 'ntf_001', type: 'visa_reminder', category: 'task', priority: 'high',
    title: { en: 'Visa requirement check is due soon', zh: '签证要求核验即将到期' },
    body: { en: 'Your visa and entry requirement check is due in 3 days.', zh: '你的签证与入境要求核验将在 3 天后到期。' },
    task_id: 'ut_03', deep_link: '/tasks/ut_03',
    scheduled_at: at(0), sent_at: at(0), read_at: null, status: 'sent',
    channels: [
      { channel: 'in_app', status: 'sent', sent_at: at(0), last_error: null },
      { channel: 'web_push', status: 'failed', sent_at: null, last_error: 'no subscription' },
    ],
    is_digest: false,
  },
  {
    id: 'ntf_002', type: 'flight_tip', category: 'schedule', priority: 'normal',
    title: { en: 'Confirm your flight details', zh: '确认航班信息' },
    body: { en: 'Baggage rules differ by airline — check the official page.', zh: '不同航司行李规定不同，请查看官方页面。' },
    task_id: 'ut_07', deep_link: '/tasks/ut_07',
    scheduled_at: at(-0.5), sent_at: at(-0.5), read_at: null, status: 'sent',
    channels: [{ channel: 'in_app', status: 'sent', sent_at: at(-0.5), last_error: null }],
    is_digest: false,
  },
  {
    id: 'ntf_003', type: 'source_review_notice', category: 'recommendation', priority: 'low',
    title: { en: 'Some official pages are still being verified', zh: '部分官方页面仍在核验中' },
    body: { en: 'Tasks marked unverified are never presented as confirmed facts.', zh: '标记为待核验的任务不会被当作确定事实。' },
    task_id: null, deep_link: '/tasks?excluded=1',
    scheduled_at: at(-1), sent_at: at(-1), read_at: at(-1), status: 'read',
    channels: [{ channel: 'in_app', status: 'sent', sent_at: at(-1), last_error: null }],
    is_digest: false,
  },
  {
    id: 'ntf_004', type: 'welcome', category: 'system', priority: 'normal',
    title: { en: 'Welcome to ChinaMate', zh: '欢迎使用华伴 ChinaMate' },
    body: { en: 'Your plan was built around your arrival date. Everything can be changed in Settings.', zh: '计划已按抵达日生成，所有信息都可在设置里修改。' },
    task_id: null, deep_link: '/home',
    scheduled_at: at(-3), sent_at: at(-3), read_at: at(-3), status: 'read',
    channels: [{ channel: 'in_app', status: 'sent', sent_at: at(-3), last_error: null }],
    is_digest: false,
  },
  {
    id: 'ntf_005', type: 'profile_tip', category: 'recommendation', priority: 'normal',
    title: { en: 'Add your accommodation status', zh: '补充住宿状态' },
    body: { en: 'If accommodation is already arranged, the housing task becomes not applicable.', zh: '若住宿已安排，住宿任务会标记为不适用。' },
    task_id: null, deep_link: '/settings',
    scheduled_at: at(-2), sent_at: at(-2), read_at: null, status: 'sent',
    channels: [{ channel: 'in_app', status: 'sent', sent_at: at(-2), last_error: null }],
    is_digest: false,
  },
  {
    id: 'ntf_006', type: 'arrival_plan', category: 'task', priority: 'low',
    title: { en: 'Plan your airport transfer', zh: '规划机场交通' },
    body: { en: 'Arrival week starts in a few weeks — pick a transport option.', zh: '抵达周快到了，先选一种交通方式。' },
    task_id: 'ut_08', deep_link: '/tasks/ut_08',
    scheduled_at: at(1), sent_at: null, read_at: null, status: 'scheduled',
    channels: [{ channel: 'in_app', status: 'pending', sent_at: null, last_error: null }],
    is_digest: false,
  },
];

/** DEMO-ONLY：文化文章（5 个分类各一篇）。 */
export type DemoArticle = {
  id: string;
  category: string;
  title: L;
  summary: L;
  body: L;
  tags: string[];
  scope: Record<string, string[]>;
  related_task_ids: string[];
  source_url: string | null;
  status: string;
  published_at: string | null;
  updated_at?: string;
};

const article = (
  id: string,
  category: string,
  title: L,
  summary: L,
  body: L,
  tags: string[],
): DemoArticle => ({
  id, category, title, summary, body, tags,
  scope: {}, related_task_ids: ['ut_03'], source_url: 'https://www.mfa.gov.cn/',
  status: 'published', published_at: at(-5), updated_at: at(-5),
});

export const demoArticles: DemoArticle[] = [
  article('art_001', 'food',
    { en: 'Your first bowl of noodles', zh: '你的第一碗面' },
    { en: 'How to order food when you cannot read the menu yet.', zh: '看不懂菜单时怎么点餐。' },
    { en: 'Point at the picture menu and say the item number. Add "bù yào là" if you want it mild.\n\nMost noodle shops let you pay by scanning a QR code at the counter.', zh: '指着图片菜单，说出编号，怕辣就说"不要辣"。\n\n大多数面馆柜台都支持扫码付款。' },
    ['food', 'beginner']),
  article('art_002', 'festivals',
    { en: 'Spring Festival in a nutshell', zh: '春节速览' },
    { en: 'What the Spring Festival means for your first semester.', zh: '春节对你第一个学期意味着什么。' },
    { en: 'Spring Festival is the most important family holiday. Campuses quiet down and many shops close for a week.\n\nPlan travel and paperwork around the holiday week.', zh: '春节是最重要的家庭节日。校园会安静下来，很多店铺歇业一周。\n\n请围绕假期安排出行与手续。' },
    ['festival', 'calendar']),
  article('art_003', 'daily_culture',
    { en: 'Small daily interactions that help', zh: '让生活更顺的小细节' },
    { en: 'A nod, a smile and one useful phrase.', zh: '点头、微笑，加一句常用语。' },
    { en: 'A nod and a smile work well in most daily situations. A simple "xièxie" goes a long way.\n\nBeing patient is more valuable than being perfectly fluent.', zh: '大多数日常场合，点头微笑就够用。一句"谢谢"很有帮助。\n\n耐心比流利更重要。' },
    ['etiquette', 'daily']),
  article('art_004', 'city_discovery',
    { en: 'Getting around Beijing', zh: '在北京出行' },
    { en: 'Metro, buses and ride-hailing — what to know on day one.', zh: '地铁、公交与网约车——第一天该知道的事。' },
    { en: 'The metro is the fastest way to move around the city. A transit card works in most cities.\n\nRules change — check the official page before you rely on any detail.', zh: '地铁是城内最快的方式，交通卡在多数城市通用。\n\n规定会变，请以官方页面为准。' },
    ['beijing', 'transport']),
  article('art_005', 'useful_chinese',
    { en: 'Five phrases for the registration desk', zh: '报到窗口常用的五句话' },
    { en: 'Phrases that help when you register at your university.', zh: '到校注册时用得上的句子。' },
    { en: '"Wǒ shì xīnshēng" — I am a new student.\n"Zhè shì wǒ de hùzhào" — This is my passport.\n"Qǐng bāng wǒ quèrèn yīxià" — Please confirm this for me.', zh: '"我是新生。"\n"这是我的护照。"\n"请帮我确认一下。"' },
    ['chinese', 'registration']),
];

/** DEMO-ONLY：设置页提醒偏好默认值。 */
export const demoNotificationSettings = {
  push_enabled: false,
  reminder_frequency: 'normal',
  quiet_hours_start: '22:00',
  quiet_hours_end: '08:00',
  max_per_day: 3,
  digest_enabled: true,
  paused_until: null,
};

/** DEMO-ONLY：助手回答样例（高风险走 insufficient_source，展示护栏）。 */
export function demoAssistantReply(mode: string, text: string, zh: boolean): Record<string, unknown> {
  const lower = text.toLowerCase();
  const needsGuard = /visa|签证|入境|居留|entry|residence/.test(lower);
  const translate = mode === 'translate';

  const base: Record<string, unknown> = {
    answer_mode: 'grounded',
    answer: pick({
      en: 'Based on the official source recorded for your task, write down the exact requirement and the date you checked it. Requirements can change — always confirm on the official page before you act.',
      zh: '根据任务中记录的官方来源，写下准确要求与核对日期。规定可能变化——行动前请务必在官方页面确认。',
    }, zh),
    citations: [
      {
        source_id: SOURCES.iso.source_id,
        title: pick(SOURCES.iso.title, zh),
        url: SOURCES.iso.url,
        publisher: pick(SOURCES.iso.publisher, zh),
        last_verified_at: SOURCES.iso.last_verified_at,
        verification_status: SOURCES.iso.verification_status,
        verified_by: SOURCES.iso.verified_by,
        n: 1,
      },
    ],
    confidence: 0.82,
    needs_confirmation: false,
    suggested_actions: [
      { type: 'mark_in_progress', label: pick({ en: 'Mark as in progress', zh: '标记为进行中' }, zh) },
      { type: 'view_sources', label: pick({ en: 'View official sources', zh: '查看官方来源' }, zh) },
    ],
    message_id: `msg_demo_${Date.now()}`,
    guardrail: { risk: 'low', blocked: false },
    usage: { model: 'demo-fixture', latency_ms: 0 },
  };

  if (translate) {
    return {
      ...base,
      answer_mode: 'out_of_scope',
      answer: pick({
        en: 'Translation mode is not available in this demo. You can still ask about a task or a general question.',
        zh: '演示版本暂不开放翻译模式。你仍可询问任务或一般问题。',
      }, zh),
      citations: [],
      suggested_actions: [],
    };
  }

  if (needsGuard) {
    return {
      ...base,
      answer_mode: 'insufficient_source',
      answer: pick({
        en: 'I could not find an official source verified for your specific situation. I will not give a definitive answer on visa or entry rules. Please check the official entry points below.',
        zh: '我没有找到适用于你具体情况且已核验的官方来源，因此不会就签证或入境规定给出确定结论。请查看下方官方入口。',
      }, zh),
      citations: [],
      confidence: 0.25,
      needs_confirmation: true,
      needs_confirmation_reason: 'reason.no_verified_source_for_scope',
      suggested_actions: [{ type: 'view_sources', label: pick({ en: 'View official sources', zh: '查看官方来源' }, zh) }],
      official_entry_points: [
        { label: pick({ en: 'Ministry of Foreign Affairs — Visa', zh: '外交部领事服务网' }, zh), url: 'https://cs.mfa.gov.cn/', verified_at: null },
      ],
      guardrail: { risk: 'high', blocked: true, policy: 'high_risk_requires_verified_source' },
    };
  }

  return base;
}

/* -------------------------------------------------------------------------- */
/* 助手历史会话（DEMO-ONLY）                                                   */
/* -------------------------------------------------------------------------- */

/**
 * DEMO-ONLY：预置的历史会话，用来演示「关掉页面再回来，对话还在」。
 *
 * 时间用 `minutes_ago` 相对量表示，不写死日期——否则演示放几天后
 * 列表里会出现「2024 年」的记录，一眼看出是假数据。
 */
export interface DemoConversationSeed {
  id: string;
  task_id: string | null;
  mode: string;
  title: L;
  minutes_ago: number;
  turns: { role: 'user' | 'assistant'; text: L }[];
}

export const demoConversations: DemoConversationSeed[] = [
  {
    id: 'conv_demo_01',
    task_id: null,
    mode: 'free_qa',
    minutes_ago: 190,
    title: { en: 'What to prepare before departure', zh: '出发前要准备什么' },
    turns: [
      {
        role: 'user',
        text: {
          en: 'What should I prepare before leaving for China?',
          zh: '去中国之前我应该准备什么？',
        },
      },
      {
        role: 'assistant',
        text: {
          en: 'Start with the documents your school asked for: passport, admission letter, and the visa application form. Keep scanned copies in the cloud — you will need them again after arrival. I have listed the tasks that mention documents on your task page.',
          zh: '先准备学校要求的材料：护照、录取通知书、签证申请表。扫描件存一份到云端——抵达后还会再用到。我已经把提到材料的任务列在你的任务页里。',
        },
      },
    ],
  },
  {
    id: 'conv_demo_02',
    task_id: 'ut_03',
    mode: 'task_assist',
    minutes_ago: 45,
    title: { en: 'Visa and entry requirements', zh: '签证与入境要求' },
    turns: [
      {
        role: 'user',
        text: {
          en: 'How many days before arrival should I apply for the visa?',
          zh: '签证应该提前多少天申请？',
        },
      },
      {
        role: 'assistant',
        text: {
          en: 'I will not give a number here: the source recorded for this task is still pending review, so any specific day count could be wrong. Check the official visa page first, then mark the task as in progress.',
          zh: '这里我不会给出具体天数：该任务记录的来源仍待核验，任何具体天数都可能是错的。建议先核对官方签证页面，再把任务标记为进行中。',
        },
      },
    ],
  },
];

/**
 * Explore China 文化内容种子（16 篇，中英双语）。
 *
 * 硬约束（PRD 7 / docs/02 §3.4）：每篇**必须绑定 related_task_ids**，
 * 不做孤立百科——用户是在做任务的过程中顺手看到文化内容，而不是打开一个迷你维基。
 *
 * 全部 `status='published'`（内容已过首轮文案审核），`published_at` 固定时间，
 * 保证同一份种子重复播种得到相同结果（幂等）。
 */
import type { CultureArticleRecord } from '../repos/types';

const PUBLISHED_AT = new Date('2026-12-03T00:00:00.000Z');

/** 16 篇文化内容。 */
export const CULTURE_ARTICLE_SEEDS: CultureArticleRecord[] = [
  {
    id: 'food-hotpot-basics',
    category: 'food',
    scope: { city_id: ['*'] },
    title_en: 'Hotpot without the guesswork',
    title_zh: '第一次吃火锅不必慌',
    summary_en: 'How to order a split pot, what to dip in, and why the broth matters more than the meat.',
    summary_zh: '怎么点鸳鸯锅、蘸料怎么配，以及为什么锅底比肉更重要。',
    body_md_en:
      'Ask for a 鸳鸯锅 (split pot) so one half stays mild. Order vegetables first and meat last: leafy greens cook in seconds and will disappear if you drop them into a rolling boil. The dipping sauce bar is self-service; sesame paste with garlic and coriander is the safe first choice.',
    body_md_zh:
      '先点鸳鸯锅，一半清汤可以救场。先下蔬菜后下肉：叶菜几秒就熟，丢进滚汤里一忙就找不到了。蘸料台自助，芝麻酱加蒜末和香菜是最稳的第一步。',
    tags: ['food', 'first-week'],
    related_task_ids: ['T06', 'T08'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'food-canteen-etiquette',
    category: 'food',
    scope: {},
    title_en: 'Campus canteen etiquette',
    title_zh: '食堂里的几个小规矩',
    summary_en: 'Trays, shared dishes, and the queue that is not really a queue.',
    summary_zh: '餐盘怎么放、公筷怎么用，以及"看起来不像队"的排队方式。',
    body_md_en:
      'Pay at the counter or with the campus card before sitting down. Dishes are shared; take from the side nearest you and use the serving spoon when one is provided. Leaving a tray on the table for staff to clear is normal.',
    body_md_zh:
      '先在档口或刷卡机结账再入座。菜是共吃的，从靠近自己的一侧夹，有公勺就用公勺。吃完把餐盘留在桌上由工作人员收走是常态。',
    tags: ['food', 'campus'],
    related_task_ids: ['T01', 'T10'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'food-breakfast-street',
    category: 'food',
    scope: {},
    title_en: 'Street breakfast, decoded',
    title_zh: '街边早餐认得这几样就够',
    summary_en: 'Soy milk, fried dough sticks, steamed buns and congee — the four-item starter pack.',
    summary_zh: '豆浆、油条、包子、粥——记住这四样就够起步。',
    body_md_en:
      'Most street breakfast stalls open before 06:30 and sell out by 09:00. 豆浆 (soy milk) comes sweet or savoury; ask for 甜 or 咸. Steamed buns are sold by the piece, and congee is usually plain unless you ask for a topping.',
    body_md_zh:
      '多数早餐摊 6:30 前就出摊，9 点前基本卖完。豆浆分甜咸，说"甜的"或"咸的"。包子按个卖，粥默认是白粥，加料要单独说。',
    tags: ['food', 'budget'],
    related_task_ids: ['T10'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'food-halal-and-vegetarian',
    category: 'food',
    scope: {},
    title_en: 'Finding halal and vegetarian food',
    title_zh: '清真与素食怎么找',
    summary_en: 'What to search for, and the phrases that save a confusing conversation.',
    summary_zh: '该搜什么关键词，以及能省掉一场误会的那两句话。',
    body_md_en:
      'Search for 清真 (halal) or 素 (vegetarian) on map apps; university districts usually have both within walking distance. Saying 我不吃肉 ("I do not eat meat") is more reliable than 我吃素, since some kitchens treat fish as vegetarian-friendly.',
    body_md_zh:
      '在地图里搜"清真"或"素"，大学城附近基本都能步行到达。"我不吃肉"比"我吃素"更不容易被误解——有些厨房会把鱼算作可接受的素食。',
    tags: ['food', 'dietary'],
    related_task_ids: ['T06'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'festivals-spring-festival',
    category: 'festivals',
    scope: {},
    title_en: 'Spring Festival: what actually closes',
    title_zh: '春节哪些地方会关门',
    summary_en: 'The two weeks when offices, clinics and delivery slow down — and what to do first.',
    summary_zh: '办公、门诊与快递都会慢下来的那两周，以及该先做什么。',
    body_md_en:
      'Around Lunar New Year, government offices and many small businesses close for up to two weeks, and intercity transport sells out early. Anything that needs a stamp or an appointment should be finished before the holiday, or budgeted for afterwards.',
    body_md_zh:
      '春节前后，政务窗口与不少小店会停业一两周，城际交通很早就售罄。任何需要盖章或预约的事，要么节前办完，要么按节后再办来规划。',
    tags: ['festivals', 'planning'],
    related_task_ids: ['T03', 'T05', 'T11'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'festivals-mid-autumn',
    category: 'festivals',
    scope: {},
    title_en: 'Mid-Autumn Festival and mooncakes',
    title_zh: '中秋与月饼',
    summary_en: 'Why every shop sells mooncakes in boxes, and what to do with them.',
    summary_zh: '为什么每家店都在卖盒装月饼，以及收到之后怎么办。',
    body_md_en:
      'Mooncakes are gifted in elaborate boxes; receiving one from a classmate or landlord is a friendly gesture, not a formal obligation. Cut them into quarters to share — a whole mooncake is roughly a meal.',
    body_md_zh:
      '月饼多按礼盒卖，同学或房东送一盒是善意，不必当成需要回礼的正式人情。吃的时候切开分块——一整个月饼的热量接近一顿饭。',
    tags: ['festivals', 'gifts'],
    related_task_ids: ['T06'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'festivals-national-day',
    category: 'festivals',
    scope: {},
    title_en: 'National Day week travel',
    title_zh: '国庆长假出行',
    summary_en: 'The busiest travel week of the year, and how to avoid the crush.',
    summary_zh: '一年中最挤的出行周，以及怎么避开人潮。',
    body_md_en:
      'The first week of October is the busiest travel period in China. Train tickets open about two weeks ahead and vanish quickly; if you must travel, book the moment sales open and prefer early-morning departures.',
    body_md_zh:
      '十月第一周是国内出行最高峰。火车票一般提前约两周开售、很快售罄；非走不可的话，开售即抢，并优先选清早的车次。',
    tags: ['festivals', 'travel'],
    related_task_ids: ['T07', 'T08'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'daily-phone-number-first',
    category: 'daily_culture',
    scope: {},
    title_en: 'Why a local number unlocks everything',
    title_zh: '为什么本地号码是万能钥匙',
    summary_en: 'Bank cards, delivery apps and campus Wi-Fi all assume a Chinese mobile number.',
    summary_zh: '银行卡、外卖和校园网都默认你有一个国内手机号。',
    body_md_en:
      'Most apps verify accounts by SMS, so a Chinese mobile number is the practical first step after arrival. Registration requires a passport in person at an operator store; bring the passport you used for the visa.',
    body_md_zh:
      '多数应用用短信验证账号，所以入境后第一步实际是办个国内手机号。实名登记需本人持护照到营业厅，带上办签证时用的那本护照。',
    tags: ['daily', 'arrival'],
    related_task_ids: ['T09'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'daily-dorm-life',
    category: 'daily_culture',
    scope: {},
    title_en: 'Dorm life: the unwritten rules',
    title_zh: '宿舍里的默认规则',
    summary_en: 'Quiet hours, shared cleaning, and the group chat you should not mute.',
    summary_zh: '熄灯时间、轮流打扫，以及那个最好别静音的群。',
    body_md_en:
      'Dormitories usually have fixed quiet hours and a shared cleaning rota. The floor group chat is where water outages and inspection notices appear first; muting it for a week is how people miss a room inspection.',
    body_md_zh:
      '宿舍一般有固定熄灯与安静时段，也有轮流打扫的安排。停水通知和查寝消息通常最先出现在楼层群里；把群静音一周，往往会错过查寝。',
    tags: ['daily', 'campus'],
    related_task_ids: ['T06'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'daily-hukou-not-needed',
    category: 'daily_culture',
    scope: {},
    title_en: 'Documents you do not need as a student',
    title_zh: '留学生不需要的那些证件',
    summary_en: 'Hukou and ID card are for citizens; your passport and residence permit do the same job.',
    summary_zh: '户口本和身份证是给本国公民的，你的护照与居留许可承担同样作用。',
    body_md_en:
      'Some forms list a 身份证 (resident ID card). For international students, the passport plus residence permit is the accepted substitute; ask the office to note it on the form rather than leaving the field blank.',
    body_md_zh:
      '有些表格会写"身份证"。留学生用护照加居留许可即可替代，遇到这种情况请窗口人员在表上注明，而不是直接留空。',
    tags: ['daily', 'documents'],
    related_task_ids: ['T03', 'T04'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'daily-queue-and-manners',
    category: 'daily_culture',
    scope: {},
    title_en: 'Queues, and the art of asking',
    title_zh: '排队，以及开口问的技巧',
    summary_en: 'Lines are informal at markets; in offices, take a number and watch the screen.',
    summary_zh: '市场里排队靠默契；办事大厅请取号并盯屏幕。',
    body_md_en:
      'At markets and food stalls, "queuing" is a loose cluster — ask 这里排队吗 ("is this the line?") before stepping in. At government offices and banks, always take a numbered ticket from the machine at the entrance.',
    body_md_zh:
      '市场与小摊的排队比较松散，插进去之前先问一句"这里排队吗"。政务大厅和银行一定要先在门口取号机取号。',
    tags: ['daily', 'manners'],
    related_task_ids: ['T05', 'T09'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'city-beijing-first-weekend',
    category: 'city_discovery',
    scope: { city_id: ['beijing'] },
    title_en: 'First weekend in Beijing',
    title_zh: '在北京的第一个周末',
    summary_en: 'A route that avoids the two-hour queue at the main gate.',
    summary_zh: '一条绕开正门两小时长队的路线。',
    body_md_en:
      'Start at the Drum and Bell Towers in the morning, walk south through the hutongs to Houhai, then take a bus rather than the metro to the Summer Palace. Book any museum slot two days ahead — walk-ins are rarely accepted.',
    body_md_zh:
      '上午从鼓楼、钟楼开始，往南穿胡同到后海，再去颐和园建议坐公交而不是地铁。博物馆时段票一般要提前两天预约，现场基本进不去。',
    tags: ['city', 'weekend'],
    related_task_ids: ['T08', 'T09'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'city-shanghai-transit',
    category: 'city_discovery',
    scope: { city_id: ['shanghai'] },
    title_en: 'Getting around Shanghai',
    title_zh: '在上海怎么通勤',
    summary_en: 'Metro first, ferry for the view, taxi only after 22:00.',
    summary_zh: '优先地铁，想看风景坐轮渡，22 点之后才考虑打车。',
    body_md_en:
      'The metro covers almost everything a student needs and runs past 22:30 on most lines. The cross-river ferry costs a couple of yuan and is the cheapest sightseeing in the city. Late-night taxis are metered; ride-hailing is usually faster.',
    body_md_zh:
      '地铁几乎覆盖学生日常所需，多数线路 22:30 之后仍运营。过江轮渡只要几块钱，是城里最便宜的观光。深夜出租车按表计价，网约车通常更快。',
    tags: ['city', 'transit'],
    related_task_ids: ['T08', 'T10'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'city-guangzhou-weather',
    category: 'city_discovery',
    scope: { city_id: ['guangzhou'] },
    title_en: 'Guangzhou weather survival',
    title_zh: '广州天气生存指南',
    summary_en: 'Humid for eight months, rainy for two, and air conditioning everywhere.',
    summary_zh: '八个月潮湿、两个月多雨，室内空调无处不在。',
    body_md_en:
      'Expect high humidity from April to October; cotton dries slowly, so bring quick-dry clothes. Buildings are heavily air-conditioned, which makes a light long-sleeve layer useful even in summer.',
    body_md_zh:
      '四月到十月湿度很高，棉质衣物难干，建议带速干面料。室内空调开得足，夏天也值得备一件薄长袖。',
    tags: ['city', 'packing'],
    related_task_ids: ['T11'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'chinese-numbers-and-money',
    category: 'useful_chinese',
    scope: {},
    title_en: 'Numbers and money phrases',
    title_zh: '数字与付钱的几句话',
    summary_en: 'Ten phrases that cover 90% of shop and canteen conversations.',
    summary_zh: '十句话覆盖 90% 的商店与食堂对话。',
    body_md_en:
      'Learn 多少钱 (how much), 太贵了 (too expensive), 可以刷卡吗 (can I pay by card), 扫码 (scan to pay) and 不要辣 (no chilli). Numbers 1–10 plus 百 (hundred) are enough for prices.',
    body_md_zh:
      '记住"多少钱""太贵了""可以刷卡吗""扫码""不要辣"。数字 1–10 加上"百"，报价基本都能听懂。',
    tags: ['language', 'money'],
    related_task_ids: ['T10'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
  {
    id: 'chinese-asking-directions',
    category: 'useful_chinese',
    scope: {},
    title_en: 'Asking for directions offline',
    title_zh: '没网时怎么问路',
    summary_en: 'What to say when the map will not load and you are two streets away.',
    summary_zh: '地图打不开、还差两条街的时候该说什么。',
    body_md_en:
      'Say the destination name slowly, then 怎么走 (how do I get there). If you do not catch the answer, show the address on your phone — most people will point rather than repeat.',
    body_md_zh:
      '把目的地名称说慢一点，然后问"怎么走"。没听懂就把手机上的地址给对方看——多数人会直接指路，而不是重复一遍。',
    tags: ['language', 'navigation'],
    related_task_ids: ['T08'],
    source_url: null,
    status: 'published',
    published_at: PUBLISHED_AT,
    updated_at: PUBLISHED_AT,
  },
];

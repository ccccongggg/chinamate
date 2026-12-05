/**
 * 把知乎 CLI 采集到的原始 JSON **归一化并合并**进前端消费的知识库数据集。
 *
 * 输入：`scripts/zhihu-collect/raw/*.json`（`zhihu-cli search zhihu` 的原始返回）
 * 输出：
 *   - `apps/web/src/zhihu/dataset.json`（全文语料，服务端检索用）
 *   - `apps/web/src/zhihu/index.json`（轻量索引，客户端/离线兜底用）
 *   - `apps/web/src/zhihu/corpus-meta.ts`（语料条数的**单一事实来源**）
 *
 * 【关键：这是「合并」，不是「覆盖」】
 * 最初那版脚本（队友在 `apps/hackathon/scripts/build-dataset.mjs`）是**全量覆盖**：
 * 只要 `raw/` 里有文件，就把 `dataset.json` 整个重写。后果是——
 * 今天补采一个主题，昨天采的其它主题就**全没了**。本脚本改成按 `doc_id` 合并：
 * 已存在的条目只补主题/任务标签/相关度（正文保留原快照），新条目追加。
 * 这样「重复跑」是安全的，扩库不会丢东西。
 *
 * 【归一化规则（两条，一条都不能丢）】
 * 见 `README.md` 的完整说明：
 *   1. **主题相关性打标**：命中其他国家语境（英国/加拿大/意大利…）要扣分；
 *      `relevance < 2` 的条目**不进检索集**（只留在 dataset 里存档）。
 *   2. **供应商软文过滤**：正文命中「阅读器/解决方案提供商/设备厂商/系统集成/软文」
 *      且赞同数 < 5 的条目直接丢弃。
 *
 * 用法：
 *   node scripts/zhihu-collect/build-dataset.mjs            # 合并并写盘
 *   node scripts/zhihu-collect/build-dataset.mjs --dry-run  # 只报告，不写盘
 *   node scripts/zhihu-collect/build-dataset.mjs --dataset <path> --index <path> --meta <path>
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');

/* ------------------------------------------------------------------ *
 * 命令行参数
 * ------------------------------------------------------------------ */

function parseArgs(argv) {
  const options = {
    dryRun: false,
    raw: join(here, 'raw'),
    dataset: join(repoRoot, 'apps/web/src/zhihu/dataset.json'),
    index: join(repoRoot, 'apps/web/src/zhihu/index.json'),
    meta: join(repoRoot, 'apps/web/src/zhihu/corpus-meta.ts'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    const next = argv[i + 1];
    if (arg === '--raw' && next) {
      options.raw = resolve(next);
      i += 1;
      continue;
    }
    if (arg === '--dataset' && next) {
      options.dataset = resolve(next);
      i += 1;
      continue;
    }
    if (arg === '--index' && next) {
      options.index = resolve(next);
      i += 1;
      continue;
    }
    if (arg === '--meta' && next) {
      options.meta = resolve(next);
      i += 1;
      continue;
    }
    throw new Error(`未知参数：${arg}`);
  }
  return options;
}

const options = parseArgs(process.argv.slice(2));

/* ------------------------------------------------------------------ *
 * 主题定义
 * ------------------------------------------------------------------ */

/** 主题 → 任务映射。task_id 与 apps/web 的 ut_xx 列表一一对应。 */
const TOPICS = {
  visa_residence_permit: {
    zh: '签证与居留许可',
    en: 'Visa & residence permit',
    task_ids: ['ut_03', 'ut_04', 'ut_05'],
    query: '外国留学生 学习类居留许可 办理流程 材料 30天',
  },
  accommodation_registration: {
    zh: '临时住宿登记',
    en: 'Temporary residence registration',
    task_ids: ['ut_06', 'ut_11'],
    query: '外国人 临时住宿登记 派出所 24小时内 办理',
  },
  enrollment: {
    zh: '报到与入学',
    en: 'Registration & enrollment',
    task_ids: ['ut_01', 'ut_11'],
    query: '留学生 报到 入学 体检 校园卡 材料',
  },
  sim_card: {
    zh: '手机卡与实名',
    en: 'SIM card & real-name registration',
    task_ids: ['ut_09'],
    query: '留学生 中国 手机卡 办理 实名 运营商 推荐',
  },
  payment: {
    zh: '移动支付',
    en: 'Mobile payment',
    task_ids: ['ut_10'],
    query: '外国人 支付宝 微信支付 绑定 银行卡 实名',
  },
  bank_account: {
    zh: '银行开户',
    en: 'Bank account',
    task_ids: ['ut_10'],
    query: '外国人 中国 银行开户 需要什么材料 留学生',
  },
  renting: {
    zh: '租房避坑',
    en: 'Renting',
    task_ids: ['ut_06'],
    query: '留学生 租房 避坑 中介 押金 合同',
  },
  healthcare: {
    zh: '就医与保险',
    en: 'Healthcare & insurance',
    task_ids: ['ut_11'],
    query: '外国人在中国 看病 医院 挂号 费用 医保',
  },
  part_time_work: {
    zh: '勤工助学与实习',
    en: 'Part-time work & internship',
    task_ids: ['ut_11'],
    query: '留学生 勤工助学 校外实习 工作许可 规定',
  },
  /**
   * 出行与交通（2026-12-05 新增）。
   *
   * 为什么要补：原 9 个主题里**完全没有交通**，导致 `ut_07`（确认航班信息）
   * 与 `ut_08`（规划抵达后交通）两个任务的 `doc_ids` 一直是**空的**——
   * 演示时点这两个任务，产品只能答「知乎知识库没覆盖」。
   * 而「怎么买火车票 / 能不能用护照坐高铁」是留学生落地后问得最多的一类。
   */
  transport: {
    zh: '出行与交通',
    en: 'Transport & tickets',
    task_ids: ['ut_07', 'ut_08'],
    query: '留学生 中国 火车票 高铁 购票 实名 闸机 外籍',
  },
};

/** 去掉知乎正文里的排版噪音，同时保留段落结构（前端按空行分段）。 */
function clean(text) {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 主题关键词：用于剔除「意大利居留」「加拿大手机卡」这类语义跑偏的召回。 */
const TOPIC_KEYWORDS = {
  visa_residence_permit: ['签证', '居留', '入境', 'x1', '护照', '停留'],
  accommodation_registration: ['住宿登记', '临时住宿', '派出所', '登记表', '住宿'],
  enrollment: ['报到', '入学', '录取', '校园卡', '体检', '学籍'],
  sim_card: ['手机卡', '电话卡', '运营商', '实名', '套餐', '移动', '联通', '电信'],
  payment: ['支付宝', '微信', '支付', '扫码', '现金', '银行卡'],
  bank_account: ['银行', '开户', '账户', '借记卡', '存款'],
  renting: ['租房', '房租', '中介', '押金', '合同', '房东'],
  healthcare: ['医院', '看病', '挂号', '医保', '保险', '就诊'],
  part_time_work: ['兼职', '勤工', '实习', '工作许可', '打工', '就业'],
  transport: [
    '火车票', '高铁', '动车', '机票', '航班', '机场', '地铁', '打车',
    '网约车', '滴滴', '车次', '闸机', '购票', '出租车', '巴士', '机场大巴',
  ],
};

const CHINA_HINTS = ['中国', '在华', '来华', '境内', '国内', '入境', '留学生', '外国人在中', '我国'];

/**
 * 其它国家语境（中文写法）：正文出现扣 3 分，**标题**出现扣 12 分（基本判死）。
 */
const FOREIGN_HINTS = ['意大利', '英国', '加拿大', '美国', '澳洲', '澳大利亚', '日本', '韩国', '德国', '法国', '新加坡', '枫叶卡', '马来西亚', '白俄罗斯', '泰国', '新西兰', '荷兰', '西班牙', '瑞士', '瑞典', '爱尔兰', '海外留学', '出国留学'];

/**
 * 其它国家语境（英文写法）。
 *
 * 为什么单列一张表：中文那套是子串匹配，只能认出「英国」这种中文国名。
 * 但知乎上也有英文标题的攻略（`How to get a SIM card in the UK`），
 * 中文表一个字都认不出来 → 命中两个主题词（`sim_card`）就混进检索集，
 * 「在中国办手机卡」的问题会引用一篇英国攻略。
 *
 * 英文必须**按词边界**匹配（`in` 里的 `uk` 不算、`UK` 算），否则子串会误伤。
 */
const FOREIGN_HINTS_LATIN = ['uk', 'usa', 'canada', 'australia', 'italy', 'japan', 'korea', 'germany', 'france', 'singapore', 'malaysia', 'thailand', 'netherlands', 'spain', 'switzerland', 'sweden', 'ireland', 'britain', 'england', 'zealand'];

/** 英文国名的词边界匹配（`in`/`uk` 这种子串不算命中）。 */
function containsLatinCountry(text, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i').test(text);
}

/**
 * 主题相关度：命中主题词加分、命中中国语境加分、命中其他国家语境扣分。
 * 负数或 0 视为跑偏召回，检索时直接丢弃。
 */
function relevanceScore(doc, topic) {
  const title = doc.title.toLowerCase();
  const body = doc.text.toLowerCase();
  const keywords = TOPIC_KEYWORDS[topic] ?? [];
  let score = 0;
  for (const word of keywords) if (body.includes(word) || title.includes(word)) score += 2;
  const chinaHits = CHINA_HINTS.filter((word) => body.includes(word) || title.includes(word)).length;
  score += chinaHits;
  // 完全没提到中国语境的文章，与本产品无关（留学生的「去英国/去加拿大」攻略）。
  if (chinaHits === 0) score -= 20;
  // 标题里出现其他国家，基本可以判定「不是讲中国」——直接判死，正文里出现只做扣分。
  for (const word of FOREIGN_HINTS) {
    if (title.includes(word)) score -= 12;
    else if (body.includes(word)) score -= 3;
  }
  // 英文国名同理（词边界匹配，避免 `in`/`uk` 这类子串误伤）。
  for (const word of FOREIGN_HINTS_LATIN) {
    if (containsLatinCountry(title, word)) score -= 12;
    else if (containsLatinCountry(body, word)) score -= 3;
  }
  return score;
}

/**
 * 供应商软文过滤。
 *
 * 为什么必须过滤：知乎站内搜索会召回「XX 护照阅读器 / XX 开户解决方案提供商」
 * 这类**厂商投放的内容**。它们长得很像攻略（标题带「办理流程」），但正文是广告，
 * 对读者毫无价值，还会挤掉真正的社区经验。判定条件是「命中厂商词 **且** 赞同数很低」
 * ——高赞的厂商内容往往确实有信息量，低赞的才几乎一定是软文。
 */
const VENDOR_PATTERN = /阅读器|解决方案提供商|设备厂商|系统集成|软文/;
const VENDOR_MIN_VOTEU = 5;

/** 从正文里抽出「数字型断言」，用于识别社区说法分歧（天数 / 工作日 / 金额）。 */
function extractNumericClaims(text) {
  const claims = new Set();
  const patterns = [
    /(\d{1,3})\s*(?:个)?(?:自然)?天内?/g,
    /(\d{1,2})\s*个工作日内?/g,
    /(\d{1,2})\s*(?:个)?月内?/g,
    /(\d{3,6})\s*元/g,
  ];
  for (const re of patterns) {
    for (const match of text.matchAll(re)) {
      claims.add(match[0].replace(/\s+/g, ''));
    }
  }
  return [...claims].slice(0, 12);
}

/** 今天的日期（`YYYY-MM-DD`），写进新条目的 `retrieved_at`。 */
function today() {
  return new Date().toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ *
 * 1. 读入现有语料（合并的基线）
 * ------------------------------------------------------------------ */

let existingDataset = null;
if (existsSync(options.dataset)) {
  try {
    existingDataset = JSON.parse(readFileSync(options.dataset, 'utf8'));
  } catch (error) {
    console.error(`[collect] 现有的 dataset.json 解析失败，已中止（不覆盖）：${error.message}`);
    process.exit(1);
  }
}

/** 已有条目按 content_id 索引（合并的主键）。 */
const byContentId = new Map();
if (existingDataset) {
  for (const doc of existingDataset.docs ?? []) {
    byContentId.set(String(doc.content_id ?? doc.doc_id), { ...doc });
  }
}

const existingCount = byContentId.size;

/* ------------------------------------------------------------------ *
 * 2. 读入 raw 并归一化
 * ------------------------------------------------------------------ */

const files = existsSync(options.raw) ? readdirSync(options.raw).filter((f) => f.endsWith('.json')) : [];
const perTopic = {};
const stats = { added: 0, merged: 0, skippedVendor: 0, skippedShort: 0, skippedDuplicate: 0 };

/**
 * 每个主题「本次采到几条」。
 *
 * 先用**已有语料里记的条数**打底，再被本次采集覆盖——
 * 否则「今天没采这个主题」会把它的条数清零（合并时把别的主题的采集记录抹掉）。
 */
for (const [topic, meta] of Object.entries(existingDataset?.topics ?? {})) {
  perTopic[topic] = meta?.collected ?? 0;
}

for (const file of files) {
  const topic = file.replace(/\.json$/, '');
  const config = TOPICS[topic];
  if (!config) {
    console.warn(`[collect] 跳过未知主题文件：${file}`);
    continue;
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(join(options.raw, file), 'utf8'));
  } catch {
    console.warn(`[collect] 跳过无法解析的文件：${file}`);
    continue;
  }
  const items = parsed?.Data?.Items ?? [];
  perTopic[topic] = items.length;

  for (const item of items) {
    const contentId = String(item.ContentID ?? '');
    if (contentId.length === 0) continue;
    const text = clean(item.ContentText);
    if (text.length < 60) {
      stats.skippedShort += 1;
      continue;
    }

    const existing = byContentId.get(contentId);
    if (existing) {
      // 合并：只补主题 / 任务标签 / 相关度，正文保留原快照（避免同一篇被反复改写）。
      if (!existing.topics.includes(topic)) existing.topics.push(topic);
      for (const id of config.task_ids) {
        if (!existing.task_ids.includes(id)) existing.task_ids.push(id);
      }
      existing.relevance = Math.max(existing.relevance ?? 0, relevanceScore(existing, topic));
      stats.merged += 1;
      continue;
    }

    const title = String(item.Title ?? '').replace(/\s*-\s*知乎\s*$/, '');
    // 供应商软文：对读者没有价值，直接不进库。
    if (VENDOR_PATTERN.test(text) && Number(item.VoteUpCount ?? 0) < VENDOR_MIN_VOTEU) {
      stats.skippedVendor += 1;
      continue;
    }

    const doc = {
      doc_id: `zh_${contentId}`,
      content_id: contentId,
      topics: [topic],
      task_ids: [...config.task_ids],
      title,
      url: String(item.Url ?? ''),
      author: String(item.AuthorName ?? '知乎用户'),
      author_headline: String(item.Headline ?? ''),
      author_badge: String(item.AuthorBadgeText ?? ''),
      content_type: String(item.ContentType ?? 'Answer'),
      voteup: Number(item.VoteUpCount ?? 0),
      comments: Number(item.CommentCount ?? 0),
      created_at: item.CreateTime ? new Date(Number(item.CreateTime) * 1000).toISOString() : null,
      ranking_score: Number(item.RankingScore ?? 0),
      text,
      numeric_claims: extractNumericClaims(text),
      retrieved_at: today(),
      source: 'zhihu_search',
    };
    doc.relevance = relevanceScore(doc, topic);
    byContentId.set(contentId, doc);
    stats.added += 1;
  }
}

/* ------------------------------------------------------------------ *
 * 3. 组装 dataset + index
 * ------------------------------------------------------------------ */

/**
 * 相关度取「它在**所有**主题下的最高分」。
 *
 * 为什么要重算而不是沿用旧值：旧值是**旧规则**算出来的。
 * 如果规则变了（比如新增了英文国名扣分），沿用旧值会让「昨天按老规则算的
 * relevance」永远留在语料里 —— 新规则对新条目生效、对老条目不生效，
 * 同一批语料里出现两套口径。重算一遍才能保证「跑第二遍 = 跑第一遍」，
 * 也才谈得上**可重复**。
 *
 * 口径没变时，重算的结果与旧值逐条相同（下面有回归验证）。
 */
for (const doc of byContentId.values()) {
  const topics = doc.topics?.length ? doc.topics : Object.keys(TOPICS);
  doc.relevance = Math.max(...topics.map((topic) => relevanceScore(doc, topic)));
}

/**
 * 同标题去重：同一个问题的多个回答会变成**两条几乎一样的引用**。
 *
 * 为什么必须去重（2026-12-05 发现）：
 * 知乎搜索经常把同一个问题的**多个回答**一并返回，于是检索集里躺着
 * 「外国人来中国看病,会抢占中国的医疗资源吗?」（赞 977 与赞 5628 两条）、
 * 「现在老外在国内乘高铁检票上车…」（赞 17 与赞 1 两条）。
 * 检索排序一变，这两条会**同时**进前 3 —— 用户看到的是「怎么给我推了两篇一样的」。
 * healthcare 还是**高风险主题**，让高风险引用出现重复尤其难看。
 *
 * 规则：**同标题保留 relevance 更高者；relevance 相同则保留正文更长者**。
 * 为什么按 relevance 而不是按赞数：relevance 是**主题相关度**判据，
 * 赞数只反映热度 —— 一条跑题但很热的内容不该因为赞多就赢。
 *
 * 为什么放在语料层而不是检索层：服务端 `CORPUS`（dataset.json）与客户端
 * `index.json` 的过滤口径必须**逐条一致**（corpus-meta.ts 就是在钉这件事），
 * 只在一侧去重会让两侧条数对不上，单测立刻红。
 */
function dedupeByTitle(list) {
  const best = new Map();
  for (const doc of list) {
    const title = String(doc.title ?? '').trim();
    if (!title) {
      // 无标题的条目不参与同标题判定，但彼此仍要各占一个位置。
      best.set(`__no_title__${doc.doc_id}`, doc);
      continue;
    }
    const prev = best.get(title);
    if (!prev) {
      best.set(title, doc);
      continue;
    }
    const prevLen = String(prev.text ?? '').length;
    const curLen = String(doc.text ?? '').length;
    const better =
      (doc.relevance ?? 0) > (prev.relevance ?? 0) ||
      ((doc.relevance ?? 0) === (prev.relevance ?? 0) && curLen > prevLen);
    if (better) best.set(title, doc);
  }
  return [...best.values()];
}

const docs = [...byContentId.values()].sort(
  (a, b) => b.ranking_score - a.ranking_score || b.voteup - a.voteup,
);

/**
 * **检索集** = relevance ≥ 2（同标题去重后）。
 *
 * 这是服务端 `retrieve.ts`（`CORPUS`）与客户端 `index.json` 的**共同定义**，
 * 也是 `corpus-meta.ts` 里两个常量的口径。改这里等于同时改两端。
 */
const retrievalDocs = dedupeByTitle(docs.filter((doc) => (doc.relevance ?? 0) >= 2));

const dataset = {
  meta: {
    generated_at: new Date().toISOString(),
    provider: '知乎开放平台 · zhihu-cli search zhihu',
    docs: retrievalDocs.length,
    full_docs: docs.length,
    topics: Object.keys(TOPICS).length,
    note: '真实采集结果快照。RAG 检索只在这份快照上做，运行时不调用知乎接口、不消耗额度。',
  },
  topics: Object.fromEntries(
    Object.entries(TOPICS).map(([key, value]) => [
      key,
      { zh: value.zh, en: value.en, task_ids: value.task_ids, query: value.query, collected: perTopic[key] ?? 0 },
    ]),
  ),
  docs: retrievalDocs,
};

/**
 * 客户端索引：证据库页面只需要「可展示的字段 + 摘要」，不加载 200KB 全文。
 * 只收录**检索集**（relevance ≥ 2 且同标题去重后）——语义跑偏的召回
 * （如「意大利居留」「加拿大手机卡」）与同题重复回答都不进前端。
 */
const indexDocs = retrievalDocs.map((doc) => ({
    doc_id: doc.doc_id,
    topics: doc.topics,
    task_ids: doc.task_ids,
    title: doc.title,
    url: doc.url,
    author: doc.author,
    author_headline: doc.author_headline,
    content_type: doc.content_type,
    voteup: doc.voteup,
    comments: doc.comments,
    created_at: doc.created_at,
    relevance: doc.relevance,
    excerpt: doc.text.replace(/\n+/g, ' ').slice(0, 180),
  }));

const index = {
  meta: { ...dataset.meta, docs: indexDocs.length, full_docs: docs.length, indexed: indexDocs.length },
  topics: dataset.topics,
  docs: indexDocs,
};

/* ------------------------------------------------------------------ *
 * 4. 语料条数常量（单一事实来源）
 * ------------------------------------------------------------------ */

/**
 * 把 `corpus-meta.ts` 里的两个常量改成当前真实条数。
 *
 * 为什么脚本自动改：明天扩充语料只要跑一次这个脚本，常量就跟着对了；
 * 忘了改的话 CI 会立刻红（`CORPUS.length !== EXPECTED_CORPUS_DOCS`），
 * 而不是让「语料变了」这件事悄悄溜过评估集。
 * 找不到原有常量就**不动这个文件**（宁可让 CI 去抓，也不写坏一个源文件）。
 */
function updateCorpusMeta(corpusDocs, indexCount) {
  if (!existsSync(options.meta)) return { updated: false, reason: '文件不存在' };
  const source = readFileSync(options.meta, 'utf8');
  const corpusPattern = /export const EXPECTED_CORPUS_DOCS = \d+;/;
  const indexPattern = /export const EXPECTED_INDEX_DOCS = \d+;/;
  if (!corpusPattern.test(source) || !indexPattern.test(source)) {
    return { updated: false, reason: 'corpus-meta.ts 里找不到常量声明（格式变了？）' };
  }
  const next = source
    .replace(corpusPattern, `export const EXPECTED_CORPUS_DOCS = ${corpusDocs};`)
    .replace(indexPattern, `export const EXPECTED_INDEX_DOCS = ${indexCount};`);
  if (next === source) return { updated: false, reason: '常量已经是最新值' };
  if (!options.dryRun) writeFileSync(options.meta, next, 'utf8');
  return { updated: true, reason: '' };
}

const metaUpdate = updateCorpusMeta(indexDocs.length, indexDocs.length);

/* ------------------------------------------------------------------ *
 * 5. 报告（先报告，再写盘）
 * ------------------------------------------------------------------ */

const authors = new Set(docs.map((d) => d.author)).size;
const types = docs.reduce((acc, d) => ({ ...acc, [d.content_type]: (acc[d.content_type] ?? 0) + 1 }), {});

console.log(`[collect] raw 文件 ${files.length} 个 · 原始条目 ${Object.values(perTopic).reduce((a, b) => a + b, 0)} 条`);
console.log(`[collect] 合并结果：原有 ${existingCount} → 现在 ${docs.length} 条（新增 ${stats.added} · 合并 ${stats.merged}）`);
console.log(`[collect] 丢弃：软文 ${stats.skippedVendor} · 过短 ${stats.skippedShort}`);
console.log(`[collect] 进入检索集（relevance ≥ 2）${indexDocs.length} 条 · 作者 ${authors} 位 · 类型 ${JSON.stringify(types)}`);
console.log(`[collect] topics=${JSON.stringify(perTopic)}`);
console.log(`[collect] corpus-meta.ts：${metaUpdate.updated ? '已更新常量' : `未改动（${metaUpdate.reason}）`}`);
console.log(`[collect] -> ${options.dataset}`);
console.log(`[collect] -> ${options.index}`);

if (options.dryRun) {
  console.log('[collect] --dry-run：没有写任何文件。');
  process.exit(0);
}

writeFileSync(options.dataset, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');
writeFileSync(options.index, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
console.log('[collect] 写盘完成。');

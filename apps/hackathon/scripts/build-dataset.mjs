/**
 * 把知乎 CLI 采集到的原始 JSON 归一化成前端可直接消费的知识库数据集。
 *
 * 输入：src/zhihu/data/raw/*.json（`zhihu-cli search zhihu` 的原始返回）
 * 输出：src/zhihu/dataset.json
 *
 * 只跑一次（建库时），运行时不依赖知乎 CLI / 不消耗额度。
 * 重新采集后再次执行：node scripts/build-dataset.mjs
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, '..');
const rawDir = join(appRoot, 'src/zhihu/data/raw');
const outFile = join(appRoot, 'src/zhihu/dataset.json');
const indexFile = join(appRoot, 'src/zhihu/index.json');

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
};

const CHINA_HINTS = ['中国', '在华', '来华', '境内', '国内', '入境', '留学生', '外国人在中', '我国'];
const FOREIGN_HINTS = ['意大利', '英国', '加拿大', '美国', '澳洲', '澳大利亚', '日本', '韩国', '德国', '法国', '新加坡', '枫叶卡', '马来西亚', '白俄罗斯', '泰国', '新西兰', '荷兰', '西班牙', '瑞士', '瑞典', '爱尔兰', '海外留学', '出国留学'];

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
  return score;
}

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

const files = existsSync(rawDir) ? readdirSync(rawDir).filter((f) => f.endsWith('.json')) : [];
const byId = new Map();
const perTopic = {};

for (const file of files) {
  const topic = file.replace(/\.json$/, '');
  const config = TOPICS[topic];
  if (!config) continue;
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(join(rawDir, file), 'utf8'));
  } catch {
    continue;
  }
  const items = parsed?.Data?.Items ?? [];
  perTopic[topic] = items.length;

  for (const item of items) {
    const contentId = String(item.ContentID ?? '');
    if (contentId.length === 0) continue;
    const text = clean(item.ContentText);
    if (text.length < 60) continue;

    const existing = byId.get(contentId);
    if (existing) {
      if (!existing.topics.includes(topic)) existing.topics.push(topic);
      existing.relevance = Math.max(existing.relevance ?? 0, relevanceScore(existing, topic));
      for (const id of config.task_ids) {
        if (!existing.task_ids.includes(id)) existing.task_ids.push(id);
      }
      continue;
    }

    const title = String(item.Title ?? '').replace(/\s*-\s*知乎\s*$/, '');
    // 供应商软文（护照阅读器、开户设备之类）对读者没有价值，直接不进库。
    if (/阅读器|解决方案提供商|设备厂商|系统集成|软文/.test(text) && Number(item.VoteUpCount ?? 0) < 5) {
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
      retrieved_at: '2026-12-04',
      source: 'zhihu_search',
    };
    doc.relevance = relevanceScore(doc, topic);
    byId.set(contentId, doc);
  }
}

const docs = [...byId.values()].sort(
  (a, b) => b.ranking_score - a.ranking_score || b.voteup - a.voteup,
);

const dataset = {
  meta: {
    generated_at: new Date().toISOString(),
    provider: '知乎开放平台 · zhihu-cli search zhihu',
    docs: docs.length,
    topics: Object.keys(TOPICS).length,
    note: '真实采集结果快照。RAG 检索只在这份快照上做，运行时不调用知乎接口、不消耗额度。',
  },
  topics: Object.fromEntries(
    Object.entries(TOPICS).map(([key, value]) => [
      key,
      { zh: value.zh, en: value.en, task_ids: value.task_ids, query: value.query, collected: perTopic[key] ?? 0 },
    ]),
  ),
  docs,
};

writeFileSync(outFile, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');

/**
 * 客户端索引：证据库页面只需要「可展示的字段 + 摘要」，不加载 200KB 全文。
 * 只收录 relevance ≥ 2 的条目——语义跑偏的召回（如「意大利居留」「加拿大手机卡」）不进前端。
 */
const index = docs
  .filter((doc) => (doc.relevance ?? 0) >= 2)
  .map((doc) => ({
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

writeFileSync(
  indexFile,
  `${JSON.stringify({ meta: { ...dataset.meta, docs: index.length, full_docs: docs.length, indexed: index.length }, topics: dataset.topics, docs: index }, null, 2)}\n`,
  'utf8',
);

const authors = new Set(docs.map((d) => d.author)).size;
const types = docs.reduce((acc, d) => ({ ...acc, [d.content_type]: (acc[d.content_type] ?? 0) + 1 }), {});
const kept = index.length;
console.log(`docs=${docs.length} kept=${kept} authors=${authors} types=${JSON.stringify(types)}`);
console.log(`topics=${JSON.stringify(perTopic)}`);
console.log(`-> ${outFile}`);
console.log(`-> ${indexFile}`);

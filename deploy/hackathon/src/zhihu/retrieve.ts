import dataset from './dataset.json';
import type { ZhihuDoc } from './types';
import { TASK_KNOWLEDGE_BY_ID } from './curation';

/**
 * 检索层：只在这份「知乎真实内容快照」上做，运行时不访问知乎、不消耗额度。
 *
 * 实现刻意保持可解释：中文按二元组切词 + IDF 加权命中，标题权重 ×3。
 * 比赛演示里，评委会问「为什么引这一条」——可解释比花哨更重要。
 */

/**
 * 检索只覆盖「主题相关度达标」的内容。
 *
 * 知乎搜索会带回「去英国办手机卡」这类语义相近、国家不对的文章；
 * 让它们进入检索，就会出现「留学生怎么办手机卡 → 引用英国攻略」的荒谬引用。
 * 低相关条目留在 dataset.json 存档，但不参与召回。
 */
export const CORPUS = (dataset.docs as unknown as ZhihuDoc[]).filter((doc) => (doc.relevance ?? 0) >= 2);

const BY_ID = new Map(CORPUS.map((doc) => [doc.doc_id, doc]));

export function docById(docId: string): ZhihuDoc | undefined {
  return BY_ID.get(docId);
}

const CJK = /[\u4e00-\u9fa5]/;

/**
 * 中文二元组 + 拉丁词，去掉停用词与单字噪音。
 *
 * 这份停用表是「踩过的坑」：切二元组会切出大量跨词碎片（`怎么办` → `么办`），
 * 而碎片在小语料里出现次数极少、IDF 极高，会被当成最有信息量的词 —— 结果是
 * 一篇讲手机卡的文章因为不含「么办」而被判为不相关。所以疑问/虚词碎片必须显式压掉。
 */
const STOPWORDS = new Set([
  '什么', '怎么', '如何', '可以', '需要', '是否', '哪些', '多少', '为什', '么样',
  '么办', '怎样', '能不', '不能', '有没', '没有', '是不', '不是', '我的', '我是',
  '请问', '一下', '时候', '一个', '这个', '那个', '这些', '那些', '还是', '或者',
  'the', 'and', 'for', 'with', 'how', 'what', 'can', 'are', 'you', 'does',
]);

export function tokenize(text: string): string[] {
  const lowered = text.toLowerCase();
  const tokens: string[] = [];
  // 拉丁词
  for (const word of lowered.match(/[a-z]{2,}/g) ?? []) {
    if (!STOPWORDS.has(word)) tokens.push(word);
  }
  // 中文二元组（按连续汉字段切）
  for (const run of text.match(/[\u4e00-\u9fa5]{2,}/g) ?? []) {
    for (let i = 0; i < run.length - 1; i += 1) {
      const bigram = run.slice(i, i + 2);
      if (!STOPWORDS.has(bigram)) tokens.push(bigram);
    }
  }
  return tokens;
}

let idfCache: Map<string, number> | null = null;

function idf(): Map<string, number> {
  if (idfCache) return idfCache;
  const df = new Map<string, number>();
  for (const doc of CORPUS) {
    const seen = new Set(tokenize(`${doc.title}\n${doc.text}`));
    for (const token of seen) df.set(token, (df.get(token) ?? 0) + 1);
  }
  const total = CORPUS.length;
  const map = new Map<string, number>();
  for (const [token, count] of df) map.set(token, Math.log(1 + total / count));
  idfCache = map;
  return map;
}

function weight(token: string): number {
  return idf().get(token) ?? 1.5;
}

/**
 * 对外暴露词权重：`银行卡` 这类词 IDF 高，`中国`/`办理` 这类泛词 IDF 低。
 * 挑引用句时必须按权重算，否则长文里一句「学生办理居留」就能压过真正讲银行卡的句子。
 */
export function termWeight(token: string): number {
  return weight(token);
}

/**
 * 只返回「语料里真实出现过」的词的权重，否则 null。
 *
 * 为什么需要这个：`weight()` 对未登录词返回一个默认值，用它对提问分词排序时，
 * 「机卡」「行卡」这种语料里从未出现的二元组会排到最前面 —— 结果是核心词门
 * 一根都命中不了、整道门失效。选核心词必须只从已知词里选。
 */
export function knownTermWeight(token: string): number | null {
  return idf().get(token) ?? null;
}

/** 单文档得分：标题命中更值钱，社区共识（赞同）只做轻微加成，不喧宾夺主。 */
function scoreDoc(queryTokens: string[], doc: ZhihuDoc): number {
  const haystack = `${doc.title}\n${doc.text}`.toLowerCase();
  const title = doc.title.toLowerCase();
  let score = 0;
  const seen = new Set<string>();
  for (const token of queryTokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    if (!haystack.includes(token)) continue;
    score += weight(token) * (title.includes(token) ? 3 : 1);
  }
  if (score > 0) {
    score += Math.min(1.5, Math.log1p(doc.voteup) * 0.15);
    score += Math.min(1, doc.relevance * 0.04);
  }
  return score;
}

/** 检索默认阈值。低于它就算「语料里没这条」，宁可少引用也不硬凑。 */
export const SEARCH_MIN_SCORE = 3.2;

/**
 * 最低覆盖率：命中的提问词数 ÷ 提问词总数。
 *
 * 为什么光有分数不够：一次命中也能拿到高分。「哪里可以买到便宜的二手自行车」
 * 因为含「买到」而匹配到一篇讲医疗保险的文章，得分 10.5 —— 比很多真正相关的
 * 文章还高。但它的覆盖率只有 2/12。分数衡量「匹配得多狠」，覆盖率衡量
 * 「这个话题是不是真的在讲这件事」，两个维度缺一不可。
 */
export const MIN_COVERAGE = 0.3;

/** 自由问答检索。`minScore` 用来挡住「全都弱相关」时的强行引用。 */
export function search(
  query: string,
  options: { limit?: number; minScore?: number; minCoverage?: number } = {},
): { doc: ZhihuDoc; score: number; coverage: number; matched: string[] }[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  const minScore = options.minScore ?? SEARCH_MIN_SCORE;
  const minCoverage = options.minCoverage ?? MIN_COVERAGE;
  const unique = [...new Set(tokens)];
  const results = CORPUS.map((doc) => {
    const score = scoreDoc(tokens, doc);
    const haystack = `${doc.title}${doc.text}`.toLowerCase();
    const hits = unique.filter((token) => haystack.includes(token));
    return { doc, score, coverage: hits.length / unique.length, matched: hits.slice(0, 6) };
  })
    .filter((item) => item.score >= minScore && item.coverage >= minCoverage)
    .sort((a, b) => b.score - a.score || b.doc.voteup - a.doc.voteup);

  return results.slice(0, options.limit ?? 4);
}

/** 按任务取人工策展的文档（顺序即权重）。 */
export function docsForTask(taskId: string): ZhihuDoc[] {
  const curated = TASK_KNOWLEDGE_BY_ID.get(taskId);
  if (!curated) return [];
  return curated.doc_ids.map((id) => BY_ID.get(id)).filter((doc): doc is ZhihuDoc => Boolean(doc));
}

/**
 * 给单篇文档算「与这个提问的相关度」，用于策展列表内部重排。
 * 和 `search()` 用同一套打分（IDF + 标题加权），只是不在这里做阈值过滤 ——
 * 阈值由调用方根据「整组最高分」决定，否则策展列表可能被整组清空。
 *
 * 额外返回 `coreHit`：提问里信息量最高的 3 个词命中了几个。
 * 这是防「泛词刷分」的硬门 —— 一篇讲体检居留的长文，靠「学生/中国/办理」
 * 这些泛二元组累加也能拿到不错的分数，但它一个核心词都不含，就不该被引用。
 */
export function relevanceFor(
  query: string,
  doc: ZhihuDoc,
): { score: number; coverage: number; matched: string[]; coreHit: number; coreTerms: string[] } {
  const tokens = tokenize(query);
  if (tokens.length === 0) return { score: 0, coverage: 0, matched: [], coreHit: 0, coreTerms: [] };
  const unique = [...new Set(tokens)];
  const haystack = `${doc.title}${doc.text}`.toLowerCase();
  const hits = unique.filter((token) => haystack.includes(token));
  const coreTerms = unique
    .map((token) => ({ token, w: knownTermWeight(token) }))
    .filter((item): item is { token: string; w: number } => item.w !== null)
    .sort((a, b) => b.w - a.w)
    .slice(0, 3)
    .map((item) => item.token);
  return {
    score: scoreDoc(tokens, doc),
    coverage: hits.length / unique.length,
    matched: hits.slice(0, 6),
    coreHit: coreTerms.filter((token) => haystack.includes(token)).length,
    coreTerms,
  };
}

/** 从原文里挑出与查询最相关的一段，用于引用卡片展示。 */
export function snippet(doc: ZhihuDoc, matched: string[] = [], max = 150): string {
  const sentences = doc.text
    .split(/(?<=[。！？；\n])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 12);

  if (sentences.length === 0) return doc.text.slice(0, max);

  let best = sentences[0] ?? doc.text.slice(0, max);
  let bestHits = -1;
  for (const sentence of sentences) {
    let hits = 0;
    for (const term of matched) if (sentence.toLowerCase().includes(term)) hits += 1;
    if (hits > bestHits) {
      bestHits = hits;
      best = sentence;
    }
  }
  if (best.length > max) return `${best.slice(0, max)}…`;
  return best;
}

export const CORPUS_STATS = {
  docs: CORPUS.length,
  authors: new Set(CORPUS.map((doc) => doc.author)).size,
  topics: Object.keys(dataset.topics).length,
  answers: CORPUS.filter((doc) => doc.content_type === 'Answer').length,
  articles: CORPUS.filter((doc) => doc.content_type === 'Article').length,
  earliest: CORPUS.reduce<string | null>((acc, doc) => {
    if (!doc.created_at) return acc;
    if (!acc) return doc.created_at;
    return doc.created_at < acc ? doc.created_at : acc;
  }, null),
  latest: CORPUS.reduce<string | null>((acc, doc) => {
    if (!doc.created_at) return acc;
    if (!acc) return doc.created_at;
    return doc.created_at > acc ? doc.created_at : acc;
  }, null),
};

export { CJK };

import { CLIENT_DOCS } from './browser';
import { expandAliasTerms } from './aliases';
import { HIGH_RISK_TASKS, HIGH_RISK_TERMS, TASK_KNOWLEDGE_BY_ID } from './curation';
import { containsToken, uniqueTokens, LATIN_TOKEN } from './text-utils';
import type { ZhihuDocIndex } from './types';

/**
 * 离线兜底检索（**纯客户端**）。
 *
 * 为什么需要它：助手的答案完全依赖服务端 `/api/ask`。评审现场只要出现
 * 「沙箱刚被回收、正在冷启动」「网络抖动」「限流 429」「用户手机信号差」，
 * 助手就哑了——用户看到的是一个装死的智能体。这是演示事故里最常见的一种。
 *
 * 但客户端**已经**有语料索引（`index.json`，标题/作者/赞同/摘要/主题/任务标签），
 * 所以离线也能做「标题 + 摘要级」的检索。
 *
 * 【三条不可退让的原则】
 * 1. **降级必须显式标注**：返回 `degraded: true`，UI 必须一眼看得出这是降级结果，
 *    不许用正常答案卡的样式伪装成成功态。
 * 2. **没有全文就不编长答案**：只给「最相关的几条 + 标题 + 作者 + 赞同数 + 原文链接
 *    + 一句摘要」，不生成综述性正文。宁可给线索，不给看似权威的段落。
 * 3. **跑题就直说查不到**：绝不用「沾边」的内容凑数。
 *
 * 【护栏不因降级而放松】高风险问题（签证/居留/工作/医疗）在降级模式下**同样**
 * 必须列出官方入口，并声明「社区经验不代表官方规定」——降级的是**检索能力**，
 * 不是**风险分级**。
 *
 * 【客户端安全的硬约束】本文件**只能**读 `index.json`（经 `browser.ts`），
 * 绝不能 import `retrieve.ts` / `dataset.json`：那会把 200KB 全文打进浏览器 bundle。
 *
 * 【与检索层共用同一套分词口径】停用词表与词边界匹配**不在本文件实现**，
 * 而是 import `./text-utils`（服务端 `retrieve.ts` 也 import 同一份）。
 * 两边各写一份的后果是**静默漂移**：同一个问题在服务端答得出、在兜底里答不出，
 * 用户看到自相矛盾的两次回答。漂移守卫见 `apps/web/test/zhihu-fallback.test.ts`：
 * 它断言两边用的是**同一个 `STOPWORDS` 对象**、**同一个 `containsToken` 函数**，
 * 且对同一批中英问题产出的 token 集合完全一致。
 *
 * 【英文别名表】客户端索引里只有少数条目含拉丁字母，英文提问的
 * `sim`/`card`/`bank`/`account` 在本地索引里 df=0 → 一条都查不出来。
 * `aliases.ts` 是一张**人工策展**的「英文别名 → 中文语料词」映射表，
 * 只做**术语归一**（把英文提问展开成中文语料词再检索），
 * 顶不开跑题闸门，也**不影响服务端**（服务端有全文语料，不需要它）。
 */

/**
 * 再导出一次共享的停用词与词边界实现，供漂移守卫做「对象同一性」断言。
 * 客户端与服务端引用的是**同一个对象**，不是两份看起来一样的表。
 */
export { CHINESE_STOPWORDS, LATIN_STOPWORDS, STOPWORDS, containsToken } from './text-utils';

/* ------------------------------------------------------------------ *
 * 分词与语料词频
 * ------------------------------------------------------------------ */

/**
 * 提问分词：中文二元组 + 拉丁整词，去掉停用词。
 *
 * 实现复用 `text-utils`（与检索层**同一份**），所以两边的 token 口径天然一致。
 *
 * 与 `retrieve.ts` 的 `queryTokens` 的区别：服务端那层**额外**做了跨词碎片清洗
 * （PMI 搭配强度 + 边界稳定性），那套统计需要 200KB 全文语料，不能进浏览器。
 * 碎片的代价由「语料实义词门」兜住——碎片在客户端索引里 df=0，算不上证据。
 *
 * ⚠️ 这里**不做**英文别名展开（那是 `fallbackSearch` 里的独立一步）：
 * 本函数是「分词口径」本身，漂移守卫要断言它与服务端 `tokenize` 产出**完全一致**的
 * token 集合。别名展开属于「检索策略」，混进分词会让那条守卫失去意义。
 */
export function fallbackTokens(text: string): string[] {
  return uniqueTokens(text);
}

/** 客户端索引的文档频率：这个词在多少篇**索引条目**里出现过。 */
let dfCache: Map<string, number> | null = null;

function documentFrequency(): Map<string, number> {
  if (dfCache) return dfCache;
  const df = new Map<string, number>();
  for (const doc of CLIENT_DOCS) {
    const seen = new Set(fallbackTokens(`${doc.title}\n${doc.excerpt}`));
    for (const token of seen) df.set(token, (df.get(token) ?? 0) + 1);
  }
  dfCache = df;
  return df;
}

/**
 * 语料实义词：本地索引里**真实出现过**的词才算证据。
 *
 * 这条是兜底检索的核心闸门：
 * 「哪里买二手自行车」「今天天气怎么样」「推荐个笔记本」——这些提问的每个词
 * 在本地索引里 df 都是 0，也就是说**知乎上没人写过这件事**，
 * 于是本地索引根本没有可给的线索，直接说查不到，而不是拿「沾边」的内容凑数。
 *
 * 【证据从哪来：只用 `index.json` 自己的字段，不碰 `dataset.json`】
 * 服务端用 `knownTermWeight`（需要 200KB 全文语料）判断「这个词在语料里出现过吗」，
 * 客户端用不了。这里改用**本地轻量索引自己算**：
 * 统计每个词在 `CLIENT_DOCS` 的 **title + excerpt** 里出现过多少篇（df）。
 * 之所以能替代全文语料，是因为「词是否在内容里出现过」这件事，
 * 标题与摘要已经足够代表——索引里没有的词，正文里几乎不可能有。
 *
 * 为什么**不**把 `topics`（主题标签）也算进 df：主题名是**分类标签**不是内容，
 * 把 `sim_card` 计入 df 会让 `sim` / `card` 变成「实义词」，
 * 可它们在正文里永远匹配不上——只会在覆盖率的分母里灌水、把真实命中稀释掉。
 * 标签能做的事（限定主题）由任务策展集合承担，不由 df 承担。
 *
 * 【中文二元组为什么要求 df ≥ 2】服务端靠 PMI 搭配强度 + 边界稳定性识别
 * 「跨词碎片」（`生签`、`自行`、`今天`），那套统计需要 200KB 全文语料，
 * 客户端带不进浏览器。客户端只能退一步用**文档频率**当代理：
 * 一个二元组在整个语料里只出现 1 次，几乎必然是更长词的内部碎片；
 * 真正的领域词（`手机` / `居留` / `签证`）都会重复出现。
 * （语料条数会变，所以这里不写死具体篇数——写死就会在扩库后变成假注释。）
 * 真正的领域词（`手机` 9 篇 / `居留` 15 篇 / `签证` 9 篇）都会重复出现。
 *
 * 代价要说清楚：`推荐`（df=1）这种真实但泛用的词会被当成碎片丢掉 →
 * 兜底会说「查不到」而不是给一条弱线索。**这个方向的错误是安全的**：
 * 少给线索 ≠ 给错结论。
 *
 * 【拉丁词为什么 df ≥ 1 就够】拉丁词是按整词切出来的（不存在「切碎的残片」），
 * df=1 只是一个罕见但完整的词，必须允许它当证据——否则英文提问全废。
 */
export function isCorpusTerm(token: string): boolean {
  const count = documentFrequency().get(token) ?? 0;
  if (count === 0) return false;
  if (LATIN_TOKEN.test(token)) return true;
  return count >= MIN_CJK_DF;
}

/** 词的区分度：df 越低越值钱（与 `retrieve.ts` 的 IDF 同口径）。 */
function idf(token: string): number {
  const count = documentFrequency().get(token) ?? 0;
  if (count === 0) return 0;
  return Math.log(1 + CLIENT_DOCS.length / count);
}

/* ------------------------------------------------------------------ *
 * 契约
 * ------------------------------------------------------------------ */

/** 降级原因：谁触发了兜底。 */
export type FallbackReason = 'network' | 'server' | 'rate_limit' | 'timeout';

/** 一条「标题级线索」。 */
export interface FallbackHit {
  doc_id: string;
  title: string;
  author: string;
  voteup: number;
  url: string;
  topics: string[];
  /** 一句摘要（本地索引自带的 excerpt，不是现编的综述）。 */
  excerpt: string;
  matched_terms: string[];
}

export interface FallbackInput {
  question: string;
  locale: 'zh' | 'en';
  task_id?: string | null;
  /** 降级原因（调用方告诉兜底「为什么降级」）。 */
  reason?: FallbackReason;
}

export interface FallbackResult {
  hits: FallbackHit[];
  /** 恒为 true：这个结果**永远**是降级态，UI 不许把它当正常答案渲染。 */
  degraded: true;
  reason: FallbackReason;
  /** 风险等级：降级的是检索能力，不是风险分级。 */
  risk_level: 'high' | 'medium' | 'low';
  /** 官方入口（gov.cn）：高风险必给，低风险「没查到」不给。 */
  official_entry_points: { label: string; url: string; note: string | null }[];
  /** 命中的语料实义词（给用户看「为什么给你这几条」）。 */
  matched_terms: string[];
  /**
   * 中间量（诊断用）：**命中了至少一个实义词、但被「沾边/覆盖率」闸门挡掉**的文档数。
   *
   * 为什么要有这个数：光看「返回 0 条」分不清两种完全不同的情况——
   * 「压根没有候选」（语料里真没这个词）与「有候选但闸门挡住了」。
   * 只有第二种才说明「沾边防线」在**真的**工作。这个量不打分、不进 UI，
   * 只给评估集与单测断言中间量用。
   */
  rejected_count: number;
}

/* ------------------------------------------------------------------ *
 * 阈值
 * ------------------------------------------------------------------ */

/**
 * 覆盖率门槛：命中的语料实义词至少要覆盖提问的多少比例。
 *
 * 分母是**语料实义词**而不是全部提问词：提问里那些本地索引没有的词
 * （「哪里买」「二手」…）本来就不可能有证据，把它们算进分母会让所有问题
 * 都被稀释成 0 覆盖率——这正是服务端用「碎片清洗」解决的问题，
 * 客户端没有全文语料，只能换口径。
 */
const MIN_COVERAGE = 0.3;

/** 中文二元组的最低文档频率（拉丁词不受此限，见 `isCorpusTerm`）。 */
const MIN_CJK_DF = 2;

/** 命中数下限：至少要命中 N 个语料实义词，否则视为「碰巧蹭到」。 */
const MIN_MATCHED_TERMS = 1;

/**
 * 「沾边」防线：一条内容要么**标题命中**，要么**命中 ≥2 个实义词**。
 *
 * 只有一条泛词在摘要里蹭到（比如「今天」出现在一篇讲兼职的文章里），
 * 那不叫「相关」，叫「运气好」。标题命中说明这条内容**就是**在讲这件事。
 */
const MIN_MATCHED_TERMS_WITHOUT_TITLE = 2;

/** 最多给几条：降级态给太多会显得像在硬凑。 */
const MAX_HITS = 3;

/** 标题命中权重（摘要命中权重为 1）。 */
const TITLE_WEIGHT = 3;

/* ------------------------------------------------------------------ *
 * 风险与官方入口
 * ------------------------------------------------------------------ */

/**
 * 风险判定：与服务端 `compose.ts` 的 `riskLevel` **同一套口径**。
 *
 * 降级的是检索能力，**不是**风险分级——高风险问题在降级态下照样只给
 * 「社区经验」+ 官方入口，不许因为「反正查不到」就变成随便说。
 */
export function fallbackRiskLevel(taskId: string | null | undefined, question: string): 'high' | 'medium' | 'low' {
  if (taskId && HIGH_RISK_TASKS.has(taskId)) return 'high';
  const lowered = question.toLowerCase();
  if (HIGH_RISK_TERMS.some((term) => lowered.includes(term.toLowerCase()))) return 'high';
  if (/租房|押金|合同|银行|支付|手机卡|保险/.test(question)) return 'medium';
  return 'low';
}

/**
 * 官方入口：与服务端 `compose.ts` 的 `officialFor` + 风险兜底**同一套口径**。
 *
 * - 任务态：给该任务的官方入口；
 * - 高风险但没有任务上下文：兜底给移民局（与服务端一致）；
 * - 低风险且**没查到**：不给官方入口（低风险引官方渠道是误导，与服务端同一条规则）。
 */
function fallbackOfficial(
  taskId: string | null | undefined,
  risk: 'high' | 'medium' | 'low',
  hasHits: boolean,
): { label: string; url: string; note: string | null }[] {
  const task = taskId ? TASK_KNOWLEDGE_BY_ID.get(taskId) : undefined;
  const official = (task?.official ?? []).map((entry) => ({
    label: entry.label,
    url: entry.url,
    note: entry.note ?? null,
  }));
  if (risk === 'high' && official.length === 0) {
    return [{ label: '国家移民管理局', url: 'https://www.nia.gov.cn/', note: '签证、居留与出入境事项' }];
  }
  if (!hasHits && risk !== 'high') return [];
  return official;
}

/* ------------------------------------------------------------------ *
 * 检索
 * ------------------------------------------------------------------ */

interface ScoredDoc {
  doc: ZhihuDocIndex;
  matched: string[];
  score: number;
  coverage: number;
}

/**
 * 兜底检索：服务端不可用时的「标题级」检索。
 *
 * 流程：
 * 1. 分词 → **英文别名术语归一**（`aliases.ts`：英文别名 → 中文语料词）；
 * 2. 只保留**语料实义词**（本地索引里真实出现过的词）；
 * 3. 一个实义词都没有 → 直接返回空（「知乎上没人写过这件事」）；
 * 4. 任务态：候选集合 = 该任务的人工策展集合（**策展即契约**，结果必然 ⊆ 策展）；
 * 5. 打分：标题命中 ×3、摘要命中 ×1，权重按 IDF；
 * 6. 过滤：命中率不足 → 丢弃（防「沾边」）；
 * 7. 排序：同主题优先 → 赞同数优先 → 分数优先；最多 3 条。
 */
export function fallbackSearch(input: FallbackInput): FallbackResult {
  const reason: FallbackReason = input.reason ?? 'network';
  const question = input.question.trim();
  const taskId = input.task_id ?? null;
  const risk = fallbackRiskLevel(taskId, question);

  const tokens = fallbackTokens(question);
  /**
   * 【英文别名 → 中文语料词】术语归一（`aliases.ts`）。
   *
   * 根因：客户端索引（`index.json`）里只有少数条目含拉丁字母，
   * 于是 `sim` / `card` / `bank` / `account` / `chinese` 的 df **全是 0**
   * →「语料实义词门」把它们全判成「知乎上没人写过这件事」
   * → `How can I get a Chinese SIM card?` 0 条线索、`how to open a bank account
   * in China` 覆盖率 0.25 < 0.3 → 0 条。断网现场用户看到的就是「查不到」。
   *
   * 展开出来的中文词**仍然**要过下面的实义词门（客户端 df ≥ 2），
   * 没命中任何别名的英文词**仍然**按 df=0 处理 —— 别名表顶不开跑题闸门。
   */
  const aliasTerms = expandAliasTerms(question);
  const allTokens = [...new Set([...tokens, ...aliasTerms])];
  // 语料实义词门：本地索引里一个词都没有 → 这件事知乎上没人写过 → 查不到。
  const solid = allTokens.filter((token) => isCorpusTerm(token));

  /**
   * 中间量：命中 ≥1 词却被后续闸门挡掉的文档数（见 `FallbackResult.rejected_count`）。
   * 声明在 `empty()` 之前：早退分支也要带上这个数。
   */
  let rejectedCount = 0;

  const empty = (): FallbackResult => ({
    hits: [],
    degraded: true,
    reason,
    risk_level: risk,
    official_entry_points: fallbackOfficial(taskId, risk, false),
    matched_terms: [],
    rejected_count: rejectedCount,
  });

  if (solid.length === 0) return empty();

  /** 任务态只看策展集合（策展即契约）；自由问答看全部索引。 */
  const curated = taskId ? TASK_KNOWLEDGE_BY_ID.get(taskId)?.doc_ids ?? [] : null;
  const candidates = curated
    ? CLIENT_DOCS.filter((doc) => curated.includes(doc.doc_id))
    : CLIENT_DOCS;

  const scored: ScoredDoc[] = [];
  for (const doc of candidates) {
    const title = doc.title.toLowerCase();
    const body = doc.excerpt.toLowerCase();
    const matched: string[] = [];
    let score = 0;
    let titleHit = false;
    for (const token of solid) {
      const inTitle = containsToken(title, token);
      const inBody = containsToken(body, token);
      if (!inTitle && !inBody) continue;
      matched.push(token);
      if (inTitle) titleHit = true;
      score += idf(token) * (inTitle ? TITLE_WEIGHT : 1);
    }
    if (matched.length < MIN_MATCHED_TERMS) continue;
    // 「沾边」防线：没有标题命中时，至少要命中 2 个实义词。
    if (!titleHit && matched.length < MIN_MATCHED_TERMS_WITHOUT_TITLE) {
      rejectedCount += 1;
      continue;
    }
    const coverage = matched.length / solid.length;
    if (coverage < MIN_COVERAGE) {
      rejectedCount += 1;
      continue;
    }
    scored.push({ doc, matched, score, coverage });
  }

  if (scored.length === 0) return empty();

  /**
   * 主题亲和度：命中词在每个主题上累加 IDF，取最高的那个主题作为「本次提问的主题」。
   *
   * 排序时同主题优先——这与服务端 `search()` 的 `TOPIC_BOOST_FLOOR` 是同一个意图，
   * 只是这里没有全文语料，只能用命中词做近似。
   */
  const affinity = new Map<string, number>();
  for (const item of scored) {
    for (const topic of item.doc.topics) {
      affinity.set(topic, (affinity.get(topic) ?? 0) + item.score);
    }
  }
  let dominantTopic: string | null = null;
  let bestAffinity = 0;
  for (const [topic, value] of affinity) {
    if (value > bestAffinity) {
      bestAffinity = value;
      dominantTopic = topic;
    }
  }

  scored.sort((a, b) => {
    const aSame = dominantTopic !== null && a.doc.topics.includes(dominantTopic) ? 0 : 1;
    const bSame = dominantTopic !== null && b.doc.topics.includes(dominantTopic) ? 0 : 1;
    if (aSame !== bSame) return aSame - bSame;
    if (b.doc.voteup !== a.doc.voteup) return b.doc.voteup - a.doc.voteup;
    return b.score - a.score;
  });

  const hits: FallbackHit[] = scored.slice(0, MAX_HITS).map((item) => ({
    doc_id: item.doc.doc_id,
    title: item.doc.title,
    author: item.doc.author,
    voteup: item.doc.voteup,
    url: item.doc.url,
    topics: item.doc.topics,
    excerpt: item.doc.excerpt,
    matched_terms: item.matched,
  }));

  const matchedTerms = [...new Set(hits.flatMap((hit) => hit.matched_terms))];

  return {
    hits,
    degraded: true,
    reason,
    risk_level: risk,
    official_entry_points: fallbackOfficial(taskId, risk, hits.length > 0),
    matched_terms: matchedTerms,
    rejected_count: rejectedCount,
  };
}

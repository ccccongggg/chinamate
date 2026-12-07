import dataset from './dataset.json';
import type { ZhihuDoc } from './types';
import { HIGH_RISK_TERM_TOPICS, TASK_KNOWLEDGE_BY_ID, TOPIC_RISK } from './curation';
import { containsToken, tokenizeText } from './text-utils';

/**
 * 停用词表与词边界匹配**不再在本文件实现**，统一来自 `./text-utils`。
 *
 * 原因：离线兜底（`fallback.ts`，纯客户端）必须与服务端用**同一套**分词口径，
 * 否则改一边忘另一边就会静默漂移（线上检索与离线兜底对同一个问题判定不同）。
 * 详见 `text-utils.ts` 的文件头注释。
 *
 * 这里仍然把 `containsToken` / `STOPWORDS` 再导出一次，是为了让既有调用方
 * （`compose.ts`、单测、漂移守卫）保持**同一个对象引用**——
 * 漂移守卫断言的就是「两个模块用的是同一个表，而不是两份看起来一样的表」。
 */
export { CHINESE_STOPWORDS, LATIN_STOPWORDS, STOPWORDS, containsToken } from './text-utils';

/**
 * 检索层：只在这份「知乎真实内容快照」上做，运行时不访问知乎、不消耗额度。
 *
 * 实现刻意保持可解释：中文按二元组切词 + IDF 加权命中，标题权重 ×3。
 * 用户一定会问「为什么引这一条」——可解释比花哨更重要。
 *
 * 这一版加了三道**可解释**的相关性闸门（根因分析见 `queryTokens` / `topicsForQuestion`）：
 * 1. 提问词清洗：二元组切词会切出「生签」这种跨词碎片，必须按语料的搭配统计剔掉；
 * 2. 风险主题对齐：签证/续签这类问题只能引签证主题的内容，不能拿《开立银行账户》占位；
 * 3. 主题亲和度：同一个问题里，「讲的是同一件事」的内容往前排。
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

/** 语料里的全部主题（dataset 自带的分类体系，是检索的「话题坐标系」）。 */
export const ALL_TOPICS = Object.keys(dataset.topics);

/** 高风险主题：签证/居留、医保就医、打工实习。 */
export const HIGH_RISK_TOPICS = ALL_TOPICS.filter((topic) => TOPIC_RISK[topic] === 'high');

const CJK = /[一-龥]/;

/* ------------------------------------------------------------------ *
 * 分词：统一走 `text-utils`（与服务端/客户端共用的同一份实现）
 * ------------------------------------------------------------------ */

/**
 * 语料侧切词：中文二元组 + 拉丁整词，去掉停用词。
 *
 * 实现本体在 `text-utils.ts`（与离线兜底共用），这里保留同名导出，
 * 是为了让既有调用方（`compose.ts`、单测）不必改 import 路径。
 *
 * 注意：这是**语料侧**的切词（要统计 IDF、要比对原文），不做碎片清洗；
 * 清洗只发生在提问侧（`queryTokens`）。
 */
export function tokenize(text: string): string[] {
  return tokenizeText(text);
}

/* ------------------------------------------------------------------ *
 * 提问词清洗：把「跨词碎片」从提问里剔掉
 * ------------------------------------------------------------------ */

/**
 * 字符二元组统计。
 *
 * 为什么要字符级统计：中文没有空格，二元组切词一定会切出跨词的碎片。
 * 「学生签证到期怎么续」会被切成 `学生 生签 签证 证到 到期 期怎 么续`，
 * 其中 `生签` 根本不是词——它是「学生|签证」两个词粘在一起的残片。
 * 残片的危害是双重的：
 *   - 它把「覆盖率」的分母灌水（真正相关的文章因此被 0.3 门槛误杀）；
 *   - 它的 IDF 极高（语料里极少出现），于是「留学生签证」里顺带提到的
 *     《外国人如何在中国开立银行账户》会因为命中 `生签` 而拿到高分，
 *     抢走「学生签证到期怎么续」的引用位。
 *
 * 判定「是不是词」用两个互补的语料级证据：
 *   1. **搭配强度（PMI）**：`生签` 在语料里从来不跟「学生」以外的搭配出现，
 *      它和「签」「生」各自独立出现的概率远高于「生签」本身 → 不是词。
 *   2. **边界稳定性**：如果 `生签` 在语料里左边永远是「学」、右边永远是「证」，
 *      说明它只是更长词（学生签证）的内部碎片 → 不是词。
 */
interface BigramStat {
  count: number;
  /** 前一个字符 → 出现次数 */
  left: Map<string, number>;
  /** 后一个字符 → 出现次数 */
  right: Map<string, number>;
}

interface CharStats {
  bigrams: Map<string, BigramStat>;
  /** 以某字符开头的二元组总数 */
  leftTotal: Map<string, number>;
  /** 以某字符结尾的二元组总数 */
  rightTotal: Map<string, number>;
  pairs: number;
}

let charStatsCache: CharStats | null = null;

function buildCharStats(): CharStats {
  const bigrams = new Map<string, BigramStat>();
  const leftTotal = new Map<string, number>();
  const rightTotal = new Map<string, number>();
  let pairs = 0;

  // 标题重复三遍：标题是作者自己写的「这篇文章讲什么」，是最密集的主题信号。
  const text = CORPUS.map((doc) => `${doc.title}\n${doc.title}\n${doc.title}\n${doc.text}`).join('\n');
  const chars = Array.from(text);
  for (let i = 0; i < chars.length - 1; i += 1) {
    const x = chars[i]!;
    const y = chars[i + 1]!;
    const key = x + y;
    let stat = bigrams.get(key);
    if (!stat) {
      stat = { count: 0, left: new Map(), right: new Map() };
      bigrams.set(key, stat);
    }
    stat.count += 1;
    stat.left.set(x, (stat.left.get(x) ?? 0) + 1);
    stat.right.set(y, (stat.right.get(y) ?? 0) + 1);
    leftTotal.set(x, (leftTotal.get(x) ?? 0) + 1);
    rightTotal.set(y, (rightTotal.get(y) ?? 0) + 1);
    pairs += 1;
  }
  return { bigrams, leftTotal, rightTotal, pairs };
}

function charStats(): CharStats {
  if (!charStatsCache) charStatsCache = buildCharStats();
  return charStatsCache;
}

/**
 * 搭配强度阈值（PMI）。
 *
 * 取 2.5 是踩过阈值的经验值：语料里真词（申请 5.8 / 手机 5.2 / 居留 4.8 / 机卡 3.2）
 * 都在 3 以上；跨词碎片（生签 1.2 / 自行 2.2 / 要注 2.3）都在 2.5 以下。
 */
export const MIN_COLLOCATION_PMI = 2.5;

/** 出现这么多次的二元组一定是真词，不参与碎片判定（低频样本的统计噪声太大）。 */
const FREQUENT_BIGRAM_COUNT = 8;

/** 二元组的搭配强度；语料里没出现过返回 null。 */
export function collocationPmi(token: string): number | null {
  const stats = charStats();
  const stat = stats.bigrams.get(token);
  if (!stat) return null;
  const x = token[0]!;
  const y = token[1]!;
  const left = stats.leftTotal.get(x) ?? 0;
  const right = stats.rightTotal.get(y) ?? 0;
  if (left === 0 || right === 0) return null;
  return Math.log((stat.count * stats.pairs) / (left * right));
}

/** 二元组在语料里是否「永远只出现在更长词内部」（左右两侧都固定有邻居）。 */
function isInteriorFragment(token: string): boolean {
  const stat = charStats().bigrams.get(token);
  if (!stat || stat.count < 2) return false;
  const leftFixed = Math.max(...stat.left.values()) >= stat.count;
  const rightFixed = Math.max(...stat.right.values()) >= stat.count;
  return leftFixed && rightFixed;
}

/**
 * 判断提问里的一个二元组是不是「跨词碎片」。
 *
 * 语料里完全没出现过的组合（`么续`、`证到`）**不算碎片**：它们要留在覆盖率的分母里，
 * 因为「这个说法在知乎上根本没人提过」正是「语料讲不了这件事」的信号，
 * 是「哪里买二手自行车」这类问题必须拒答的依据。
 *
 * ⚠️ **不要因为「低频」就放行**（2026-12-05 踩过的坑）。
 *
 * 我一度加过一条「`count < 2` 的组合不判碎片」的规则，理由是：
 * PMI 是**频率统计**，组合只出现 1 次时 PMI 必然很低，会把「火车」「高铁」这类
 * **真词**误判成碎片（「怎么买火车票」召不回任何内容）。
 *
 * 结果它引入了**严重回归**：`学生签证到期怎么续` 的命中主题从
 * `visa_residence_permit` 变成了 `bank_account` —— 正是当初 P1 修掉的那个
 * 「问签证却引用银行账户」的 bug，被这条规则重新放了出来
 * （单测 `单主题问题不许回退` 第一时间变红）。
 *
 * 正确解法不是放宽碎片判定，而是**给三字组合加兜底重试**
 * （见 `search` 与 `trigramTokens`）：二元组够用时行为逐条不变，
 * 只有原本「一条都召不回」的场景才启用三字组合。
 *
 * 教训：**多余的低风险改动本身就是风险**。碎片清洗与主题对齐是耦合的，
 * 动它必须连带验证主题判定，不能只看「多召回了什么」。
 */
function isFragment(token: string): boolean {
  const stat = charStats().bigrams.get(token);
  if (!stat) return false; // 语料里没这个组合：不是碎片，但也不可匹配
  if (stat.count >= FREQUENT_BIGRAM_COUNT) return false; // 高频二元组基本都是真词
  if (isInteriorFragment(token)) return true; // 内部碎片（判定自带 count ≥ 2 门槛）
  const pmi = collocationPmi(token);
  return pmi !== null && pmi < MIN_COLLOCATION_PMI;
}

/**
 * 提问侧的分词：与语料侧 `tokenize` 的区别是**剔除了跨词碎片**。
 *
 * 语料侧必须用原始二元组（要统计 IDF、要比对原文），提问侧必须清洗，
 * 否则碎片会同时污染「覆盖率分母」和「命中分数」。
 *
 * ⚠️ 额外加入**语料里真实出现过的三字组合**（2026-12-05 新增）。
 *
 * 为什么需要：二元组切分**根本表达不了三字词**。
 * 「火车票」在语料里被切成「火车」+「车票」，而「火车」因为**永远**出现在
 * 「买…票」中间，被 `isInteriorFragment` 判成「火车票」的内部碎片 → 提问侧被剔除。
 * 结果是「怎么买火车票」一个 token 都不剩，检索直接返回 0 条——
 * 而语料里明明有一篇《想知道外国人在中国买火车票怎么买 需要用身份证什么的吗?》。
 *
 * 这不是个例，而是**结构性**的：任何只在「XX+字」这种固定搭配里出现的词
 * （火车票/身份证/银行卡/居留证…）都会这样。而「银行」「行卡」能工作，
 * 只因为「银行」在语料里也能独立出现（左右邻居不固定）。
 *
 * 修法：**语料里存在过的三字组合，作为一个额外的 token**。
 * - 命中判定用 `containsToken`（子串），语料侧不需要改切词方式；
 * - 三字组合**只在语料里真实出现过**时才加入 → 跑题问题的三字组合
 *   （「买二手」「手自行」）在语料里不存在，天然进不来；
 *
 * ⚠️ **只在二元组被剔光时才启用**（2026-12-05 修正）。
 * 第一版是「并入」——把三字组合无条件加进提问分词，结果**打破了覆盖率语义**：
 * 「学生签证到期怎么续」里「生签证」「签证到」「期怎么」这类三字组合在语料里
 * 存在、于是进了分母，却不在目标文档里命中 → 覆盖率被稀释到 0.3 以下 →
 * 一个本来能答的问题变成拒答（评估集 `zh-visa-renew-01` 变红）。
 *
 * 改成「**兜底**」后语义就干净了：二元组够用时行为**逐条不变**，
 * 只有原本「一个 token 都不剩、直接返回 0 条」的场景才启用三字组合。
 * 这正是它该干的活——把「问不到」的变成「问得到」，而不是重排既有排序。
 */
export function queryTokens(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of tokenize(text)) {
    if (seen.has(token)) continue;
    seen.add(token);
    if (isFragment(token)) continue;
    result.push(token);
  }
  return result;
}

/**
 * 提问里的**三字组合**（语料里真实存在过的那些）。
 *
 * 为什么需要它：二元组切分**根本表达不了三字词**。
 * 「火车票」在语料里被切成「火车」+「车票」，而「火车」因为**永远**出现在
 * 「买…票」中间，被 `isInteriorFragment` 判成「火车票」的内部碎片 → 提问侧被剔除。
 * 结果是「怎么买火车票」召不回任何内容——而语料里明明有一篇
 * 《想知道外国人在中国买火车票怎么买 需要用身份证什么的吗?》。
 *
 * 这不是个例，而是**结构性**的：任何只在「XX+字」这种固定搭配里出现的词
 * （火车票/身份证/银行卡/居留证…）都会这样。而「银行」「行卡」能工作，
 * 只因为「银行」在语料里也能独立出现（左右邻居不固定）。
 *
 * 三字组合**只在语料里真实出现过**时才返回 → 跑题问题的三字组合
 * （「买二手」「手自行」）在语料里不存在，天然进不来。
 *
 * ⚠️ **它只是 `search()` 的兜底重试**，不是无条件并入提问分词：
 * 无条件并入会打破覆盖率语义（「学生签证到期怎么续」里的「生签证」「签证到」
 * 进了分母却不命中 → 覆盖率被稀释 → 本来能答的问题变成拒答）。
 * 兜底重试则对既有行为**逐条不变**。
 */
export function trigramTokens(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const df = trigramFrequency();
  for (const gram of chineseTrigrams(text)) {
    if (seen.has(gram)) continue;
    if (!df.has(gram)) continue; // 语料里没这个三字组合：不是证据
    seen.add(gram);
    result.push(gram);
  }
  return result;
}

/**
 * 连续汉字段里的三字组合。
 *
 * 只在**服务端**用（不进 `text-utils.ts`）：客户端兜底读的是 180 字摘要，
 * 三字组合在那边没有意义，还会平白增加 bundle 体积。
 */
function chineseTrigrams(text: string): string[] {
  const result: string[] = [];
  for (const run of text.match(/[一-龥]{3,}/g) ?? []) {
    for (let i = 0; i + 3 <= run.length; i += 1) result.push(run.slice(i, i + 3));
  }
  return result;
}

/** 三字组合的文档频率（语料里出现过多少篇）。 */
let trigramCache: Map<string, number> | null = null;

function trigramFrequency(): Map<string, number> {
  if (trigramCache) return trigramCache;
  const df = new Map<string, number>();
  for (const doc of CORPUS) {
    const seen = new Set(chineseTrigrams(`${doc.title}\n${doc.text}`));
    for (const gram of seen) df.set(gram, (df.get(gram) ?? 0) + 1);
  }
  trigramCache = df;
  return df;
}

/* ------------------------------------------------------------------ *
 * 词权重与打分
 * ------------------------------------------------------------------ */

let dfCache: Map<string, number> | null = null;
let idfCache: Map<string, number> | null = null;

/** 文档频率：这个词在多少篇文档里出现过。 */
function documentFrequency(): Map<string, number> {
  if (dfCache) return dfCache;
  const df = new Map<string, number>();
  for (const doc of CORPUS) {
    const seen = new Set(tokenize(`${doc.title}\n${doc.text}`));
    for (const token of seen) df.set(token, (df.get(token) ?? 0) + 1);
    // 三字组合一并计入：它们是提问侧的合法 token，必须有 IDF 权重，
    // 否则 `knownTermWeight` 会返回 null → 被当成「语料里没这个词」而丢掉。
    for (const gram of chineseTrigrams(`${doc.title}\n${doc.text}`)) {
      df.set(gram, (df.get(gram) ?? 0) + 1);
    }
  }
  dfCache = df;
  return df;
}

function idf(): Map<string, number> {
  if (idfCache) return idfCache;
  const df = documentFrequency();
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

/**
 * 单文档得分：标题命中更值钱，社区共识（赞同）只做轻微加成，不喧宾夺主。
 *
 * 两条硬约束（英文路径的误引就是从这两条漏出来的）：
 * 1. **语料里没出现过的词不能当证据**。`weight()` 对未登录词会返回一个默认权重，
 *    那等于让「hand」「card」这种语料里根本没有的词白拿分。语料没有 = 不可能有证据。
 *    （严格说：未登录词本来也匹配不上任何文档，这行是同一原则的显式表达，
 *    真正的防线仍是下面第 2 条 + 提问侧的英文功能词表。）
 * 2. **拉丁词必须按词边界命中**（见 `containsToken`），否则 `is` 会命中
 *    `Registration`、`card` 会命中 `Mastercard`。
 */
function scoreDoc(queryTokens: string[], doc: ZhihuDoc): number {
  const haystack = `${doc.title}\n${doc.text}`.toLowerCase();
  const title = doc.title.toLowerCase();
  let score = 0;
  const seen = new Set<string>();
  for (const token of queryTokens) {
    if (seen.has(token)) continue;
    seen.add(token);
    const w = knownTermWeight(token);
    if (w === null) continue; // 语料里没有这个词：不能算命中
    if (!containsToken(haystack, token)) continue;
    score += w * (containsToken(title, token) ? 3 : 1);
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
 *
 * 分母用的是**清洗后**的提问词：碎片已经被剔掉，语料里从没出现过的说法仍然保留
 * 在分母里（那正是「知乎上没人写过这件事」的证据）。
 */
export const MIN_COVERAGE = 0.3;

/* ------------------------------------------------------------------ *
 * 泛词单点召回闸门（P1-12）
 * ------------------------------------------------------------------ */

/**
 * 泛词的文档频率下限（占检索集的比例）。
 *
 * 「外国」「学生」「中国」这类词在知乎语料里几乎每篇都有，IDF 低但**仍够越过
 * 覆盖率与最低分门槛**：问「留学生」时「留学」「学生」两个词 100% 覆盖所有
 * 兼职文档，于是三条引用全是兼职；问「外国人」则全是住宿登记。
 * 25% 是实测分界：签证(15/53)、学生(21/53)、外国(39/53) 都在线上，
 * 手机(12/53)、行卡(10/53)、看病(6/53) 都在线下。
 */
export const GENERIC_DF_RATIO = 0.25;

/**
 * 泛词的主题纯度上限。
 *
 * 光看 df 会把「住宿」「宿登」「登记」也判成泛词（16~14/53），但它们
 * 在 accommodation_registration 的纯度是 0.50~0.67——用户问的就是这件事，
 * 该答。加上纯度上限后，只有「到处都出现、又不专属于任何一个主题」的词
 * 才算泛词：外国 0.21 / 学生 0.33 / 留学 0.38 / 签证 0.27 / 护照 0.23。
 */
export const GENERIC_TOPIC_PURITY_CEILING = 0.4;

/** 这个词是不是「高 df + 低主题专属度」的泛词。 */
export function isGenericToken(token: string): boolean {
  const df = documentFrequency().get(token);
  if (df === undefined) return false; // 语料里没有 = 不是语料泛词
  if (df / CORPUS.length < GENERIC_DF_RATIO) return false;
  for (const topic of ALL_TOPICS) {
    if (maxTopicPurity([token], topic) >= GENERIC_TOPIC_PURITY_CEILING) return false;
  }
  return true;
}

/**
 * 只有一个泛词、没有具体诉求的输入（「留学生」「外国人」）。
 *
 * 判据：语料已知词**全部**是泛词，且提问里**没有**语料未登录词。
 * 后一条是关键：`学生签证到期怎么续` 的分词里 `证到`/`期怎`/`么续`
 * 在语料中 df=0，它们留在覆盖率分母里正是「用户在问一件具体的事」的信号；
 * 而 `留学生` 的两个词都命中、且都泛 → 检索层返回 0 条，交给 compose 走
 * 「查不到 + 请换更具体的问法」的拒答文案。
 *
 * ⚠️ 不要改成「只要全是泛词就拒答」：`学生签证到期怎么续` 的已知词
 * 学生(0.33)/签证(0.27) 也都低于纯度上限，会把它一起误杀（评估集
 * `zh-visa-renew-01` 变红）。也不要放宽碎片判定来解这个问题——
 * 那条路会把「问签证 → 引用银行账户」的老 bug 放出来（见 §5.9 的教训）。
 */
export function isVagueQuery(tokens: string[]): boolean {
  const known = tokens.filter((token) => knownTermWeight(token) !== null);
  if (known.length === 0) return false; // 完全没有语料信号，交给既有门槛处理
  if (known.length !== tokens.length) return false; // 有未登录词 = 具体诉求
  return known.every((token) => isGenericToken(token));
}

/**
 * 英文泛词闭类表。
 *
 * 中文泛词可以用 df/主题纯度统计，英文提问不行：语料几乎全是中文，
 * `international` / `students` 在语料里 df=0，`isVagueQuery` 会因为
 * 「没有语料已知词」直接放行 → 服务端按词面命中中文片段，给外国人返回中文引用。
 * 所以英文路径用**闭类词**判定：只有整句都是「人/地点/泛指」时才算泛问。
 *
 * 闭类之外的词（sim / bank / visa / bicycle / weather …）一律不算泛词，
 * 原有的跑题闸门照常工作。
 */
const ENGLISH_GENERIC_TERMS = new Set([
  'international',
  'student',
  'students',
  'foreigner',
  'foreigners',
  'foreign',
  'expat',
  'expats',
  'china',
  'chinese',
  'people',
  'person',
  'arrival',
  'arrive',
  'living',
  'life',
  'newcomer',
  'newcomers',
  'here',
  'there',
  'help',
  'question',
  'anything',
  'something',
  'things',
  'stuff',
  'want',
  'need',
  'know',
  'tell',
]);

/** 英文泛词单点输入（「international students」「foreigners in China」）。 */
export function isVagueEnglishQuery(question: string): boolean {
  const words = tokenize(question);
  return words.length > 0 && words.every((word) => ENGLISH_GENERIC_TERMS.has(word));
}

/* ------------------------------------------------------------------ *
 * 主题亲和度：回答「讲的是不是这件事」
 * ------------------------------------------------------------------ */

/** 每个主题下每个词出现过多少篇文档。 */
let topicDfCache: Map<string, Map<string, number>> | null = null;

function topicDf(): Map<string, Map<string, number>> {
  if (topicDfCache) return topicDfCache;
  const map = new Map<string, Map<string, number>>();
  for (const topic of ALL_TOPICS) {
    const counts = new Map<string, number>();
    for (const doc of CORPUS.filter((item) => item.topics.includes(topic))) {
      for (const token of new Set(tokenize(`${doc.title}\n${doc.text}`))) {
        counts.set(token, (counts.get(token) ?? 0) + 1);
      }
    }
    map.set(topic, counts);
  }
  topicDfCache = map;
  return map;
}

/**
 * 词的「主题纯度」：这个词有多大比例出现在该主题的文档里。
 *
 * 例：`护照` 在 visa_residence_permit 主题的纯度很高；而 `银行` 在 bank_account
 * 主题纯度接近 1、在别的主题接近 0。纯度 × IDF 就是一个「这个词有多指向这个话题」的度量。
 */
function topicPurity(token: string, topic: string): number {
  const df = documentFrequency().get(token);
  if (!df) return 0;
  const inTopic = topicDf().get(topic)?.get(token) ?? 0;
  if (inTopic === 0) return 0;
  return Math.min(1, inTopic / df);
}

/**
 * 提问 → 各主题的亲和度。
 *
 * 用「词的主题纯度 × IDF」加权求和：既看这个词有多稀有（稀有词更能定位话题），
 * 也看它有多专属于某个主题（`银行卡` 属于支付/银行，`续签` 属于签证/居留）。
 */
export function topicAffinity(tokens: string[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const topic of ALL_TOPICS) {
    let sum = 0;
    for (const token of tokens) {
      const w = knownTermWeight(token);
      if (w === null) continue;
      sum += w * topicPurity(token, topic);
    }
    result.set(topic, sum);
  }
  return result;
}

/** 主题亲和度的加成下限：主题对不上时仍保留 55% 的分数，避免「一刀切」误杀。 */
export const TOPIC_BOOST_FLOOR = 0.55;

/**
 * 主题亲和度的**相对命中阈值**：一个主题的亲和度要达到「本次提问最高亲和度」的
 * 25%，才算「被这次提问命中」。
 *
 * 为什么要有它（多主题口径的判据）：
 * 旧口径是「单一主导主题」——`ratio = bestAffinity / maxAffinity`，
 * 于是「办手机卡**和**银行卡要注意什么」里，问了**两个**主题，
 * 第二个主题的文档（bank_account）明明 raw 分比第三名还高，
 * 却因为「不是主导主题」被打了折（0.728），硬生生被挤出前 3 条引用。
 * 那不是相关性判断，是「只能有一个主角」的假设。
 *
 * 新口径是「**提问命中的主题集合**」：文档只要属于被提问命中的**任一**主题，
 * 就享受**同等**加成；不属于任何一个命中主题的，才按原逻辑打折或淘汰。
 *
 * 25% 这个阈值的作用是**把「顺带沾一点」的主题剔出去**：
 * 「手机卡」这个词在 bank_account 主题里也出现过（`卡` 字面重合），
 * 但它的纯度远低于 sim_card → 纯度低的沾边主题不会进命中集合，
 * 于是「问签证」不会因为「续签」里带个「签」就把银行主题拉进来。
 */
export const HIT_TOPIC_MIN_RATIO = 0.25;

/**
 * 主题亲和度的**词面归属阈值**：非主导主题还必须「拥有」提问里的某个词，
 * 即该词在这个主题里的纯度 ≥ 35%，才算「被提问命中」。
 *
 * 为什么光靠相对阈值不够（实测）：
 * 「学生签证到期怎么续」的亲和度分布是 `visa=0.755 / part_time_work=0.715`——
 * 几乎并列。原因是「签证」这个词在语料里**真的**也大量出现在打工实习类内容里
 * （实习签注、居留转工签…），语料层面的纯度只有 0.27 vs 0.20。
 * 只用相对阈值（25%）会把 `part_time_work` 也算成「被命中」，
 * 于是一个**单主题**问题的命中集合被撑成 5 个主题 —— 那不是「多主题提问」，
 * 是词面重合造成的假多主题。
 *
 * 加上词面归属这一条之后：
 * - 「办手机卡**和**银行卡」：payment 的行卡纯度 0.60、bank_account 的银行纯度 0.40
 *   → 两个**真的被问到**的主题都在命中集合里（这正是要修的那个问题）；
 * - 「学生签证到期怎么续」：part_time_work 的最高纯度只有 0.33 → 不在命中集合，
 *   单主题问题的 ratio 指纹与旧口径**完全一致**（不发生任何回退）。
 */
export const HIT_TOPIC_MIN_PURITY = 0.35;

/**
 * 提问词在某个主题上的**最大纯度**（0~1）：这个主题「拥有」提问里的几个词？
 *
 * 例：「办手机卡和银行卡要注意什么」里，`机卡` 在 sim_card 的纯度是 1.00
 * （这个词只出现在手机卡主题的内容里），`行卡` 在 payment 是 0.60。
 */
export function maxTopicPurity(tokens: string[], topic: string): number {
  let max = 0;
  for (const token of tokens) {
    const purity = topicPurity(token, topic);
    if (purity > max) max = purity;
  }
  return max;
}

/**
 * 提问命中的主题集合。
 *
 * 判据：
 * 1. **主导主题必然命中**：亲和度最高的主题就是「这次提问问的是什么」，
 *    它一定算命中（哪怕它同时也被 `allowedTopics` 白名单排除掉——那说明
 *    白名单已经先一步拦住了它，加成与否无所谓）。
 * 2. **相对阈值**：非主导主题的亲和度要 ≥ `maxAffinity × HIT_TOPIC_MIN_RATIO`，
 *    剔掉「顺带沾一点」的主题。
 * 3. **词面归属**：非主导主题还必须拥有提问里的某个词
 *    （纯度 ≥ `HIT_TOPIC_MIN_PURITY`），否则它只是「词面重合」，不是「被问到」。
 * 4. **白名单交集**：`allowedTopics`（本次提问允许引用的主题）之外的主题
 *    本来就不许被引用，不该享受加成。
 *
 * @param tokens 提问分词（`queryTokens` 的结果）。
 * @param affinity 预计算的亲和度表；不传就自己算一份。
 * @param allowedTopics 本次提问允许引用哪些主题（不传表示不限制）。
 */
export function hitTopics(
  tokens: string[],
  affinity?: Map<string, number>,
  allowedTopics?: string[],
): Set<string> {
  const scores = affinity ?? topicAffinity(tokens);
  const allowed = allowedTopics ? new Set(allowedTopics) : null;

  // 最高亲和度只在「允许引用」的主题里算：高风险路径的白名单就是主题宇宙，
  // 拿白名单外的主题当基准会让相对阈值失去意义。
  let maxAffinity = 0;
  for (const [topic, value] of scores) {
    if (allowed && !allowed.has(topic)) continue;
    if (value > maxAffinity) maxAffinity = value;
  }

  const result = new Set<string>();
  if (maxAffinity <= 0) return result;

  for (const [topic, value] of scores) {
    if (allowed && !allowed.has(topic)) continue;
    if (value <= 0) continue;
    if (value === maxAffinity) {
      result.add(topic);
      continue;
    }
    if (value < maxAffinity * HIT_TOPIC_MIN_RATIO) continue;
    if (maxTopicPurity(tokens, topic) < HIT_TOPIC_MIN_PURITY) continue;
    result.add(topic);
  }
  return result;
}

/**
 * 一篇文档实际拿到的亲和度比例（0~1），即 `boosted = score × (FLOOR + (1-FLOOR) × ratio)` 里的 ratio。
 *
 * 口径（**提问命中的主题集合**）：
 * - 文档属于**任一**命中主题 → `ratio = 1`（同等加成，不打折）；
 * - 不属于任何命中主题 → 按旧逻辑 `bestAffinity / maxAffinity` 打折。
 *
 * 单独导出是为了让「多主题口径」这件事**可被直接断言**（单测与评估集都打它），
 * 而不是只能从最终排序里间接看出来。
 */
export function boostRatio(
  doc: ZhihuDoc,
  affinity: Map<string, number>,
  hit: ReadonlySet<string>,
): number {
  if (hit.size > 0 && doc.topics.some((topic) => hit.has(topic))) return 1;
  let maxAffinity = 0;
  for (const value of affinity.values()) {
    if (value > maxAffinity) maxAffinity = value;
  }
  if (maxAffinity <= 0) return 0;
  const bestAffinity = Math.max(...doc.topics.map((topic) => affinity.get(topic) ?? 0));
  return bestAffinity / maxAffinity;
}

/**
 * 提问能引用哪些主题（**风险主题对齐**）。
 *
 * 根因：护栏判「高风险」是按词判的（签证/居留/护照/医保…），而引用是按词面相似度排的。
 * 两套口径不一致，就会出现「问签证续签、引用《外国人如何在中国开立银行账户》」——
 * 那篇文章只是顺带提了一句「中国签证」，词面上像，话题上完全不是。
 *
 * 修法不是给「续签」硬编码几条文档，而是把**主题**对齐：
 * 提问里出现高风险词 → 只能引该词所属主题的内容；没指名主题但整体是高风险
 * → 只能引高风险主题的内容（低风险话题的中性攻略不足以支撑签证/居留/医保结论）。
 */
export function topicsForQuestion(
  question: string,
  risk: 'high' | 'medium' | 'low',
): string[] {
  const lowered = question.toLowerCase();
  const mapped = new Set<string>();
  for (const [term, topics] of Object.entries(HIGH_RISK_TERM_TOPICS)) {
    if (topics.length === 0) continue;
    if (!lowered.includes(term.toLowerCase())) continue;
    for (const topic of topics) mapped.add(topic);
  }
  if (mapped.size > 0) return [...mapped];
  if (risk === 'high') return HIGH_RISK_TOPICS;
  return ALL_TOPICS;
}

/* ------------------------------------------------------------------ *
 * 检索
 * ------------------------------------------------------------------ */

export interface SearchOptions {
  limit?: number;
  minScore?: number;
  minCoverage?: number;
  /** 允许引用哪些主题；不传表示不限制。 */
  allowedTopics?: string[];
}

export interface SearchHit {
  doc: ZhihuDoc;
  /** 词面得分（阈值判定用这个）。 */
  score: number;
  /** 主题亲和度加权后的排序分。 */
  boosted: number;
  coverage: number;
  matched: string[];
}

/**
 * 自由问答检索。`minScore` 用来挡住「全都弱相关」时的强行引用。
 *
 * ⚠️ 三字组合**兜底重试**（2026-12-05 新增）。
 *
 * 二元组切分表达不了三字词（「火车票」被切成「火车」+「车票」，而「火车」被判
 * 「火车票」的内部碎片而剔除），于是这类问题**一个 token 都不剩**、直接返回 0 条。
 * 修法不是把它们无条件塞进提问分词（那会稀释覆盖率、把能答的问题变成拒答），
 * 而是：**先用二元组检索；如果一条都没召回，才用三字组合重试一次**。
 *
 * 于是语义非常干净：既有行为**逐条不变**（只有原本返回 0 条的场景会变化），
 * 而「问不到」的场景变成「问得到」。
 */
export function search(
  query: string,
  options: SearchOptions = {},
): SearchHit[] {
  // 先挡泛词，再决定要不要走三字组合兜底——否则兜底会把同一个泛词
  // 换一种切法重新召回兼职/住宿登记内容。
  const tokens = queryTokens(query);
  if (isVagueQuery(tokens) || isVagueEnglishQuery(query)) return [];
  const hits = searchByTokens(tokens, options);
  if (hits.length > 0) return hits;
  // 兜底重试：二元组一条都没召回，才试三字组合。
  const grams = trigramTokens(query);
  if (grams.length === 0) return [];
  return searchByTokens(grams, options, true);
}

/**
 * 按给定的 token 集合检索（`search` 的主体）。
 *
 * @param requireTitleHit 只在**三字组合兜底**路径上为 true：
 *   要求至少有一个 token 出现在文档**标题**里。
 *
 *   为什么兜底路径要额外这么严：兜底重试会让**跑题问题**也「有救」——
 *   「推荐笔记本电脑」的「笔记本」在语料里也出现过，兜底一开就召回了
 *   一篇顺带提到电脑的文章（评估集 `zh-oor-laptop-01` 变红）。
 *
 *   区分点很干净：**「火车票」出现在标题里**（这篇文章就是在讲买火车票），
 *   而「笔记本」只在正文里顺带出现。文章标题里有这个词，
 *   才说明「它讲的正是这件事」——三字组合是长词，标题命中才是强证据。
 */
function searchByTokens(
  tokens: string[],
  options: SearchOptions,
  requireTitleHit = false,
): SearchHit[] {
  if (tokens.length === 0) return [];
  // 泛词单点输入（留学生/外国人）没有具体诉求：一条都不召回，
  // 让 compose 走「我不会猜 + 换个更具体的问法」的拒答路径。
  if (isVagueQuery(tokens)) return [];
  const minScore = options.minScore ?? SEARCH_MIN_SCORE;
  const minCoverage = options.minCoverage ?? MIN_COVERAGE;
  const allowed = options.allowedTopics;

  const affinity = topicAffinity(tokens);
  /**
   * **提问命中的主题集合**（多主题口径）：本次提问同时问了几个主题，
   * 这几个主题的文档就享受**同等**加成；不属于任何一个命中主题的才打折。
   * 详见 `hitTopics` 的注释（这里曾用「单一主导主题」口径，导致
   * 「办手机卡**和**银行卡」里的 bank_account 文档被压到第 4 位）。
   */
  const hit = hitTopics(tokens, affinity, allowed);

  const hits: SearchHit[] = [];
  for (const doc of CORPUS) {
    if (allowed && !doc.topics.some((topic) => allowed.includes(topic))) continue;
    /**
     * 安全网（**当前实现下冗余**）：命中集里至少要有一个「语料实义词」。
     *
     * 说清楚它到底管不管用：在当前实现里，提问分词（`queryTokens`）与语料索引
     * 用的是**同一张停用词表**、同一套切词，所以「能在文档里匹配上的词」必然
     * 也进了语料索引 → 这道门恒真，撤掉它评估集与单测都不会变红
     * （变异 M3 已实测）。它真正的价值是**兜底**：万一将来提问侧不再过滤停用词，
     * 或者语料侧换了切词口径，这道门还能挡住「整句都是功能词」的提问。
     *
     * 英文路径真正在起作用的两道防线是：
     * 1. `LATIN_STOPWORDS`（英文功能词闭类表）——功能词根本进不了提问分词；
     * 2. `containsToken` 的词边界匹配——`is`/`in`/`hand` 不会蹭进
     *    `Registration`/`handling`。
     * 这两道各有单测钉住（`apps/web/test/zhihu-retrieve.test.ts`），
     * 评估集则钉住**结果**（英文跑题问题 0 引用）。
     */
    const haystack = `${doc.title}\n${doc.text}`.toLowerCase();
    const matched = tokens.filter((token) => containsToken(haystack, token));
    if (requireTitleHit && !tokens.some((token) => containsToken(doc.title.toLowerCase(), token))) {
      continue;
    }
    if (!matched.some((token) => knownTermWeight(token) !== null)) continue;
    const score = scoreDoc(tokens, doc);
    if (score < minScore) continue;
    const coverage = matched.length / tokens.length;
    if (coverage < minCoverage) continue;
    const ratio = boostRatio(doc, affinity, hit);
    const boosted = score * (TOPIC_BOOST_FLOOR + (1 - TOPIC_BOOST_FLOOR) * ratio);
    hits.push({ doc, score, boosted, coverage, matched: matched.slice(0, 6) });
  }

  hits.sort((a, b) => b.boosted - a.boosted || b.doc.voteup - a.doc.voteup);
  return hits.slice(0, options.limit ?? 4);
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
  /**
   * 与 `searchByTokens` 同口径（三字兜底那条「检索能召回、任务态拿不到」的教训）：
   * 泛词单点输入在任务态也不许靠策展列表硬凑出引用。
   */
  const queryWords = queryTokens(query);
  if (isVagueQuery(queryWords) || isVagueEnglishQuery(query)) {
    return { score: 0, coverage: 0, matched: [], coreHit: 0, coreTerms: [] };
  }
  const haystack = `${doc.title}${doc.text}`.toLowerCase();
  const base = relevanceFromTokens(queryWords, doc, haystack, false);
  /**
   * **三字组合兜底**（与 `search` 对齐）。
   *
   * 任务态的打分口径必须和检索口径一致，否则会出现「检索能召回、任务态却拿不到」
   * 这种自相矛盾：问「落地之后怎么买火车票」，`search` 通过三字组合兜底召回了
   * 《想知道外国人在中国买火车票怎么买…》，而 `relevanceFor`（二元组口径）
   * 给同一篇文档只有 2.59 分，低于 `SEARCH_MIN_SCORE=3.2` → 被 cutoff 掉 →
   * 任务态一条引用都不给。
   *
   * 取「两种口径里 score 更高者」：二元组够用时行为**逐条不变**。
   * 三字组合口径额外要求**标题命中**（与 `search` 的兜底路径同规矩），
   * 避免任务态选中只在正文里顺带提到该词的文章。
   */
  const grams = trigramTokens(query);
  if (grams.length === 0) return base;
  const alt = relevanceFromTokens(grams, doc, haystack, true);
  return alt.score > base.score ? alt : base;
}

/** 按给定 token 集合给单篇文档打分（`relevanceFor` 的内部实现）。 */
function relevanceFromTokens(
  tokens: string[],
  doc: ZhihuDoc,
  haystack: string,
  requireTitleHit: boolean,
): { score: number; coverage: number; matched: string[]; coreHit: number; coreTerms: string[] } {
  if (tokens.length === 0) return { score: 0, coverage: 0, matched: [], coreHit: 0, coreTerms: [] };
  const title = doc.title.toLowerCase();
  const hits = tokens.filter((token) => containsToken(haystack, token));
  if (requireTitleHit && !tokens.some((token) => containsToken(title, token))) {
    return { score: 0, coverage: 0, matched: [], coreHit: 0, coreTerms: [] };
  }
  const coreTerms = tokens
    .map((token) => ({ token, w: knownTermWeight(token) }))
    .filter((item): item is { token: string; w: number } => item.w !== null)
    .sort((a, b) => b.w - a.w)
    .slice(0, 3)
    .map((item) => item.token);
  return {
    score: scoreDoc(tokens, doc),
    coverage: hits.length / tokens.length,
    matched: hits.slice(0, 6),
    coreHit: coreTerms.filter((token) => containsToken(haystack, token)).length,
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

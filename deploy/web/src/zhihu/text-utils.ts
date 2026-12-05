/**
 * 纯文本工具：停用词表、分词、词边界匹配。
 *
 * 【为什么必须单独抽一个模块（而不是各写一份）】
 * 检索层（`retrieve.ts`，服务端，依赖 `dataset.json` 全文）与离线兜底
 * （`fallback.ts`，纯客户端，只能读 `index.json`）必须用**同一套**停用词与
 * 词边界口径：
 *
 * - 两份表各写一份 → 改一边忘了另一边 → **静默漂移**：线上检索认为
 *   「where 是功能词」而离线兜底认为它是内容词，同一个问题在服务端答得出、
 *   在兜底里答不出，用户看到的是自相矛盾的两次回答；
 * - 两份表哪怕只差一个词（`where`）→ 英文路径「蹭词误引」的漏洞就会在
 *   兜底侧复活（`is` 蹭进 `Registration`、`card` 蹭进 `Mastercard`）。
 *
 * 所以这里只放**不依赖语料**的纯函数，服务端与客户端 import **同一份**。
 *
 * 【硬约束】本文件**不得** import `dataset.json` / `retrieve.ts`：
 * 它必须能进浏览器 bundle（离线兜底要用），一旦把 200KB 全文语料拖进来，
 * `/zh/evidence` 的 First Load 会肉眼可见地涨。
 */

/**
 * 中文停用词。
 *
 * 这份停用表是「踩过的坑」：切二元组会切出大量跨词碎片（`怎么办` → `么办`），
 * 而碎片在小语料里出现次数极少、IDF 极高，会被当成最有信息量的词 —— 结果是
 * 一篇讲手机卡的文章因为不含「么办」而被判为不相关。所以疑问/虚词碎片必须显式压掉。
 */
export const CHINESE_STOPWORDS: ReadonlySet<string> = new Set([
  '什么', '怎么', '如何', '可以', '需要', '是否', '哪些', '多少', '为什', '么样',
  '么办', '怎样', '能不', '不能', '有没', '没有', '是不', '不是', '我的', '我是',
  '请问', '一下', '时候', '一个', '这个', '那个', '这些', '那些', '还是', '或者',
]);

/**
 * 英文功能词表（闭类，不是话题关键词）。
 *
 * 为什么英文必须单独有一张表：这份语料 99% 是中文，英文只出现在少量双语标题和
 * 英文段落里。英文功能词（`where` / `is` / `in` / `to`）会**偶然**出现在这些段落里，
 * 而它们的 IDF 极高（语料里只出现 1~5 篇 → IDF 3~4），一命中就能越过
 * `SEARCH_MIN_SCORE=3.2`，覆盖率也轻松越过 0.3 —— 于是
 * 「where can I buy a second-hand bicycle」会引用到《外国人住宿登记政策》。
 *
 * 这张表只装**语法功能词**（冠词、介词、连词、助动词、代词、疑问词）和少数
 * 泛用轻动词（get / go / best / near…）。它与话题无关，所以换任何一批语料都还成立；
 * 反过来，「自行车」「签证」这类**内容词**绝不能进这张表——那才是硬编码糊问题。
 */
export const LATIN_STOPWORDS: ReadonlySet<string> = new Set([
  // 冠词 / 限定词
  'a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her',
  'its', 'our', 'their', 'any', 'some', 'no', 'all', 'each', 'every', 'both',
  // 代词
  'i', 'me', 'we', 'us', 'you', 'he', 'him', 'she', 'they', 'them', 'it',
  'mine', 'ours', 'yours', 'theirs', 'myself', 'yourself', 'itself',
  // 介词
  'of', 'in', 'on', 'at', 'by', 'for', 'from', 'with', 'without', 'within', 'into',
  'onto', 'to', 'about', 'above', 'below', 'over', 'under', 'after', 'before',
  'between', 'during', 'through', 'until', 'while', 'per', 'via', 'near', 'upon',
  'against',
  // 连词 / 副词
  'and', 'or', 'but', 'nor', 'so', 'yet', 'if', 'then', 'than', 'because',
  'although', 'though', 'since', 'unless', 'while', 'whereas', 'also', 'too',
  'very', 'just', 'only', 'again', 'further', 'once', 'here', 'there', 'now',
  // 疑问词
  'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how',
  // 助动词 / be 动词
  'be', 'been', 'being', 'am', 'is', 'are', 'was', 'were', 'do', 'does', 'did',
  'done', 'have', 'has', 'had', 'can', 'could', 'shall', 'should', 'will',
  'would', 'may', 'might', 'must', 'ought',
  // 泛用轻动词与形容词
  'get', 'got', 'go', 'went', 'make', 'made', 'take', 'took', 'say', 'said',
  'see', 'saw', 'know', 'knew', 'want', 'need', 'use', 'used', 'best', 'good',
  'thing', 'things', 'way', 'ways', 'time', 'times', 'day', 'days', 'year',
  'years', 'people', 'person',
]);

/** 两张表的合集：服务端与客户端用的是**同一个对象**（漂移守卫会断言这一点）。 */
export const STOPWORDS: ReadonlySet<string> = new Set([
  ...CHINESE_STOPWORDS,
  ...LATIN_STOPWORDS,
]);

/* ------------------------------------------------------------------ *
 * 词命中：拉丁词必须按词边界匹配
 * ------------------------------------------------------------------ */

/** 拉丁词（英文/拼音等连续字母），需要按词边界匹配。 */
export const LATIN_TOKEN = /^[a-z]{2,}$/;

/** 词边界正则缓存：拉丁词的匹配要重新编译，用 Map 缓存住。 */
const latinPatternCache = new Map<string, RegExp>();

function latinPattern(token: string): RegExp {
  let pattern = latinPatternCache.get(token);
  if (!pattern) {
    // token 来自 `[a-z]{2,}`，本身不含正则元字符；这里仍然转义一次以防将来放宽规则。
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    pattern = new RegExp(`(?<![a-z0-9_])${escaped}(?![a-z0-9_])`, 'i');
    latinPatternCache.set(token, pattern);
  }
  return pattern;
}

/**
 * 判断一段文本里是否**真的**出现了这个词。
 *
 * 为什么拉丁词不能直接用 `includes`：
 * 子串匹配会让 2~4 个字母的功能词「蹭」进长单词里——
 * `hand` 命中 `handling`、`is`/`in` 命中 `Registration`（还是**标题**里）、
 * `card` 命中 `cards`/`Mastercard`。这些命中既不真实、又不带任何主题信息，
 * 却因为 IDF 极高而直接推高分数，让「where can I buy a second-hand bicycle」
 * 引用到《外国人住宿登记政策》。
 *
 * 中文二元组不需要这层：`tokenizeText` 已经把连续汉字段切成了**全部**相邻二元组，
 * 所以「文本里含这个二元组」⟺「这个二元组是该文档的一个词」，
 * 子串语义与词语义在中文侧本来就一致。
 */
export function containsToken(haystack: string, token: string): boolean {
  if (LATIN_TOKEN.test(token)) return latinPattern(token).test(haystack);
  return haystack.includes(token);
}

/**
 * 中文二元组 + 拉丁词，去掉停用词与单字噪音。
 *
 * 注意：这是**语料侧**的切词（要统计 IDF、要比对原文），不做碎片清洗；
 * 清洗只发生在提问侧（`retrieve.ts` 的 `queryTokens`）。
 *
 * 拉丁词按**整词**切（连字符会切开：`second-hand` → `second` + `hand`），
 * 中文按**连续汉字段**切二元组。
 */
export function tokenizeText(text: string): string[] {
  const lowered = text.toLowerCase();
  const tokens: string[] = [];
  // 拉丁词
  for (const word of lowered.match(/[a-z]{2,}/g) ?? []) {
    if (!STOPWORDS.has(word)) tokens.push(word);
  }
  // 中文二元组（按连续汉字段切）
  for (const run of text.match(/[一-龥]{2,}/g) ?? []) {
    for (let i = 0; i < run.length - 1; i += 1) {
      const bigram = run.slice(i, i + 2);
      if (!STOPWORDS.has(bigram)) tokens.push(bigram);
    }
  }
  return tokens;
}

/** `tokenizeText` 的去重版（兜底检索用它；顺序保持首次出现顺序）。 */
export function uniqueTokens(text: string): string[] {
  return [...new Set(tokenizeText(text))];
}

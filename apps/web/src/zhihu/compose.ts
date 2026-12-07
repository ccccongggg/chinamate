import type { AnswerMode, Divergence, ZhihuAnswer, ZhihuCitation, ZhihuDoc } from './types';
import { HIGH_RISK_TASKS, HIGH_RISK_TERMS, TASK_KNOWLEDGE_BY_ID } from './curation';
import {
  CORPUS,
  MIN_COVERAGE,
  SEARCH_MIN_SCORE,
  containsToken,
  docsForTask,
  isVagueEnglishQuery,
  isVagueQuery,
  knownTermWeight,
  queryTokens,
  relevanceFor,
  search,
  snippet,
  termWeight,
  tokenize,
  topicsForQuestion,
} from './retrieve';
import { liveConfig, liveSearch, type LiveHit } from './live';
import enSummaries from './en-summaries.json';

/** 与客户端共用的英文摘要表：英文模式引用卡片只展示英文，不把中文原文塞给外国人。 */
const EN_SUMMARIES = enSummaries as Record<string, { title_en: string; summary_en: string }>;
const CJK_NAME = /[\u4e00-\u9fff]/;
/** 英文界面不展示中文作者名（外国人也读不了），统一成可核对的通用署名。 */
function englishAuthor(name: string): string {
  return CJK_NAME.test(name) ? 'Zhihu user' : name;
}

/**
 * 纯问候/寒暄：不该走「查不到」的拒答话术，也不该去检索。
 * 用户截图里的 `hello` 就掉进了旧文案（2026-12-05 反馈）。
 */
const GREETING =
  /^(?:(?:hi|hello|hey)(?: there)?|good (?:morning|afternoon|evening)|你好|您好|嗨|哈喽|早上好|下午好|晚上好|在吗)[\s!！。,.?？~～]*$/i;

function isGreeting(question: string): boolean {
  return GREETING.test(question.trim());
}

/** 实时结果缓存：同一天内重复提问不该重复烧额度（免费档搜索只有 10 次/天）。 */
const LIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const liveCache = new Map<string, { at: number; docs: ZhihuDoc[]; transport: 'live-cli' | 'live-http' }>();

const CHINA_HINT = /中国|在华|来华|境内|国内|入境|留学生|外国人在中|我国/;
const FOREIGN_ONLY = /意大利|英国|加拿大|美国|澳洲|澳大利亚|日本|韩国|德国|法国|新加坡|马来西亚|白俄罗斯/;

/** 实时召回同样要过「是不是讲中国」这道关，否则引用会跑偏。 */
function keepLiveHit(hit: LiveHit): boolean {
  const haystack = `${hit.title}${hit.text}`;
  if (!CHINA_HINT.test(haystack)) return false;
  if (FOREIGN_ONLY.test(hit.title) && !CHINA_HINT.test(hit.title)) return false;
  return true;
}

function toDoc(hit: LiveHit, taskId: string | null): ZhihuDoc {
  return {
    doc_id: `live_${hit.content_id}`,
    content_id: hit.content_id,
    topics: [],
    task_ids: taskId ? [taskId] : [],
    title: hit.title,
    url: hit.url,
    author: hit.author,
    author_headline: hit.author_headline,
    author_badge: '',
    content_type: hit.content_type,
    voteup: hit.voteup,
    comments: hit.comments,
    created_at: hit.created_at,
    ranking_score: 0,
    text: hit.text,
    numeric_claims: [],
    retrieved_at: new Date().toISOString(),
    source: 'zhihu_live',
    relevance: 10,
  };
}

/** 尝试走实时通道；任何失败都静默回退快照——演示不能因为额度用完就挂。 */
async function tryLive(
  question: string,
  taskId: string | null,
): Promise<{ docs: ZhihuDoc[]; transport: 'live-cli' | 'live-http' } | null> {
  if (!liveConfig().enabled) return null;
  const key = `${taskId ?? '-'}::${question}`;
  const cached = liveCache.get(key);
  if (cached && Date.now() - cached.at < LIVE_CACHE_TTL_MS) {
    return { docs: cached.docs, transport: cached.transport };
  }

  const result = await liveSearch(question, 5);
  if (!result.ok) {
    console.warn(`[zhihu] live search unavailable (${result.transport}): ${result.error}`);
    return null;
  }
  const transport = result.transport === 'cli' ? 'live-cli' : 'live-http';
  const docs = result.hits.filter(keepLiveHit).map((hit) => toDoc(hit, taskId));
  liveCache.set(key, { at: Date.now(), docs, transport });
  return { docs, transport };
}

/**
 * 判定与表达分离（沿用华伴主产品的架构铁律）：
 *
 *   判定层（本文件上半部分，纯函数、可测）
 *     ├─ 检索命中哪几条
 *     ├─ risk_level 与 answer_mode
 *     ├─ citations / divergence / guardrail
 *     └─ draft answer（确定性文案）
 *   表达层（polish，可选 LLM）
 *     └─ 只拿得到 draft 与已选引用，无权新增事实、数字或步骤
 *
 * 因此 LLM 不通、超时、乱答，都不会改变结论与引用——最坏情况是句子更生硬。
 */

interface ComposeInput {
  question: string;
  locale: 'zh' | 'en';
  taskId?: string | null;
}

const DAY_CLAIM = /(\d{1,3})\s*(?:个)?(?:自然)?天内?|(\d{1,2})\s*个工作日内?/g;

/** 从多条内容的数字断言里找出「说法不一致」的时限。 */
function detectDivergence(docs: ZhihuDoc[], locale: 'zh' | 'en'): Divergence | null {
  // 「30天」「30 天内」「30个自然日」是同一种说法，必须先归一化再比较，
  // 否则会把同义表述误报成「社区分歧」——那比不提示更糟。
  const normalize = (raw: string): { key: string; days: number } | null => {
    const compact = raw.replace(/\s+/g, '');
    const num = Number(compact.match(/\d+/)?.[0] ?? '');
    if (!Number.isFinite(num) || num <= 0) return null;
    const isWorkday = compact.includes('工作日');
    const isMonth = compact.includes('月');
    const days = isWorkday ? num : isMonth ? num * 30 : num;
    return { key: `${days}天`, days };
  };

  const claims = new Map<string, string>();
  for (const doc of docs.slice(0, 3)) {
    for (const match of doc.text.matchAll(DAY_CLAIM)) {
      const normalized = normalize(match[0]);
      if (!normalized) continue;
      if (!claims.has(normalized.key)) claims.set(normalized.key, match[0].replace(/\s+/g, ''));
    }
  }

  if (claims.size < 2) return null;
  const values = [...claims.values()].slice(0, 4);
  return {
    kind: 'timeline',
    values,
    note:
      locale === 'zh'
        ? `知乎上对时限的说法不一致（${values.slice(0, 3).join(' / ')}），这恰恰说明个人经验不能替代官方规定。`
        : `Sources disagree on the deadline (${values.slice(0, 3).join(' / ')}). Community experience is not a substitute for the official rule.`,
  };
}

/** 挑一句信息量足的原文（优先含数字/动作的那句），保证引用不空洞。 */
function pickSentence(doc: ZhihuDoc, matched: string[]): string {
  const sentences = doc.text
    .split(/(?<=[。！？；\n])/)
    .map((sentence) => sentence.replace(/\s+/g, ' ').trim())
    .filter((sentence) => sentence.length >= 24 && sentence.length <= 160)
    .filter((sentence) => /[，。；：]/.test(sentence));
  if (sentences.length === 0) return snippet(doc, matched, 120);
  const scored = sentences.map((sentence, index) => {
    let score = 0;
    // 按词权重算，不是按命中个数算：命中「银行卡」远比命中「中国」「办理」有价值。
    for (const term of matched) if (sentence.includes(term)) score += termWeight(term) * 0.6;
    if (/\d/.test(sentence)) score += 1;
    if (/需要|必须|可以|材料|办理|登记|准备/.test(sentence)) score += 0.8;
    score -= index * 0.15;
    return { sentence, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]!.sentence;
}

function riskLevel(taskId: string | null | undefined, question: string): 'high' | 'medium' | 'low' {
  if (taskId && HIGH_RISK_TASKS.has(taskId)) return 'high';
  const lowered = question.toLowerCase();
  if (HIGH_RISK_TERMS.some((term) => lowered.includes(term.toLowerCase()))) return 'high';
  if (/租房|押金|合同|银行|支付|手机卡|保险/.test(question)) return 'medium';
  return 'low';
}

function officialFor(taskId: string | null | undefined) {
  const task = taskId ? TASK_KNOWLEDGE_BY_ID.get(taskId) : undefined;
  return (task?.official ?? []).map((entry) => ({
    label: entry.label,
    url: entry.url,
    note: entry.note ?? null,
  }));
}

function citationsFrom(
  items: { doc: ZhihuDoc; matched: string[] }[],
  locale: 'zh' | 'en',
): ZhihuCitation[] {
  return items.map((item, index) => {
    const en = locale === 'en' ? EN_SUMMARIES[item.doc.doc_id] : undefined;
    return {
      doc_id: item.doc.doc_id,
      n: index + 1,
      title: en?.title_en ?? item.doc.title,
      url: item.doc.url,
      author: en ? englishAuthor(item.doc.author) : item.doc.author,
      author_headline: en ? '' : item.doc.author_headline,
      content_type: item.doc.content_type,
      voteup: item.doc.voteup,
      snippet: en?.summary_en ?? pickSentence(item.doc, item.matched),
      matched_terms: item.matched,
    };
  });
}

function buildDraft(
  mode: AnswerMode,
  citations: ZhihuCitation[],
  divergence: Divergence | null,
  locale: 'zh' | 'en',
  hasOfficial: boolean,
  vagueQuestion: string | null = null,
  greeting = false,
): string {
  const zh = locale === 'zh';

  if (mode === 'insufficient_source') {
    if (greeting) {
      return zh
        ? '你好，我是小伴。你想了解来华后的哪件事？比如签证居留、住宿登记、手机卡、银行卡、交通出行、看病就医、打工实习。\n\n直接说一句你的具体情况（所在城市、身份、要办的事和时间）就行。'
        : "Hi, I'm Xiao Ban. What would you like help with? For example: visa and residence permit, accommodation registration, SIM card, bank account, transport, healthcare, or part-time work.\n\nJust tell me a bit about your situation (your city, status, what you need to do and when).";
    }
    /**
     * 泛词单点输入先**引导用户把话说具体**，而不是把「知识库没有可靠内容」摆在最前面。
     * 用户反馈（2026-12-05）：问「留学生」时，他需要的是「你想了解哪方面？」的追问，
     * 不是一句查不到就结束。这里仍不编答案、不硬凑引用，只是把拒答的重心从
     * 「我没有」改成「你补一句，我就能查」。
     */
    if (vagueQuestion !== null) {
      return zh
        ? `你这个问题范围有点大，我先不替你猜。你想具体了解「${vagueQuestion}」的哪方面？比如签证居留、住宿登记、手机卡、银行卡、交通出行、看病就医、打工实习。\n\n补一句你的具体情况（所在城市、身份、要办的事和时间），我再按知乎上的真实内容给你带引用的回答；也可以换一个更具体的问法。`
        : `That is a bit broad for me to answer reliably. What would you like to know about "${vagueQuestion}"? For example: visa and residence permit, accommodation registration, SIM card, bank account, transport, healthcare, or part-time work.\n\nAdd a bit of context (your city, status, what you need to do and when), and I will look it up in the Zhihu knowledge base with citations. You can also ask a more specific question.`;
    }
    if (!hasOfficial) {
      // 查不到 + 非高风险：只说「不知道」，不往官方渠道引（低风险引了就是误导）。
      return zh
        ? '这个问题我还没查到能直接回答的内容，也不想替你猜。\n\n可以补充一句具体情况（所在城市、身份、要办的事和时间），或者换一个更具体的问法；也可以去「知乎知识」页翻真实原文。'
        : "I don't have enough to answer that reliably yet, and I won't guess.\n\nAdd a bit of context (your city, status, what you need to do and when), or ask a more specific question. You can also browse the original posts in the Zhihu KB tab.";
    }
    // 查不到 + 高风险：这类事本来就该走官方渠道，必须把人引过去。
    return zh
      ? '这个问题我还没查到能直接回答的可靠经验，不会替你猜。\n\n这类事情一定要看官方渠道：下方给了对应入口，办理前请以官方页面为准。'
      : "I don't have reliable community evidence for this yet, and I won't guess.\n\nUse the official channels listed below; the official page always wins.";
  }

  const lines: string[] = [];

  if (mode === 'community_experience_only') {
    lines.push(
      zh
        ? '这是高风险事项：下面只是知乎用户分享的个人经验，**不代表官方规定**，不能作为办事依据。'
        : 'This is a high-risk matter. What follows is personal experience from Zhihu users, **not an official rule**, and must not be used as a basis for action.',
    );
  } else {
    lines.push(
      zh
        ? '知乎上对这个问题的讨论，主要集中在下面几条可执行的经验：'
        : 'Here is what Zhihu users actually say about this — the actionable part:',
    );
  }

  for (const citation of citations.slice(0, 3)) {
    lines.push(
      zh
        ? `[${citation.n}] @${citation.author}（赞同 ${citation.voteup}）提到：${citation.snippet}`
        : `[${citation.n}] @${citation.author} (${citation.voteup} upvotes) wrote: ${citation.snippet}`,
    );
  }

  if (divergence) {
    lines.push(divergence.note);
  }

  lines.push(
    zh
      ? '以上是社区经验。具体时限、材料、费用以官方最新公布为准——不同城市、不同学校、不同国籍都可能不一样。'
      : 'That is community experience. Deadlines, documents and fees follow the latest official notice — they vary by city, school and nationality.',
  );

  return lines.join('\n\n');
}

/**
 * 模型配置：`ZHIHU_AI_*` 优先，回落到项目通用的 `AI_*`。
 * 回落到通用的原因：不该为了「复用已有的 key」而让部署多维护一套变量。
 */
function aiConfig(): { baseUrl: string; apiKey: string; model: string; disableThinking: boolean } | null {
  // 用 `||` 而不是 `??`：`??` 只在 undefined 时回落，而「变量存在但为空串」是
  // 「显式关掉」的意思——用 `??` 的话，`ZHIHU_AI_API_KEY=''` 会把 `AI_API_KEY`
  // 挡在门外，模型永远不启用（评估集清空环境变量后就是这样）。
  const baseUrl = (process.env.ZHIHU_AI_BASE_URL || process.env.AI_BASE_URL || '').trim();
  const apiKey = (process.env.ZHIHU_AI_API_KEY || process.env.AI_API_KEY || '').trim();
  if (!baseUrl || !apiKey) return null;
  return {
    baseUrl,
    apiKey,
    model: (process.env.ZHIHU_AI_MODEL || process.env.AI_MODEL || '').trim() || 'deepseek-flash',
    disableThinking: (process.env.AI_DISABLE_THINKING ?? '').trim() === 'true',
  };
}

/**
 * 关闭思考的参数字典各家不同（DeepSeek 用 `thinking.type`，百炼用 `enable_thinking`）。
 * 传错不报错、只被静默忽略，结果是「以为关了，其实还在烧思维链」。
 */
function thinkingOff(baseUrl: string): Record<string, unknown> {
  let host = '';
  try {
    host = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    host = baseUrl.toLowerCase();
  }
  return host.includes('deepseek') ? { thinking: { type: 'disabled' } } : { enable_thinking: false };
}

/**
 * 数字守卫：模型最爱"顺手补一个数字"。凡是 draft 里没有出现、又不是 `[n]` 引用编号的
 * 数字，一律视为新增事实 → 整段润色作废，回退确定性文案。
 * 判定在代码里做，不靠 prompt 乞求。
 *
 * 导出是为了让评估集能**直接证明**这道守卫在生效（而不是靠"这次恰好没编"）。
 */
export function inventedNumbers(draft: string, text: string): boolean {
  const collect = (input: string) =>
    new Set((input.replace(/\[\d+\]/g, ' ').match(/\d+(?:\.\d+)?/g) ?? []).map((n) => n.replace(/^0+(?=\d)/, '')));
  const allowed = collect(draft);
  for (const number of collect(text)) {
    if (!allowed.has(number)) return true;
  }
  return false;
}

/** 可选表达层：只改措辞，不许新增事实。 */
async function polish(draft: string, locale: 'zh' | 'en'): Promise<{ text: string; used: 'off' | 'used' | 'fallback' }> {
  const config = aiConfig();
  if (!config) return { text: draft, used: 'off' };
  const { baseUrl, apiKey, model } = config;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.ZHIHU_AI_TIMEOUT_MS ?? 12000));
  try {
    const body: Record<string, unknown> = {
      model,
      temperature: 0.2,
      max_tokens: Number(process.env.ZHIHU_AI_MAX_TOKENS ?? 420),
      messages: [
        {
          role: 'system',
          content: [
            '你在为一个「把知乎内容整理成可执行清单」的产品做文字润色。',
            `输出语言：${locale === 'zh' ? '简体中文' : 'English'}。`,
            '硬规则：',
            '1) 只能改写措辞，不得新增原文没有的事实、数字、材料、步骤、建议；',
            '2) 必须保留 [1][2] 这类引用编号，且编号与对应内容不得调换；',
            '3) 不得删除「不代表官方规定 / 以官方为准」这类边界表述；',
            '4) 不要加标题、不要用 Markdown 列表，只输出自然段落，总长不超过 260 字。',
          ].join('\n'),
        },
        { role: 'user', content: draft },
      ],
    };
    if (config.disableThinking) Object.assign(body, thinkingOff(baseUrl));

    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      console.warn(`[zhihu/ai] HTTP ${response.status}; 回退确定性文案`);
      return { text: draft, used: 'fallback' };
    }
    const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const text = payload.choices?.[0]?.message?.content?.trim();
    if (!text || text.length < 20) return { text: draft, used: 'fallback' };
    // 引用编号被模型吞掉时直接回退，宁可句子生硬也不能丢溯源。
    if (!/\[\d\]/.test(text) && /\[\d\]/.test(draft)) return { text: draft, used: 'fallback' };
    // 数字守卫：模型最爱干的事就是"顺手补个数字"。凡是 draft 里没有、且不是引用编号的数字，一律判为幻觉。
    if (inventedNumbers(draft, text)) {
      console.warn('[zhihu/ai] 检测到模型新增数字；回退确定性文案');
      return { text: draft, used: 'fallback' };
    }
    return { text, used: 'used' };
  } catch {
    return { text: draft, used: 'fallback' };
  } finally {
    clearTimeout(timer);
  }
}

/** 任务策展文档本身不参与排序，但仍要算出它命中了提问的哪些词（展示用）。 */
function matchedTerms(doc: ZhihuDoc, question: string): string[] {
  if (question.length < 2) return [];
  const haystack = `${doc.title}${doc.text}`.toLowerCase();
  return [...new Set(queryTokens(question))]
    .filter((token) => containsToken(haystack, token))
    .slice(0, 6);
}

/** 主入口：给一个问题，返回带引用的结构化答案。 */
export async function answerZhihuQuestion(input: ComposeInput): Promise<ZhihuAnswer> {
  const startedAt = Date.now();
  const question = input.question.trim();
  const taskId = input.taskId ?? null;
  const risk = riskLevel(taskId, question);
  /** 泛词单点输入：拒答文案要走「追问具体诉求」分支（判据见 `isVagueQuery`）。 */
  const greeting = isGreeting(question);
  const vagueQuestion =
    !greeting && (isVagueQuery(queryTokens(question)) || isVagueEnglishQuery(question))
      ? question
      : null;

  /**
   * 风险主题对齐：这次提问**能引哪些主题**。
   * 根因见 `retrieve.ts` 的 `topicsForQuestion`——护栏按词判风险、引用按词面排，
   * 两套口径不一致才会出现「问签证续签、引用《开立银行账户》」。
   */
  const allowedTopics = topicsForQuestion(question, risk);

  // 1) 检索：任务上下文优先（人工策展），再补自由检索结果
  const picked: { doc: ZhihuDoc; matched: string[] }[] = [];
  const seen = new Set<string>();

  if (taskId) {
    const taskQuery = TASK_KNOWLEDGE_BY_ID.get(taskId);
    const taskTokens = question.length > 1 ? question : (taskQuery?.label_zh ?? '');
    /**
     * 策展列表是「这个任务下值得引用的文档」，等于**引用白名单**：
     * 人工逐条确认过「这些内容确实在讲这个任务」，所以任务态只引白名单内的文档。
     * 自由检索在任务态只当"基准尺"用——回答「这件事知乎上到底有没有人写过」，
     * 不作为引用来源；否则一次自由检索就能把白名单外的跨主题内容塞进答案。
     */
    const curated = docsForTask(taskId).map((doc, index) => ({ doc, index, ...relevanceFor(question, doc) }));
    const freeHits = search(`${taskTokens} ${question}`, { limit: 6, allowedTopics });
    const globalBest = Math.max(
      freeHits.reduce((max, hit) => Math.max(max, hit.score), 0),
      curated.reduce((max, item) => Math.max(max, item.score), 0),
    );
    const cutoff = Math.max(SEARCH_MIN_SCORE, globalBest * 0.55);
    const questionTokens = new Set(tokenize(question));
    const taskNameHit = tokenize(`${taskQuery?.label_zh ?? ''} ${taskQuery?.label_en ?? ''}`).filter((token) =>
      questionTokens.has(token),
    ).length;
    /**
     * 什么时候允许"按任务策展顺序直接答"？
     * 只有当提问**没法判断话题**时才允许——也就是提问里一个语料已知词都没有
     * （"这个任务该怎么做""接下来呢"）。
     * 一旦提问里有语料已知词却没命中任何策展文档，说明用户在问别的事
     * （例如在「打工」任务下问「哪里买二手自行车」），这时**必须返回"查不到"**：
     * 硬凑策展文档会引用到保险、医院这种毫不相干的内容，
     * 这比承认没有更糟，而且直接违背「与其编一条，不如去官方渠道」的产品原则。
     */
    const hasCorpusSignal = tokenize(question).some((token) => knownTermWeight(token) !== null);
    const askingAboutTask = taskNameHit >= 2 || (question.length <= 12 && !hasCorpusSignal);
    const relevant =
      globalBest >= SEARCH_MIN_SCORE
        ? curated.filter((item) => item.score >= cutoff && item.coverage >= MIN_COVERAGE)
        : askingAboutTask
          ? curated
          : [];
    relevant.sort((a, b) => b.score - a.score || a.index - b.index);

    for (const item of relevant) {
      picked.push({ doc: item.doc, matched: item.matched });
      seen.add(item.doc.doc_id);
    }
  } else {
    for (const hit of search(question, { limit: 4, allowedTopics })) {
      picked.push({ doc: hit.doc, matched: hit.matched });
      seen.add(hit.doc.doc_id);
    }
  }

  // 2) 实时增强：开着实时通道时，把刚拉到的最新内容排在最前（其余仍用策展/快照兜底）
  let transport: 'snapshot' | 'live-cli' | 'live-http' = 'snapshot';
  if (liveConfig().enabled) {
    const live = await tryLive(taskId ? `${question} ${TASK_KNOWLEDGE_BY_ID.get(taskId)?.label_zh ?? ''}` : question, taskId);
    if (live && live.docs.length > 0) {
      transport = live.transport;
      for (const doc of [...live.docs].reverse()) {
        if (seen.has(doc.doc_id)) continue;
        picked.unshift({ doc, matched: matchedTerms(doc, question) });
        seen.add(doc.doc_id);
      }
    }
  }

  // 只引用正文里真正点到的条目：正文写 [1][2][3]，引用卡就必须正好是这三条。
  const top = picked.slice(0, 3);
  const citations = citationsFrom(top, input.locale);
  const divergence = detectDivergence(top.map((item) => item.doc), input.locale);

  const mode: AnswerMode =
    top.length === 0 ? 'insufficient_source' : risk === 'high' ? 'community_experience_only' : 'community_grounded';

  let official = officialFor(taskId);
  // 高风险但没有任务上下文时兜底给移民局；低风险的「没查到」不该硬塞一个无关官方链接。
  if (risk === 'high' && official.length === 0) {
    official = [
      { label: '国家移民管理局', url: 'https://www.nia.gov.cn/', note: '签证、居留与出入境事项' },
    ];
  }
  /**
   * **拒答时只有高风险才附官方入口**。
   *
   * 产品判断：低风险场景下「拒答 + 给该任务的官方入口」是误导——
   * 用户在「准备支付方式」任务下问「哪里买二手自行车」，回一句
   * 「这类事情一定要看官方渠道」再甩一个中国人民银行支付指南，等于答非所问。
   * 高风险不同：签证/居留/工作/医疗这类事，**即使知乎上查不到**，也必须把人引到
   * 官方入口去（`en-refusal-01` 就依赖这条），所以按风险等级区分而不是一刀切。
   */
  if (mode === 'insufficient_source' && risk !== 'high') {
    official = [];
  }

  const draft = buildDraft(
    mode,
    citations,
    divergence,
    input.locale,
    official.length > 0,
    mode === 'insufficient_source' ? vagueQuestion : null,
    greeting,
  );

  // 高风险与「没来源」一律不送模型：护栏不能被改写削弱。
  const polished =
    mode === 'community_grounded' && citations.length > 0
      ? await polish(draft, input.locale)
      : { text: draft, used: 'off' as const };

  const suggested = [...new Set(top.flatMap((item) => item.doc.task_ids))].slice(0, 3);

  return {
    answer: polished.text,
    answer_mode: mode,
    risk_level: risk,
    citations,
    official_entry_points: official,
    divergence,
    guardrail: {
      applied: mode !== 'community_grounded',
      reason:
        mode === 'community_experience_only'
          ? 'high_risk_requires_official_source'
          : mode === 'insufficient_source'
            ? greeting
              ? 'greeting'
              : vagueQuestion !== null
                ? 'vague_question'
                : 'no_retrieval_hit'
            : null,
    },
    stats: {
      retrieved: citations.length,
      corpus: CORPUS.length,
      scanned: CORPUS.length,
      latency_ms: Date.now() - startedAt,
      llm: polished.used,
      transport,
    },
    suggested_task_ids: suggested,
  };
}

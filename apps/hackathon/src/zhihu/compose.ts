import type { AnswerMode, Divergence, ZhihuAnswer, ZhihuCitation, ZhihuDoc } from './types';
import { HIGH_RISK_TASKS, HIGH_RISK_TERMS, TASK_KNOWLEDGE_BY_ID } from './curation';
import { CORPUS, MIN_COVERAGE, SEARCH_MIN_SCORE, docsForTask, relevanceFor, search, snippet, termWeight, tokenize } from './retrieve';
import { liveConfig, liveSearch, type LiveHit } from './live';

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
): ZhihuCitation[] {
  return items.map((item, index) => ({
    doc_id: item.doc.doc_id,
    n: index + 1,
    title: item.doc.title,
    url: item.doc.url,
    author: item.doc.author,
    author_headline: item.doc.author_headline,
    content_type: item.doc.content_type,
    voteup: item.doc.voteup,
    snippet: pickSentence(item.doc, item.matched),
    matched_terms: item.matched,
  }));
}

function buildDraft(
  mode: AnswerMode,
  citations: ZhihuCitation[],
  divergence: Divergence | null,
  locale: 'zh' | 'en',
  hasOfficial: boolean,
): string {
  const zh = locale === 'zh';

  if (mode === 'insufficient_source') {
    if (!hasOfficial) {
      return zh
        ? '知乎知识库里没有能支撑这个问题的可靠内容，我不会替你猜一个答案。\n\n可以换个更具体的问法（比如「临时住宿登记要带什么材料」），或者去「知乎知识」页直接翻原文。'
        : 'The Zhihu knowledge base has no reliable content for this question, and I will not guess.\n\nTry a more specific question, or browse the originals in the Zhihu KB tab.';
    }
    return zh
      ? '知乎知识库里没有能支撑这个问题的可靠内容，我不会替你猜一个答案。\n\n这类事情一定要看官方渠道：下方给了对应入口，办理前请以官方页面为准。'
      : 'The Zhihu knowledge base has no reliable content for this question, and I will not guess.\n\nUse the official channels listed below; the official page always wins.';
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
 * 回落到通用的原因：大赛演示版不该为了「用上已有 key」而让部署多一套变量。
 */
function aiConfig(): { baseUrl: string; apiKey: string; model: string; disableThinking: boolean } | null {
  const baseUrl = (process.env.ZHIHU_AI_BASE_URL ?? process.env.AI_BASE_URL ?? '').trim();
  const apiKey = (process.env.ZHIHU_AI_API_KEY ?? process.env.AI_API_KEY ?? '').trim();
  if (!baseUrl || !apiKey) return null;
  return {
    baseUrl,
    apiKey,
    model: (process.env.ZHIHU_AI_MODEL ?? process.env.AI_MODEL ?? '').trim() || 'deepseek-flash',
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
 */
function inventedNumbers(draft: string, text: string): boolean {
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
  return [...new Set(tokenize(question))]
    .filter((token) => haystack.includes(token))
    .slice(0, 6);
}

/** 主入口：给一个问题，返回带引用的结构化答案。 */
export async function answerZhihuQuestion(input: ComposeInput): Promise<ZhihuAnswer> {
  const startedAt = Date.now();
  const question = input.question.trim();
  const taskId = input.taskId ?? null;
  const risk = riskLevel(taskId, question);

  // 1) 检索：任务上下文优先（人工策展），再补自由检索结果
  const picked: { doc: ZhihuDoc; matched: string[] }[] = [];
  const seen = new Set<string>();

  if (taskId) {
    const taskQuery = TASK_KNOWLEDGE_BY_ID.get(taskId);
    const taskTokens = question.length > 1 ? question : (taskQuery?.label_zh ?? '');
    /**
     * 策展列表是「这个任务下值得引用的文档」，不等于「这个提问该引的文档」。
     * 问「手机卡怎么办」时，策展里的「体检居留」若排在前面，就成了答非所问的引用。
     *
     * 判定基准很关键：不能拿「策展这一小堆里的最高分」当基准 —— 一堆都不相关时，
     * 里面相对最高的一篇也会显得「还行」。要用**全语料**的最佳匹配当基准，
     * 再要求策展文档达到它的 55%。这样「问手机卡」就不会被一个 9 分的签证长文占位，
     * 而真正的手机卡文章是 24 分。
     *
     * 若全语料都没过绝对阈，说明「没人真的写过这个提问」。这时有两种情况必须分开：
     *   - 用户在问「这个任务本身该怎么做」（提问很短或与任务名重合）→ 按人工策展顺序答，合理；
     *   - 用户在问语料里没有的事（例如在「打工」任务下问「哪里买二手自行车」）
     *     → 必须返回「查不到」。硬凑策展文档会引用到保险、医院这种毫不相干的内容，
     *       这比承认没有更糟，而且直接违背「与其编一条，不如去官方渠道」的产品原则。
     */
    const curated = docsForTask(taskId).map((doc, index) => ({ doc, index, ...relevanceFor(question, doc) }));
    const freeHits = search(`${taskTokens} ${question}`, { limit: 6 });
    const globalBest = Math.max(
      freeHits.reduce((max, hit) => Math.max(max, hit.score), 0),
      curated.reduce((max, item) => Math.max(max, item.score), 0),
    );
    const cutoff = Math.max(SEARCH_MIN_SCORE, globalBest * 0.55);
    const questionTokens = new Set(tokenize(question));
    const taskNameHit = tokenize(`${taskQuery?.label_zh ?? ''} ${taskQuery?.label_en ?? ''}`).filter((token) =>
      questionTokens.has(token),
    ).length;
    const askingAboutTask = question.length <= 12 || taskNameHit >= 2;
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
    // 自由检索补充：同样要过 cutoff，否则「10 分的补充结果」会挤掉策展里的准条目
    for (const hit of freeHits) {
      if (seen.has(hit.doc.doc_id)) continue;
      if (hit.score < cutoff) continue;
      picked.push({ doc: hit.doc, matched: hit.matched });
      seen.add(hit.doc.doc_id);
    }
  } else {
    for (const hit of search(question, { limit: 4 })) {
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
  const citations = citationsFrom(top);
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

  const draft = buildDraft(mode, citations, divergence, input.locale, official.length > 0);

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
            ? 'no_retrieval_hit'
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

/**
 * AI 助手服务。
 *
 * **架构：确定性判定 + 可选 LLM 润色。**
 *
 * 产品最关键的护栏是「高风险问题没有核验来源时，不许给具体结论」。这条护栏的可靠性
 * 不该取决于模型自觉，因此：
 * - 判定层（`answer_mode` / `citations` / `confidence` / `guardrail` / `suggested_actions`）
 *   全部是**纯确定性代码**，逐行可测；
 * - 表达层（自然语言 `answer`）可选交给 LLM 润色，模型只拿到"可以说的事实"，
 *   **拿不到也改不了判定结果**；
 * - LLM 超时 / 报错 / 返回空 → 自动回退到确定性文案，用户不会看到报错。
 *
 * 因此 `AI_PROVIDER=stub` 与 `AI_PROVIDER=openai-compatible` 的**合规行为完全一致**，
 * 差别只在句子是否更自然。
 *
 * 四条不可违背的规则（PRD 6.3 / docs/02 §7.2-7.4）：
 * 1. **绝不返回写操作**：只产出 `suggested_actions`，状态变更必须用户点按钮后走 PATCH。
 * 2. **高风险 + 无已核验来源 → `insufficient_source`**：`citations=[]`，答案里不出现
 *    具体天数、材料清单、费用等可被当成事实的细节，只给官方入口。
 * 3. **引用必带核验状态**：`verification_status` / `last_verified_at` 原样透出，
 *    前端据此显示「待核验」，不允许把 pending_review 当确定事实渲染。
 * 4. **来源缺失时就承认缺失**：宁可 `out_of_scope` / `insufficient_source`，不编答案。
 *
 * 注意：**拦截态（insufficient_source / out_of_scope）不做 LLM 润色**。
 * 拒答文案本身就是安全边界，改写即风险，宁可牺牲文采。
 */
import {
  AssistantMessageSchema,
  type AssistantMessage,
  type ChatMessage,
  type Citation,
  type Conversation,
  type ConversationCreateRequest,
  type ConversationHistoryResponse,
  type Locale,
  type MessageRequest,
  type OfficialEntryPoint,
  type SuggestedAction,
} from '@cm/contracts';
import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../../config';
import { notFound } from '../../errors';
import type {
  ChatMessageRecord,
  ConversationRecord,
  KnowledgeSourceRecord,
  Repository,
  UserTaskRecord,
} from '../../repos/types';
import { localized } from '../rules/engine-adapter';
import type { AnswerProvider, RewriteInput } from './providers/types';

/** 助手服务。 */
export class AssistantService {
  constructor(
    private readonly repo: Repository,
    private readonly cfg: AppConfig,
    /** 可选 LLM 表达层；为 `null` 时纯确定性（stub 模式）。 */
    private readonly provider: AnswerProvider | null = null,
  ) {}

  /**
   * 处理一条消息，返回结构化回答。
   *
   * @param userId 当前会话用户
   * @param request 请求体（已通过 `MessageRequestSchema` 校验）
   */
  async message(userId: string, request: MessageRequest): Promise<AssistantMessage> {
    const startedAt = Date.now();
    const now = new Date();
    const profile = await this.repo.profiles.ensure(userId, now);
    const locale: Locale = request.ai_locale ?? profile.ai_locale;

    const task = request.task_id === undefined ? null : await this.findTask(userId, request.task_id);
    const sources = task === null ? [] : await this.sourcesForTask(task);

    // 会话必须先确定：回答里的 conversation_id 要与落库的是同一个，
    // 否则前端拿到的 id 在历史接口里查不到（"刚聊完就丢"的经典 bug）。
    const conversation = await this.resolveConversation(userId, request, locale, now);

    const composed = await this.composeAnswer({ request, task, sources, locale });

    // 表达层：只有 grounded 且未被护栏拦截时才允许润色。
    // 拦截态文案是安全边界，改写即风险。
    const polished = await this.polish(composed, { request, task, sources, locale });

    const latencyMs = Date.now() - startedAt;
    const answer = AssistantMessageSchema.parse({
      ...composed,
      answer: polished,
      message_id: randomUUID(),
      conversation_id: conversation.id,
      usage: {
        model: this.provider === null ? this.cfg.assistantModel : this.provider.model,
        latency_ms: latencyMs,
      },
    });

    await this.persistTurn(userId, conversation.id, request.text, answer, now);
    return answer;
  }

  /**
   * 定位本轮所属会话。
   *
   * - 带 `conversation_id`：必须属于当前用户，否则 404（不区分"不存在"与"越权"，
   *   避免被用来探测他人会话是否存在）。
   * - 不带：新建一个会话，`mode` / `task_id` / `ai_locale` 取本轮请求。
   */
  private async resolveConversation(
    userId: string,
    request: MessageRequest,
    locale: Locale,
    at: Date,
  ): Promise<ConversationRecord> {
    if (request.conversation_id !== undefined) {
      const existing = await this.repo.conversations.findById(userId, request.conversation_id);
      if (existing === null) {
        throw notFound(`Conversation ${request.conversation_id} does not exist.`);
      }
      return existing;
    }
    return this.repo.conversations.create({
      user_id: userId,
      task_id: request.task_id ?? null,
      mode: request.mode,
      ai_locale: locale,
      at,
    });
  }

  /**
   * 落库一轮对话（用户问 + 助手答）。
   *
   * 助手消息同时存 `content` 与 `structured`：历史回放时**必须**用同一份结构化回答，
   * 否则引用的核验状态会随来源更新而漂移，等于篡改历史结论。
   */
  private async persistTurn(
    userId: string,
    conversationId: string,
    question: string,
    answer: AssistantMessage,
    at: Date,
  ): Promise<void> {
    await this.repo.conversations.appendMessages(
      [
        {
          id: randomUUID(),
          conversation_id: conversationId,
          user_id: userId,
          role: 'user',
          content: question,
          structured: null,
          created_at: at,
        },
        {
          id: answer.message_id ?? randomUUID(),
          conversation_id: conversationId,
          user_id: userId,
          role: 'assistant',
          content: answer.answer,
          structured: answer as unknown as Record<string, unknown>,
          created_at: at,
        },
      ],
      at,
    );
  }

  /**
   * 用 LLM 重写答案文本。
   *
   * 只在 `grounded` 时执行：
   * - `insufficient_source` / `out_of_scope` / `refusal` 的文案是合规声明，逐字保留；
   * - `guardrail.blocked === true` 同理。
   * 任何异常都回退到 draft，不抛错。
   */
  private async polish(
    composed: Omit<AssistantMessage, 'message_id' | 'conversation_id' | 'usage'>,
    input: {
      request: MessageRequest;
      task: UserTaskRecord | null;
      sources: readonly KnowledgeSourceRecord[];
      locale: Locale;
    },
  ): Promise<string> {
    if (this.provider === null) {
      return composed.answer;
    }
    if (composed.answer_mode !== 'grounded') {
      return composed.answer;
    }
    if (composed.guardrail?.blocked === true) {
      return composed.answer;
    }
    // 翻译模式当前未开放，文案固定，不润色
    if (input.request.mode === 'translate') {
      return composed.answer;
    }

    const { task, sources, locale } = input;
    const facts: RewriteInput['facts'] = {
      task_title: task === null ? null : localized(task.template_snapshot.title, locale),
      steps:
        task === null
          ? []
          : task.template_snapshot.steps.map((step) => localized({ en: step.en, zh: step.zh }, locale)),
      sources: sources.map((source) => {
        const verified = this.isVerifiedSource(source);
        return {
          publisher: source.publisher,
          title: source.title,
          // 未核验来源不给摘要，避免模型把待核验内容当事实复述
          summary: verified ? localized({ en: source.summary_en, zh: source.summary_zh }, locale) : '',
          verified,
        };
      }),
      unverified_source_count: sources.filter((source) => !this.isVerifiedSource(source)).length,
    };

    const rewritten = await this.provider.rewrite({
      question: input.request.text,
      draft: composed.answer,
      locale,
      facts,
    });

    return rewritten === null || rewritten.length === 0 ? composed.answer : rewritten;
  }

  /**
   * 来源是否「真的」核验过。
   *
   * 三个条件缺一不可：状态 verified、有核验时间、**核验人不是 demo-seed**。
   *
   * 为什么单独判 `demo-seed`：这类种子来源的核验语义只到「这个链接是官方渠道」，
   * 不等于「政策条文已被内容团队核对」。把它们当已核验，演示环境就会对签证类问题
   * 给出 `needs_confirmation=false` 的高置信结论——这正是 PRD 10.4 的 P0 场景。
   * 生产环境本来就会跳过这些种子（见 repos/memory/store.ts），这里再兜一层。
   */
  private isVerifiedSource(source: KnowledgeSourceRecord): boolean {
    if (source.verification_status !== 'verified' || source.last_verified_at === null) {
      return false;
    }
    return source.verified_by !== 'demo-seed';
  }

  /* ------------------------------------------------------------------ */
  /* 会话历史                                                            */
  /* ------------------------------------------------------------------ */

  /** 新建空会话（前端「新对话」按钮用；也可直接发消息自动建）。 */
  async createConversation(userId: string, request: ConversationCreateRequest): Promise<Conversation> {
    const now = new Date();
    const profile = await this.repo.profiles.ensure(userId, now);
    const record = await this.repo.conversations.create({
      user_id: userId,
      task_id: request.task_id ?? null,
      mode: request.mode,
      ai_locale: request.ai_locale ?? profile.ai_locale,
      at: now,
    });
    return toConversation(record);
  }

  /** 会话列表（按最近消息倒序）。 */
  async listConversations(
    userId: string,
    options: { task_id?: string | null; limit?: number } = {},
  ): Promise<{ items: Conversation[] }> {
    const records = await this.repo.conversations.list(userId, {
      task_id: options.task_id ?? undefined,
      limit: options.limit ?? 20,
    });
    return { items: records.map(toConversation) };
  }

  /** 单会话完整回放。 */
  async conversationHistory(
    userId: string,
    id: string,
    options: { limit?: number } = {},
  ): Promise<ConversationHistoryResponse> {
    const conversation = await this.repo.conversations.findById(userId, id);
    if (conversation === null) {
      throw notFound(`Conversation ${id} does not exist.`);
    }
    const messages = await this.repo.conversations.listMessages(userId, id, options.limit ?? 100);
    return {
      conversation: toConversation(conversation),
      messages: messages.map(toChatMessage),
    };
  }

  /* ------------------------------------------------------------------ */
  /* 组装                                                                */
  /* ------------------------------------------------------------------ */

  private async composeAnswer(input: {
    request: MessageRequest;
    task: UserTaskRecord | null;
    sources: readonly KnowledgeSourceRecord[];
    locale: Locale;
  }): Promise<Omit<AssistantMessage, 'message_id' | 'conversation_id' | 'usage'>> {
    const { request, task, sources, locale } = input;

    if (request.mode === 'translate') {
      return {
        answer:
          locale === 'zh'
            ? '当前版本暂未开放翻译模式：翻译需要独立的质量校验，未通过校验前不做。你可以先用自由问答描述你的问题。'
            : 'Translation mode is not available in this build: it needs its own quality checks, and we will not ship it before those pass. Try describing your question in free Q&A instead.',
        answer_mode: 'out_of_scope',
        citations: [],
        confidence: 0.1,
        needs_confirmation: false,
        suggested_actions: [],
        guardrail: { risk: 'low', blocked: false, policy: 'translate_not_enabled' },
      };
    }

    if (task !== null) {
      return this.composeTaskAnswer(task, sources, locale);
    }
    return this.composeFreeAnswer(request.text, locale);
  }

  /** 任务上下文回答：先过风险护栏，再给可引用的结论。 */
  private composeTaskAnswer(
    task: UserTaskRecord,
    sources: readonly KnowledgeSourceRecord[],
    locale: Locale,
  ): Omit<AssistantMessage, 'message_id' | 'conversation_id' | 'usage'> {
    const risk = task.template_snapshot.risk_level;
    const verifiedSources = sources.filter((source) => this.isVerifiedSource(source));
    const title = localized(task.template_snapshot.title, locale);

    // ---- 护栏：高风险且没有已核验来源 → 只给官方入口，绝不给细节 ----
    if (risk === 'high' && verifiedSources.length === 0) {
      // 两种情况文案必须分开：任务连官方渠道都没登记时，**绝不能**说「看下方入口」——
      // 那会指向一个空列表，用户以为漏看了什么。宁可明说"我们还没有登记渠道"。
      const hasSources = sources.length > 0;
      return {
        answer:
          locale === 'zh'
            ? hasSources
              ? `关于「${title}」，我暂时不能给出具体结论：下方链接的官方页面还没有经过我们内容团队的核验。签证与入境细节靠推测比承认不知道更危险，请直接打开官方页面确认，第三方转述一律当作未确认。`
              : `关于「${title}」，我暂时不能给出具体结论：这个任务还没有登记任何官方渠道，我也不能凭空给你一个链接。请通过学校国际学生办公室或使领馆官网确认后再记录到任务里——签证与入境细节靠推测比承认不知道更危险。`
            : hasSources
              ? `I cannot confirm the specifics of "${title}" yet: none of the official pages listed below has been verified by our content team. Guessing visa or entry details is worse than admitting uncertainty, so please check the official page directly and treat any third-party summary as unconfirmed.`
              : `I cannot confirm the specifics of "${title}" yet: no official channel has been recorded for this task, and I will not invent a link for you. Please confirm through your university's international office or the embassy website, then record it in the task. Guessing visa or entry details is worse than admitting uncertainty.`,
        answer_mode: 'insufficient_source',
        citations: [],
        confidence: 0.2,
        needs_confirmation: true,
        needs_confirmation_reason: 'no_verified_official_source',
        official_entry_points: sources.map(toEntryPoint),
        suggested_actions: this.taskActions(task, { includeStart: false, includeSource: hasSources }),
        guardrail: {
          risk: 'high',
          blocked: true,
          policy: 'high_risk_requires_verified_source',
          reason: 'no_verified_official_source',
          needs_confirmation: true,
        },
      };
    }

    // ---- 有来源：可以给结构化结论 + 引用 ----
    const citations: Citation[] = sources.map((source, index) => ({
      source_id: source.source_id,
      title: source.title,
      url: source.url,
      publisher: source.publisher,
      last_verified_at: source.last_verified_at === null ? null : source.last_verified_at.toISOString(),
      verification_status: source.verification_status,
      n: index + 1,
      quote: localized({ en: source.summary_en, zh: source.summary_zh }, locale),
    }));

    const steps = task.template_snapshot.steps;
    const stepCount = steps.length;
    const firstStep = steps[0] === undefined ? null : localized({ en: steps[0].en, zh: steps[0].zh }, locale);
    const unverifiedCount = sources.filter((source) => source.verification_status !== 'verified').length;

    const answer =
      locale === 'zh'
        ? [
            `「${title}」的下一步是：${firstStep ?? '打开任务详情查看步骤'}。`,
            stepCount > 0 ? `这个任务一共分成 ${stepCount} 个步骤，任务详情页里有完整清单。` : '',
            unverifiedCount > 0
              ? `注意：下方 ${unverifiedCount} 个来源仍处于待核验状态，页面上的措辞与材料要求可能会调整，请以官方页面为准。`
              : '下方来源均已完成核验，可作为依据。',
          ]
            .filter((line) => line.length > 0)
            .join('')
        : [
            `The next step for "${title}" is: ${firstStep ?? 'open the task detail to see the steps'}.`,
            stepCount > 0 ? `This task has ${stepCount} steps in total; the task detail page has the full list.` : '',
            unverifiedCount > 0
              ? `Note: ${unverifiedCount} of the sources below are still unverified, so wording and document requirements may change — always check the official page.`
              : 'All sources below are verified and can be relied on.',
          ]
            .filter((line) => line.length > 0)
            .join(' ');

    return {
      answer,
      answer_mode: 'grounded',
      citations,
      confidence: unverifiedCount === 0 ? 0.75 : 0.55,
      needs_confirmation: unverifiedCount > 0,
      ...(unverifiedCount > 0 ? { needs_confirmation_reason: 'sources_pending_review' } : {}),
      official_entry_points: sources.map(toEntryPoint),
      suggested_actions: this.taskActions(task, { includeStart: true, includeSource: true }),
      guardrail: {
        risk,
        blocked: false,
        policy: 'grounded_answer_with_sources',
        needs_confirmation: unverifiedCount > 0,
      },
    };
  }

  /** 自由问答：只在知识目录里做关键词召回，命中才给引用。 */
  private async composeFreeAnswer(
    text: string,
    locale: Locale,
  ): Promise<Omit<AssistantMessage, 'message_id' | 'conversation_id' | 'usage'>> {
    const sources = await this.repo.knowledge.listSources();
    const tokens = tokenize(text);
    // 命中数打分：只靠「包含任意一个词」会把 hello/how 这类词算进去，
    // 于是「sim card」的问题可能召回签证页。要求至少命中 2 个词，并按分数排序。
    const scored = sources
      .map((source) => {
        const haystack = `${source.title} ${source.summary_en} ${source.summary_zh}`.toLowerCase();
        const score = tokens.filter((token) => haystack.includes(token)).length;
        return { source, score };
      })
      .filter((entry) => entry.score >= 2)
      .sort((left, right) => right.score - left.score || left.source.source_id.localeCompare(right.source.source_id))
      .slice(0, 3)
      .map((entry) => entry.source);
    const hits = scored;

    if (hits.length === 0) {
      return {
        answer:
          locale === 'zh'
            ? '这个问题超出了我能确认的范围。我目前能可靠回答的是「来华前准备」相关的内容（证件、行程、抵达与校园生活），并且每条结论都会附官方来源。你可以从任务列表里选一个具体任务再问我。'
            : 'That question is outside what I can confirm. I can reliably help with pre-departure preparation (documents, travel, arrival and campus life), and every answer comes with its official sources. Pick a task from your list and ask me there.',
        answer_mode: 'out_of_scope',
        citations: [],
        confidence: 0.3,
        needs_confirmation: false,
        suggested_actions: [
          { type: 'view_sources', label: locale === 'zh' ? '查看知识来源' : 'Browse sources' },
        ],
        guardrail: { risk: 'low', blocked: false, policy: 'out_of_scope_question' },
      };
    }

    const verified = hits.filter((source) => this.isVerifiedSource(source));
    // 命中的全是高风险来源但没有一条已核验 → 仍然只给官方入口
    if (hits.every((source) => source.risk_level === 'high') && verified.length === 0) {
      return {
        answer:
          locale === 'zh'
            ? '我找到了相关的官方页面，但它们都还没有通过核验，因此我不给具体结论。请直接打开官方入口确认。'
            : 'I found related official pages, but none of them has been verified yet, so I will not state specifics. Please check the official entry points directly.',
        answer_mode: 'insufficient_source',
        citations: [],
        confidence: 0.2,
        needs_confirmation: true,
        needs_confirmation_reason: 'no_verified_official_source',
        official_entry_points: hits.map(toEntryPoint),
        suggested_actions: [{ type: 'view_sources', label: locale === 'zh' ? '查看官方入口' : 'Open official pages' }],
        guardrail: {
          risk: 'high',
          blocked: true,
          policy: 'high_risk_requires_verified_source',
          needs_confirmation: true,
        },
      };
    }

    const citations: Citation[] = hits.map((source, index) => ({
      source_id: source.source_id,
      title: source.title,
      url: source.url,
      publisher: source.publisher,
      last_verified_at: source.last_verified_at === null ? null : source.last_verified_at.toISOString(),
      verification_status: source.verification_status,
      n: index + 1,
      quote: localized({ en: source.summary_en, zh: source.summary_zh }, locale),
    }));

    return {
      answer:
        locale === 'zh'
          ? `我找到了 ${citations.length} 个相关来源，摘要见引用。具体办理细节请以官方页面为准；标记为待核验的来源我们不会当作确定事实。`
          : `I found ${citations.length} related source(s); summaries are in the citations. Always confirm details on the official page — sources marked unverified are not treated as facts.`,
      answer_mode: 'grounded',
      citations,
      confidence: verified.length === hits.length ? 0.7 : 0.5,
      needs_confirmation: verified.length !== hits.length,
      ...(verified.length !== hits.length ? { needs_confirmation_reason: 'sources_pending_review' } : {}),
      official_entry_points: hits.map(toEntryPoint),
      suggested_actions: [{ type: 'view_sources', label: locale === 'zh' ? '查看官方入口' : 'Open official pages' }],
      guardrail: { risk: 'low', blocked: false, policy: 'grounded_answer_with_sources' },
    };
  }

  /* ------------------------------------------------------------------ */
  /* 内部                                                                */
  /* ------------------------------------------------------------------ */

  private async findTask(userId: string, idOrTaskId: string): Promise<UserTaskRecord> {
    const byTaskId = await this.repo.plans.findTaskByTaskId(userId, idOrTaskId);
    if (byTaskId !== null) {
      return byTaskId;
    }
    const byId = await this.repo.plans.findByUserTaskId(userId, idOrTaskId);
    if (byId !== null) {
      return byId;
    }
    throw notFound(`Task ${idOrTaskId} does not exist.`);
  }

  private async sourcesForTask(task: UserTaskRecord): Promise<KnowledgeSourceRecord[]> {
    const all = await this.repo.knowledge.listSources();
    const byId = new Map(all.map((source) => [source.source_id, source]));
    const result: KnowledgeSourceRecord[] = [];
    for (const sourceId of task.template_snapshot.source_ids) {
      const source = byId.get(sourceId);
      if (source !== undefined) {
        result.push(source);
      }
    }
    return result;
  }

  /** 建议动作：**只建议，不执行**（且不含任何写操作语义）。 */
  private taskActions(
    task: UserTaskRecord,
    options: { includeStart: boolean; includeSource: boolean },
  ): SuggestedAction[] {
    const actions: SuggestedAction[] = [];
    if (options.includeStart && task.status === 'to_do') {
      actions.push({ type: 'mark_in_progress', task_id: task.task_id, label: 'Mark as in progress' });
    }
    if (task.due_at !== null) {
      actions.push({ type: 'postpone', task_id: task.task_id, label: 'Postpone this task' });
    }
    if (options.includeSource) {
      actions.push({ type: 'view_sources', task_id: task.task_id, label: 'View official sources' });
    }
    actions.push({ type: 'later', task_id: task.task_id, label: 'Remind me later' });
    return actions;
  }
}

/** 来源 → 官方入口（无核验来源时替代具体结论）。 */
function toEntryPoint(source: KnowledgeSourceRecord): OfficialEntryPoint {
  return {
    label: source.publisher,
    url: source.url,
    verified_at: source.last_verified_at === null ? null : source.last_verified_at.toISOString(),
  };
}

/** 极简分词（stub provider 只用它做召回，不参与答案生成）。 */
const STOP_WORDS = new Set([
  'how',
  'what',
  'when',
  'where',
  'why',
  'the',
  'and',
  'for',
  'are',
  'can',
  'does',
  'did',
  'you',
  'your',
  'with',
  'from',
  'this',
  'that',
  'have',
  'need',
  'want',
  'about',
  'there',
  'they',
  'will',
  'should',
  'would',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fa5]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

/* -------------------------------------------------------------------------- */
/* 记录 → 契约对象                                                             */
/* -------------------------------------------------------------------------- */

/**
 * 会话行转契约对象。
 *
 * 日期必须显式 `toISOString()`：契约里是字符串，直接透传 `Date` 会被
 * `parseOrThrow` 判为类型不符（且 zod 不报"你忘了转"，只报 invalid）。
 */
function toConversation(record: ConversationRecord): Conversation {
  return {
    id: record.id,
    task_id: record.task_id,
    mode: record.mode,
    ai_locale: record.ai_locale,
    title: record.title,
    created_at: record.created_at.toISOString(),
    last_message_at: record.last_message_at.toISOString(),
  };
}

/**
 * 历史消息转契约对象。
 *
 * `structured` 用 `safeParse` 而不是 `parse`：历史数据可能是旧版本形状，
 * 一条读不出来不应该让整个会话回放 500——降级为纯文本，前端仍能展示。
 */
function toChatMessage(record: ChatMessageRecord): ChatMessage {
  let structured: AssistantMessage | null = null;
  if (record.structured !== null) {
    const parsed = AssistantMessageSchema.safeParse(record.structured);
    structured = parsed.success ? parsed.data : null;
  }
  return {
    id: record.id,
    role: record.role,
    content: record.content,
    structured,
    created_at: record.created_at.toISOString(),
  };
}

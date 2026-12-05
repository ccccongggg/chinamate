/**
 * AI 助手契约（结构化输出 + 引用 + 建议动作）。
 *
 * 铁律（PRD 6.3 / docs/02 §7.4）：AI **只产出 suggested_actions，绝不直接改任务状态**。
 * 前端把建议动作渲染成按钮，用户点击后才调用 `PATCH /tasks/{id}`。
 */
import { z } from 'zod';
import { HttpUrlSchema, IdSchema, ISODateTimeSchema, LocaleSchema } from './common.js';
import { VerificationStatusSchema } from './knowledge.js';
import { RiskLevelSchema } from './plans.js';

/**
 * 回答模式。
 * - grounded：有核验来源支撑，可给具体结论
 * - insufficient_source：高风险且无核验来源 → 只能给官方入口，不给结论
 * - out_of_scope：超出产品范围
 * 另兼容 docs/02 §5.4.7 的 `refusal`（等价于 insufficient_source 的拒绝态）。
 */
export const AnswerModeSchema = z.enum(['grounded', 'insufficient_source', 'out_of_scope', 'refusal']);
export type AnswerMode = z.infer<typeof AnswerModeSchema>;

/**
 * AI 回答置信度：契约以 0..1 数值表达；兼容 docs/02 §5.4.7 的 low/medium/high 文案值。
 * 命名带 `Assistant` 前缀，与档案字段的 `ConfidenceSchema`（confirmed/inferred/unknown）区分。
 */
export const AssistantConfidenceSchema = z.union([z.number().min(0).max(1), z.enum(['low', 'medium', 'high'])]);
export type AssistantConfidence = z.infer<typeof AssistantConfidenceSchema>;

/** 引用。`verification_status` 不是 verified 时，前端必须显示"待核验"标记。 */
export const CitationSchema = z.object({
  source_id: z.string().min(1),
  title: z.string().min(1),
  url: HttpUrlSchema,
  publisher: z.string().min(1),
  last_verified_at: ISODateTimeSchema.nullable(),
  verification_status: VerificationStatusSchema,
  /** 引用序号（正文中的 [1][2]）。 */
  n: z.number().int().min(1).optional(),
  /**
   * 核验人。`'demo-seed'` → 前端渲染 "Demo data" 徽标。
   * 回答里的引用是用户最可能直接相信的地方，语义诚实比详情页更要紧。
   */
  verified_by: z.string().nullish(),
  /** 支撑结论的原文片段。 */
  quote: z.string().optional(),
});
export type Citation = z.infer<typeof CitationSchema>;

/**
 * 建议动作。AI 不执行，只建议。
 * 契约冻结值：add_task / update_task / later；另兼容 docs/02 §5.4.7 的动作族，
 * 保证 API 不必自造字符串（前端按 type 决定按钮与后续调用）。
 */
export const SuggestedActionSchema = z.object({
  type: z.enum([
    'add_task',
    'update_task',
    'later',
    'update_profile',
    'open_url',
    'mark_in_progress',
    'postpone',
    'view_sources',
  ]),
  task_id: IdSchema.optional(),
  label: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});
export type SuggestedAction = z.infer<typeof SuggestedActionSchema>;

/** 官方入口（无核验来源时替代具体结论）。 */
export const OfficialEntryPointSchema = z.object({
  label: z.string().min(1),
  url: HttpUrlSchema,
  verified_at: ISODateTimeSchema.nullish(),
});
export type OfficialEntryPoint = z.infer<typeof OfficialEntryPointSchema>;

/** 护栏判定结果（服务端日志 + 前端降级提示都用它）。 */
export const GuardrailSchema = z.object({
  risk: RiskLevelSchema,
  blocked: z.boolean().default(false),
  policy: z.string().optional(),
  reason: z.string().optional(),
  needs_confirmation: z.boolean().optional(),
});
export type Guardrail = z.infer<typeof GuardrailSchema>;

/** 用量信息（便于前端展示延迟、日志排查）。 */
export const AssistantUsageSchema = z.object({
  model: z.string().min(1),
  latency_ms: z.number().int().min(0),
  input_tokens: z.number().int().min(0).optional(),
  output_tokens: z.number().int().min(0).optional(),
});
export type AssistantUsage = z.infer<typeof AssistantUsageSchema>;

/** 结构化回答（前端渲染的唯一来源）。 */
export const AssistantMessageSchema = z.object({
  answer: z.string().min(1),
  answer_mode: AnswerModeSchema,
  citations: z.array(CitationSchema).default([]),
  confidence: AssistantConfidenceSchema,
  needs_confirmation: z.boolean().default(false),
  suggested_actions: z.array(SuggestedActionSchema).default([]),
  // ---- 可选扩展 ----
  message_id: IdSchema.optional(),
  conversation_id: IdSchema.optional(),
  needs_confirmation_reason: z.string().nullish(),
  official_entry_points: z.array(OfficialEntryPointSchema).optional(),
  guardrail: GuardrailSchema.optional(),
  usage: AssistantUsageSchema.optional(),
});
export type AssistantMessage = z.infer<typeof AssistantMessageSchema>;

/** 对话模式。 */
export const AssistantModeSchema = z.enum(['free_qa', 'task_assist', 'translate']);
export type AssistantMode = z.infer<typeof AssistantModeSchema>;

/** POST /assistant/message 请求。 */
export const MessageRequestSchema = z.object({
  mode: AssistantModeSchema,
  text: z.string().min(1).max(4000),
  task_id: IdSchema.optional(),
  conversation_id: IdSchema.optional(),
  ai_locale: LocaleSchema.optional(),
});
export type MessageRequest = z.infer<typeof MessageRequestSchema>;

/** 对话对象。 */
export const ConversationSchema = z.object({
  id: IdSchema,
  task_id: IdSchema.nullish(),
  mode: AssistantModeSchema,
  ai_locale: LocaleSchema.default('en'),
  title: z.string().nullish(),
  created_at: ISODateTimeSchema,
  last_message_at: ISODateTimeSchema,
});
export type Conversation = z.infer<typeof ConversationSchema>;

/** 历史消息单条。 */
export const ChatMessageSchema = z.object({
  id: IdSchema,
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  structured: AssistantMessageSchema.nullish(),
  created_at: ISODateTimeSchema,
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

/** POST /assistant/conversations 请求与 GET 历史响应。 */
export const ConversationCreateRequestSchema = z.object({
  mode: AssistantModeSchema.default('free_qa'),
  task_id: IdSchema.optional(),
  ai_locale: LocaleSchema.optional(),
});
export type ConversationCreateRequest = z.infer<typeof ConversationCreateRequestSchema>;

export const ConversationHistoryResponseSchema = z.object({
  conversation: ConversationSchema,
  messages: z.array(ChatMessageSchema).default([]),
});
export type ConversationHistoryResponse = z.infer<typeof ConversationHistoryResponseSchema>;

/** GET /assistant/conversations 响应（按 last_message_at 倒序）。 */
export const ConversationListResponseSchema = z.object({
  items: z.array(ConversationSchema).default([]),
});
export type ConversationListResponse = z.infer<typeof ConversationListResponseSchema>;

/** POST /assistant/conversations 响应。 */
export const ConversationCreateResponseSchema = z.object({
  conversation: ConversationSchema,
});
export type ConversationCreateResponse = z.infer<typeof ConversationCreateResponseSchema>;

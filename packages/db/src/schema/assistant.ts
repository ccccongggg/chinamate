/**
 * 对话与 AI 调用日志（ADR-006：Provider 抽象 + 结构化输出 + 检索强约束）。
 *
 * 表：conversations / messages / ai_call_logs
 */
import { sql } from 'drizzle-orm';
import {
  bigserial,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { assistantModeEnum, messageRoleEnum } from './enums.js';
import { users } from './users.js';

/** 对话。从任务详情进入时携带 task_id。 */
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    taskId: text('task_id'),
    mode: assistantModeEnum('mode').notNull(),
    aiLocale: text('ai_locale').notNull(),
    title: text('title'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('conv_user_idx').on(t.userId, t.lastMessageAt)],
);

/** 消息。`structured` 存完整结构化回答，`content` 存展示文本（已本地化）。 */
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: messageRoleEnum('role').notNull(),
    content: text('content').notNull(),
    /** assistant 结构化输出：citations / suggested_actions / flags。 */
    structured: jsonb('structured').$type<Record<string, unknown>>(),
    citations: jsonb('citations')
      .$type<unknown[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** {risk, blocked, reason, needs_confirmation} */
    guardrail: jsonb('guardrail')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    model: text('model'),
    promptTokens: integer('prompt_tokens'),
    completionTokens: integer('completion_tokens'),
    latencyMs: integer('latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('messages_conv_idx').on(t.conversationId, t.createdAt)],
);

/** AI 调用日志（成本、延迟、失败率观测；按天聚合）。 */
export const aiCallLogs = pgTable(
  'ai_call_logs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: uuid('user_id'),
    /** chat / embed / classify */
    kind: text('kind').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    /** ok / timeout / error / parse_failed */
    status: text('status').notNull(),
    latencyMs: integer('latency_ms'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    errorCode: text('error_code'),
    requestId: text('request_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('ai_logs_day_idx').on(t.createdAt)],
);

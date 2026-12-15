/**
 * Postgres 仓储：助手会话与消息（`conversations` / `messages`）。
 *
 * 越权读在仓储层拦截：所有读方法先校验会话归属 `user_id`。消息表不冗余存
 * `user_id`（归属由会话行决定），回放时按会话过滤。
 */
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, requireDb, schema } from './_context';
import { deriveTitle } from '../memory/conversation.repo';
import type {
  ChatMessageRecord,
  ConversationCreateInput,
  ConversationListFilter,
  ConversationRecord,
  ConversationRepository,
} from '../types';

type ConversationRow = typeof schema.conversations.$inferSelect;
type MessageRow = typeof schema.messages.$inferSelect;

function rowToConversation(row: ConversationRow): ConversationRecord {
  return {
    id: row.id,
    user_id: row.userId,
    task_id: row.taskId,
    mode: row.mode,
    ai_locale: row.aiLocale as ConversationRecord['ai_locale'],
    title: row.title,
    created_at: row.createdAt,
    last_message_at: row.lastMessageAt,
  };
}

function rowToMessage(row: MessageRow, userId: string): ChatMessageRecord {
  return {
    id: row.id,
    conversation_id: row.conversationId,
    user_id: userId,
    role: row.role,
    content: row.content,
    structured: row.structured,
    created_at: row.createdAt,
  };
}

export class PostgresConversationRepository implements ConversationRepository {
  async create(input: ConversationCreateInput): Promise<ConversationRecord> {
    const db = requireDb();
    const [row] = await db
      .insert(schema.conversations)
      .values({
        id: randomUUID(),
        userId: input.user_id,
        taskId: input.task_id ?? null,
        mode: input.mode,
        aiLocale: input.ai_locale,
        title: input.title ?? null,
        createdAt: input.at,
        lastMessageAt: input.at,
      })
      .returning();
    return rowToConversation(row);
  }

  async findById(userId: string, id: string): Promise<ConversationRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.conversations)
      .where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, userId)))
      .limit(1);
    return row === undefined ? null : rowToConversation(row);
  }

  async list(userId: string, filter: ConversationListFilter): Promise<ConversationRecord[]> {
    const db = requireDb();
    const conditions = [eq(schema.conversations.userId, userId)];
    if (filter.task_id !== undefined && filter.task_id !== null) {
      conditions.push(eq(schema.conversations.taskId, filter.task_id));
    }
    const rows = await db
      .select()
      .from(schema.conversations)
      .where(and(...conditions))
      .orderBy(desc(schema.conversations.lastMessageAt), schema.conversations.id);

    const limit = Math.max(1, Math.min(filter.limit, 100));
    return rows.slice(0, limit).map(rowToConversation);
  }

  async appendMessages(records: ChatMessageRecord[], at: Date): Promise<void> {
    if (records.length === 0) {
      return;
    }
    const db = requireDb();
    await db.insert(schema.messages).values(
      records.map((record) => ({
        id: randomUUID(),
        conversationId: record.conversation_id,
        role: record.role,
        content: record.content,
        structured: record.structured,
        citations: [],
        guardrail: {},
        model: null,
        promptTokens: null,
        completionTokens: null,
        latencyMs: null,
        createdAt: record.created_at,
      })),
    );

    const touched = [...new Set(records.map((record) => record.conversation_id))];
    for (const conversationId of touched) {
      const [conversation] = await db
        .select()
        .from(schema.conversations)
        .where(eq(schema.conversations.id, conversationId))
        .limit(1);
      if (conversation === undefined) {
        continue;
      }
      let title = conversation.title;
      if (title === null) {
        const firstUser = records.find(
          (item) => item.conversation_id === conversationId && item.role === 'user',
        );
        title = firstUser === undefined ? null : deriveTitle(firstUser.content);
      }
      await db
        .update(schema.conversations)
        .set({ lastMessageAt: at, title })
        .where(eq(schema.conversations.id, conversationId));
    }
  }

  async listMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<ChatMessageRecord[]> {
    const conversation = await this.findById(userId, conversationId);
    if (conversation === null) {
      return [];
    }
    const db = requireDb();
    const rows = await db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.conversationId, conversationId))
      .orderBy(asc(schema.messages.createdAt), schema.messages.id);

    const capped = Math.max(1, Math.min(limit, 200));
    const tail = rows.slice(-capped);
    return tail.map((row) => rowToMessage(row, userId));
  }
}

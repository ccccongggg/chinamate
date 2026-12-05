/**
 * 内存实现：助手会话与消息（`conversations` / `messages`）。
 *
 * 为什么单独落在仓储层而不是塞进 service：
 * 会话历史是**用户私有数据**，越权读必须由数据层拦住（方法签名强制带 `user_id`），
 * 不能指望每个路由都记得校验一次。
 *
 * 一致性：`appendMessages` 同步完成「写消息 + 推进 last_message_at」，
 * 因此不会出现"消息写进去了但列表排序没变"的中间态。
 */
import { randomUUID } from 'node:crypto';
import type {
  ChatMessageRecord,
  ConversationCreateInput,
  ConversationListFilter,
  ConversationRecord,
  ConversationRepository,
} from '../types';
import type { MemoryStore } from './store';

/** 默认标题最大长度：与前端列表的展示宽度对齐，超出截断。 */
const TITLE_MAX = 60;

/** 由首条用户消息生成会话标题（没有 LLM 参与，纯截断，确定性可测）。 */
export function deriveTitle(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= TITLE_MAX) {
    return normalized;
  }
  return `${normalized.slice(0, TITLE_MAX - 1)}…`;
}

/** 内存实现：会话。 */
export class MemoryConversationRepository implements ConversationRepository {
  constructor(private readonly store: MemoryStore) {}

  async create(input: ConversationCreateInput): Promise<ConversationRecord> {
    const record: ConversationRecord = {
      id: randomUUID(),
      user_id: input.user_id,
      task_id: input.task_id ?? null,
      mode: input.mode,
      ai_locale: input.ai_locale,
      title: input.title ?? null,
      created_at: input.at,
      last_message_at: input.at,
    };
    this.store.conversations.set(record.id, record);
    return record;
  }

  async findById(userId: string, id: string): Promise<ConversationRecord | null> {
    const found = this.store.conversations.get(id);
    if (found === undefined || found.user_id !== userId) {
      return null;
    }
    return found;
  }

  async list(userId: string, filter: ConversationListFilter): Promise<ConversationRecord[]> {
    const filtered = [...this.store.conversations.values()].filter((item) => {
      if (item.user_id !== userId) {
        return false;
      }
      if (filter.task_id !== undefined && filter.task_id !== null && item.task_id !== filter.task_id) {
        return false;
      }
      return true;
    });

    filtered.sort((left, right) => {
      const delta = right.last_message_at.getTime() - left.last_message_at.getTime();
      if (delta !== 0) {
        return delta;
      }
      // 时间相同用 id 兜底，保证排序稳定（否则同一秒创建的两个会话顺序会抖）
      return left.id.localeCompare(right.id);
    });

    const limit = Math.max(1, Math.min(filter.limit, 100));
    return filtered.slice(0, limit);
  }

  async appendMessages(records: ChatMessageRecord[], at: Date): Promise<void> {
    const touched = new Set<string>();
    for (const record of records) {
      this.store.messages.push(record);
      touched.add(record.conversation_id);
    }
    for (const conversationId of touched) {
      const conversation = this.store.conversations.get(conversationId);
      if (conversation !== undefined) {
        conversation.last_message_at = at;
        // 首条用户消息落库后补标题，避免列表里全是"未命名会话"
        if (conversation.title === null) {
          const firstUser = records.find(
            (item) => item.conversation_id === conversationId && item.role === 'user',
          );
          if (firstUser !== undefined) {
            conversation.title = deriveTitle(firstUser.content);
          }
        }
      }
    }
  }

  async listMessages(userId: string, conversationId: string, limit: number): Promise<ChatMessageRecord[]> {
    // 先做归属校验：不属于该用户就当不存在，避免通过 message 接口探测他人会话
    const conversation = await this.findById(userId, conversationId);
    if (conversation === null) {
      return [];
    }
    const items = this.store.messages.filter(
      (item) => item.conversation_id === conversationId && item.user_id === userId,
    );
    const capped = Math.max(1, Math.min(limit, 200));
    // 取最近 N 条，但按时间正序返回（对话回放需要从早到晚）
    const tail = items.slice(-capped);
    return [...tail].sort((left, right) => {
      const delta = left.created_at.getTime() - right.created_at.getTime();
      return delta !== 0 ? delta : left.id.localeCompare(right.id);
    });
  }
}

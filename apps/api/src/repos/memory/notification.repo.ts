/**
 * 内存实现：通知（`notifications`）。
 *
 * ADR-008 的「记录 / 投递分层」在内存实现里同样保留：`deliveries[]` 是投递结果，
 * 站内信是主记录。因此即使 push 全部失败，通知列表仍然完整，前端能诚实展示
 * 「这条只进了站内信」。
 *
 * 幂等去重：`dedupe_key`（sha1 语义的字符串）唯一，重复插入直接跳过。
 */
import { randomUUID } from 'node:crypto';
import type {
  NotificationInsert,
  NotificationListFilter,
  NotificationListResult,
  NotificationRecord,
  NotificationRepository,
} from '../types';
import type { MemoryStore } from './store';

/** 内存实现：通知。 */
export class MemoryNotificationRepository implements NotificationRepository {
  /** `dedupe_key` → notification id。 */
  private readonly byDedupeKey = new Map<string, string>();

  constructor(private readonly store: MemoryStore) {}

  async list(userId: string, filter: NotificationListFilter): Promise<NotificationListResult> {
    const all = [...this.store.notifications.values()]
      .filter((item) => item.user_id === userId)
      .sort((left, right) => {
        const delta = right.scheduled_at.getTime() - left.scheduled_at.getTime();
        if (delta !== 0) {
          return delta;
        }
        return left.id.localeCompare(right.id);
      });

    const categoryFilter = filter.categories === undefined ? null : new Set(filter.categories);
    const statusFilter = filter.statuses === undefined ? null : new Set(filter.statuses);

    const filtered = all.filter((item) => {
      if (categoryFilter !== null && !categoryFilter.has(item.category)) {
        return false;
      }
      if (statusFilter !== null && !statusFilter.has(item.status)) {
        return false;
      }
      return true;
    });

    let startIndex = 0;
    if (typeof filter.cursor === 'string' && filter.cursor.length > 0) {
      const decoded = decodeCursor(filter.cursor);
      if (decoded !== null) {
        const foundIndex = filtered.findIndex(
          (item) => item.id === decoded.id && item.scheduled_at.toISOString() === decoded.scheduled_at,
        );
        startIndex = foundIndex >= 0 ? foundIndex + 1 : filtered.length;
      }
    }

    const limit = filter.limit;
    const page = filtered.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < filtered.length;
    const nextCursor =
      hasMore && page.length > 0
        ? encodeCursor({
            id: page[page.length - 1]!.id,
            scheduled_at: page[page.length - 1]!.scheduled_at.toISOString(),
          })
        : null;

    return {
      items: page.map(cloneNotification),
      next_cursor: nextCursor,
      unread_count: await this.countUnread(userId),
    };
  }

  async countUnread(userId: string): Promise<number> {
    let count = 0;
    for (const item of this.store.notifications.values()) {
      if (item.user_id !== userId) {
        continue;
      }
      if (item.read_at === null && item.status !== 'cancelled') {
        count += 1;
      }
    }
    return count;
  }

  async findById(userId: string, id: string): Promise<NotificationRecord | null> {
    const item = this.store.notifications.get(id);
    if (item === undefined || item.user_id !== userId) {
      return null;
    }
    return cloneNotification(item);
  }

  async insertMany(records: NotificationInsert[]): Promise<number> {
    let inserted = 0;
    for (const record of records) {
      const dedupeOwner = this.byDedupeKey.get(record.dedupe_key);
      if (dedupeOwner !== undefined && this.store.notifications.has(dedupeOwner)) {
        continue;
      }
      const now = record.created_at ?? record.scheduled_at;
      const created: NotificationRecord = {
        ...record,
        id: randomUUID(),
        deliveries: record.deliveries ?? [],
        created_at: now,
        updated_at: now,
      };
      this.store.notifications.set(created.id, created);
      this.byDedupeKey.set(created.dedupe_key, created.id);
      inserted += 1;
    }
    return inserted;
  }

  async update(id: string, patch: Partial<NotificationRecord>, at: Date): Promise<NotificationRecord> {
    const existing = this.store.notifications.get(id);
    if (existing === undefined) {
      throw new Error(`notification ${id} does not exist`);
    }
    Object.assign(existing, patch, { updated_at: at });
    return cloneNotification(existing);
  }

  async cancelScheduledForTask(
    userId: string,
    taskId: string,
    reason: string,
    at: Date,
  ): Promise<number> {
    let cancelled = 0;
    for (const item of this.store.notifications.values()) {
      if (item.user_id !== userId) {
        continue;
      }
      if (item.status !== 'scheduled') {
        continue;
      }
      const payloadTaskId = item.payload['task_id'];
      if (payloadTaskId !== taskId) {
        continue;
      }
      item.status = 'cancelled';
      item.cancelled_reason = reason;
      item.updated_at = at;
      cancelled += 1;
    }
    return cancelled;
  }
}

function cloneNotification(item: NotificationRecord): NotificationRecord {
  return {
    ...item,
    payload: { ...item.payload },
    deliveries: item.deliveries.map((delivery) => ({ ...delivery })),
  };
}

function encodeCursor(value: { id: string; scheduled_at: string }): string {
  return Buffer.from(`${value.scheduled_at}|${value.id}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { id: string; scheduled_at: string } | null {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const separator = raw.indexOf('|');
    if (separator <= 0) {
      return null;
    }
    const scheduledAt = raw.slice(0, separator);
    const id = raw.slice(separator + 1);
    if (Number.isNaN(new Date(scheduledAt).getTime()) || id.length === 0) {
      return null;
    }
    return { id, scheduled_at: scheduledAt };
  } catch {
    return null;
  }
}

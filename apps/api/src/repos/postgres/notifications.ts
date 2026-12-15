/**
 * Postgres 仓储：通知（`notifications` + `notification_deliveries`）。
 *
 * 记录 / 投递分层与内存实现一致：站内信是主记录，投递结果是子表；`dedupe_key` 唯一，
 * 重复插入走 `onConflictDoNothing`。列表游标为 base64url(`scheduled_at|id`)。
 */
import { and, desc, eq, inArray, isNull, ne, requireDb, schema, sql } from './_context';
import type {
  NotificationDeliveryRecord,
  NotificationInsert,
  NotificationListFilter,
  NotificationListResult,
  NotificationRecord,
  NotificationRepository,
} from '../types';

type NotificationRow = typeof schema.notifications.$inferSelect;
type DeliveryRow = typeof schema.notificationDeliveries.$inferSelect;

function rowToDelivery(row: DeliveryRow): NotificationDeliveryRecord {
  return {
    channel: row.channel,
    status: row.status,
    last_error: row.lastError,
    sent_at: row.sentAt,
  };
}

function rowToNotification(row: NotificationRow, deliveries: NotificationDeliveryRecord[]): NotificationRecord {
  return {
    id: row.id,
    user_id: row.userId,
    user_task_id: row.userTaskId,
    type: row.type as NotificationRecord['type'],
    category: row.category as NotificationRecord['category'],
    priority: row.priority as NotificationRecord['priority'],
    title_en: row.titleEn,
    title_zh: row.titleZh,
    body_en: row.bodyEn,
    body_zh: row.bodyZh,
    payload: (row.payload ?? {}) as Record<string, unknown>,
    scheduled_at: row.scheduledAt,
    status: row.status as NotificationRecord['status'],
    sent_at: row.sentAt,
    read_at: row.readAt,
    cancelled_reason: row.cancelledReason,
    is_digest: row.isDigest,
    dedupe_key: row.dedupeKey,
    deliveries,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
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

/** 通知记录部分更新 → 列对象（deliveries 是子表，不在父表写入）。 */
function patchToColumns(patch: Partial<NotificationRecord>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const map: Record<string, keyof NotificationRow> = {
    user_id: 'userId',
    user_task_id: 'userTaskId',
    type: 'type',
    category: 'category',
    priority: 'priority',
    title_en: 'titleEn',
    title_zh: 'titleZh',
    body_en: 'bodyEn',
    body_zh: 'bodyZh',
    payload: 'payload',
    scheduled_at: 'scheduledAt',
    status: 'status',
    sent_at: 'sentAt',
    read_at: 'readAt',
    cancelled_reason: 'cancelledReason',
    is_digest: 'isDigest',
    dedupe_key: 'dedupeKey',
  };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || key === 'deliveries' || key === 'created_at' || key === 'updated_at') {
      continue;
    }
    out[map[key]] = value;
  }
  return out;
}

export class PostgresNotificationRepository implements NotificationRepository {
  async list(userId: string, filter: NotificationListFilter): Promise<NotificationListResult> {
    const db = requireDb();
    const conditions = [eq(schema.notifications.userId, userId)];
    if (filter.categories !== undefined && filter.categories.length > 0) {
      conditions.push(inArray(schema.notifications.category, filter.categories));
    }
    if (filter.statuses !== undefined && filter.statuses.length > 0) {
      conditions.push(inArray(schema.notifications.status, filter.statuses));
    }

    const rows = await db
      .select()
      .from(schema.notifications)
      .where(and(...conditions))
      .orderBy(desc(schema.notifications.scheduledAt), schema.notifications.id);

    let startIndex = 0;
    if (typeof filter.cursor === 'string' && filter.cursor.length > 0) {
      const decoded = decodeCursor(filter.cursor);
      if (decoded !== null) {
        const foundIndex = rows.findIndex(
          (item) => item.id === decoded.id && item.scheduledAt.toISOString() === decoded.scheduled_at,
        );
        startIndex = foundIndex >= 0 ? foundIndex + 1 : rows.length;
      }
    }

    const limit = filter.limit;
    const page = rows.slice(startIndex, startIndex + limit);
    const hasMore = startIndex + limit < rows.length;

    const deliveriesByNotification = new Map<string, NotificationDeliveryRecord[]>();
    if (page.length > 0) {
      const deliveryRows = await db
        .select()
        .from(schema.notificationDeliveries)
        .where(inArray(schema.notificationDeliveries.notificationId, page.map((item) => item.id)));
      for (const delivery of deliveryRows) {
        const list = deliveriesByNotification.get(delivery.notificationId) ?? [];
        list.push(rowToDelivery(delivery));
        deliveriesByNotification.set(delivery.notificationId, list);
      }
    }

    const nextCursor =
      hasMore && page.length > 0
        ? encodeCursor({
            id: page[page.length - 1]!.id,
            scheduled_at: page[page.length - 1]!.scheduledAt.toISOString(),
          })
        : null;

    return {
      items: page.map((item) => rowToNotification(item, deliveriesByNotification.get(item.id) ?? [])),
      next_cursor: nextCursor,
      unread_count: await this.countUnread(userId),
    };
  }

  async countUnread(userId: string): Promise<number> {
    const db = requireDb();
    const [row] = await db
      .select({ count: sql`count(*)::int` })
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.userId, userId),
          isNull(schema.notifications.readAt),
          ne(schema.notifications.status, 'cancelled'),
        ),
      );
    return Number(row?.count ?? 0);
  }

  async findById(userId: string, id: string): Promise<NotificationRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.notifications)
      .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.id, id)))
      .limit(1);
    if (row === undefined) {
      return null;
    }
    const deliveryRows = await db
      .select()
      .from(schema.notificationDeliveries)
      .where(eq(schema.notificationDeliveries.notificationId, row.id));
    return rowToNotification(row, deliveryRows.map(rowToDelivery));
  }

  async insertMany(records: NotificationInsert[]): Promise<number> {
    if (records.length === 0) {
      return 0;
    }
    const db = requireDb();
    let inserted = 0;
    for (const record of records) {
      const now = record.created_at ?? record.scheduled_at;
      const [row] = await db
        .insert(schema.notifications)
        .values({
          userId: record.user_id,
          userTaskId: record.user_task_id,
          type: record.type,
          category: record.category,
          priority: record.priority,
          titleEn: record.title_en,
          titleZh: record.title_zh,
          bodyEn: record.body_en,
          bodyZh: record.body_zh,
          payload: record.payload,
          scheduledAt: record.scheduled_at,
          status: record.status,
          sentAt: record.sent_at,
          readAt: record.read_at,
          cancelledReason: record.cancelled_reason,
          isDigest: record.is_digest,
          dedupeKey: record.dedupe_key,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: schema.notifications.dedupeKey })
        .returning({ id: schema.notifications.id });

      if (row === undefined) {
        continue;
      }
      inserted += 1;
      const deliveries = record.deliveries ?? [];
      if (deliveries.length > 0) {
        await db.insert(schema.notificationDeliveries).values(
          deliveries.map((delivery) => ({
            notificationId: row.id,
            channel: delivery.channel,
            status: delivery.status,
            lastError: delivery.last_error,
            sentAt: delivery.sent_at,
          })),
        );
      }
    }
    return inserted;
  }

  async update(id: string, patch: Partial<NotificationRecord>, at: Date): Promise<NotificationRecord> {
    const db = requireDb();
    const columns = patchToColumns(patch);
    const [row] = await db
      .update(schema.notifications)
      .set({ ...columns, updatedAt: at })
      .where(eq(schema.notifications.id, id))
      .returning();
    if (row === undefined) {
      throw new Error(`notification ${id} does not exist`);
    }
    const deliveryRows = await db
      .select()
      .from(schema.notificationDeliveries)
      .where(eq(schema.notificationDeliveries.notificationId, row.id));
    return rowToNotification(row, deliveryRows.map(rowToDelivery));
  }

  async cancelScheduledForTask(
    userId: string,
    taskId: string,
    reason: string,
    at: Date,
  ): Promise<number> {
    const db = requireDb();
    const result = await db
      .update(schema.notifications)
      .set({ status: 'cancelled', cancelledReason: reason, updatedAt: at })
      .where(
        and(
          eq(schema.notifications.userId, userId),
          eq(schema.notifications.status, 'scheduled'),
          sql`payload ->> 'task_id' = ${taskId}`,
        ),
      );
    return result.rowCount ?? 0;
  }
}

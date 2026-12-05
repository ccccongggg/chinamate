/**
 * 通知（ADR-008：记录 / 投递分层）。
 *
 * 站内信是**主记录**（notifications），Web Push / Email 是投递通道（notification_deliveries）。
 * 推送失败不影响功能可用性——只是这一条只进站内信，且前端能看到原因。
 *
 * 表：notifications / notification_deliveries / push_subscriptions
 */
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { deliveryChannelEnum, deliveryStatusEnum, notificationStatusEnum } from './enums.js';
import { userTasks } from './plans.js';
import { users } from './users.js';

/** 通知记录。`dedupe_key` 幂等去重，避免同一提醒被重算重复插入。 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userTaskId: uuid('user_task_id').references(() => userTasks.id, { onDelete: 'cascade' }),
    /** task_due_soon / prerequisite_nudge / digest / system */
    type: text('type').notNull(),
    /** task / schedule / recommendation */
    category: text('category').notNull(),
    /** high / normal / low */
    priority: text('priority').notNull().default('normal'),
    titleEn: text('title_en').notNull(),
    titleZh: text('title_zh').notNull(),
    bodyEn: text('body_en').notNull(),
    bodyZh: text('body_zh').notNull(),
    /** {task_id, deep_link} */
    payload: jsonb('payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true, mode: 'date' }).notNull(),
    status: notificationStatusEnum('status').notNull().default('scheduled'),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
    readAt: timestamp('read_at', { withTimezone: true, mode: 'date' }),
    cancelledReason: text('cancelled_reason'),
    /** 合并提醒的分组键。 */
    digestGroupKey: text('digest_group_key'),
    isDigest: boolean('is_digest').notNull().default(false),
    /** 幂等去重键：sha1(user|user_task|rule_id|occurrence)。 */
    dedupeKey: text('dedupe_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('notifications_dedupe').on(t.dedupeKey),
    index('notifications_inbox_idx').on(t.userId, t.status, t.scheduledAt),
    index('notifications_due_idx')
      .on(t.scheduledAt)
      .where(sql`status = 'scheduled'`),
    index('notifications_task_idx')
      .on(t.userTaskId)
      .where(sql`status = 'scheduled'`),
  ],
);

/** 单通道投递结果。410 Gone 后把 push_subscriptions 标记失效并降级。 */
export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    channel: deliveryChannelEnum('channel').notNull(),
    status: deliveryStatusEnum('status').notNull().default('pending'),
    attempts: smallint('attempts').notNull().default(0),
    lastError: text('last_error'),
    providerMessageId: text('provider_message_id'),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
    readAt: timestamp('read_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [unique('notification_deliveries_notification_channel_uq').on(t.notificationId, t.channel)],
);

/** Web Push 订阅。`revoked_at` 置位表示失效（降级站内信）。 */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    browser: text('browser'),
    failureCount: smallint('failure_count').notNull().default(0),
    lastSuccessAt: timestamp('last_success_at', { withTimezone: true, mode: 'date' }),
    /** 410 后置位，降级站内信。 */
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    unique('push_subscriptions_user_endpoint_uq').on(t.userId, t.endpoint),
    index('push_subs_user_idx')
      .on(t.userId)
      .where(sql`revoked_at IS NULL`),
  ],
);

/**
 * 身份与会话（ADR-009：匿名设备会话 → 可选邮箱绑定）。
 *
 * 表：users / sessions / idempotency_keys
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { citext } from './custom-types.js';
import { userRoleEnum } from './enums.js';

/** 用户。匿名会话先建行，绑定邮箱后才有 email。 */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** citext：大小写不敏感唯一，避免同一邮箱重复注册。绑定后才有值。 */
  email: citext('email').unique(),
  role: userRoleEnum('role').notNull().default('student'),
  isAnonymous: boolean('is_anonymous').notNull().default(true),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true, mode: 'date' }),
  /** 隐私删除：置位 + 30 天后硬删。 */
  deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'date' }),
});

/** 会话。`id` 即 sid cookie 的值（HttpOnly）。 */
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userAgent: text('user_agent'),
    /** 只存哈希，不存明文 IP。 */
    ipHash: text('ip_hash'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    /** 30 天滑动续期。 */
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expiry_idx').on(t.expiresAt)],
);

/**
 * 幂等键（POST /plans/generate、/postpone 等）。
 * 24h 内同 key 重放返回首次响应，避免用户双击产生两份计划。
 */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    endpoint: text('endpoint').notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body').$type<unknown>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/** 清理过期幂等键（供 worker 定时调用）。 */
export const DELETE_EXPIRED_IDEMPOTENCY_SQL = sql`DELETE FROM idempotency_keys WHERE expires_at < now()`;

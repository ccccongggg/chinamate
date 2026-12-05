/**
 * 用户档案 + 字段元信息 + 通知偏好。
 *
 * 设计要点（docs/02 §4.1 ①）：**主表只存值，元信息统一存 profile_field_meta**。
 * 写入必须成对，`source` 由调用方显式传入（无默认值），避免"忘记标注被当成用户确认"。
 *
 * 表：user_profiles / profile_field_meta / user_notification_settings
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { cities, schools } from './config.js';
import { confidenceEnum, fieldSourceEnum } from './enums.js';
import { users } from './users.js';

/** 用户档案（一人一行）。最小档案 + 按需补充字段。 */
export const userProfiles = pgTable(
  'user_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    // ---- 最小档案（PRD 4.2）----
    /** 界面语言，与 AI 语言独立（ADR-010）。 */
    uiLocale: text('ui_locale').notNull().default('en'),
    /** AI 对话语言。 */
    aiLocale: text('ai_locale').notNull().default('en'),
    nationalityCode: char('nationality_code', { length: 2 }),
    currentCountryCode: char('current_country_code', { length: 2 }),
    currentCity: text('current_city'),
    targetCityId: text('target_city_id').references(() => cities.id),
    targetSchoolId: text('target_school_id').references(() => schools.id),
    /** 可为空；空则不显示倒计时（PRD：不猜）。 */
    arrivalDate: date('arrival_date'),
    // ---- 按需补充（任务需要时才采集）----
    studyLevel: text('study_level'),
    programType: text('program_type'),
    visaType: text('visa_type'),
    /** unknown/not_started/applying/applied/approved/rejected */
    visaStatus: text('visa_status'),
    /** unknown/not_secured/secured */
    accommodationStatus: text('accommodation_status'),
    /** unknown/booked/not_booked */
    flightStatus: text('flight_status'),
    timezone: text('timezone').notNull().default('Asia/Shanghai'),
    /** 渐进式采集断点。 */
    onboardingStage: smallint('onboarding_stage').notNull().default(0),
    onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true, mode: 'date' }),
    /** 未来字段，避免频繁 DDL。 */
    extra: jsonb('extra')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** 乐观锁（PATCH 的 expected_version）。 */
    rowVersion: integer('row_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('profiles_arrival_idx').on(t.arrivalDate)],
);

/**
 * 每个字段的来源 / 置信状态 / 更新时间。
 *
 * 规则引擎只把 `confidence='confirmed'` 的值当作确定事实；
 * `inferred` 一律降级为 unknown → 只能推出 needs_confirmation。
 */
export const profileFieldMeta = pgTable(
  'profile_field_meta',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 'arrival_date' / 'visa_status' / ... */
    fieldName: text('field_name').notNull(),
    /** 必须显式传入，无默认值。 */
    source: fieldSourceEnum('source').notNull(),
    confidence: confidenceEnum('confidence').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    /** 用户明确点击"确认"的时间。 */
    confirmedAt: timestamp('confirmed_at', { withTimezone: true, mode: 'date' }),
    /** 用户原话/原始选择，便于追溯。 */
    rawInput: text('raw_input'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.fieldName] })],
);

/** 通知偏好（免打扰时间为用户本地时间）。 */
export const userNotificationSettings = pgTable('user_notification_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  pushEnabled: boolean('push_enabled').notNull().default(false),
  pushOptedInAt: timestamp('push_opted_in_at', { withTimezone: true, mode: 'date' }),
  /** low/normal/high */
  reminderFrequency: text('reminder_frequency').notNull().default('normal'),
  quietHoursStart: time('quiet_hours_start'),
  quietHoursEnd: time('quiet_hours_end'),
  maxPerDay: smallint('max_per_day').notNull().default(3),
  /** 相似低优先级合并。 */
  digestEnabled: boolean('digest_enabled').notNull().default(true),
  /** 暂停提醒。 */
  pausedUntil: timestamp('paused_until', { withTimezone: true, mode: 'date' }),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

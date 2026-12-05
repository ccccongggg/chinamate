/**
 * 可配置基础数据（ADR-011：城市/学校/政策一律配置化，代码内零硬编码）。
 *
 * 表：cities / schools / app_config
 */
import { boolean, char, index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { verificationEnum } from './enums.js';

/** 城市。试点新增即插一行，`is_active=false` 时不对外展示。 */
export const cities = pgTable('cities', {
  id: text('id').primaryKey(),
  nameEn: text('name_en').notNull(),
  nameZh: text('name_zh').notNull(),
  countryCode: char('country_code', { length: 2 }).notNull().default('CN'),
  timezone: text('timezone').notNull().default('Asia/Shanghai'),
  /** 未核验的城市不激活。 */
  isActive: boolean('is_active').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/** 学校。国际学生办公室链接必须可核验。 */
export const schools = pgTable(
  'schools',
  {
    id: text('id').primaryKey(),
    cityId: text('city_id').references(() => cities.id),
    nameEn: text('name_en').notNull(),
    nameZh: text('name_zh').notNull(),
    intlOfficeUrl: text('intl_office_url'),
    verificationStatus: verificationEnum('verification_status').notNull().default('unverified'),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true, mode: 'date' }),
    isActive: boolean('is_active').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('schools_city_idx').on(t.cityId)],
);

/**
 * 应用级配置 KV（feature flag / 引擎版本 / 提醒阈值）。
 *
 * 说明：本表不在 docs/02 §4.2 DDL 清单内，但 §3.5 的 `schema/config.ts` 明确要求覆盖
 * `app_config`，且"提醒频率上限、免打扰默认值"这类运营参数需要免发版可调。
 * 保持最小形状（key + jsonb value），不做多租户。
 */
export const appConfig = pgTable('app_config', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<unknown>().notNull(),
  description: text('description'),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

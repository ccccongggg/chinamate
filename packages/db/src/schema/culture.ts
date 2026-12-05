/**
 * 文化内容（Explore China）。
 *
 * 每篇必须绑定 `related_task_ids`——与真实任务绑定，不做孤立百科（PRD 7）。
 *
 * 表：culture_articles
 */
import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { cultureCategoryEnum } from './enums.js';

export const cultureArticles = pgTable(
  'culture_articles',
  {
    /** slug 化 id，如 'food-hotpot-basics' */
    id: text('id').primaryKey(),
    category: cultureCategoryEnum('category').notNull(),
    /** {"city_id":["chengdu"]}，缺省表示不限城市。 */
    scope: jsonb('scope')
      .$type<Record<string, string[]>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    titleEn: text('title_en').notNull(),
    titleZh: text('title_zh').notNull(),
    summaryEn: text('summary_en').notNull(),
    summaryZh: text('summary_zh').notNull(),
    bodyMdEn: text('body_md_en').notNull(),
    bodyMdZh: text('body_md_zh').notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** 与真实任务绑定，不做孤立百科。 */
    relatedTaskIds: text('related_task_ids')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sourceUrl: text('source_url'),
    /** draft / published */
    status: text('status').notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [index('culture_cat_idx').on(t.category, t.status)],
);

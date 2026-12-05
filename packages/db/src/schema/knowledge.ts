/**
 * 知识来源与向量检索（ADR-007：元数据 scope 过滤 + 向量/全文混合 RRF）。
 *
 * 高风险内容必须有 `source_url` + `last_verified_at`，否则只能降级为"待确认"。
 *
 * 表：knowledge_sources / knowledge_chunks
 */
import type { KnowledgeScope } from '@cm/contracts';
import { sql } from 'drizzle-orm';
import {
  bigserial,
  char,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  vector,
} from 'drizzle-orm/pg-core';
import { tsvector } from './custom-types.js';
import { riskLevelEnum, verificationEnum } from './enums.js';

/** 知识来源（官方页面/政策原文的登记簿）。 */
export const knowledgeSources = pgTable(
  'knowledge_sources',
  {
    /** 'SRC_CN_VISA_EMB_2026_01' */
    sourceId: text('source_id').primaryKey(),
    title: text('title').notNull(),
    /** 'Embassy of China in Nigeria' */
    publisher: text('publisher').notNull(),
    sourceUrl: text('source_url').notNull(),
    /** 'CN' / 'NG' / 'SCHOOL:tsinghua' */
    jurisdiction: text('jurisdiction'),
    riskLevel: riskLevelEnum('risk_level').notNull(),
    /** 适用范围：任一维度缺省表示不限；数组内 '*' 表示任意。 */
    applicableScope: jsonb('applicable_scope')
      .$type<KnowledgeScope>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /** 越具体越大，检索同分时优先。 */
    scopeSpecificity: smallint('scope_specificity').notNull().default(0),
    verificationStatus: verificationEnum('verification_status').notNull().default('unverified'),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true, mode: 'date' }),
    verifiedBy: text('verified_by'),
    /** 高风险默认 90 天复核。 */
    reviewDueAt: timestamp('review_due_at', { withTimezone: true, mode: 'date' }),
    /** 原始正文（人工核验留档）。 */
    rawContent: text('raw_content'),
    contentHash: text('content_hash'),
    lang: char('lang', { length: 2 }).notNull().default('en'),
    /** pending / chunked / failed */
    ingestStatus: text('ingest_status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('ks_scope_gin').using('gin', t.applicableScope.op('jsonb_path_ops')),
    index('ks_verif_idx').on(t.verificationStatus, t.riskLevel),
  ],
);

/**
 * 知识切块。
 *
 * - `embedding` 维度随 embedding 模型配置化（当前 1024）
 * - `tsv` 为生成列（GENERATED ALWAYS AS to_tsvector('simple', content) STORED），
 *   在迁移 SQL 中定义；此处以 customType 暴露给查询层，避免 ORM 与库结构漂移
 */
export const knowledgeChunks = pgTable(
  'knowledge_chunks',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    sourceId: text('source_id')
      .notNull()
      .references(() => knowledgeSources.sourceId, { onDelete: 'cascade' }),
    ordinal: integer('ordinal').notNull(),
    /** 用于 prompt 里给出结构化定位。 */
    headingPath: text('heading_path')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    lang: char('lang', { length: 2 }).notNull(),
    content: text('content').notNull(),
    tokenCount: integer('token_count'),
    embedding: vector('embedding', { dimensions: 1024 }),
    tsv: tsvector('tsv').generatedAlwaysAs(sql`to_tsvector('simple', content)`),
    meta: jsonb('meta')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    unique('knowledge_chunks_source_ordinal_uq').on(t.sourceId, t.ordinal),
    index('kc_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
    index('kc_tsv_idx').using('gin', t.tsv),
    // 中文/英文模糊兜底（pg_trgm），与迁移 SQL 的 kc_trgm_idx 对齐
    index('kc_trgm_idx').using('gin', sql`${t.content} gin_trgm_ops`),
  ],
);

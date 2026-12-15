/**
 * Postgres 仓储：配置（城市/学校）、幂等键、知识来源、文化内容。
 *
 * 这四类是读多写少数据；幂等键走 upsert（同 `user_id + key` 覆盖）。
 * 知识来源 / 文化内容的列与 `packages/db` schema 一一对应；schema 未承载的展示字段
 * （如知识来源摘要）在 PG 读取时回退默认值，详见联调报告的「未落地字段」清单。
 */
import { and, desc, eq, gt, inArray, requireDb, schema, sql } from './_context';
import type {
  CityRecord,
  ConfigRepository,
  CultureArticleRecord,
  CultureListFilter,
  CultureRepository,
  IdempotencyRecord,
  IdempotencyRepository,
  KnowledgeRepository,
  KnowledgeSourceRecord,
  SchoolRecord,
} from '../types';

/* -------------------------------------------------------------------------- */
/* 城市 / 学校                                                                 */
/* -------------------------------------------------------------------------- */

function rowToCity(row: typeof schema.cities.$inferSelect): CityRecord {
  return {
    id: row.id,
    name_en: row.nameEn,
    name_zh: row.nameZh,
    country_code: row.countryCode,
    timezone: row.timezone,
    is_active: row.isActive,
  };
}

function rowToSchool(row: typeof schema.schools.$inferSelect): SchoolRecord {
  return {
    id: row.id,
    city_id: row.cityId,
    name_en: row.nameEn,
    name_zh: row.nameZh,
    intl_office_url: row.intlOfficeUrl,
    verification_status: row.verificationStatus,
    last_verified_at: row.lastVerifiedAt,
    is_active: row.isActive,
  };
}

export class PostgresConfigRepository implements ConfigRepository {
  async listCities(): Promise<CityRecord[]> {
    const db = requireDb();
    const rows = await db.select().from(schema.cities).orderBy(schema.cities.id);
    return rows.map(rowToCity);
  }

  async listSchools(): Promise<SchoolRecord[]> {
    const db = requireDb();
    const rows = await db.select().from(schema.schools).orderBy(schema.schools.id);
    return rows.map(rowToSchool);
  }
}

/* -------------------------------------------------------------------------- */
/* 幂等键                                                                      */
/* -------------------------------------------------------------------------- */

function rowToIdempotency(row: typeof schema.idempotencyKeys.$inferSelect): IdempotencyRecord {
  return {
    user_id: row.userId,
    key: row.key,
    endpoint: row.endpoint,
    request_hash: row.requestHash,
    response_status: Number(row.responseStatus ?? 0),
    response_body: row.responseBody,
    created_at: row.createdAt,
    expires_at: row.expiresAt,
  };
}

export class PostgresIdempotencyRepository implements IdempotencyRepository {
  async get(userId: string, endpoint: string, key: string): Promise<IdempotencyRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.idempotencyKeys)
      .where(
        and(
          eq(schema.idempotencyKeys.userId, userId),
          eq(schema.idempotencyKeys.endpoint, endpoint),
          eq(schema.idempotencyKeys.key, key),
          gt(schema.idempotencyKeys.expiresAt, new Date()),
        ),
      )
      .limit(1);
    return row === undefined ? null : rowToIdempotency(row);
  }

  async save(record: IdempotencyRecord): Promise<void> {
    const db = requireDb();
    await db
      .insert(schema.idempotencyKeys)
      .values({
        userId: record.user_id,
        key: record.key,
        endpoint: record.endpoint,
        requestHash: record.request_hash,
        responseStatus: record.response_status,
        responseBody: record.response_body,
        createdAt: record.created_at,
        expiresAt: record.expires_at,
      })
      .onConflictDoUpdate({
        target: [schema.idempotencyKeys.userId, schema.idempotencyKeys.key],
        set: {
          requestHash: sql`excluded.request_hash`,
          responseStatus: sql`excluded.response_status`,
          responseBody: sql`excluded.response_body`,
          createdAt: sql`excluded.created_at`,
          expiresAt: sql`excluded.expires_at`,
        },
      });
  }
}

/* -------------------------------------------------------------------------- */
/* 知识来源                                                                    */
/* -------------------------------------------------------------------------- */

function rowToSource(row: typeof schema.knowledgeSources.$inferSelect): KnowledgeSourceRecord {
  return {
    source_id: row.sourceId,
    title: row.title,
    publisher: row.publisher,
    url: row.sourceUrl,
    jurisdiction: row.jurisdiction,
    risk_level: row.riskLevel as KnowledgeSourceRecord['risk_level'],
    applicable_scope: (row.applicableScope ?? {}) as KnowledgeSourceRecord['applicable_scope'],
    scope_specificity: row.scopeSpecificity as KnowledgeSourceRecord['scope_specificity'],
    verification_status: row.verificationStatus as KnowledgeSourceRecord['verification_status'],
    last_verified_at: row.lastVerifiedAt,
    verified_by: row.verifiedBy,
    review_due_at: row.reviewDueAt,
    lang: row.lang as KnowledgeSourceRecord['lang'],
    ingest_status: row.ingestStatus as KnowledgeSourceRecord['ingest_status'],
    summary_en: '',
    summary_zh: '',
    source_tier: undefined,
    source_type: undefined,
    consensus_count: 0,
    review_cycle_days: undefined,
    license_note: undefined,
    updated_at: row.updatedAt,
  };
}

export class PostgresKnowledgeRepository implements KnowledgeRepository {
  async getSource(sourceId: string): Promise<KnowledgeSourceRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.knowledgeSources)
      .where(eq(schema.knowledgeSources.sourceId, sourceId))
      .limit(1);
    return row === undefined ? null : rowToSource(row);
  }

  async listSources(): Promise<KnowledgeSourceRecord[]> {
    const db = requireDb();
    const rows = await db
      .select()
      .from(schema.knowledgeSources)
      .orderBy(schema.knowledgeSources.sourceId);
    return rows.map(rowToSource);
  }
}

/* -------------------------------------------------------------------------- */
/* 文化内容                                                                    */
/* -------------------------------------------------------------------------- */

function rowToArticle(row: typeof schema.cultureArticles.$inferSelect): CultureArticleRecord {
  return {
    id: row.id,
    category: row.category as CultureArticleRecord['category'],
    scope: (row.scope ?? {}) as Record<string, string[]>,
    title_en: row.titleEn,
    title_zh: row.titleZh,
    summary_en: row.summaryEn,
    summary_zh: row.summaryZh,
    body_md_en: row.bodyMdEn,
    body_md_zh: row.bodyMdZh,
    tags: row.tags,
    related_task_ids: row.relatedTaskIds,
    source_url: row.sourceUrl,
    status: row.status as CultureArticleRecord['status'],
    published_at: row.publishedAt,
    updated_at: row.updatedAt,
  };
}

function encodeArticleCursor(id: string): string {
  return Buffer.from(`culture|${id}`, 'utf8').toString('base64url');
}

function decodeArticleCursor(cursor: string): string | null {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    if (!raw.startsWith('culture|')) {
      return null;
    }
    const id = raw.slice('culture|'.length);
    return id.length === 0 ? null : id;
  } catch {
    return null;
  }
}

export class PostgresCultureRepository implements CultureRepository {
  async listArticles(
    filter: CultureListFilter,
  ): Promise<{ items: CultureArticleRecord[]; next_cursor: string | null }> {
    const db = requireDb();
    const conditions = [eq(schema.cultureArticles.status, 'published')];
    if (filter.category !== undefined) {
      conditions.push(eq(schema.cultureArticles.category, filter.category));
    }
    if (filter.related_task_id !== undefined) {
      conditions.push(
        sql`${schema.cultureArticles.relatedTaskIds} @> ARRAY[${filter.related_task_id}]::text[]`,
      );
    }
    if (filter.city_id !== undefined) {
      conditions.push(
        sql`${schema.cultureArticles.scope} -> 'city_id' @> ${JSON.stringify([filter.city_id])}::jsonb`,
      );
    }

    const rows = await db
      .select()
      .from(schema.cultureArticles)
      .where(and(...conditions))
      .orderBy(desc(schema.cultureArticles.publishedAt), schema.cultureArticles.id);

    let startIndex = 0;
    if (typeof filter.cursor === 'string' && filter.cursor.length > 0) {
      const cursorId = decodeArticleCursor(filter.cursor);
      if (cursorId !== null) {
        const found = rows.findIndex((article) => article.id === cursorId);
        startIndex = found >= 0 ? found + 1 : rows.length;
      }
    }

    const page = rows.slice(startIndex, startIndex + filter.limit);
    const hasMore = startIndex + filter.limit < rows.length;
    const nextCursor = hasMore && page.length > 0 ? encodeArticleCursor(page[page.length - 1]!.id) : null;

    return { items: page.map(rowToArticle), next_cursor: nextCursor };
  }

  async getArticle(id: string): Promise<CultureArticleRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.cultureArticles)
      .where(eq(schema.cultureArticles.id, id))
      .limit(1);
    return row === undefined ? null : rowToArticle(row);
  }
}

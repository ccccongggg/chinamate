/**
 * 内存实现：幂等键 / 城市学校配置 / 知识来源 / 文化内容。
 *
 * 这四类都是「读多写少」的数据，内存实现直接以种子数据为初始内容，
 * 写入只发生在幂等键与（管理端未来会用的）来源核验上。
 */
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
import { idempotencyKey } from './store';
import type { MemoryStore } from './store';

/** 内存实现：幂等键。 */
export class MemoryIdempotencyRepository implements IdempotencyRepository {
  constructor(private readonly store: MemoryStore) {}

  async get(userId: string, endpoint: string, key: string): Promise<IdempotencyRecord | null> {
    const record = this.store.idempotency.get(idempotencyKey(userId, endpoint, key));
    if (record === undefined) {
      return null;
    }
    // 过期即视为不存在（PG 实现由 `expires_at` 条件过滤，语义一致）
    if (record.expires_at.getTime() <= Date.now()) {
      this.store.idempotency.delete(idempotencyKey(userId, endpoint, key));
      return null;
    }
    return { ...record };
  }

  async save(record: IdempotencyRecord): Promise<void> {
    this.store.idempotency.set(
      idempotencyKey(record.user_id, record.endpoint, record.key),
      { ...record },
    );
  }
}

/** 内存实现：城市 / 学校。 */
export class MemoryConfigRepository implements ConfigRepository {
  constructor(private readonly store: MemoryStore) {}

  async listCities(): Promise<CityRecord[]> {
    return [...this.store.cities.values()]
      .map((city) => ({ ...city }))
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  async listSchools(): Promise<SchoolRecord[]> {
    return [...this.store.schools.values()]
      .map((school) => ({ ...school }))
      .sort((left, right) => left.id.localeCompare(right.id));
  }
}

/** 内存实现：知识来源。 */
export class MemoryKnowledgeRepository implements KnowledgeRepository {
  constructor(private readonly store: MemoryStore) {}

  async getSource(sourceId: string): Promise<KnowledgeSourceRecord | null> {
    const source = this.store.knowledge.get(sourceId);
    return source === undefined ? null : { ...source, applicable_scope: { ...source.applicable_scope } };
  }

  async listSources(): Promise<KnowledgeSourceRecord[]> {
    return [...this.store.knowledge.values()]
      .map((source) => ({ ...source, applicable_scope: { ...source.applicable_scope } }))
      .sort((left, right) => left.source_id.localeCompare(right.source_id));
  }
}

/** 内存实现：文化内容。 */
export class MemoryCultureRepository implements CultureRepository {
  constructor(private readonly store: MemoryStore) {}

  async listArticles(
    filter: CultureListFilter,
  ): Promise<{ items: CultureArticleRecord[]; next_cursor: string | null }> {
    const filtered = [...this.store.culture.values()]
      .filter((article) => article.status === 'published')
      .filter((article) => (filter.category === undefined ? true : article.category === filter.category))
      .filter((article) =>
        filter.related_task_id === undefined
          ? true
          : article.related_task_ids.includes(filter.related_task_id),
      )
      .filter((article) => {
        if (filter.city_id === undefined) {
          return true;
        }
        const scopeCities = article.scope['city_id'];
        if (scopeCities === undefined || scopeCities.length === 0) {
          return true;
        }
        return scopeCities.includes('*') || scopeCities.includes(filter.city_id);
      })
      .sort((left, right) => {
        const leftTime = left.published_at === null ? 0 : left.published_at.getTime();
        const rightTime = right.published_at === null ? 0 : right.published_at.getTime();
        if (rightTime !== leftTime) {
          return rightTime - leftTime;
        }
        return left.id.localeCompare(right.id);
      });

    let startIndex = 0;
    if (typeof filter.cursor === 'string' && filter.cursor.length > 0) {
      const cursorId = decodeCursor(filter.cursor);
      if (cursorId !== null) {
        const found = filtered.findIndex((article) => article.id === cursorId);
        startIndex = found >= 0 ? found + 1 : filtered.length;
      }
    }

    const page = filtered.slice(startIndex, startIndex + filter.limit);
    const hasMore = startIndex + filter.limit < filtered.length;
    const nextCursor = hasMore && page.length > 0 ? encodeCursor(page[page.length - 1]!.id) : null;

    return { items: page.map(cloneArticle), next_cursor: nextCursor };
  }

  async getArticle(id: string): Promise<CultureArticleRecord | null> {
    const article = this.store.culture.get(id);
    return article === undefined ? null : cloneArticle(article);
  }
}

function cloneArticle(article: CultureArticleRecord): CultureArticleRecord {
  return {
    ...article,
    scope: Object.fromEntries(Object.entries(article.scope).map(([key, value]) => [key, [...value]])),
    tags: [...article.tags],
    related_task_ids: [...article.related_task_ids],
  };
}

function encodeCursor(id: string): string {
  return Buffer.from(`culture|${id}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): string | null {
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

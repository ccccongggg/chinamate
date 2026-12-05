/**
 * 文化内容服务（Explore China）。
 *
 * 铁律（PRD 7）：每篇必须绑定 `related_task_ids`，不做孤立百科。
 * 因此列表支持按 `related_task_id` 过滤——任务详情页可以「顺手」展示相关内容，
 * 而不是让用户主动去一个内容库里翻。
 */
import {
  CultureArticleSchema,
  CultureArticleSummarySchema,
  type CultureArticle,
  type CultureArticleSummary,
  type CultureListQuery,
} from '@cm/contracts';
import { notFound } from '../../errors';
import type { CultureArticleRecord, Repository } from '../../repos/types';

/** 文化内容服务。 */
export class CultureService {
  constructor(private readonly repo: Repository) {}

  async list(query: CultureListQuery): Promise<{ items: CultureArticleSummary[]; next_cursor: string | null }> {
    const result = await this.repo.culture.listArticles({
      ...(query.category === undefined ? {} : { category: query.category }),
      ...(query.related_task_id === undefined ? {} : { related_task_id: query.related_task_id }),
      ...(query.city_id === undefined ? {} : { city_id: query.city_id }),
      limit: query.limit ?? 20,
      cursor: query.cursor ?? null,
    });

    return {
      items: result.items.map((article) => CultureArticleSummarySchema.parse(toSummary(article))),
      next_cursor: result.next_cursor,
    };
  }

  async get(id: string): Promise<CultureArticle> {
    const article = await this.repo.culture.getArticle(id);
    if (article === null) {
      throw notFound(`Culture article ${id} does not exist.`);
    }
    return CultureArticleSchema.parse(toContract(article));
  }
}

/** 完整文章（含正文）。 */
function toContract(article: CultureArticleRecord): CultureArticle {
  return {
    id: article.id,
    category: article.category,
    scope: article.scope,
    title_en: article.title_en,
    title_zh: article.title_zh,
    summary_en: article.summary_en,
    summary_zh: article.summary_zh,
    body_md_en: article.body_md_en,
    body_md_zh: article.body_md_zh,
    tags: [...article.tags],
    related_task_ids: [...article.related_task_ids],
    source_url: article.source_url,
    status: article.status,
    published_at: article.published_at === null ? null : article.published_at.toISOString(),
    updated_at: article.updated_at.toISOString(),
  };
}

/** 列表项（不含正文：跨境网络下少传 30KB 比什么都管用）。 */
function toSummary(article: CultureArticleRecord): CultureArticleSummary {
  const { body_md_en: _bodyEn, body_md_zh: _bodyZh, ...rest } = toContract(article);
  return rest;
}

/**
 * 文化内容路由（Explore China）。
 *
 * 列表默认不返回正文（跨境网络下省 30KB 比多返回字段值钱得多），
 * 单篇详情才带 `body_md_*`。
 */
import { CultureArticleSchema, CultureListQuerySchema } from '@cm/contracts';
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';

/** 注册文化内容路由。 */
export function registerCultureRoutes(router: Router, container: Container): void {
  const { services } = container;

  router.get(
    '/culture/articles',
    asyncRoute(async (req, res) => {
      const query = CultureListQuerySchema.parse({
        category: asString(req.query['category']),
        related_task_id: asString(req.query['related_task_id']),
        city_id: asString(req.query['city_id']),
        limit: asNumber(req.query['limit']),
        cursor: asString(req.query['cursor']),
      });
      const result = await services.culture.list(query);
      res.status(200).json(result);
    }),
  );

  router.get(
    '/culture/articles/:id',
    asyncRoute(async (req, res) => {
      const id = req.params['id'];
      if (typeof id !== 'string' || id.length === 0) {
        throw new Error('route parameter is missing');
      }
      const article = await services.culture.get(id);
      res.status(200).json(CultureArticleSchema.parse(article));
    }),
  );
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

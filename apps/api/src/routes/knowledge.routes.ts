/**
 * 知识来源路由（公开：官方链接不是隐私数据，且详情页要能被分享/SEO）。
 */
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';

/** 注册知识路由。 */
export function registerKnowledgeRoutes(router: Router, container: Container): void {
  const { services } = container;

  router.get(
    '/knowledge/sources',
    asyncRoute(async (_req, res) => {
      const items = await services.knowledge.listSources();
      res.status(200).json({ items, next_cursor: null });
    }),
  );

  router.get(
    '/knowledge/sources/:id',
    asyncRoute(async (req, res) => {
      const id = req.params['id'];
      if (typeof id !== 'string' || id.length === 0) {
        throw new Error('route parameter is missing');
      }
      const source = await services.knowledge.getSource(id);
      res.status(200).json(source);
    }),
  );
}

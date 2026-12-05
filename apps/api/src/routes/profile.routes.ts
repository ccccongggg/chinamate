/**
 * 档案路由。
 *
 * 路由层只做 `zod.parse` + 调 service（ADR-003 修订后的边界约定）：
 * 任何「字段该不该写 meta」「要不要触发重算」的判断都在 `ProfileService` 里。
 */
import { ProfilePatchSchema } from '@cm/contracts';
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';
import { requireSession, userIdOf } from '../middleware/session';

/** 注册档案路由。 */
export function registerProfileRoutes(router: Router, container: Container): void {
  const { services } = container;

  router.get(
    '/profile',
    requireSession,
    asyncRoute(async (req, res) => {
      const result = await services.profile.get(userIdOf(req));
      res.status(200).json(result);
    }),
  );

  router.patch(
    '/profile',
    requireSession,
    asyncRoute(async (req, res) => {
      const patch = ProfilePatchSchema.parse(req.body);
      const result = await services.profile.patch(userIdOf(req), patch);
      res.status(200).json(result);
    }),
  );
}

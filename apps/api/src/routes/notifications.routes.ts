/**
 * 通知路由。
 *
 * 列表按 `ui_locale` 就地渲染标题/正文（契约已明确前端不做语言回退）。
 */
import { NotificationPatchSchema } from '@cm/contracts';
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';
import { requireSession, userIdOf } from '../middleware/session';
import { normalizeNotificationQuery } from '../modules/notifications/notifications.service';

/** 注册通知路由。 */
export function registerNotificationsRoutes(router: Router, container: Container): void {
  const { services, repo } = container;

  router.get(
    '/notifications',
    requireSession,
    asyncRoute(async (req, res) => {
      const userId = userIdOf(req);
      const profile = await repo.profiles.ensure(userId, new Date());
      const query = normalizeNotificationQuery({
        category: asMulti(req.query['category']),
        status: asMulti(req.query['status']),
        cursor: asString(req.query['cursor']),
        limit: asNumber(req.query['limit']),
      });
      const result = await services.notifications.list(userId, query, profile.ui_locale);
      res.status(200).json(result);
    }),
  );

  router.patch(
    '/notifications/:id',
    requireSession,
    asyncRoute(async (req, res) => {
      const userId = userIdOf(req);
      const patch = NotificationPatchSchema.parse(req.body);
      const profile = await repo.profiles.ensure(userId, new Date());
      const id = req.params['id'];
      if (typeof id !== 'string' || id.length === 0) {
        throw new Error('route parameter is missing');
      }
      const result = await services.notifications.patch(userId, id, patch, profile.ui_locale);
      res.status(200).json(result);
    }),
  );
}

function asMulti(value: unknown): string | string[] | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return undefined;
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

/**
 * 会话路由。
 *
 * - `POST /session`：无会话或会话过期时建匿名会话；有有效会话则复用（幂等）。
 * - `DELETE /session`：撤销当前会话并清 cookie。
 */
import { Router } from 'express';
import type { Container } from '../container';
import { asyncRoute } from '../middleware/error-handler';
import { requireSession } from '../middleware/session';

/** 注册会话路由。 */
export function registerSessionRoutes(router: Router, container: Container): void {
  const { services, config } = container;

  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: config.isProduction,
    maxAge: config.sessionTtlDays * 24 * 60 * 60 * 1000,
  };

  router.post(
    '/session',
    asyncRoute(async (req, res) => {
      const rawSid = (req.cookies as Record<string, unknown> | undefined)?.[config.sessionCookieName];
      const existingSid = typeof rawSid === 'string' && rawSid.length > 0 ? rawSid : null;
      const result = await services.session.bootstrap(existingSid, req.header('user-agent') ?? null);

      res.cookie(config.sessionCookieName, result.session_id, cookieOptions);
      res.status(200).json({ user_id: result.user_id, is_anonymous: result.is_anonymous });
    }),
  );

  router.delete(
    '/session',
    requireSession,
    asyncRoute(async (req, res) => {
      await services.session.revoke(req.sessionId ?? null);
      res.clearCookie(config.sessionCookieName, { path: '/' });
      res.status(204).send();
    }),
  );
}

/**
 * 会话中间件（ADR-009：匿名设备会话 → 可选邮箱绑定）。
 *
 * 两个中间件配合使用：
 * - `attachSession`：有 `cm_sid` 就解析成 `req.userId`，没有则**放行**（公开端点需要这个行为）
 * - `requireSession`：没有 `req.userId` 直接 401（受保护端点挂它）
 *
 * 过期/伪造的 cookie 不抛错，只当作「无会话」：这样一次静默重建会话就能恢复，
 * 与 docs/02 §5.2「401 时前端静默重建会话并重试一次」的约定一致。
 */
import type { RequestHandler } from 'express';
import type { AppConfig } from '../config';
import { unauthorized } from '../errors';
import type { Repository } from '../repos/types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 解析 `cm_sid` 并滑动续期。 */
export function attachSession(repo: Repository, cfg: AppConfig): RequestHandler {
  return (req, _res, next) => {
    const sid = (req.cookies as Record<string, string | undefined> | undefined)?.[cfg.sessionCookieName];
    if (typeof sid !== 'string' || sid.length === 0) {
      next();
      return;
    }

    const now = new Date();
    repo.sessions
      .findValid(sid, now)
      .then(async (session) => {
        if (session === null) {
          next();
          return;
        }
        req.sessionId = session.id;
        req.userId = session.user_id;
        // 滑动续期：失败不影响本次请求（只是下次要重建会话）
        const expiresAt = new Date(now.getTime() + cfg.sessionTtlDays * DAY_MS);
        await repo.sessions.touch(session.id, now, expiresAt).catch((error: unknown) => {
          console.warn('[cm/api] session touch failed:', error instanceof Error ? error.message : String(error));
        });
        next();
      })
      .catch(next);
  };
}

/** 受保护端点守卫。 */
export const requireSession: RequestHandler = (req, _res, next) => {
  if (typeof req.userId !== 'string' || req.userId.length === 0) {
    next(unauthorized('No valid session. Call POST /api/v1/session first.'));
    return;
  }
  next();
};

/**
 * 取出当前用户 id。
 *
 * 用在 `requireSession` 之后的路由里，避免每处 `req.userId!`（非空断言会让
 * 「漏挂守卫」这种 bug 在运行时变成 500 而不是 401）。
 */
export function userIdOf(req: {
  userId?: string;
}): string {
  if (typeof req.userId !== 'string' || req.userId.length === 0) {
    throw unauthorized('No valid session. Call POST /api/v1/session first.');
  }
  return req.userId;
}

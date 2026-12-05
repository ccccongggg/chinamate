/**
 * 会话服务（ADR-009：匿名设备会话 → 可选邮箱绑定）。
 *
 * 行为约定（docs/02 §9.3 T-09 的 DoD）：
 * - 首次访问：建 `users` 行 + `sessions` 行，下发 `cm_sid`（HttpOnly）；
 * - 已有有效会话：**复用**，只做滑动续期（不新建用户，否则刷新一次就多一个匿名账号）；
 * - cookie 存在但已过期/被删：当作新会话处理（前端静默恢复，用户无感）。
 */
import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../../config';
import type { Repository } from '../../repos/types';

/** 建立会话的结果（路由层据此写 cookie）。 */
export interface SessionBootstrapResult {
  user_id: string;
  is_anonymous: boolean;
  session_id: string;
  expires_at: Date;
  /** `true` 表示复用了已有 cookie，没有新建用户。 */
  reused: boolean;
}

/** 会话服务。 */
export class SessionService {
  constructor(
    private readonly repo: Repository,
    private readonly cfg: AppConfig,
  ) {}

  /**
   * 建立或复用匿名会话。
   *
   * @param existingSessionId cookie 里的 `cm_sid`（没有则传 `null`）
   * @param userAgent 只用于排查问题，不做指纹
   */
  async bootstrap(existingSessionId: string | null, userAgent: string | null): Promise<SessionBootstrapResult> {
    const now = new Date();

    if (existingSessionId !== null && existingSessionId.length > 0) {
      const existing = await this.repo.sessions.findValid(existingSessionId, now);
      if (existing !== null) {
        const expiresAt = new Date(now.getTime() + this.cfg.sessionTtlDays * 24 * 60 * 60 * 1000);
        await this.repo.sessions.touch(existing.id, now, expiresAt);
        const user = await this.repo.users.findById(existing.user_id);
        return {
          user_id: existing.user_id,
          is_anonymous: user === null ? true : user.is_anonymous,
          session_id: existing.id,
          expires_at: expiresAt,
          reused: true,
        };
      }
    }

    const user = await this.repo.users.createAnonymous({ user_agent: userAgent, at: now });
    const session = await this.repo.sessions.create({
      user_id: user.id,
      ttl_days: this.cfg.sessionTtlDays,
      user_agent: userAgent,
      at: now,
    });
    // 档案行随会话一起建：保证 `GET /profile` 永远能返回默认档案，而不是 404
    await this.repo.profiles.ensure(user.id, now);
    await this.repo.users.touchLastSeen(user.id, now);

    return {
      user_id: user.id,
      is_anonymous: user.is_anonymous,
      session_id: session.id,
      expires_at: session.expires_at,
      reused: false,
    };
  }

  /** 撤销会话（`DELETE /session`）。 */
  async revoke(sessionId: string | null): Promise<void> {
    if (sessionId === null || sessionId.length === 0) {
      return;
    }
    await this.repo.sessions.delete(sessionId);
  }

  /** 生成一个不会与真实会话冲突的演示会话 id（仅供 `seed/demo.ts` 使用）。 */
  static newSessionId(): string {
    return randomUUID();
  }
}

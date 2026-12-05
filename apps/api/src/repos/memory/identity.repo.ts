/**
 * 内存实现：身份（`users`）与会话（`sessions`）。
 *
 * 会话 id 直接作为 `cm_sid` cookie 的值（与 DB 设计一致：`sessions.id` 即 sid），
 * 因此不需要额外的映射表，也不存在「cookie 里放 userId」这种可伪造的写法。
 */
import { randomUUID } from 'node:crypto';
import type { SessionRecord, SessionRepository, UserRecord, UserRepository } from '../types';
import type { MemoryStore } from './store';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 内存实现：用户。 */
export class MemoryUserRepository implements UserRepository {
  constructor(private readonly store: MemoryStore) {}

  async createAnonymous(input: { user_agent: string | null; at: Date }): Promise<UserRecord> {
    const user: UserRecord = {
      id: randomUUID(),
      email: null,
      role: 'student',
      is_anonymous: true,
      email_verified_at: null,
      created_at: input.at,
      last_seen_at: input.at,
      deleted_at: null,
    };
    this.store.users.set(user.id, user);
    return { ...user };
  }

  async findById(id: string): Promise<UserRecord | null> {
    const user = this.store.users.get(id);
    return user === undefined ? null : { ...user };
  }

  async touchLastSeen(id: string, at: Date): Promise<void> {
    const user = this.store.users.get(id);
    if (user !== undefined) {
      user.last_seen_at = at;
    }
  }
}

/** 内存实现：会话。 */
export class MemorySessionRepository implements SessionRepository {
  constructor(private readonly store: MemoryStore) {}

  async create(input: {
    user_id: string;
    ttl_days: number;
    user_agent: string | null;
    at: Date;
  }): Promise<SessionRecord> {
    const session: SessionRecord = {
      id: randomUUID(),
      user_id: input.user_id,
      user_agent: input.user_agent,
      created_at: input.at,
      last_used_at: input.at,
      expires_at: new Date(input.at.getTime() + input.ttl_days * DAY_MS),
    };
    this.store.sessions.set(session.id, session);
    return { ...session };
  }

  async findValid(id: string, at: Date): Promise<SessionRecord | null> {
    const session = this.store.sessions.get(id);
    if (session === undefined) {
      return null;
    }
    if (session.expires_at.getTime() <= at.getTime()) {
      this.store.sessions.delete(id);
      return null;
    }
    return { ...session };
  }

  async touch(id: string, at: Date, expiresAt: Date): Promise<void> {
    const session = this.store.sessions.get(id);
    if (session !== undefined) {
      session.last_used_at = at;
      session.expires_at = expiresAt;
    }
  }

  async delete(id: string): Promise<void> {
    this.store.sessions.delete(id);
  }
}

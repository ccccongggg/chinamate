/**
 * Postgres 仓储：会话（`sessions`）。
 *
 * 会话 id 即 `cm_sid` cookie 值；`expires_at` 按滑动续期刷新。
 * 过期会话读取时删除（与内存实现一致）。
 */
import { randomUUID } from 'node:crypto';
import { and, eq, gt, requireDb, schema } from './_context';
import type { SessionRecord, SessionRepository } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

function rowToSession(row: typeof schema.sessions.$inferSelect): SessionRecord {
  return {
    id: row.id,
    user_id: row.userId,
    user_agent: row.userAgent,
    created_at: row.createdAt,
    last_used_at: row.lastUsedAt,
    expires_at: row.expiresAt,
  };
}

export class PostgresSessionRepository implements SessionRepository {
  async create(input: {
    user_id: string;
    ttl_days: number;
    user_agent: string | null;
    at: Date;
  }): Promise<SessionRecord> {
    const db = requireDb();
    const [row] = await db
      .insert(schema.sessions)
      .values({
        id: randomUUID(),
        userId: input.user_id,
        userAgent: input.user_agent,
        ipHash: null,
        createdAt: input.at,
        lastUsedAt: input.at,
        expiresAt: new Date(input.at.getTime() + input.ttl_days * DAY_MS),
      })
      .returning();
    return rowToSession(row);
  }

  async findValid(id: string, at: Date): Promise<SessionRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.sessions)
      .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, at)))
      .limit(1);
    if (row === undefined) {
      return null;
    }
    return rowToSession(row);
  }

  async touch(id: string, at: Date, expiresAt: Date): Promise<void> {
    const db = requireDb();
    await db
      .update(schema.sessions)
      .set({ lastUsedAt: at, expiresAt })
      .where(eq(schema.sessions.id, id));
  }

  async delete(id: string): Promise<void> {
    const db = requireDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, id));
  }
}

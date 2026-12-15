/**
 * Postgres 仓储：身份（`users`）。
 *
 * 与内存实现保持同一契约；软删字段 `deleted_at` 在读取时过滤，不做物理删除。
 */
import { randomUUID } from 'node:crypto';
import { eq, requireDb, schema } from './_context';
import type { UserRecord, UserRepository } from '../types';

function rowToUser(row: typeof schema.users.$inferSelect): UserRecord {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    is_anonymous: row.isAnonymous,
    email_verified_at: row.emailVerifiedAt,
    created_at: row.createdAt,
    last_seen_at: row.lastSeenAt,
    deleted_at: row.deletedAt,
  };
}

export class PostgresUserRepository implements UserRepository {
  async createAnonymous(input: { user_agent: string | null; at: Date }): Promise<UserRecord> {
    const db = requireDb();
    const [row] = await db
      .insert(schema.users)
      .values({
        id: randomUUID(),
        email: null,
        role: 'student',
        isAnonymous: true,
        emailVerifiedAt: null,
        createdAt: input.at,
        lastSeenAt: input.at,
        deletedAt: null,
      })
      .returning();
    return rowToUser(row);
  }

  async findById(id: string): Promise<UserRecord | null> {
    const db = requireDb();
    const [row] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, id))
      .limit(1);
    if (row === undefined || row.deletedAt !== null) {
      return null;
    }
    return rowToUser(row);
  }

  async touchLastSeen(id: string, at: Date): Promise<void> {
    const db = requireDb();
    await db
      .update(schema.users)
      .set({ lastSeenAt: at })
      .where(eq(schema.users.id, id));
  }
}

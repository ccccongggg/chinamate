/**
 * Postgres 仓储装配（`DATABASE_URL` 存在时选用）。
 *
 * 与内存实现实现同一 `Repository` 契约，service 层无感知；连接池 / 事务 / schema 全部
 * 来自 `@cm/db`。`ping()` 走 `SELECT 1`，未配置数据库或连接失败返回 `false`，不抛崩。
 *
 * 迁移路径（在目标 PG 内执行）：
 *   1. `pnpm --filter @cm/db db:generate`（schema 变更时产出增量迁移）
 *   2. 应用 `packages/db/migrations/*.sql`（含扩展与建表 DDL）
 *   3. `pnpm --filter @cm/api tsx src/seed/db-seed.ts`（城市/学校/配置/知识/文化种子）
 */
import { pingDatabase } from '@cm/db';
import type { Repository } from '../types';
import { PostgresUserRepository } from './users';
import { PostgresSessionRepository } from './sessions';
import { PostgresProfileRepository } from './profiles';
import { PostgresPlanTaskRepository } from './plans';
import { PostgresNotificationRepository } from './notifications';
import {
  PostgresConfigRepository,
  PostgresCultureRepository,
  PostgresIdempotencyRepository,
  PostgresKnowledgeRepository,
} from './catalog';
import { PostgresConversationRepository } from './conversations';

export { NotImplementedError } from './_context';

/** Postgres 仓储。 */
export class PostgresRepository implements Repository {
  readonly kind = 'postgres' as const;
  readonly users = new PostgresUserRepository();
  readonly sessions = new PostgresSessionRepository();
  readonly profiles = new PostgresProfileRepository();
  readonly plans = new PostgresPlanTaskRepository();
  readonly notifications = new PostgresNotificationRepository();
  readonly idempotency = new PostgresIdempotencyRepository();
  readonly config = new PostgresConfigRepository();
  readonly knowledge = new PostgresKnowledgeRepository();
  readonly culture = new PostgresCultureRepository();
  readonly conversations = new PostgresConversationRepository();

  async ping(): Promise<boolean> {
    return pingDatabase();
  }
}

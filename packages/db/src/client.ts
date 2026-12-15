/**
 * 数据库连接（**惰性**）。
 *
 * 设计要点：`DATABASE_URL` 为空时本模块导出 `null`，apps/api 自动切到内存仓储，
 * 因此"没装 Postgres"不是启动阻塞项，演示链路必须完整可用。
 *
 * 注意：`new Pool()` 不会立刻建连（pg 在首次 query 时才连接），所以即便本模块在
 * 启动时求值，也不会拖慢进程；`DATABASE_URL` 仍需在 import 前注入（dotenv 先行）。
 */
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { readFileSync } from 'node:fs';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema/index.js';

/** 事务句柄类型（从 drizzle 的 transaction 签名反推，避免手写泛型漂移）。 */
export type Database = NodePgDatabase<typeof schema>;
export type DbTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** 默认连接池大小；跨境网络下不宜开太大，避免握手排队。 */
const DEFAULT_POOL_MAX = 10;

/** 读取并规整 DATABASE_URL：空白串等价于"未配置"。 */
function readDatabaseUrl(): string | null {
  const raw = process.env.DATABASE_URL;
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** 是否配置了数据库（等价于"是否走真实仓储"）。 */
export function hasDatabase(): boolean {
  return readDatabaseUrl() !== null;
}

/**
 * TLS 选项（云数据库专用）。
 *
 * 华为云 RDS 等托管库使用平台自签 CA：`sslmode=require` 会被 pg 当成 verify-full，
 * 直接握手失败（SELF_SIGNED_CERT_IN_CHAIN）。这里提供两个显式开关，默认都不启用，
 * 保持本地 docker-compose（无 TLS）与普通托管库行为不变：
 * - `DATABASE_SSL_NO_VERIFY=1`：加密但不校验证书链（内网直连场景的兜底）
 * - `DATABASE_SSL_CA_PATH`：指定 CA 证书路径，走完整校验（**生产首选**）
 */
function readSslConfig(): PoolConfig['ssl'] {
  const caPath = process.env.DATABASE_SSL_CA_PATH?.trim();
  if (caPath) {
    return { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true };
  }
  const noVerify = (process.env.DATABASE_SSL_NO_VERIFY ?? '').trim().toLowerCase();
  if (noVerify === '1' || noVerify === 'true') {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

function createPool(): Pool | null {
  const connectionString = readDatabaseUrl();
  if (connectionString === null) {
    return null;
  }
  const maxRaw = Number(process.env.DATABASE_POOL_MAX ?? DEFAULT_POOL_MAX);
  const max = Number.isFinite(maxRaw) && maxRaw > 0 ? maxRaw : DEFAULT_POOL_MAX;
  const ssl = readSslConfig();
  // 注意：pg 解析 `connectionString` 时会用其中的 sslmode 覆盖显式 `ssl` 配置
  // （sslmode=require 在 pg 8.16+ 被当作 verify-full）。因此启用 TLS 开关时，
  // 改为逐字段连接，确保 `ssl` 真正生效。
  const base: PoolConfig =
    ssl === undefined
      ? { connectionString }
      : (() => {
          const parsed = new URL(connectionString);
          return {
            host: parsed.hostname,
            port: parsed.port ? Number(parsed.port) : 5432,
            user: decodeURIComponent(parsed.username),
            password: decodeURIComponent(parsed.password),
            database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
            ssl,
          } satisfies PoolConfig;
        })();
  const config: PoolConfig = {
    ...base,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  };
  const created = new Pool(config);
  // 空闲连接错误不应让进程崩溃（跨境链路偶发 reset 属正常）
  created.on('error', (error: Error) => {
    console.error('[cm/db] idle client error:', error.message);
  });
  return created;
}

/** 连接池；未配置 `DATABASE_URL` 时为 `null`。 */
export const pool: Pool | null = createPool();

/** Drizzle 实例；未配置 `DATABASE_URL` 时为 `null`。 */
export const db: Database | null = pool === null ? null : drizzle(pool, { schema });

/** 取 Drizzle 实例；未配置数据库时抛错（调用方应先判断 `hasDatabase()`）。 */
export function requireDb(): Database {
  if (db === null) {
    throw new Error('[cm/db] DATABASE_URL is not configured; the API should use the in-memory repository instead.');
  }
  return db;
}

/**
 * 事务助手。
 *
 * 事务边界是本项目的硬要求：`plans` / `user_tasks` / `task_status_events` / `notifications`
 * 必须在**同一个事务**里落库，否则会出现"任务已重排但提醒还是旧的"。
 */
export async function withTx<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
  return requireDb().transaction(async (tx) => fn(tx));
}

/** 健康检查：`SELECT 1`。未配置数据库或连接失败返回 `false`。 */
export async function pingDatabase(): Promise<boolean> {
  if (pool === null) {
    return false;
  }
  try {
    await pool.query('SELECT 1');
    return true;
  } catch (error) {
    console.error('[cm/db] ping failed:', error instanceof Error ? error.message : String(error));
    return false;
  }
}

/** 优雅关闭（测试 teardown 与进程退出时调用）。 */
export async function closePool(): Promise<void> {
  if (pool === null) {
    return;
  }
  await pool.end();
}

export { schema };

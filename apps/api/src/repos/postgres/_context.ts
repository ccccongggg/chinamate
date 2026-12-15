/**
 * Postgres 仓储共享上下文。
 *
 * 统一从 `@cm/db` 拿连接实例 / 事务助手 / schema 表对象，避免在 api 层重复声明
 * drizzle-orm 依赖。所有仓储方法只通过这里访问数据库，连接池与惰性建连规则保持一致。
 */
import { requireDb, schema, withTx } from '@cm/db';

export { requireDb, schema, withTx };
export { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from '@cm/db';

/** 未实现错误（`name` 固定为 `NOT_IMPLEMENTED`，便于日志检索）。 */
export class NotImplementedError extends Error {
  readonly method: string;

  constructor(method: string) {
    super(
      `[cm/api] postgres repository method "${method}" is not implemented yet. Unset DATABASE_URL to use the in-memory repository.`,
    );
    this.name = 'NOT_IMPLEMENTED';
    this.method = method;
  }
}

/** 数值兜底：pg 对 numeric 列返回字符串，仓储记录形状要求 number。 */
export function toNumber(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 数组兜底：jsonb / text[] 列在异常时回退空数组。 */
export function toArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

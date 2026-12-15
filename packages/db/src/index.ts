/**
 * `@cm/db` —— 数据层唯一出口（schema + 连接 + 事务助手）。
 *
 * 分层规则（docs/02 §2.2）：本包只允许依赖 drizzle-orm / pg / @cm/contracts（类型），
 * 禁止任何上层业务逻辑。API 通过这里拿 schema 与 tx，不直接 new Pool()。
 */
export * from './schema/index.js';
export * from './client.js';

/**
 * 透传 drizzle 查询辅助函数，供上层仓储构造 where / 排序条件。
 * 不在 @cm/api 重复声明 drizzle-orm 依赖，避免两套 ORM 版本漂移。
 */
export { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';

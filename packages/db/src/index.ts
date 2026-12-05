/**
 * `@cm/db` —— 数据层唯一出口（schema + 连接 + 事务助手）。
 *
 * 分层规则（docs/02 §2.2）：本包只允许依赖 drizzle-orm / pg / @cm/contracts（类型），
 * 禁止任何上层业务逻辑。API 通过这里拿 schema 与 tx，不直接 new Pool()。
 */
export * from './schema/index.js';
export * from './client.js';

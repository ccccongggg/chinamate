/**
 * PostgreSQL 自定义列类型（Drizzle 未内建，但 DDL 需要）。
 *
 * - `citext`：`users.email` 大小写不敏感唯一（避免 Alice@x.com 与 alice@x.com 重复注册）
 * - `tsvector`：`knowledge_chunks.tsv` 全文索引列（GENERATED ALWAYS AS ... STORED）
 *
 * 之所以用 `customType` 而不是裸 `text`：drizzle-kit 生成迁移时能保留真实类型，
 * 否则 `generate` 会尝试把 citext 改成 text，造成无意义的 DDL 变更。
 */
import { customType } from 'drizzle-orm/pg-core';

export const citext = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'citext';
  },
});

export const tsvector = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'tsvector';
  },
});

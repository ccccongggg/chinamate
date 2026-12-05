import { defineConfig } from 'drizzle-kit';

/**
 * drizzle-kit 配置。
 *
 * - `schema` 指向 barrel，保证生成迁移时覆盖全部 21+1 张表
 * - `out` 指向 `migrations/`，迁移文件纳入版本库人工审阅（DDL 必须可读可审计）
 * - 本地默认连接 docker-compose 暴露的 5433；CI/部署以 DATABASE_URL 覆盖
 */
const databaseUrl = process.env.DATABASE_URL?.trim();

export default defineConfig({
  schema: './src/schema/index.ts',
  out: './migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: databaseUrl && databaseUrl.length > 0 ? databaseUrl : 'postgres://chinamate:chinamate@localhost:5433/chinamate',
  },
  verbose: true,
  strict: false,
});

/**
 * 进程入口。
 *
 * 只做四件事：装配 → 播种演示数据 → 监听 → 优雅退出。
 * 业务逻辑一律不在这里（连 `/health` 的实现在 `app.ts`）。
 *
 * ⚠️ `./env` 必须是**第一个 import**：`config.ts` 与 `@cm/db` 都在模块加载时读取
 * `process.env`，而 ESM 按 import 顺序求值。放后面会导致 `.env` 不生效。
 */
import './env';
import { closePool } from '@cm/db';
import { createApp } from './app';
import { config } from './config';
import { buildContainer } from './container';
import { seedDemo } from './seed/demo';

async function main(): Promise<void> {
  const container = buildContainer(config);
  const app = createApp(container);

  if (config.demoSeed) {
    try {
      await seedDemo(container);
    } catch (error) {
      // 演示数据失败不应该挡住服务启动（否则一个数据问题会让整个 API 起不来）
      console.error('[cm/api] demo seed failed:', error instanceof Error ? error.message : String(error));
    }
  }

  const server = app.listen(config.port, config.host, () => {
    console.info(`[cm/api] listening on http://${config.host}:${config.port} (env=${config.nodeEnv})`);
    console.info(`[cm/api] health: http://${config.host}:${config.port}/health`);
    console.info(`[cm/api] api base: http://${config.host}:${config.port}/api/v1`);
  });

  server.on('error', (error) => {
    console.error('[cm/api] server error:', error.message);
    process.exitCode = 1;
  });

  const shutdown = (signal: string): void => {
    console.info(`[cm/api] received ${signal}, shutting down...`);
    server.close(() => {
      void Promise.all([closePool().catch(() => undefined), container.cache.close().catch(() => undefined)])
        .finally(() => {
          console.info('[cm/api] closed');
          process.exit(0);
        });
    });
    // 兜底：10s 内没关掉就强退，避免僵尸进程占端口
    setTimeout(() => process.exit(0), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void main().catch((error: unknown) => {
  console.error('[cm/api] fatal startup error:', error instanceof Error ? error.stack : String(error));
  process.exit(1);
});

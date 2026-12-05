/**
 * Express 应用装配。
 *
 * 中间件顺序是**有语义的**，不要随意调换：
 * 1. `requestId`：最先，保证后续任何错误信封都有 `request_id`；
 * 2. `cors`：401/400 也要带 CORS 头，否则浏览器端只能看到 "CORS error" 而看不到真正原因；
 * 3. `express.json`：坏 JSON 的错误由 `errorHandler` 统一映射成 400；
 * 4. `cookieParser` + `attachSession`：把 `cm_sid` 解析成 `req.userId`（公开端点放行）；
 * 5. `registerRoutes`：路由层只做 zod.parse + 调 service；
 * 6. `notFoundHandler` + `errorHandler`：必须在最后。
 */
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import type { Container } from './container';
import { errorHandler, notFoundHandler, asyncRoute } from './middleware/error-handler';
import { requestId } from './middleware/request-id';
import { attachSession } from './middleware/session';
import { registerRoutes } from './routes/index';

/** 请求体上限：本轮最大请求是 PATCH /profile，1MB 足够且能挡住明显滥用。 */
const BODY_LIMIT = '1mb';

/**
 * 创建 app（不监听端口，便于测试直接 `supertest(createApp(...))`）。
 */
export function createApp(container: Container): Express {
  const app = express();
  const { config, repo } = container;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(
    cors({
      origin: config.webOrigin,
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'Idempotency-Replayed'],
    }),
  );
  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(cookieParser());
  app.use(attachSession(repo, config));

  // 健康检查（不挂 /api/v1：探针不该跟着 API 版本走）
  app.get(
    '/health',
    asyncRoute(async (_req, res) => {
      const db = await repo.ping();
      res.status(200).json({
        ok: true,
        db,
        uptime: Math.round(process.uptime()),
      });
    }),
  );

  registerRoutes(app, container);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

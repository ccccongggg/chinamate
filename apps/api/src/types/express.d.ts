/**
 * Express Request 的类型扩展。
 *
 * 只加三个请求级字段，避免各层用 `(req as any).userId` 绕过类型系统：
 * - `requestId`：请求追踪（响应头 `X-Request-Id`，错误信封 `request_id`）
 * - `userId` / `sessionId`：`session` 中间件解析 `cm_sid` 后填充
 */
declare global {
  namespace Express {
    interface Request {
      requestId: string;
      userId?: string;
      sessionId?: string;
    }
  }
}

export {};

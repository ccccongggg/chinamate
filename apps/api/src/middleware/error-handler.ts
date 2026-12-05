/**
 * 统一错误信封中间件（Express 版 `HttpExceptionFilter`）。
 *
 * 三层职责：
 * 1. `asyncRoute`：Express 4 不会捕获 async handler 的 rejection，统一包一层转 `next(err)`。
 * 2. `notFoundHandler`：未命中任何路由 → 404 信封（而不是 Express 默认的 HTML 页）。
 * 3. `errorHandler`：把 `ApiError` / `ZodError` / body 解析错误 / 未知错误映射成统一信封。
 *
 * 回包前用 `ErrorEnvelopeSchema` 校验一次：保证「错误信封本身」也不会漂移。
 */
import { ErrorEnvelopeSchema, type ErrorCode } from '@cm/contracts';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import { ApiError, notFound } from '../errors';

/** 把 async handler 的 rejection 交给 Express 错误管线。 */
export function asyncRoute(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

/** zod issues → 前端可做行内报错的形状。 */
function toValidationIssues(error: ZodError): { path: (string | number)[]; code: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.filter((segment): segment is string | number =>
      typeof segment === 'string' || typeof segment === 'number',
    ),
    code: issue.code,
    message: issue.message,
  }));
}

/** 发送统一错误信封。 */
function sendEnvelope(
  req: Request,
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): void {
  const envelope = {
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
      request_id: req.requestId ?? 'req_unknown',
    },
  };
  // 信封形状自检：宁可 500 也不给前端一个不合契约的错误体
  const validated = ErrorEnvelopeSchema.safeParse(envelope);
  if (!validated.success) {
    res.status(500).json({
      error: {
        code: 'INTERNAL',
        message: 'Error envelope failed contract validation.',
        request_id: req.requestId ?? 'req_unknown',
      },
    });
    return;
  }
  res.status(status).json(validated.data);
}

/** 未命中路由的 404。 */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(notFound(`No route matches ${req.method} ${req.path}.`));
}

/**
 * 统一错误处理（必须是最后一个中间件）。
 */
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // 响应已开始写出（流式场景）时只能交给默认处理器
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    sendEnvelope(req, res, error.status, error.code, error.message, error.details);
    return;
  }

  if (error instanceof ZodError) {
    sendEnvelope(req, res, 400, 'VALIDATION_FAILED', 'Request validation failed.', {
      issues: toValidationIssues(error),
    });
    return;
  }

  // express.json() 解析失败：给 400 而不是 500，否则前端会把「用户发了坏 JSON」当成服务故障
  if (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    (error as { type?: unknown }).type === 'entity.parse.failed'
  ) {
    sendEnvelope(req, res, 400, 'VALIDATION_FAILED', 'Request body is not valid JSON.');
    return;
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    (error as { type?: unknown }).type === 'entity.too.large'
  ) {
    sendEnvelope(req, res, 400, 'VALIDATION_FAILED', 'Request body is too large.');
    return;
  }

  const message = error instanceof Error ? error.message : String(error);
  console.error(`[cm/api] unhandled error (request_id=${req.requestId ?? 'unknown'}):`, error);
  sendEnvelope(req, res, 500, 'INTERNAL', 'Internal server error.', {
    // 开发环境把原因带出来，生产环境只留在服务端日志
    reason: process.env.NODE_ENV === 'production' ? undefined : message,
  });
}

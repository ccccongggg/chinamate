/**
 * 请求追踪中间件。
 *
 * 上游（Next.js BFF / 网关）可能已经生成 `X-Request-Id`，这里优先复用，
 * 缺失或格式异常时自造一个。响应头回写同值，前端与日志可以据此对齐。
 */
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** 允许透传的 request id 形状（防止头注入把换行带进日志）。 */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * 给每个请求分配 `requestId`。
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const generated = `req_${randomUUID()}`;
  req.requestId = incoming !== undefined && SAFE_REQUEST_ID.test(incoming) ? incoming : generated;
  res.setHeader('X-Request-Id', req.requestId);
  next();
}

/**
 * 幂等中间件（docs/02 §5.1：`Idempotency-Key` 24h 内重放返回首次响应）。
 *
 * 为什么放在中间件而不是 service：
 * 重放要求「原样返回首次响应体（含状态码）」，只有包裹 `res.json` 才能做到；
 * 若在 service 里做，每个调用点都要自己缓存返回值，很容易漏一处。
 *
 * 关键约束：
 * - 只有 **2xx** 响应会被记录。4xx/5xx 不记录，让客户端可以换参数重试。
 * - 同 key 但请求体不同 → 409 CONFLICT（否则会把 B 的响应当成 A 的）。
 * - 未带 key 时**放行**（按普通请求处理）。docs 要求客户端带，但服务端强制要求会让
 *   「先用 curl 试一下」这种最基本的联调动作失败，因此降级为可选并打日志。
 */
import { createHash } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { conflict } from '../errors';
import type { IdempotencyRecord, Repository } from '../repos/types';

/** 稳定序列化（键排序），保证同一请求体得到同一 hash。 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

/** 请求指纹：方法 + 路径 + 查询 + 请求体。 */
export function fingerprintRequest(req: Request): string {
  const hash = createHash('sha256');
  hash.update(req.method);
  hash.update('|');
  hash.update(req.originalUrl);
  hash.update('|');
  hash.update(stableStringify(req.body ?? null));
  return hash.digest('hex');
}

export interface IdempotencyOptions {
  repo: Repository;
  /** 端点标识（写入 `idempotency_keys.endpoint`，避免跨端点串味）。 */
  endpoint: string;
  ttlHours: number;
}

/**
 * 构造幂等中间件。必须挂在 `requireSession` 之后（需要 `req.userId`）。
 */
export function idempotency(options: IdempotencyOptions): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const rawKey = req.header('idempotency-key');
    const userId = req.userId;
    if (rawKey === undefined || rawKey.length === 0 || userId === undefined) {
      if (rawKey === undefined) {
        console.debug(`[cm/api] ${req.method} ${req.path}: no Idempotency-Key, replay disabled`);
      }
      next();
      return;
    }

    const key = rawKey.slice(0, 200);
    const requestHash = fingerprintRequest(req);

    options.repo.idempotency
      .get(userId, options.endpoint, key)
      .then((existing: IdempotencyRecord | null) => {
        if (existing !== null) {
          if (existing.request_hash !== requestHash) {
            next(
              conflict('This Idempotency-Key was already used with a different request body.', {
                idempotency_key: key,
              }),
            );
            return;
          }
          res.setHeader('Idempotency-Replayed', 'true');
          res.status(existing.response_status).json(existing.response_body);
          return;
        }

        const originalJson = res.json.bind(res);
        res.json = (body: unknown) => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const now = new Date();
            const record: IdempotencyRecord = {
              user_id: userId,
              key,
              endpoint: options.endpoint,
              request_hash: requestHash,
              response_status: res.statusCode,
              response_body: body,
              created_at: now,
              expires_at: new Date(now.getTime() + options.ttlHours * 60 * 60 * 1000),
            };
            // 不 await：响应不该等落库。失败只影响重放能力，不影响本次结果。
            options.repo.idempotency.save(record).catch((error: unknown) => {
              console.warn(
                '[cm/api] failed to persist idempotency record:',
                error instanceof Error ? error.message : String(error),
              );
            });
          }
          return originalJson(body);
        };
        next();
      })
      .catch(next);
  };
}

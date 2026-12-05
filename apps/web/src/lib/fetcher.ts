import { ErrorEnvelopeSchema } from '@cm/contracts';
import type { ErrorCode } from '@cm/contracts';
// ⚠️ DEMO-ONLY：后端未启动时用假数据渲染完整前端；`NEXT_PUBLIC_DEMO_MODE=0` 关闭。
// 删除演示数据时：删掉这两行 import + 下方 requestJson 里的 demo 分支 + 整个 src/demo/ 目录。
import { DEMO_MODE } from '@/demo';
import { demoRequest } from '@/demo/handler';

/** 前端额外的错误分类：网络不可达、契约不匹配。 */
export type ApiErrorCode = ErrorCode | 'NETWORK' | 'CONTRACT_MISMATCH';

/** 统一的前端 API 异常。UI 只依赖 `code` + `status` 决定展示。 */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: Record<string, unknown>;
  readonly requestId: string;

  constructor(
    message: string,
    init: {
      status: number;
      code: ApiErrorCode;
      details?: Record<string, unknown>;
      requestId?: string;
    },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? {};
    this.requestId = init.requestId ?? '';
  }
}

/** 生成请求追踪 id（BFF 会透传到 api 与 ai_call_logs）。 */
export function createRequestId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') {
    return `web_${cryptoRef.randomUUID()}`;
  }
  return `web_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** 判断是否为「资源不存在」——多数页面把它当作空态而不是错误。 */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiClientError && (error.status === 404 || error.code === 'NOT_FOUND');
}

/** 后端不可达（BFF 转发失败 / 网络抖动）。 */
export function isUnavailable(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    (error.code === 'NETWORK' ||
      error.code === 'DEPENDENCY_UNAVAILABLE' ||
      error.code === 'AI_UNAVAILABLE' ||
      error.status >= 500)
  );
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/**
 * 发往同源 BFF（`/api/proxy/*`）的底层请求。
 *
 * 返回 `unknown`，由调用方用 zod schema 解析——避免 `as T` 把契约错误藏起来。
 */
export async function requestJson(path: string, options: RequestOptions = {}): Promise<unknown> {
  // ⚠️ DEMO-ONLY：命中演示路由时直接返回假数据（仍会经过 api-client 的 zod 校验）。
  // 未命中的路径返回 undefined，照常走真实网络，保证真实链路不被吞掉。
  if (DEMO_MODE) {
    const demoPayload = demoRequest(path, options);
    if (demoPayload !== undefined) return demoPayload;
  }

  const url = `/api/proxy${path.startsWith('/') ? path : `/${path}`}`;
  const requestId = createRequestId();
  const headers: Record<string, string> = {
    accept: 'application/json',
    'x-request-id': requestId,
    ...options.headers,
  };
  const method = options.method ?? 'GET';
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: options.signal,
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'network error';
    throw new ApiClientError(message, { status: 0, code: 'NETWORK', requestId });
  }

  const text = await response.text();
  let payload: unknown;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = undefined;
    }
  }

  if (!response.ok) {
    const envelope = ErrorEnvelopeSchema.safeParse(payload);
    if (envelope.success) {
      throw new ApiClientError(envelope.data.error.message, {
        status: response.status,
        code: envelope.data.error.code,
        details: envelope.data.error.details,
        requestId: envelope.data.error.request_id,
      });
    }
    const fallbackCode: ApiErrorCode =
      response.status === 404
        ? 'NOT_FOUND'
        : response.status === 401
          ? 'UNAUTHORIZED'
          : response.status === 429
            ? 'RATE_LIMITED'
            : 'INTERNAL';
    throw new ApiClientError(`Request failed (${response.status})`, {
      status: response.status,
      code: fallbackCode,
      requestId,
    });
  }

  return payload;
}

/** 契约解析失败时抛出的明确错误，方便联调时一眼定位是 API 形状问题。 */
export function contractMismatch(path: string, issues: string): never {
  throw new ApiClientError(`Response for ${path} did not match @cm/contracts: ${issues}`, {
    status: 0,
    code: 'CONTRACT_MISMATCH',
  });
}

/** 拼接查询串，自动跳过空值。 */
export function toQuery(
  params: Record<string, string | number | boolean | null | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query.length > 0 ? `?${query}` : '';
}

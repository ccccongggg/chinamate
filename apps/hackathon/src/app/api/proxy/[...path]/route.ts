import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * BFF：浏览器只与同源 `/api/proxy/*` 通信，由这里转发到内部 API。
 *
 * 之所以放在 Next 侧而不是让浏览器直连 8788：
 * - `sid` 是 HttpOnly Cookie，跨域会被 CORS 与 SameSite 双重阻断；
 * - request-id 在这一层生成/透传，方便一条链路追到底；
 * - 后端未启动时返回统一错误信封，前端能稳定进入空态而不是白屏。
 */
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://127.0.0.1:8788';
const API_PREFIX = '/api/v1';
const UPSTREAM_TIMEOUT_MS = 8_000;

function requestIdFrom(request: NextRequest): string {
  const incoming = request.headers.get('x-request-id');
  if (incoming && incoming.length > 0 && incoming.length <= 128) return incoming;
  return `bff_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function errorEnvelope(
  code: string,
  message: string,
  requestId: string,
  status: number,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, request_id: requestId } },
    { status, headers: { 'x-request-id': requestId, 'cache-control': 'no-store' } },
  );
}

async function forward(request: NextRequest, segments: string[]): Promise<NextResponse> {
  const requestId = requestIdFrom(request);
  const base = API_BASE_URL.replace(/\/+$/, '');
  const path = segments.map((segment) => encodeURIComponent(segment)).join('/');
  const target = `${base}${API_PREFIX}/${path}${request.nextUrl.search}`;

  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? undefined : await request.text();

  const headers: Record<string, string> = {
    'x-request-id': requestId,
    accept: request.headers.get('accept') ?? 'application/json',
  };
  const contentType = request.headers.get('content-type');
  if (contentType) headers['content-type'] = contentType;
  const cookie = request.headers.get('cookie');
  if (cookie) headers.cookie = cookie;
  const idempotencyKey = request.headers.get('idempotency-key');
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : 'upstream unreachable';
    return errorEnvelope(
      'DEPENDENCY_UNAVAILABLE',
      `ChinaMate API is unreachable (${reason}).`,
      requestId,
      503,
    );
  }

  const text = await upstream.text();
  const responseHeaders = new Headers({
    'x-request-id': requestId,
    'cache-control': 'no-store',
  });
  const upstreamContentType = upstream.headers.get('content-type');
  if (upstreamContentType) responseHeaders.set('content-type', upstreamContentType);

  // 透传 Set-Cookie（`sid` 建立/撤销都在 api 侧完成）。
  const getSetCookie = upstream.headers.getSetCookie;
  if (typeof getSetCookie === 'function') {
    for (const value of getSetCookie.call(upstream.headers)) {
      responseHeaders.append('set-cookie', value);
    }
  } else {
    const raw = upstream.headers.get('set-cookie');
    if (raw) responseHeaders.append('set-cookie', raw);
  }

  if (upstream.status === 204 || upstream.status === 304) {
    return new NextResponse(null, { status: upstream.status, headers: responseHeaders });
  }

  return new NextResponse(text, { status: upstream.status, headers: responseHeaders });
}

interface RouteContext {
  params: { path: string[] };
}

export async function GET(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return forward(request, context.params.path ?? []);
}

export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return forward(request, context.params.path ?? []);
}

export async function PATCH(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return forward(request, context.params.path ?? []);
}

export async function PUT(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return forward(request, context.params.path ?? []);
}

export async function DELETE(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  return forward(request, context.params.path ?? []);
}

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * L1 静态图的唯一出口。
 *
 * 为什么不让浏览器直连 `apis.map.qq.com`：
 * 1. Key 会以明文出现在 `<img src>` 里，等于挂在墙上给人抄；后端持有才不会被盗刷配额。
 * 2. 静态图按次计费，同一片区的图对所有人是同一张——这层可以做缓存，
 *    把「每用户每次」降成「每片区一次」，演示环境基本不可能把免费额度用完。
 * 3. 前端只认自己的域名，后端还能顺手做参数白名单，防止有人拿它当免费图片代理。
 *
 * 未配置 `TMAP_KEY` 时返回 204：前端会渲染「示意图」占位，而不是裂图或白块。
 * 这条路径必须保住——README 承诺过「不装任何外部服务也能跑完整前端」。
 */

const UPSTREAM = 'https://apis.map.qq.com/ws/staticmap/v2/';
// 实测：从本机直连腾讯静态图，冷缓存一次要 13–18 秒（体积影响很小，主要耗在网络往返 +
// 出图计算）。原先设 10 秒等于「冷启动必 502」，前端就只能退到示意画布——真实底图永远出不来。
// 缓存命中是 15ms 量级，所以放宽超时只影响第一次。
const UPSTREAM_TIMEOUT_MS = 25_000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 120;
const MAX_WIDTH = 640;
const MAX_HEIGHT = 480;
const MIN_ZOOM = 3;
const MAX_ZOOM = 18;

interface CachedImage {
  body: ArrayBuffer;
  contentType: string;
  expiresAt: number;
}

/** 进程内缓存。多实例部署时各存各的，只是少省几次调用，不会出错。 */
const cache = new Map<string, CachedImage>();

function readCache(key: string): CachedImage | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit;
}

function writeCache(key: string, value: CachedImage): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    // 简单的 FIFO 淘汰：地图图面数量天然有限，不值得引入 LRU 依赖。
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, value);
}

function parseCoordinate(raw: string | null): { lat: number; lng: number } | null {
  if (!raw) return null;
  const [latText, lngText] = raw.split(',');
  const lat = Number(latText);
  const lng = Number(lngText);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -85 || lat > 85 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function parseSize(raw: string | null): { width: number; height: number } | null {
  if (!raw) return null;
  const [widthText, heightText] = raw.split('*');
  const width = Math.round(Number(widthText));
  const height = Math.round(Number(heightText));
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width < 100 || height < 100 || width > MAX_WIDTH || height > MAX_HEIGHT) return null;
  return { width, height };
}

function reject(reason: string, status: number): NextResponse {
  return new NextResponse(null, {
    status,
    headers: { 'x-map-status': reason, 'cache-control': 'no-store' },
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const key = process.env.TMAP_KEY?.trim();
  if (!key) return reject('unconfigured', 204);

  const params = request.nextUrl.searchParams;
  const center = parseCoordinate(params.get('center'));
  const size = parseSize(params.get('size'));
  const zoom = Math.round(Number(params.get('zoom') ?? '14'));

  if (!center || !size) return reject('bad-params', 400);
  if (!Number.isFinite(zoom) || zoom < MIN_ZOOM || zoom > MAX_ZOOM) return reject('bad-params', 400);

  const scale = params.get('scale') === '1' ? 1 : 2;
  // 缓存键用归一化后的参数，避免 `/14` 与 `/14.0` 存成两张。
  const cacheKey = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}@${zoom}@${size.width}x${size.height}@${scale}`;

  const cached = readCache(cacheKey);
  if (cached) {
    return new NextResponse(cached.body, {
      status: 200,
      headers: {
        'content-type': cached.contentType,
        'cache-control': 'public, max-age=604800, immutable',
        'x-map-status': 'hit',
      },
    });
  }

  const upstreamUrl = new URL(UPSTREAM);
  upstreamUrl.searchParams.set('center', `${center.lat},${center.lng}`);
  upstreamUrl.searchParams.set('zoom', String(zoom));
  upstreamUrl.searchParams.set('size', `${size.width}*${size.height}`);
  upstreamUrl.searchParams.set('scale', String(scale));
  upstreamUrl.searchParams.set('key', key);

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      // 地图图面不随用户变化，但配额与时效由我们自己控，交给 Next 的 Data Cache 反而不可见。
      cache: 'no-store',
    });
  } catch {
    return reject('upstream-error', 502);
  }

  const contentType = upstream.headers.get('content-type') ?? '';

  if (!upstream.ok || !contentType.startsWith('image/')) {
    // 腾讯在出错时返回 JSON（如 key 无效、额度超限），把它降级成 502 让前端走占位图，
    // 不把错误码透给浏览器——否则用户看到的是一张写着英文报错的图片。
    return reject('upstream-rejected', 502);
  }

  // 读 body 也可能超时（上游先回了响应头、随后卡住），必须单独兜住，
  // 否则会冒到 Next 的默认错误处理，变成一个没有语义的 500。
  let body: ArrayBuffer;
  try {
    body = await upstream.arrayBuffer();
  } catch {
    return reject('upstream-body-error', 502);
  }
  if (body.byteLength === 0) return reject('empty-image', 502);

  writeCache(cacheKey, { body, contentType, expiresAt: Date.now() + CACHE_TTL_MS });

  return new NextResponse(body, {
    status: 200,
    headers: {
      'content-type': contentType,
      'cache-control': 'public, max-age=604800, immutable',
      'x-map-status': 'miss',
    },
  });
}

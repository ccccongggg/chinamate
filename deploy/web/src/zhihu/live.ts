import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * 知乎实时通道（可选）。
 *
 * 两种传输：
 *   - `cli`  ：spawn 本机的 `zhihu-cli`，凭证走系统凭证库。仅适合本地/自有服务器。
 *   - `http` ：直接打 `https://developer.zhihu.com/api/v1/*`，Bearer + 秒级时间戳。
 *              托管环境必须用这个：装不了二进制，只能把 Access Secret 放进环境变量。
 *
 * 默认关闭。原因不是技术，是额度：免费试用档搜索/知识库各 10 次/天，
 * 按用户提问实时打接口，几轮就烧穿。生产形态应该是「定时刷新 + 请求读缓存」。
 */

const run = promisify(execFile);

export type LiveTransport = 'cli' | 'http' | 'none';

export interface LiveConfig {
  enabled: boolean;
  transport: LiveTransport;
  baseUrl: string;
  cliPath: string;
}

export function liveConfig(): LiveConfig {
  const secret = (process.env.ZHIHU_ACCESS_SECRET ?? '').trim();
  const enabled = process.env.ZHIHU_LIVE === '1';
  const baseUrl = (process.env.ZHIHU_API_BASE ?? '').trim() || 'https://developer.zhihu.com';
  const cliPath = (process.env.ZHIHU_CLI_PATH ?? '').trim() || 'zhihu-cli';

  const transport: LiveTransport = secret.length > 0 ? 'http' : process.platform === 'win32' || process.platform === 'darwin' ? 'cli' : 'none';

  return { enabled, transport: enabled ? transport : 'none', baseUrl, cliPath };
}

export interface QuotaItem {
  api_id: string;
  name: string;
  total: number;
  used: number;
  remaining: number;
}

/** 平台返回的业务错误码：`30002` = 当天额度用尽。 */
const QUOTA_EXCEEDED = 30002;

/**
 * 额度耗尽后别每来一个提问就 spawn 一次 CLI —— 白等、还刷日志。
 * 停 30 分钟再试：够覆盖一次演示，又不会到第二天才恢复。
 */
const QUOTA_BACKOFF_MS = 30 * 60 * 1000;
let quotaBlockedUntil = 0;

export function liveBlocked(): boolean {
  return Date.now() < quotaBlockedUntil;
}

export class ZhihuApiError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'ZhihuApiError';
  }
}

function noteFailure(error: unknown): string {
  if (error instanceof ZhihuApiError) {
    if (error.code === QUOTA_EXCEEDED) quotaBlockedUntil = Date.now() + QUOTA_BACKOFF_MS;
    return `${error.message} (code ${error.code})`;
  }
  return error instanceof Error ? error.message : 'unknown error';
}

/**
 * 跑 CLI 并解析它输出的 JSON。
 *
 * 坑：额度不足时 CLI 会以非 0 退出码结束，但**业务错误说明在 stdout 的 JSON 里**。
 * 直接抛 execFile 的错只会得到「Command failed: ...」这种毫无信息量的字符串，
 * 所以要先兜住异常、再拿 stdout 解析，把 `30002 quota exceeded` 还原出来。
 */
async function runCli(args: string[]): Promise<Record<string, unknown>> {
  const config = liveConfig();
  const options = { timeout: 20000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 };
  let stdout = '';
  try {
    stdout = (await run(config.cliPath, args, options)).stdout;
  } catch (error) {
    const raw = error as { stdout?: string; stderr?: string };
    stdout = raw.stdout ?? raw.stderr ?? '';
    if (!stdout.trim()) throw error;
  }

  let parsed: { Code?: number; Message?: string };
  try {
    parsed = JSON.parse(stdout) as { Code?: number; Message?: string };
  } catch {
    throw new ZhihuApiError(-1, 'cli returned non-JSON output');
  }
  const code = Number(parsed.Code ?? 0);
  if (code !== 0) throw new ZhihuApiError(code, String(parsed.Message ?? 'cli error'));
  return parsed as Record<string, unknown>;
}

function mapQuota(payload: unknown): QuotaItem[] {
  const data = (payload as { Data?: unknown }).Data;
  if (!Array.isArray(data)) return [];
  return data.map((item) => {
    const row = item as Record<string, unknown>;
    return {
      api_id: String(row.APIID ?? ''),
      name: String(row.APIName ?? ''),
      total: Number(row.TotalQuota ?? 0),
      used: Number(row.TotalUsed ?? 0),
      remaining: Number(row.RemainingQuota ?? 0),
    };
  });
}

/** 查额度。这个接口本身不消耗业务额度，所以可以随时探活。 */
export async function liveQuota(): Promise<
  { ok: true; transport: LiveTransport; items: QuotaItem[] } | { ok: false; transport: LiveTransport; error: string }
> {
  const config = liveConfig();
  if (config.transport === 'none') {
    return { ok: false, transport: 'none', error: 'live channel disabled: set ZHIHU_LIVE=1' };
  }

  try {
    if (config.transport === 'cli') {
      const payload = await runCli(['quota']);
      return { ok: true, transport: 'cli', items: mapQuota(payload) };
    }

    const response = await fetch(`${config.baseUrl}/api/v1/quota`, {
      headers: bearerHeaders(),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return { ok: false, transport: 'http', error: `http ${response.status}` };
    const payload = (await response.json()) as { Code?: number; Message?: string };
    if (Number(payload.Code) !== 0) {
      throw new ZhihuApiError(Number(payload.Code ?? -1), String(payload.Message ?? 'quota failed'));
    }
    return { ok: true, transport: 'http', items: mapQuota(payload) };
  } catch (error) {
    return { ok: false, transport: config.transport, error: noteFailure(error) };
  }
}

function bearerHeaders(): Record<string, string> {
  const secret = (process.env.ZHIHU_ACCESS_SECRET ?? '').trim();
  return {
    authorization: `Bearer ${secret}`,
    // 服务端会校验这个头，必须秒级时间戳、不能缓存。
    'x-request-timestamp': String(Math.floor(Date.now() / 1000)),
    'content-type': 'application/json',
  };
}

/** 实时知乎搜索的返回项（只取检索与引用需要的字段）。 */
export interface LiveHit {
  content_id: string;
  title: string;
  url: string;
  author: string;
  author_headline: string;
  content_type: string;
  voteup: number;
  comments: number;
  created_at: string | null;
  text: string;
}

interface RawItem {
  ContentID?: string | number;
  Title?: string;
  Url?: string;
  AuthorName?: string;
  Headline?: string;
  ContentType?: string;
  VoteUpCount?: number;
  CommentCount?: number;
  CreateTime?: number;
  ContentText?: string;
}

function mapItems(payload: unknown): LiveHit[] {
  const items = (payload as { Data?: { Items?: RawItem[] } }).Data?.Items;
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => ({
      content_id: String(item.ContentID ?? ''),
      title: String(item.Title ?? '').replace(/\s*-\s*知乎\s*$/, ''),
      url: String(item.Url ?? ''),
      author: String(item.AuthorName ?? '知乎用户'),
      author_headline: String(item.Headline ?? ''),
      content_type: String(item.ContentType ?? 'Answer'),
      voteup: Number(item.VoteUpCount ?? 0),
      comments: Number(item.CommentCount ?? 0),
      created_at: item.CreateTime ? new Date(Number(item.CreateTime) * 1000).toISOString() : null,
      text: String(item.ContentText ?? '').trim(),
    }))
    .filter((hit) => hit.content_id.length > 0 && hit.text.length >= 40);
}

/** 实时知乎站内搜索。会消耗 1 次 zhihu_search 额度。 */
export async function liveSearch(
  query: string,
  count = 5,
): Promise<{ ok: true; transport: LiveTransport; hits: LiveHit[] } | { ok: false; transport: LiveTransport; error: string }> {
  const config = liveConfig();
  if (config.transport === 'none') return { ok: false, transport: 'none', error: 'live channel disabled' };
  if (liveBlocked()) return { ok: false, transport: config.transport, error: 'quota exceeded (backoff)' };

  try {
    if (config.transport === 'cli') {
      const payload = await runCli(['search', 'zhihu', '--query', query, '--count', String(count)]);
      return { ok: true, transport: 'cli', hits: mapItems(payload) };
    }

    const url = new URL(`${config.baseUrl}/api/v1/content/zhihu_search`);
    url.searchParams.set('Query', query);
    url.searchParams.set('Count', String(count));
    const response = await fetch(url, { headers: bearerHeaders(), signal: AbortSignal.timeout(20000) });
    if (!response.ok) return { ok: false, transport: 'http', error: `http ${response.status}` };
    const payload = (await response.json()) as { Code?: number; Message?: string };
    if (Number(payload.Code) !== 0) {
      throw new ZhihuApiError(Number(payload.Code ?? -1), String(payload.Message ?? 'search failed'));
    }
    return { ok: true, transport: 'http', hits: mapItems(payload) };
  } catch (error) {
    return { ok: false, transport: config.transport, error: noteFailure(error) };
  }
}

/** 知识库 RAG 检索。会消耗 1 次 knowledge 额度；需要先有内容（上传 PDF 建库）。 */
export async function liveKnowledgeSearch(
  query: string,
  limit = 5,
): Promise<{ ok: true; transport: LiveTransport; chunks: string[] } | { ok: false; transport: LiveTransport; error: string }> {
  const config = liveConfig();
  if (config.transport === 'none') return { ok: false, transport: 'none', error: 'live channel disabled' };

  try {
    if (config.transport === 'cli') {
      const payload = await runCli([
        'knowledge',
        'search',
        '--query',
        query,
        '--scope',
        'personal',
        '--limit',
        String(limit),
      ]);
      return { ok: true, transport: 'cli', chunks: mapChunks(payload) };
    }

    const response = await fetch(`${config.baseUrl}/api/v1/knowledge/search`, {
      method: 'POST',
      headers: bearerHeaders(),
      body: JSON.stringify({ Query: query, RecallScopes: ['personal'], Limit: Math.min(10, Math.max(1, limit)) }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) return { ok: false, transport: 'http', error: `http ${response.status}` };
    const payload = (await response.json()) as { Code?: number; Message?: string };
    if (Number(payload.Code) !== 0) {
      throw new ZhihuApiError(Number(payload.Code ?? -1), String(payload.Message ?? 'knowledge search failed'));
    }
    return { ok: true, transport: 'http', chunks: mapChunks(payload) };
  } catch (error) {
    return { ok: false, transport: config.transport, error: noteFailure(error) };
  }
}

function mapChunks(payload: unknown): string[] {
  const items = (payload as { Data?: { Items?: { Content?: unknown }[] } }).Data?.Items;
  if (!Array.isArray(items)) return [];
  const chunks: string[] = [];
  for (const item of items) {
    const content = item?.Content;
    if (Array.isArray(content)) {
      for (const piece of content) if (typeof piece === 'string' && piece.trim().length > 0) chunks.push(piece.trim());
    }
  }
  return chunks;
}

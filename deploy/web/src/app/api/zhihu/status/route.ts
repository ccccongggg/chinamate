import { NextResponse } from 'next/server';
import { liveBlocked, liveConfig, liveQuota } from '@/zhihu/live';
import { CORPUS_STATS } from '@/zhihu/retrieve';

/**
 * 知乎通道自检：给运维/评审看的「现在到底连着谁」。
 *
 * - `mode=snapshot`：只读随仓库提交的语料快照（公网演示的默认形态）
 * - `mode=live`：后端已拿到凭证，回答时会先打实时接口，失败自动回退快照
 *
 * 额度接口本身不消耗业务额度，所以可以随时探活；真正的搜索/知识库检索才会扣次数。
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const config = liveConfig();
  const quota = config.enabled ? await liveQuota() : null;

  return NextResponse.json(
    {
      mode: config.enabled ? 'live' : 'snapshot',
      transport: config.transport,
      base_url: config.transport === 'http' ? config.baseUrl : null,
      // 额度耗尽后会进入退避期，此期间不再尝试实时检索（避免每个提问都白等一次）
      quota_backoff: liveBlocked(),
      corpus: CORPUS_STATS,
      quota: quota === null ? null : quota.ok ? quitQuota(quota.items) : { ok: false, error: quota.error },
      notes: [
        // 条数取自 `CORPUS_STATS`（单一事实来源），不要在这里写死数字——
        // 语料一扩充它就会变成假信息（2026-12-05 修：52 → 53 时它还写着 52）。
        `snapshot: answers cite the bundled corpus (${CORPUS_STATS.docs} docs), no external calls.`,
        'live: set ZHIHU_LIVE=1 plus ZHIHU_ACCESS_SECRET (http) or install zhihu-cli (cli).',
        'free trial quota is 10 searches/day — live per-request answering is not viable without an increase.',
      ],
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}

function quitQuota(items: { api_id: string; name: string; remaining: number; total: number }[]) {
  const wanted = new Set(['zhihu_search', 'knowledge', 'question_discovery', 'zhida_openai']);
  return items
    .filter((item) => wanted.has(item.api_id))
    .map((item) => ({ api_id: item.api_id, name: item.name, remaining: item.remaining, total: item.total }));
}

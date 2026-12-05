import type { ZhihuAnswer } from '@/zhihu/types';

/**
 * `/api/ask` 的失败原因。带上 HTTP 状态是必要的：
 * 服务端限流返回 429，UI 要显示「问太快了，稍后再试」而不是笼统的「出错了」，
 * 而 `fetch` 只给一个 Response，不额外包一层错误类型就只能靠解析字符串猜。
 */
export class ZhihuAskError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ZhihuAskError';
    this.status = status;
  }
}

/**
 * 调用服务端检索接口（知乎 RAG + 三态护栏）。
 *
 * 刻意用原生 `fetch` 而不是 `lib/fetcher` 的 `requestJson`：
 * `requestJson` 在演示模式下会命中 `demoRequest()` 的假数据拦截，
 * 而问答**必须是真检索** —— 假回答配上真引用比不回答更糟。
 * 这条接口不在 `/api/proxy` 之后，也不参与演示拦截。
 */
export async function askZhihu(input: {
  question: string;
  locale: 'zh' | 'en';
  task_id?: string | null;
}): Promise<ZhihuAnswer> {
  let response: Response;
  try {
    response = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        question: input.question,
        locale: input.locale,
        task_id: input.task_id ?? null,
      }),
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'network error';
    throw new ZhihuAskError(message, 0);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new ZhihuAskError(`ask failed (${response.status}) ${text.slice(0, 120)}`, response.status);
  }

  return (await response.json()) as ZhihuAnswer;
}

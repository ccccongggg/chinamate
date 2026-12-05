import type { ZhihuAnswer } from '@/zhihu/types';

/** 调用服务端检索接口。失败时抛出带 HTTP 状态的可读错误。 */
export async function askZhihu(input: {
  question: string;
  locale: 'zh' | 'en';
  task_id?: string | null;
}): Promise<ZhihuAnswer> {
  const response = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      question: input.question,
      locale: input.locale,
      task_id: input.task_id ?? null,
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`ask failed (${response.status}) ${text.slice(0, 120)}`);
  }

  return (await response.json()) as ZhihuAnswer;
}

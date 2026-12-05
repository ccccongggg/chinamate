import { NextResponse } from 'next/server';
import { answerZhihuQuestion } from '@/zhihu/compose';
import { CORPUS_STATS } from '@/zhihu/retrieve';

/**
 * 唯一真正跑在服务端的 AI 接口：
 *   问题 → 知乎知识库检索 → 风险分级 → 带引用的结构化答案
 *
 * 不依赖外部数据库，也不在运行时调用知乎接口：检索对象是随仓库提交的
 * 真实内容快照（dataset.json）。这样评审在任意环境打开演示链接，结果都一致。
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface AskBody {
  question?: unknown;
  locale?: unknown;
  task_id?: unknown;
}

/** 很轻的进程内限流：同一 IP 每分钟 30 次，防止演示链接被刷爆。 */
const WINDOW_MS = 60_000;
const LIMIT = 30;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > LIMIT;
}

export async function POST(request: Request): Promise<NextResponse> {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many requests, try again in a minute.' } },
      { status: 429 },
    );
  }

  let body: AskBody;
  try {
    body = (await request.json()) as AskBody;
  } catch {
    return NextResponse.json(
      { error: { code: 'INVALID_ARGUMENT', message: 'Body must be JSON.' } },
      { status: 400 },
    );
  }

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  const locale = body.locale === 'en' ? 'en' : 'zh';
  const taskId = typeof body.task_id === 'string' && body.task_id.length > 0 ? body.task_id : null;

  if (question.length < 2 || question.length > 500) {
    return NextResponse.json(
      { error: { code: 'INVALID_ARGUMENT', message: 'question must be 2-500 characters.' } },
      { status: 400 },
    );
  }

  try {
    const answer = await answerZhihuQuestion({ question, locale, taskId });
    return NextResponse.json(answer, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
    return NextResponse.json(
      { error: { code: 'INTERNAL', message } },
      { status: 500 },
    );
  }
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    ok: true,
    corpus: CORPUS_STATS,
    usage: 'POST { question, locale, task_id? }',
  });
}

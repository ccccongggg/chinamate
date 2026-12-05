/**
 * 进程内限流器。
 *
 * 为什么单独抽出来：`/api/ask` 的限流是一条**产品红线**（演示链接不能被刷爆），
 * 但它藏在 route.ts 里就没法被评估集直接断言。这里把「同一 IP 每分钟 N 次」
 * 抽成纯函数模块，route.ts 用它，评估集也直接测它——同一个实现，不是两份拷贝。
 */

/** 限流窗口：60 秒。 */
export const RATE_LIMIT_WINDOW_MS = 60_000;

/** 单窗口内允许的请求数：30。 */
export const RATE_LIMIT_MAX = 30;

export interface RateLimiter {
  /**
   * 记一次请求。
   * @returns true 表示**被限流**（应当返回 429）。
   */
  check(key: string): boolean;
  /** 当前窗口内已计数的请求数（测试与排障用）。 */
  count(key: string): number;
  /** 清空计数（测试用）。 */
  reset(): void;
}

/**
 * 创建一个固定窗口限流器。
 *
 * 固定窗口而不是滑动窗口：演示场景够用，而且行为可预测、可断言
 * （第 31 次必然 429，窗口过后恢复）。
 */
export function createRateLimiter(
  max: number = RATE_LIMIT_MAX,
  windowMs: number = RATE_LIMIT_WINDOW_MS,
): RateLimiter {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return {
    check(key: string): boolean {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.resetAt < now) {
        hits.set(key, { count: 1, resetAt: now + windowMs });
        return false;
      }
      entry.count += 1;
      return entry.count > max;
    },
    count(key: string): number {
      const entry = hits.get(key);
      if (!entry || entry.resetAt < Date.now()) return 0;
      return entry.count;
    },
    reset(): void {
      hits.clear();
    },
  };
}

/** `/api/ask` 使用的限流器（进程内共享一份）。 */
export const askRateLimiter = createRateLimiter();

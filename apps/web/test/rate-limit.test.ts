/**
 * 限流器单测。
 *
 * 这条限流是产品红线（演示链接不能被刷爆），`/api/ask` 与评估集共用同一份实现，
 * 所以「实现被改坏」时必须有单测先红，而不是等到线上被刷。
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
  createRateLimiter,
} from '../src/lib/rate-limit';

afterEach(() => {
  vi.useRealTimers();
});

describe('createRateLimiter', () => {
  it('前 N 次放行，第 N+1 次起被限流', () => {
    const limiter = createRateLimiter(30, 60_000);
    for (let i = 1; i <= 30; i += 1) {
      expect(limiter.check('203.0.113.7')).toBe(false);
    }
    expect(limiter.check('203.0.113.7')).toBe(true);
    expect(limiter.check('203.0.113.7')).toBe(true);
  });

  it('窗口过期后恢复放行', () => {
    vi.useFakeTimers();
    const limiter = createRateLimiter(2, 60_000);
    expect(limiter.check('198.51.100.1')).toBe(false);
    expect(limiter.check('198.51.100.1')).toBe(false);
    expect(limiter.check('198.51.100.1')).toBe(true);

    vi.advanceTimersByTime(59_999);
    expect(limiter.check('198.51.100.1')).toBe(true); // 还没过期，仍然限流

    vi.advanceTimersByTime(2);
    expect(limiter.check('198.51.100.1')).toBe(false); // 窗口已滚动，放行
    expect(limiter.count('198.51.100.1')).toBe(1);
  });

  it('不同 IP 之间互不影响', () => {
    const limiter = createRateLimiter(1, 60_000);
    expect(limiter.check('203.0.113.7')).toBe(false);
    expect(limiter.check('203.0.113.8')).toBe(false);
    expect(limiter.check('203.0.113.7')).toBe(true);
    expect(limiter.check('203.0.113.8')).toBe(true);
  });

  it('count() 反映当前窗口的计数，窗口过期后归零', () => {
    vi.useFakeTimers();
    const limiter = createRateLimiter(5, 60_000);
    expect(limiter.count('203.0.113.7')).toBe(0);
    limiter.check('203.0.113.7');
    limiter.check('203.0.113.7');
    expect(limiter.count('203.0.113.7')).toBe(2);
    vi.advanceTimersByTime(60_001);
    expect(limiter.count('203.0.113.7')).toBe(0);
  });

  it('reset() 清空全部计数', () => {
    const limiter = createRateLimiter(1, 60_000);
    limiter.check('203.0.113.7');
    expect(limiter.check('203.0.113.7')).toBe(true);
    limiter.reset();
    expect(limiter.count('203.0.113.7')).toBe(0);
    expect(limiter.check('203.0.113.7')).toBe(false);
  });

  it('默认阈值就是线上口径：30 次 / 60 秒', () => {
    expect(RATE_LIMIT_MAX).toBe(30);
    expect(RATE_LIMIT_WINDOW_MS).toBe(60_000);
  });
});

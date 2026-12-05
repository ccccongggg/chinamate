import { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from './fetcher';

/**
 * QueryClient 默认策略：
 * - 服务端状态是唯一事实源（ADR-005），因此不做乐观写，只做失效重取。
 * - 4xx 不重试（重试也不会变），网络/5xx 只重试一次，避免后端未起时页面卡在 loading。
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof ApiClientError) {
            if (error.status >= 400 && error.status < 500) return false;
            if (error.code === 'CONTRACT_MISMATCH') return false;
          }
          return failureCount < 1;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

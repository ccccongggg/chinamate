'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';

const BOOTSTRAP_FLAG = 'cm.session.bootstrap';

/**
 * 会话守卫（客户端侧）：
 * - 服务端只知道有没有 `sid` cookie；没有就静默 `POST /session`（后端按 cookie 幂等）。
 * - 后端未启动时**静默失败**，页面继续渲染空态，不抛错、不白屏。
 * - 用 sessionStorage 标记，避免每个页面都打一次请求。
 */
export function SessionBootstrap({ hasSession }: { hasSession: boolean }) {
  const queryClient = useQueryClient();
  const attempted = useRef(false);

  useEffect(() => {
    if (hasSession || attempted.current) return;
    attempted.current = true;

    try {
      if (window.sessionStorage.getItem(BOOTSTRAP_FLAG) === 'done') return;
    } catch {
      // 隐私模式下 sessionStorage 不可用，继续尝试建立会话。
    }

    void api.session
      .create()
      .then(() => {
        try {
          window.sessionStorage.setItem(BOOTSTRAP_FLAG, 'done');
        } catch {
          // 忽略存储失败：会话已经建立。
        }
        void queryClient.invalidateQueries({ queryKey: queryKeys.all });
      })
      .catch(() => {
        // API 未启动属于预期场景：保持空态，用户仍可浏览引导流程。
      });
  }, [hasSession, queryClient]);

  return null;
}

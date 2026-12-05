import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { SessionBootstrap } from '@/app/session-bootstrap';

/**
 * 应用区（需要会话）：任何数据都走客户端查询，服务端只判断 cookie 是否存在。
 * 后端没起时这里也绝不能抛错——否则整站 500。
 */
export const dynamic = 'force-dynamic';

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  const cookieStore = cookies();
  const hasSession = ['sid', 'cm_sid', 'session'].some(
    (name) => (cookieStore.get(name)?.value ?? '').length > 0,
  );

  return (
    <>
      <SessionBootstrap hasSession={hasSession} />
      {children}
    </>
  );
}

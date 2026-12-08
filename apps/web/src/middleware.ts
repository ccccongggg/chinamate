import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { defaultLocale, routing } from '@/i18n/routing';

/**
 * 语言前缀归一化（next-intl 官方做法）。
 *
 * 为什么必须在这一层做，而不是在 `app/page.tsx` 里 `redirect()`：
 *   根页做 `redirect()` 只在 RSC 请求里成立。一旦该路由在构建期被静态化，
 *   `next start`（以及发布托管）会返回 **307 但没有 `Location` 头**，
 *   浏览器判为非法重定向直接报 `ERR_INVALID_REDIRECT`——正式链接一打开就是白屏。
 *   实测本地 `next start` 与线上宿主表现完全一致，属于应用侧问题，不是托管链路的问题。
 *   middleware 的跳转是直接构造响应返回的，一定带 `Location`。
 *
 * 行为：
 *   - `/` → `/{defaultLocale}`（`localeDetection: false`，面向外国人恒进 /en）
 *   - `/{locale}/**` → 原样放行
 *   - 缺前缀的 `/home`、`/tasks` → 补成 `/{locale}/home`，避免队友手改地址栏时 404
 *   - `/api/**`、`/_next/**`、带扩展名的静态文件不进入 middleware（见下方 matcher）
 */

const handleI18nRouting = createMiddleware(routing);

/**
 * 根路径带查询参数时**自己做**跳转，而不是交给 next-intl。
 *
 * 为什么：next-intl 的根跳转会把 query 丢掉（本地实测 `/?sharecode=X` → 307 `Location: /en`）。
 * 这里显式把参数带进 `Location`，让跳转后的那次请求自身就带着它。
 *
 * ⚠️ 一个反直觉的实测结论（别被误导）：
 *   在 **WorkBuddy 发布托管**上，这个函数拿到的 `search` 已经是空的——
 *   网关在校验完分享码后就把参数剥掉了，所以线上 `/?sharecode=X` 仍然 307 到 `/en`。
 *   也就是说：**托管环境的分享链接必须直接给 `/en?sharecode=…`，不能指望根链接自动带上。**
 *   这段代码真正起作用的是自托管（`next start` 直连）场景，以及将来网关行为变化时。
 *
 * `localeDetection` 已关，根路径的目标语言是确定的，不需要再协商。
 */
export default function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === '/' && search) {
    const target = request.nextUrl.clone();
    target.pathname = `/${defaultLocale}`;
    // clone() 已带上原 query（search 即 `?sharecode=…`），不要手工拼接以免重复编码。
    return NextResponse.redirect(target, 307);
  }

  return handleI18nRouting(request);
}

export const config = {
  // 排除 API、Next 内部资源与静态文件；其余交给语言路由。
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};

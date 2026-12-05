import createMiddleware from 'next-intl/middleware';
import { routing } from '@/i18n/routing';

/**
 * 语言前缀归一化（next-intl 官方做法）。
 *
 * 为什么必须在这一层做，而不是在 `app/page.tsx` 里 `redirect()`：
 *   根页做 `redirect()` 只在 RSC 请求里成立。一旦该路由在构建期被静态化，
 *   `next start`（以及发布托管）会返回 **307 但没有 `Location` 头**，
 *   浏览器判为非法重定向直接报 `ERR_INVALID_REDIRECT`——正式链接一打开就是白屏。
 *   实测本地 `next start` 与线上宿主表现完全一致，属于应用侧问题，不是托管链路的问题。
 *   middleware 的跳转是直接构造响应返回的，一定带 `Location`，
 *   并且 `request.nextUrl.clone()` 会保留 `?sharecode=` 这类查询参数（丢了会被分享门禁判 403）。
 *
 * 行为：
 *   - `/` → `/{defaultLocale}`（有 `Accept-Language` 时按它协商，中文浏览器直接进 `/zh`）
 *   - `/{locale}/**` → 原样放行
 *   - 缺前缀的 `/home`、`/tasks` → 补成 `/{locale}/home`，避免队友手改地址栏时 404
 *   - `/api/**`、`/_next/**`、带扩展名的静态文件不进入 middleware（见下方 matcher）
 */
export default createMiddleware(routing);

export const config = {
  // 排除 API、Next 内部资源与静态文件；其余交给语言路由。
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};

import { redirect } from 'next/navigation';
import { defaultLocale } from '@/i18n/routing';

/**
 * 兜底页：正常情况下 `/` 由 `src/middleware.ts` 在进入路由前就跳走了，
 * 这里不会被渲染。
 *
 * 留着它的原因：middleware 的 matcher 万一被改坏，至少还有一层会尝试跳转。
 * 但**不要依赖它做入口跳转**——实测该路由被静态化后，
 * `next start` / 托管环境会返回「307 但没有 Location 头」，浏览器直接报
 * `ERR_INVALID_REDIRECT`，正式链接一打开就是白屏。
 */
export default function RootPage() {
  redirect(`/${defaultLocale}`);
}

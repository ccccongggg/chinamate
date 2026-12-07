import { defineRouting } from 'next-intl/routing';

/** 支持的语言：EN 为源语言，ZH 为辅助语言（ADR-010）。 */
export const locales = ['en', 'zh'] as const;
export type AppLocale = (typeof locales)[number];

export const defaultLocale: AppLocale = 'en';

export const routing = defineRouting({
  locales,
  defaultLocale,
  // 始终带语言前缀，避免同一内容出现两个可索引 URL。
  localePrefix: 'always',
  // 产品面向外国人：默认英文，不按浏览器 Accept-Language 自动切中文。
  localeDetection: false,
});

/** 运行时守卫：路径参数可能来自用户输入。 */
export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

/** 生成带语言前缀的内部路径，例如 `/tasks` → `/en/tasks`。 */
export function localePath(locale: AppLocale, path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return normalized === '/' ? `/${locale}` : `/${locale}${normalized}`;
}

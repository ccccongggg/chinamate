import { getRequestConfig } from 'next-intl/server';
import { defaultLocale, isAppLocale, routing } from './routing';

/**
 * next-intl 服务端配置。
 *
 * 注意：这里没有 `middleware.ts`——locale 完全由 `[locale]` 段决定，
 * 未带前缀的请求由根 `page.tsx` 重定向到默认语言，减少一层中间件失败面。
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = isAppLocale(requested) ? requested : defaultLocale;

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
    timeZone: 'Asia/Shanghai',
    onError(error) {
      // 缺少 key 时不要让整页 500：开发期打印，运行期降级为空文案由调用处兜底。
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[i18n]', error.message);
      }
    },
    getMessageFallback({ key }) {
      return key.split('.').slice(-1)[0] ?? key;
    },
  };
});

export { routing };

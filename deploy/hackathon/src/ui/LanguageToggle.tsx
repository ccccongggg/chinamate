'use client';

/**
 * 语言切换：一键在 en / zh 之间切换，停留当前页面。
 * 这是真实产品功能（不是演示数据），切语言后界面文案与数据语言一起变。
 *
 * 实现要点：使用整页导航（<a href>），保证 React Query 缓存彻底重建，
 * 让演示数据按新 URL 语言重新生成——否则缓存里的旧语言内容不会刷新。
 */

import { usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';
import Button from '@mui/material/Button';
import TranslateRoundedIcon from '@mui/icons-material/TranslateRounded';
import type { AppLocale } from '@/i18n/routing';
import { isAppLocale } from '@/i18n/routing';
import { colors } from './theme';

/** 把当前路径的语言前缀换成目标语言；非应用语言的段原样保留。 */
function switchedPath(pathname: string, target: AppLocale): string {
  const segments = pathname.split('/');
  if (segments.length > 1 && isAppLocale(segments[1])) {
    segments[1] = target;
    return segments.join('/') || `/${target}`;
  }
  return `/${target}`;
}

export function LanguageToggle() {
  const locale = useLocale();
  const pathname = usePathname() ?? '';
  const target: AppLocale = locale === 'zh' ? 'en' : 'zh';
  const href = switchedPath(pathname, target);

  return (
    <Button
      component="a"
      href={href}
      size="small"
      variant="outlined"
      startIcon={<TranslateRoundedIcon fontSize="small" />}
      aria-label={locale === 'zh' ? 'Switch to English' : '切换到中文'}
      title={locale === 'zh' ? 'Switch to English' : '切换到中文'}
      sx={{
        minHeight: 36,
        px: 1.25,
        borderColor: colors.border,
        color: colors.ink,
        fontSize: '0.8125rem',
        flex: '0 0 auto',
      }}
    >
      {locale === 'zh' ? 'EN' : '中文'}
    </Button>
  );
}

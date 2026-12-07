'use client';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import HomeRoundedIcon from '@mui/icons-material/HomeRounded';
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded';
import ExploreRoundedIcon from '@mui/icons-material/ExploreRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { SvgIconComponent } from '@mui/icons-material';
import { localePath } from '@/i18n/routing';
import { colors } from './theme';

interface NavItem {
  href: '/home' | '/tasks' | '/explore' | '/me';
  key: 'home' | 'tasks' | 'explore' | 'me';
  Icon: SvgIconComponent;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/home', key: 'home', Icon: HomeRoundedIcon },
  { href: '/tasks', key: 'tasks', Icon: ChecklistRoundedIcon },
  { href: '/explore', key: 'explore', Icon: ExploreRoundedIcon },
  { href: '/me', key: 'me', Icon: PersonOutlineRoundedIcon },
];

/**
 * 视觉稿底栏：悬浮白色胶囊 + 选中项浅绿色圆角块。
 * 只在一级页面出现；二级页面与建档阶段隐藏。
 */
export function BottomNav() {
  const t = useTranslations('app.nav');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const pathname = usePathname() ?? '';

  const isPrimary = NAV_ITEMS.some((item) => {
    const localized = localePath(appLocale, item.href);
    return pathname === localized || pathname.startsWith(`${localized}/`);
  });
  if (!isPrimary) return null;

  return (
    <Paper
      elevation={0}
      component="nav"
      sx={{
        position: { xs: 'fixed', md: 'absolute' },
        left: { xs: 12, md: '50%' },
        right: 'auto',
        transform: { xs: 'none', md: 'translateX(-50%)' },
        bottom: { xs: 'calc(12px + env(safe-area-inset-bottom))', md: 18 },
        zIndex: 1100,
        width: { xs: 'calc(100% - 24px)', md: 'calc(100% - 32px)' },
        maxWidth: { md: 392 },
        borderRadius: '999px',
        border: '1px solid rgba(255,255,255,0.92)',
        backgroundColor: 'rgba(255,255,255,0.94)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        boxShadow: '0 18px 44px rgba(22, 72, 62, 0.16)',
        px: 1,
        py: 0.75,
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 0.5,
        }}
      >
        {NAV_ITEMS.map(({ href, key, Icon }) => {
          const localized = localePath(appLocale, href);
          const active = pathname === localized || pathname.startsWith(`${localized}/`);
          return (
            <Box
              key={href}
              component={Link}
              href={localized}
              aria-current={active ? 'page' : undefined}
              sx={{
                minHeight: 58,
                px: 0.5,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.35,
                textDecoration: 'none',
                color: active ? colors.celadon : colors.muted,
                borderRadius: '999px',
                backgroundColor: active ? 'rgba(203, 229, 216, 0.72)' : 'transparent',
                transition: 'background-color 140ms ease',
                '&:hover': { backgroundColor: active ? 'rgba(203, 229, 216, 0.82)' : 'rgba(22,72,62,0.04)' },
                '&:focus-visible': { outline: `2px solid ${colors.celadon}`, outlineOffset: -2 },
              }}
            >
              <Icon sx={{ fontSize: 21 }} />
              <Typography
                component="span"
                sx={{
                  fontSize: '0.6875rem',
                  fontWeight: active ? 700 : 500,
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {t(key)}
              </Typography>
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
}

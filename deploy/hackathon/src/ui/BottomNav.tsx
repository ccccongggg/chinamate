'use client';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import HomeRoundedIcon from '@mui/icons-material/HomeRounded';
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded';
import ForumRoundedIcon from '@mui/icons-material/ForumRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { SvgIconComponent } from '@mui/icons-material';
import { localePath } from '@/i18n/routing';
import { colors } from './theme';

interface NavItem {
  href: '/home' | '/tasks' | '/help' | '/evidence' | '/settings';
  key: 'home' | 'tasks' | 'help' | 'evidence' | 'settings';
  Icon: SvgIconComponent;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/home', key: 'home', Icon: HomeRoundedIcon },
  { href: '/tasks', key: 'tasks', Icon: ChecklistRoundedIcon },
  { href: '/help', key: 'help', Icon: ForumRoundedIcon },
  { href: '/evidence', key: 'evidence', Icon: MenuBookRoundedIcon },
  { href: '/settings', key: 'settings', Icon: SettingsRoundedIcon },
];

/** 底部 5 项导航，带图标 + 文字，并适配 iOS 安全区。 */
export function BottomNav() {
  const t = useTranslations('app.nav');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const pathname = usePathname() ?? '';

  return (
    <Paper
      elevation={0}
      component="nav"
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1100,
        borderTop: `1px solid ${colors.border}`,
        borderRadius: 0,
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        backdropFilter: 'blur(10px)',
        pb: 'env(safe-area-inset-bottom)',
      }}
    >
      <Box
        sx={{
          maxWidth: 480,
          mx: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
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
                minHeight: 56,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.25,
                textDecoration: 'none',
                color: active ? colors.celadon : colors.muted,
                position: 'relative',
                '&:focus-visible': {
                  outline: `2px solid ${colors.celadon}`,
                  outlineOffset: -2,
                },
              }}
            >
              {active ? (
                <Box
                  aria-hidden
                  sx={{
                    position: 'absolute',
                    top: 0,
                    width: 28,
                    height: 3,
                    borderRadius: '0 0 3px 3px',
                    backgroundColor: colors.celadon,
                  }}
                />
              ) : null}
              <Icon fontSize="small" />
              <Typography
                component="span"
                sx={{ fontSize: '0.6875rem', fontWeight: active ? 600 : 500, lineHeight: 1.2 }}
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

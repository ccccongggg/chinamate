'use client';

import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import MuiAppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useUnreadCount } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import { LanguageToggle } from './LanguageToggle';
import { colors } from './theme';

/** 顶部栏：品牌 + 通知铃铛（带真实未读数）+ 设置入口。 */
export function AppBar() {
  const t = useTranslations('app');
  const locale = useLocale();
  const unreadQuery = useUnreadCount();
  const unread = unreadQuery.data ?? 0;

  return (
    <MuiAppBar
      position="fixed"
      elevation={0}
      sx={{
        backgroundColor: 'rgba(250, 248, 243, 0.92)',
        backdropFilter: 'blur(10px)',
        borderBottom: `1px solid ${colors.border}`,
        color: colors.ink,
        // 宽屏：底下的内容列已收成一张卡，顶栏再横贯全屏就是一条突兀的白带。
        // 这里退成透明，让页面底纹透上来，视觉上只剩品牌与图标浮在卡上方。
        // （断点写成字面量 media query：sx 的顶层断点键在 MUI v5 里会被当成选择器）
        '@media (min-width: 900px)': {
          backgroundColor: 'transparent',
          backdropFilter: 'none',
          borderBottom: 'none',
        },
      }}
    >
      <Toolbar
        disableGutters
        sx={{
          minHeight: 56,
          // 与 `.cm-app-shell` 的 480 / 560 保持一致，否则顶栏内容会和卡片错位
          maxWidth: { xs: 480, md: 560 },
          width: '100%',
          mx: 'auto',
          px: { xs: 2, md: 2.5 },
          pt: 'env(safe-area-inset-top)',
        }}
      >
        <Box
          component={Link}
          href={localePath(locale === 'zh' ? 'zh' : 'en', '/home')}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            textDecoration: 'none',
            color: 'inherit',
            minHeight: 44,
          }}
        >
          <Box
            aria-hidden
            sx={{
              width: 30,
              height: 30,
              borderRadius: '9px',
              backgroundColor: colors.celadon,
              color: '#FFFFFF',
              display: 'grid',
              placeItems: 'center',
              fontSize: 15,
              fontWeight: 600,
              letterSpacing: '-0.02em',
            }}
          >
            华
          </Box>
          <Box sx={{ lineHeight: 1.1 }}>
            <Typography component="span" sx={{ fontWeight: 600, fontSize: '1rem', letterSpacing: '-0.01em' }}>
              {t('name')}
            </Typography>
            <Typography
              component="span"
              sx={{ ml: 0.75, fontSize: '0.8125rem', color: colors.muted }}
            >
              {t('nameZh')}
            </Typography>
          </Box>
        </Box>

        <Box sx={{ flex: 1 }} />

        <LanguageToggle />

        <IconButton
          component={Link}
          href={localePath(locale === 'zh' ? 'zh' : 'en', '/notifications')}
          aria-label={
            unread > 0 ? t('unreadNotifications', { count: unread }) : t('notifications')
          }
          sx={{ color: colors.ink }}
        >
          <Badge
            color="secondary"
            badgeContent={unread > 9 ? '9+' : unread}
            overlap="circular"
            invisible={unread === 0}
          >
            <NotificationsNoneRoundedIcon />
          </Badge>
        </IconButton>
        <IconButton
          component={Link}
          href={localePath(locale === 'zh' ? 'zh' : 'en', '/settings')}
          aria-label={t('openSettings')}
          sx={{ color: colors.ink }}
        >
          <PersonOutlineRoundedIcon />
        </IconButton>
      </Toolbar>
    </MuiAppBar>
  );
}

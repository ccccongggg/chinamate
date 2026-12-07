'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import MuiAppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import { useUnreadCount } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import { colors } from './theme';

/**
 * 视觉稿顶栏：CM 图标方块 + ChinaMate 字标 + 白色圆形铃铛。
 * 二级页面隐藏铃铛，把顶部空间让给返回键与页面标题。
 */
export function AppBar() {
  const t = useTranslations('app');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const pathname = usePathname() ?? '';
  const unreadQuery = useUnreadCount();
  const unread = unreadQuery.data ?? 0;

  // 只匹配一级页的精确路径；/explore/art_001、/tasks/ut_01 等二级页由 VisualHeader 接管，
  // 否则会出现「全局顶栏 + 二级页顶栏」两层叠在一起。
  const primaryPath = new RegExp(`^/(zh|en)/(home|tasks|explore|me)/?$`).test(pathname);

  // 二级页面由 VisualHeader 提供返回/Logo/Demo 顶栏，避免两套顶栏叠在一起。
  if (!primaryPath) return null;

  return (
    <MuiAppBar
      position="fixed"
      elevation={0}
      sx={{
        position: { xs: 'fixed', md: 'absolute' },
        top: { xs: 0, md: 30 },
        left: 0,
        right: 0,
        backgroundColor: 'rgba(243, 245, 240, 0.88)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        color: colors.ink,
        boxShadow: 'none',
        borderBottom: 'none',
      }}
    >
      <Toolbar
        disableGutters
        sx={{
          minHeight: 72,
          maxWidth: { xs: 480, md: 424 },
          width: '100%',
          mx: 'auto',
          px: { xs: 2.5, md: 2.5 },
          pt: 'env(safe-area-inset-top)',
        }}
      >
        <Box
          component={Link}
          href={localePath(appLocale, '/home')}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
            textDecoration: 'none',
            color: 'inherit',
            minHeight: 44,
          }}
        >
          <Box
            sx={{
              position: 'relative',
              width: 38,
              height: 38,
              borderRadius: '12px',
              overflow: 'hidden',
              backgroundColor: '#FFFFFF',
              border: '1px solid rgba(255,255,255,0.9)',
              boxShadow: '0 8px 20px rgba(22,72,62,0.12)',
              flexShrink: 0,
            }}
          >
            <Image
              src="/assets/cm-logo.png"
              alt={t('name')}
              fill
              sizes="38px"
              style={{ objectFit: 'contain' }}
            />
          </Box>
          <Typography
            component="span"
            sx={{
              fontFamily: '"DM Sans", "Noto Sans SC", sans-serif',
              fontSize: '0.9375rem',
              fontWeight: 700,
              letterSpacing: '-0.02em',
            }}
          >
            {t('name')}
          </Typography>
        </Box>

        <Box sx={{ flex: 1 }} />

        {primaryPath ? (
          <IconButton
            component={Link}
            href={localePath(appLocale, '/notifications')}
            aria-label={
              unread > 0 ? t('unreadNotifications', { count: unread }) : t('notifications')
            }
            sx={{
              width: 46,
              height: 46,
              backgroundColor: 'rgba(255,255,255,0.82)',
              border: '1px solid rgba(255,255,255,0.9)',
              boxShadow: '0 8px 20px rgba(22,72,62,0.10)',
            }}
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
        ) : null}
      </Toolbar>
    </MuiAppBar>
  );
}

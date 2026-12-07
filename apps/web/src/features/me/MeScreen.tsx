'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import LanguageRoundedIcon from '@mui/icons-material/LanguageRounded';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import PrivacyTipRoundedIcon from '@mui/icons-material/PrivacyTipRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import { useConfig, useProfile, useTasks } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';

/** 我的视觉稿：淡紫档案卡 + 三张统计卡 + 偏好列表。 */
export function MeScreen() {
  const t = useTranslations('me');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';

  const profileQuery = useProfile();
  const tasksQuery = useTasks({ includeExcluded: true, limit: 100, sort: 'priority' });
  const configQuery = useConfig();

  const profile = profileQuery.data?.profile;
  const tasks = tasksQuery.data?.items ?? [];

  const stats = useMemo(() => {
    const applicable = tasks.filter(
      (task) => task.applicability !== 'not_applies' && task.status !== 'not_applicable',
    );
    return {
      total: applicable.length,
      completed: applicable.filter((task) => task.status === 'completed').length,
      needsConfirmation: tasks.filter((task) => task.status === 'needs_confirmation').length,
    };
  }, [tasks]);

  const city = (configQuery.data?.cities ?? []).find((item) => item.id === profile?.target_city_id);
  const school = (configQuery.data?.schools ?? []).find((item) => item.id === profile?.target_school_id);
  const name = t('noName');
  const cityName = city ? (appLocale === 'zh' ? city.name_zh : city.name_en) : t('cityUnknown');
  const schoolName = school ? (appLocale === 'zh' ? school.name_zh : school.name_en) : t('schoolUnknown');
  const arrival = profile?.arrival_date || t('arrivalUnknown');
  const isLoading = profileQuery.isLoading || tasksQuery.isLoading;

  const linkRow = (href: string, label: string, sub: string, icon: React.ReactNode) => (
    <Box
      component={Link}
      href={localePath(appLocale, href)}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        minHeight: 62,
        px: 0.75,
        color: colors.ink,
        textDecoration: 'none',
        borderBottom: `1px solid rgba(22,72,62,0.10)`,
        '&:last-of-type': { borderBottom: 'none' },
      }}
    >
      <Box sx={{ width: 40, height: 40, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.9)', display: 'grid', placeItems: 'center', color: colors.celadon }}>
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="h5" component="p">{label}</Typography>
        <Typography variant="caption" sx={{ color: colors.muted }}>{sub}</Typography>
      </Box>
      <ChevronRightRoundedIcon sx={{ color: colors.muted, fontSize: 20 }} />
    </Box>
  );

  return (
    <Stack spacing={2} className="cm-page-me">
      <header>
        <Typography variant="h1" component="h1">Me</Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>{t('aboutBody')}</Typography>
      </header>

      {isLoading ? (
        <Skeleton variant="rounded" height={170} sx={{ borderRadius: '28px' }} />
      ) : (
        <Card sx={{ backgroundColor: 'rgba(231,228,247,0.88)' }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Box component={Link} href={localePath(appLocale, '/profile')} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, textDecoration: 'none', color: 'inherit' }}>
              <Box sx={{ width: 44, height: 44, borderRadius: '14px', backgroundColor: 'rgba(255,255,255,0.9)', display: 'grid', placeItems: 'center' }}>
                <PersonOutlineRoundedIcon />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="h4" component="p">{name}</Typography>
                <Typography variant="caption" sx={{ color: colors.muted }}>{cityName} · {schoolName}</Typography>
              </Box>
              <ChevronRightRoundedIcon />
            </Box>
            <Box sx={{ mt: 1.5, px: 1.5, py: 1.25, borderRadius: '18px', backgroundColor: 'rgba(255,255,255,0.68)' }}>
              <Typography variant="body2">Arrival: {arrival}</Typography>
            </Box>
          </CardContent>
        </Card>
      )}

      <Stack direction="row" spacing={1}>
        <Card sx={{ flex: 1, backgroundColor: 'rgba(203,229,216,0.78)' }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '2.25rem', lineHeight: 1 }}>{stats.completed}</Typography>
            <Typography variant="caption">Complete</Typography>
          </CardContent>
        </Card>
        <Card sx={{ flex: 1, backgroundColor: 'rgba(248,232,201,0.9)' }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '2.25rem', lineHeight: 1 }}>{stats.needsConfirmation}</Typography>
            <Typography variant="caption">To confirm</Typography>
          </CardContent>
        </Card>
        <Card sx={{ flex: 1, backgroundColor: 'rgba(219,234,247,0.9)' }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '2.25rem', lineHeight: 1 }}>{stats.total}</Typography>
            <Typography variant="caption">Eligible tasks</Typography>
          </CardContent>
        </Card>
      </Stack>

      <Typography variant="h3" component="h2">Preferences</Typography>

      <Card>
        <CardContent sx={{ p: 1.25, '&:last-child': { pb: 1.25 } }}>
          {linkRow('/settings', 'Language', 'English / 中文', <LanguageRoundedIcon fontSize="small" />)}
          {linkRow('/settings', 'Reminders', 'In-app preferences', <NotificationsNoneRoundedIcon fontSize="small" />)}
          {linkRow('/settings', 'Privacy & data', 'Local data controls', <PrivacyTipRoundedIcon fontSize="small" />)}
        </CardContent>
      </Card>

      <Card>
        <CardContent sx={{ p: 1.25, '&:last-child': { pb: 1.25 } }}>
          {linkRow('/evidence', 'About ChinaMate', 'Demo edition', <MenuBookRoundedIcon fontSize="small" />)}
        </CardContent>
      </Card>
    </Stack>
  );
}

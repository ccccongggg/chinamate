'use client';

import { useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { ProfileForm } from '@/features/settings/ProfileForm';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';

/** 个人资料视觉稿：二级页顶栏 + 大标题 + 单张分组卡。 */
export function ProfileScreen() {
  const t = useTranslations('profile');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromParam = searchParams.get('from');

  const returnHref = useMemo(() => {
    if (fromParam && fromParam.startsWith(`/${appLocale}/`) && !fromParam.startsWith(`/${appLocale}/profile`)) {
      return fromParam;
    }
    return localePath(appLocale, '/me');
  }, [appLocale, fromParam]);

  return (
    <Stack spacing={2} className="cm-page-me">
      <VisualHeader backHref={returnHref} />
      <header>
        <Typography className="cm-eyebrow" component="p">
          {appLocale === 'zh' ? '你的资料' : 'Your details'}
        </Typography>
        <Typography variant="h1" component="h1" sx={{ mt: 0.75 }}>
          {t('title')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>
          {t('subtitle')}
        </Typography>
      </header>
      <Card>
        <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
          <ProfileForm onSaved={() => router.push(returnHref)} />
        </CardContent>
      </Card>
      <Box sx={{ pb: 1 }} />
    </Stack>
  );
}

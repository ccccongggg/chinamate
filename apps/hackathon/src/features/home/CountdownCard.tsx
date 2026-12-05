'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import { useLocale, useTranslations } from 'next-intl';
import { daysUntil } from '@/lib/format';
import { colors } from '@/ui/theme';

export interface CountdownCardProps {
  arrivalDate: string | null;
  onAddDate: () => void;
}

/**
 * 抵达倒计时：**只有存在抵达日期才渲染数字**。
 * 没有日期时显示补充入口，绝不显示假倒计时（PRD 6.1）。
 */
export function CountdownCard({ arrivalDate, onAddDate }: CountdownCardProps) {
  const t = useTranslations('home');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const days = daysUntil(arrivalDate);

  if (!arrivalDate || days === null) {
    return (
      <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
        <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1} alignItems="center">
              <EventAvailableRoundedIcon fontSize="small" sx={{ color: colors.amber }} />
              <Typography variant="h5" component="h2">
                {t('countdownNoDateTitle')}
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: colors.muted }}>
              {t('countdownNoDateBody')}
            </Typography>
            <Box>
              <Button variant="outlined" size="small" onClick={onAddDate}>
                {t('addArrivalDate')}
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  const label =
    days > 0
      ? t('countdownDays', { days })
      : days === 0
        ? t('countdownToday')
        : t('countdownPast', { days: Math.abs(days) });

  return (
    <Card variant="outlined" sx={{ backgroundColor: colors.celadon, borderColor: colors.celadon }}>
      <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Typography
          variant="caption"
          component="p"
          sx={{ color: 'rgba(255,255,255,0.72)', letterSpacing: '0.06em', textTransform: 'uppercase' }}
        >
          {t('countdownTitle')}
        </Typography>
        {days > 0 ? (
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mt: 0.5 }}>
            <Typography
              component="span"
              sx={{
                fontSize: '2.75rem',
                fontWeight: 600,
                lineHeight: 1,
                color: '#FFFFFF',
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: '-0.03em',
              }}
            >
              {days}
            </Typography>
            <Typography component="span" sx={{ color: 'rgba(255,255,255,0.82)', fontSize: '0.875rem' }}>
              {locale === 'zh' ? '天' : 'days'}
            </Typography>
          </Box>
        ) : null}
        <Typography
          variant="body2"
          sx={{ color: days > 0 ? 'rgba(255,255,255,0.88)' : '#FFFFFF', mt: days > 0 ? 0.5 : 1 }}
        >
          {label}
        </Typography>
      </CardContent>
    </Card>
  );
}

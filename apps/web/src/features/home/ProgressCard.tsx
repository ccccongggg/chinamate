'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { colors } from '@/ui/theme';

export interface ProgressCardProps {
  completed: number;
  applicableTotal: number;
}

/** 准备进度：分子分母都来自真实任务状态，不由前端估算。 */
export function ProgressCard({ completed, applicableTotal }: ProgressCardProps) {
  const t = useTranslations('home');
  const safeTotal = Math.max(applicableTotal, 0);
  const safeCompleted = Math.min(Math.max(completed, 0), safeTotal);
  const percent = safeTotal === 0 ? 0 : Math.round((safeCompleted / safeTotal) * 100);

  return (
    <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
      <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Stack spacing={1}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline">
            <Typography variant="h5" component="h2">
              {t('progressTitle')}
            </Typography>
            <Typography
              variant="h5"
              component="span"
              sx={{ color: colors.celadon, fontVariantNumeric: 'tabular-nums' }}
            >
              {percent}%
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={percent}
            sx={{
              height: 8,
              borderRadius: 999,
              backgroundColor: colors.border,
              '& .MuiLinearProgress-bar': { backgroundColor: colors.celadon, borderRadius: 999 },
            }}
          />
          <Box>
            <Typography variant="body2" sx={{ color: colors.ink }}>
              {t('progressValue', { completed: safeCompleted, total: safeTotal })}
            </Typography>
            <Typography variant="caption" sx={{ color: colors.muted }}>
              {t('progressHint')}
            </Typography>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

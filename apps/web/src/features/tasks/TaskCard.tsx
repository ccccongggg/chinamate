'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import FlightTakeoffRoundedIcon from '@mui/icons-material/FlightTakeoffRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import LuggageRoundedIcon from '@mui/icons-material/LuggageRounded';
import SchoolRoundedIcon from '@mui/icons-material/SchoolRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { TaskListItem } from '@cm/contracts';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { formatDate } from '@/lib/format';
import { colors } from '@/ui/theme';

const STATUS_BG: Record<string, string> = {
  in_progress: 'rgba(203,229,216,0.78)',
  needs_confirmation: 'rgba(248,232,201,0.92)',
  to_do: 'rgba(231,228,247,0.90)',
  completed: 'rgba(255,255,255,0.78)',
  not_applicable: 'rgba(240,240,238,0.78)',
};

const STATUS_LABEL: Record<string, string> = {
  in_progress: 'In progress',
  needs_confirmation: 'Needs confirmation',
  to_do: 'To do',
  completed: 'Completed',
  not_applicable: 'Not applicable',
};

const CATEGORY_ICON = {
  admin: MenuBookRoundedIcon,
  travel: FlightTakeoffRoundedIcon,
  life: ApartmentRoundedIcon,
  arrival: LuggageRoundedIcon,
  study: SchoolRoundedIcon,
} as const;

/** 任务卡视觉稿：按状态着色的柔和卡片 + 大按钮动作。 */
export function TaskCard({ task }: { task: TaskListItem }) {
  const t = useTranslations('tasks');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const Icon = CATEGORY_ICON[task.category as keyof typeof CATEGORY_ICON] ?? MenuBookRoundedIcon;
  const detailHref = localePath(appLocale, `/tasks/${task.id}`);

  return (
    <Card sx={{ backgroundColor: STATUS_BG[task.status] ?? 'rgba(255,255,255,0.78)', opacity: task.applicability === 'not_applies' ? 0.72 : 1 }}>
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Stack spacing={1.25}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Box
              sx={{
                px: 1.25,
                py: 0.4,
                borderRadius: 999,
                backgroundColor: 'rgba(255,255,255,0.76)',
                color: colors.celadon,
                fontSize: '0.6875rem',
                fontWeight: 700,
              }}
            >
              {STATUS_LABEL[task.status] ?? task.status}
            </Box>
            {task.has_unverified_source ? (
              <Typography variant="caption" sx={{ color: colors.amber }}>Source to verify</Typography>
            ) : null}
          </Stack>

          <Stack component={Link} href={detailHref} direction="row" spacing={1.5} alignItems="center" sx={{ textDecoration: 'none', color: 'inherit' }}>
            <Box sx={{ width: 42, height: 42, borderRadius: '14px', backgroundColor: 'rgba(255,255,255,0.86)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <Icon fontSize="small" />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h4" component="h2" sx={{ lineHeight: 1.35 }}>{task.title}</Typography>
              <Typography variant="caption" sx={{ color: colors.muted }}>
                {task.due_at ? formatDate(task.due_at, appLocale) : t('noDueDate')}
                {task.is_blocked ? ` · ${t('blocked')}` : ''}
              </Typography>
            </Box>
            <ChevronRightRoundedIcon fontSize="small" sx={{ color: colors.muted }} />
          </Stack>

          {task.status === 'in_progress' ? (
            <Stack direction="row" spacing={1}>
              <Button component={Link} href={detailHref} variant="contained" sx={{ flex: 1 }}>{t('openTask')}</Button>
              <Button component={Link} href={`${detailHref}#apply`} variant="outlined" sx={{ flex: 1 }}>{t('seeHow')}</Button>
            </Stack>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

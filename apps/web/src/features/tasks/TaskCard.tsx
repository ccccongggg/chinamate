'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { TaskListItem } from '@cm/contracts';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { formatDate } from '@/lib/format';
import { ApplicabilityChip, MetaChip, StatusChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';

/** 任务卡：状态、阻塞、来源待核验都必须可见（PRD 6.2）。 */
export function TaskCard({ task }: { task: TaskListItem }) {
  const t = useTranslations('tasks');
  const tCategory = useTranslations('category');
  const tDueSource = useTranslations('dueSource');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';

  const dueLabel = task.due_at
    ? t('dueBasis', {
        date: formatDate(task.due_at, appLocale),
        basis: tDueSource(task.due_source ?? 'null'),
      })
    : t('noDueDate');

  return (
    <Card
      variant="outlined"
      sx={{
        backgroundColor: colors.surface,
        opacity: task.applicability === 'not_applies' ? 0.72 : 1,
      }}
    >
      <Box
        component={Link}
        href={localePath(appLocale, `/tasks/${task.id}`)}
        sx={{
          display: 'block',
          p: 2,
          textDecoration: 'none',
          color: 'inherit',
          borderRadius: 2,
          '&:hover': { backgroundColor: colors.paper },
        }}
      >
        <Stack direction="row" spacing={1} alignItems="flex-start">
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="h5" component="h2" sx={{ lineHeight: 1.35, mb: 0.75 }}>
              {task.title}
            </Typography>

            <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mb: 0.75 }}>
              <StatusChip status={task.status} />
              {task.applicability === 'needs_confirmation' ? (
                <ApplicabilityChip applicability={task.applicability} />
              ) : null}
              {task.applicability === 'not_applies' ? (
                <ApplicabilityChip applicability={task.applicability} />
              ) : null}
              {task.is_blocked ? <MetaChip label={t('blocked')} tone="warning" /> : null}
              {task.has_unverified_source ? (
                <MetaChip label={t('needsVerification')} tone="warning" />
              ) : null}
            </Stack>

            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
              <MetaChip label={tCategory(task.category)} />
              <Typography variant="caption" sx={{ color: colors.muted }}>
                {dueLabel}
              </Typography>
            </Stack>

            {task.is_blocked && task.blocked_by.length > 0 ? (
              <Typography variant="caption" sx={{ color: colors.amber, display: 'block', mt: 0.5 }}>
                {t('blockedBy', { ids: task.blocked_by.join(', ') })}
              </Typography>
            ) : null}
          </Box>
          <ChevronRightRoundedIcon fontSize="small" sx={{ color: colors.muted, mt: 0.5 }} />
        </Stack>
      </Box>
    </Card>
  );
}

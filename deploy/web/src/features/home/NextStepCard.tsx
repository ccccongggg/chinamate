'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { TaskListItem } from '@cm/contracts';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { formatDate } from '@/lib/format';
import { ApplicabilityChip, MetaChip, StatusChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';

/** 首页「下一步」：只突出 1 件事。 */
export function NextStepCard({ task }: { task: TaskListItem }) {
  const t = useTranslations('home');
  const tTasks = useTranslations('tasks');
  const tCategory = useTranslations('category');
  const tDueSource = useTranslations('dueSource');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';

  const dueLabel = task.due_at
    ? tTasks('dueBasis', {
        date: formatDate(task.due_at, appLocale),
        basis: tDueSource(task.due_source ?? 'null'),
      })
    : tTasks('noDueDate');

  return (
    <Card
      variant="outlined"
      sx={{
        backgroundColor: colors.surface,
        borderColor: colors.celadon,
        borderWidth: 1.5,
      }}
    >
      <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Stack spacing={1.25}>
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
            <Typography
              variant="caption"
              component="span"
              sx={{ color: colors.celadon, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' }}
            >
              {t('nextStepTitle')}
            </Typography>
            <StatusChip status={task.status} />
            {task.applicability === 'needs_confirmation' ? (
              <ApplicabilityChip applicability={task.applicability} />
            ) : null}
            {task.is_blocked ? (
              <MetaChip label={tTasks('blocked')} tone="warning" />
            ) : null}
          </Stack>

          <Typography variant="h3" component="h2" sx={{ lineHeight: 1.35 }}>
            {task.title}
          </Typography>

          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <MetaChip label={tCategory(task.category)} />
            <Typography variant="caption" sx={{ color: colors.muted, alignSelf: 'center' }}>
              {dueLabel}
            </Typography>
          </Stack>

          {task.has_unverified_source ? (
            <Box>
              <MetaChip label={tTasks('needsVerification')} tone="warning" />
            </Box>
          ) : null}

          <Box>
            <Button
              component={Link}
              href={localePath(appLocale, `/tasks/${task.id}`)}
              variant="contained"
              endIcon={<ArrowForwardRoundedIcon fontSize="small" />}
              fullWidth
            >
              {t('openTask')}
            </Button>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

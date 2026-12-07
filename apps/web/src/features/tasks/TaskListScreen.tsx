'use client';

import { useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useGeneratePlan, usePlan, useTasks } from '@/lib/hooks';
import type { TaskListParams } from '@/lib/api-client';
import { EmptyState } from '@/ui/EmptyState';
import { colors } from '@/ui/theme';
import { TaskCard } from './TaskCard';
import { TaskFilterBar } from './TaskFilterBar';

const SORTS: NonNullable<TaskListParams['sort']>[] = ['priority', 'due', 'created'];

function priorityBucket(score: number): 'high' | 'medium' | 'low' {
  if (score >= 0.8) return 'high';
  if (score >= 0.5) return 'medium';
  return 'low';
}

/** 任务列表：筛选全部来自 URL，状态与首页/详情共享同一个 query key 工厂。 */
export function TaskListScreen() {
  const t = useTranslations('tasks');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const searchParams = useSearchParams();

  const statusParam = searchParams.get('status');
  const categoryParam = searchParams.get('category');
  const priorityParam = searchParams.get('priority');
  const sortParam = searchParams.get('sort');
  const includeExcluded = searchParams.get('excluded') === '1';

  const sort = SORTS.find((item) => item === sortParam) ?? 'priority';
  const hasFilters = Boolean(statusParam || categoryParam || priorityParam || includeExcluded || sort !== 'priority');

  const taskQuery = useTasks({
    status: statusParam ?? undefined,
    category: categoryParam ?? undefined,
    sort,
    includeExcluded,
    limit: 100,
  });
  const planQuery = usePlan();
  const generatePlan = useGeneratePlan();

  const items = useMemo(() => {
    const base = taskQuery.data?.items ?? [];
    if (!priorityParam) return base;
    return base.filter((task) => priorityBucket(task.priority_score) === priorityParam);
  }, [priorityParam, taskQuery.data]);

  const applicable = items.filter((task) => task.applicability !== 'not_applies');
  const excluded = items.filter((task) => task.applicability === 'not_applies');
  const completedCount = items.filter((task) => task.status === 'completed').length;
  const needsConfirmation = items.filter((task) => task.status === 'needs_confirmation').length;
  const planMissing = !planQuery.isLoading && !planQuery.isError && planQuery.data === null;

  return (
    <Stack spacing={2} className="cm-page-tasks">
      <header>
        <Typography className="cm-eyebrow" component="p">
          {appLocale === 'zh' ? '抵达之前' : 'Before you arrive'}
        </Typography>
        <Typography variant="h1" component="h1" sx={{ mt: 0.75 }}>
          {appLocale === 'zh' ? '我的任务' : 'My tasks'}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>
          {appLocale === 'zh'
            ? `${completedCount} 已完成 · ${needsConfirmation} 待确认`
            : `${completedCount} complete · ${needsConfirmation} need confirmation`}
        </Typography>
      </header>

      <TaskFilterBar facets={taskQuery.data?.facets} />

      {taskQuery.isLoading ? (
        <Stack spacing={1.5} aria-busy="true" aria-label={tCommon('loading')}>
          <Skeleton variant="rounded" height={112} />
          <Skeleton variant="rounded" height={112} />
          <Skeleton variant="rounded" height={112} />
        </Stack>
      ) : taskQuery.isError ? (
        <EmptyState
          tone="error"
          title={tCommon('errorTitle')}
          description={tCommon('offlineBody')}
          actionLabel={tCommon('retry')}
          onAction={() => void taskQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <Stack spacing={1.5}>
          <EmptyState
            title={hasFilters ? t('emptyFilteredTitle') : t('emptyTitle')}
            description={hasFilters ? t('emptyFilteredBody') : t('emptyBody')}
          />
          {planMissing || taskQuery.data?.items.length === 0 ? (
            <Box>
              <Button
                variant="contained"
                fullWidth
                disabled={generatePlan.isPending}
                onClick={() => generatePlan.mutate({ force: false, reason: 'manual_retry' })}
              >
                {generatePlan.isPending ? t('generating') : t('generatePlan')}
              </Button>
            </Box>
          ) : null}
        </Stack>
      ) : (
        <Stack spacing={1.5}>
          <Typography variant="caption" sx={{ color: colors.muted }}>
            {t('count', { count: applicable.length })}
          </Typography>
          {applicable.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}

          {excluded.length > 0 ? (
            <Box sx={{ mt: 1 }}>
              <Typography variant="h5" component="h2" sx={{ mb: 0.25 }}>
                {t('excludedTitle')}
              </Typography>
              <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mb: 1 }}>
                {t('excludedHint')}
              </Typography>
              <Stack spacing={1.5}>
                {excluded.map((task) => (
                  <TaskCard key={task.id} task={task} />
                ))}
              </Stack>
            </Box>
          ) : null}
        </Stack>
      )}

      {generatePlan.isError ? (
        <Alert severity="warning" action={<Button size="small" color="inherit" onClick={() => generatePlan.mutate({ force: true, reason: 'manual_retry' })}>{tCommon('retry')}</Button>}>
          {t('planMissingBody')}
        </Alert>
      ) : null}
    </Stack>
  );
}

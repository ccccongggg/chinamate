'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { isNotFound } from '@/lib/fetcher';
import { formatDate } from '@/lib/format';
import { useTask } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { EmptyState } from '@/ui/EmptyState';
import { SourceCard } from '@/ui/SourceCard';
import { MetaChip, StatusChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';
import { ApplicabilityBlock } from './ApplicabilityBlock';
import { PlacesSection } from './PlacesSection';
import { StatusActions } from './StatusActions';
import { StepsAndMaterials } from './StepsAndMaterials';
import { ZhihuSection } from './ZhihuSection';

/**
 * 任务详情顺序（PRD 5.7 固定）：
 * 标题与优先级 → 为什么需要做 → 适用性 → 步骤 → 材料 → 官方来源 → AI 协助 → 状态操作。
 */
export function TaskDetailScreen({ taskId }: { taskId: string }) {
  const t = useTranslations('taskDetail');
  const tTasks = useTranslations('tasks');
  const tDueSource = useTranslations('dueSource');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';

  const taskQuery = useTask(taskId);

  const backLink = <VisualHeader backHref={localePath(appLocale, '/tasks')} trailing="Demo" />;

  if (taskQuery.isLoading) {
    return (
      <Stack spacing={2} className="cm-page-tasks" aria-busy="true" aria-label={tCommon('loading')}>
        {backLink}
        <Skeleton variant="text" height={40} width="80%" />
        <Skeleton variant="rounded" height={96} />
        <Skeleton variant="rounded" height={140} />
        <Skeleton variant="rounded" height={180} />
      </Stack>
    );
  }

  if (taskQuery.isError) {
    const notFound = isNotFound(taskQuery.error);
    return (
      <Stack spacing={2} className="cm-page-tasks">
        {backLink}
        <EmptyState
          tone={notFound ? 'empty' : 'error'}
          title={notFound ? t('notFoundTitle') : tCommon('errorTitle')}
          description={notFound ? t('notFoundBody') : tCommon('offlineBody')}
          actionLabel={notFound ? undefined : tCommon('retry')}
          onAction={notFound ? undefined : () => void taskQuery.refetch()}
        />
      </Stack>
    );
  }

  const task = taskQuery.data;
  if (!task) {
    return (
      <Stack spacing={2} className="cm-page-tasks">
        {backLink}
        <EmptyState title={t('notFoundTitle')} description={t('notFoundBody')} />
      </Stack>
    );
  }

  const dueLabel = task.due_at
    ? tTasks('dueBasis', {
        date: formatDate(task.due_at, appLocale),
        basis: tDueSource(task.due_source ?? 'null'),
      })
    : tTasks('noDueDate');

  return (
    <Stack spacing={2.5} className="cm-page-tasks">
      {backLink}

      <header>
        <Typography variant="h2" component="h1" sx={{ mb: 1 }}>
          {task.title}
        </Typography>
        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
          <StatusChip status={task.status} />
          <MetaChip
            label={dueLabel}
            tone={task.due_source === 'official' ? 'accent' : 'neutral'}
          />
          {task.blocked_by.length > 0 ? (
            <MetaChip label={tTasks('blockedBy', { ids: task.blocked_by.join(', ') })} tone="warning" />
          ) : null}
        </Stack>
      </header>

      <section aria-labelledby="why-title">
        <Typography variant="h4" component="h2" id="why-title" sx={{ mb: 1 }}>
          {t('whyTitle')}
        </Typography>
        <Card>
          <CardContent sx={{ p: 2.25, '&:last-child': { pb: 2.25 } }}>
            <Typography variant="body2" sx={{ color: colors.ink, lineHeight: 1.7 }}>
              {task.description.trim().length > 0 ? task.description : t('whyFallback')}
            </Typography>
          </CardContent>
        </Card>
      </section>

      <ApplicabilityBlock task={task} />

      <StepsAndMaterials task={task} />

      {/* 地点放在「步骤」之后：读完该做什么，紧接着回答「去哪做」。
          只对有物理地点的任务渲染，其余任务整段不出现。 */}
      <PlacesSection taskId={task.id} />

      {/* 社区经验放在「官方来源」之前：先说大家怎么做，再给以官方为准的入口。
          id 用 `task.id`（`ut_03`），ZhihuSection 内部再经 `toKnowledgeTaskId()` 归一化。 */}
      <ZhihuSection taskId={task.id} />

      <section id="sources" aria-labelledby="sources-title">
        <Typography variant="h4" component="h2" id="sources-title" sx={{ mb: 1 }}>
          {t('sourcesTitle')}
        </Typography>
        {task.sources.length === 0 ? (
          <EmptyState compact title={t('sourcesEmpty')} />
        ) : (
          <Stack spacing={1.25}>
            {task.sources.map((source) => (
              <SourceCard key={source.source_id} source={source} />
            ))}
          </Stack>
        )}
        {task.last_reviewed_at ? (
          <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 1 }}>
            {t('lastReviewed', { date: formatDate(task.last_reviewed_at, appLocale) })}
          </Typography>
        ) : null}
      </section>

      <Card variant="outlined" sx={{ backgroundColor: colors.celadonSoft, borderColor: '#CFE0D9' }}>
        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
          <Typography variant="h5" component="h2" sx={{ mb: 0.5 }}>
            {t('aiTitle')}
          </Typography>
          <Typography variant="body2" sx={{ color: colors.muted, mb: 1.25 }}>
            {t('aiBody')}
          </Typography>
          <Button
            component={Link}
            href={localePath(appLocale, `/help?task=${encodeURIComponent(task.id)}&mode=task_assist`)}
            variant="contained"
            startIcon={<ChatBubbleOutlineRoundedIcon fontSize="small" />}
          >
            {t('aiCta')}
          </Button>
        </CardContent>
      </Card>

      <StatusActions task={task} />

      <Box sx={{ pb: 1 }} />
    </Stack>
  );
}

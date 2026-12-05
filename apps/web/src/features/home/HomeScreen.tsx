'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import { useConfig, useGeneratePlan, usePlan, useProfile, useTasks } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { daysUntil, formatDate } from '@/lib/format';
import { EmptyState } from '@/ui/EmptyState';
import { colors } from '@/ui/theme';
import { CountdownCard } from './CountdownCard';
import { KnowledgeCard } from './KnowledgeCard';
import { NextStepCard } from './NextStepCard';
import { ProgressCard } from './ProgressCard';

type EmptyKind = 'plan_failed' | 'no_plan' | 'no_arrival_date' | 'no_tasks';

/** 首页：倒计时 + 真实进度 + 只突出 1 件事。 */
export function HomeScreen() {
  const t = useTranslations('home');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const router = useRouter();

  const profileQuery = useProfile();
  const tasksQuery = useTasks({ includeExcluded: true, limit: 100, sort: 'priority' });
  const planQuery = usePlan();
  const configQuery = useConfig();
  const generatePlan = useGeneratePlan();

  const tasks = tasksQuery.data?.items ?? [];
  const profile = profileQuery.data?.profile;
  const arrivalDate = profile?.arrival_date ?? null;

  const applicableTasks = useMemo(
    () => tasks.filter((task) => task.applicability !== 'not_applies' && task.status !== 'not_applicable'),
    [tasks],
  );
  const completedCount = applicableTasks.filter((task) => task.status === 'completed').length;

  const nextTask = useMemo(() => {
    const candidates = applicableTasks.filter(
      (task) => task.status === 'needs_confirmation' || task.status === 'to_do' || task.status === 'in_progress',
    );
    const unblocked = candidates.filter((task) => !task.is_blocked);
    const pool = unblocked.length > 0 ? unblocked : candidates;
    return (
      [...pool].sort((a, b) => {
        if (b.priority_score !== a.priority_score) return b.priority_score - a.priority_score;
        return (a.due_at ?? '9999').localeCompare(b.due_at ?? '9999');
      })[0] ?? null
    );
  }, [applicableTasks]);

  const dueSoon = useMemo(() => {
    return applicableTasks
      .filter((task) => {
        if (task.status === 'completed' || !task.due_at) return false;
        const days = daysUntil(task.due_at);
        return days !== null && days >= 0 && days <= 7;
      })
      .sort((a, b) => (a.due_at ?? '').localeCompare(b.due_at ?? ''))
      .slice(0, 3);
  }, [applicableTasks]);

  const contextLine = useMemo(() => {
    const origin = profile?.nationality ?? profile?.current_city ?? null;
    const city = (configQuery.data?.cities ?? []).find((item) => item.id === profile?.target_city_id);
    const school = (configQuery.data?.schools ?? []).find((item) => item.id === profile?.target_school_id);
    const destination = school
      ? appLocale === 'zh'
        ? school.name_zh
        : school.name_en
      : city
        ? appLocale === 'zh'
          ? city.name_zh
          : city.name_en
        : null;
    if (!origin || !destination) return null;
    return t('contextLine', { origin, destination });
  }, [appLocale, configQuery.data, profile, t]);

  const isLoading = profileQuery.isLoading || tasksQuery.isLoading || planQuery.isLoading;
  const hardError = profileQuery.isError && tasksQuery.isError;

  const emptyKind: EmptyKind | null = planQuery.isError
    ? 'plan_failed'
    : !arrivalDate && tasks.length === 0
      ? 'no_arrival_date'
      : planQuery.data === null && arrivalDate
        ? 'no_plan'
        : tasks.length === 0
          ? 'no_tasks'
          : null;

  const retryAll = () => {
    void profileQuery.refetch();
    void tasksQuery.refetch();
    void planQuery.refetch();
  };

  const regenerate = () => {
    if (!arrivalDate) {
      router.push(localePath(appLocale, '/onboarding'));
      return;
    }
    generatePlan.mutate({ force: true, reason: 'manual_retry' });
  };

  const emptyContent = (kind: EmptyKind) => {
    switch (kind) {
      case 'plan_failed':
        return {
          title: t('empty.planFailedTitle'),
          description: t('empty.planFailedBody'),
          actionLabel: t('empty.planFailedCta'),
          onAction: regenerate,
        };
      case 'no_arrival_date':
        return {
          title: t('empty.noArrivalDateTitle'),
          description: t('empty.noArrivalDateBody'),
          actionLabel: t('empty.noArrivalDateCta'),
          onAction: () => router.push(localePath(appLocale, '/settings')),
        };
      case 'no_plan':
        return {
          title: t('empty.noPlanTitle'),
          description: t('empty.noPlanBody'),
          actionLabel: t('empty.noPlanCta'),
          onAction: () => router.push(localePath(appLocale, '/onboarding')),
        };
      case 'no_tasks':
      default:
        return {
          title: t('empty.noTasksTitle'),
          description: t('empty.noTasksBody'),
          actionLabel: t('empty.noPlanCta'),
          onAction: () => router.push(localePath(appLocale, '/onboarding')),
        };
    }
  };

  return (
    <Stack spacing={2}>
      <header>
        <Typography variant="h2" component="h1">
          {t('greeting')}
        </Typography>
        {contextLine ? (
          <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
            {contextLine}
          </Typography>
        ) : null}
      </header>

      {profileQuery.data && !profileQuery.data.done ? (
        <Card variant="outlined" sx={{ backgroundColor: colors.amberSoft, borderColor: '#EBD3AE' }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="h5" component="h2">
                  {t('setupBannerTitle')}
                </Typography>
                <Typography variant="caption" sx={{ color: '#6B4A18' }}>
                  {t('setupBannerBody')}
                </Typography>
              </Box>
              <Button
                size="small"
                variant="contained"
                onClick={() => router.push(localePath(appLocale, '/onboarding'))}
                sx={{ flex: '0 0 auto' }}
              >
                {t('setupBannerCta')}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {isLoading ? (
        <Stack spacing={2} aria-busy="true" aria-label={tCommon('loading')}>
          <Skeleton variant="rounded" height={124} />
          <Skeleton variant="rounded" height={104} />
          <Skeleton variant="rounded" height={168} />
        </Stack>
      ) : hardError ? (
        <EmptyState
          tone="error"
          title={tCommon('errorTitle')}
          description={tCommon('offlineBody')}
          actionLabel={tCommon('retry')}
          onAction={retryAll}
        />
      ) : (
        <Stack spacing={2}>
          <CountdownCard
            arrivalDate={arrivalDate}
            onAddDate={() => router.push(localePath(appLocale, '/settings'))}
          />

          {emptyKind ? (
            <EmptyState {...emptyContent(emptyKind)} />
          ) : (
            <>
              <ProgressCard completed={completedCount} applicableTotal={applicableTasks.length} />
              {nextTask ? <NextStepCard task={nextTask} /> : null}

              {dueSoon.length > 0 ? (
                <Card variant="outlined" sx={{ backgroundColor: colors.surface }}>
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Typography variant="h5" component="h2" sx={{ mb: 1 }}>
                      {t('dueSoonTitle')}
                    </Typography>
                    <Stack spacing={0.5}>
                      {dueSoon.map((task) => (
                        <Box
                          key={task.id}
                          component={Link}
                          href={localePath(appLocale, `/tasks/${task.id}`)}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                            minHeight: 44,
                            textDecoration: 'none',
                            color: 'inherit',
                            borderRadius: 1.5,
                            px: 1,
                            '&:hover': { backgroundColor: colors.paper },
                          }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 500, minWidth: 0 }}>
                            {task.title}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{ color: colors.amber, flex: '0 0 auto', fontVariantNumeric: 'tabular-nums' }}
                          >
                            {formatDate(task.due_at, appLocale)}
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  </CardContent>
                </Card>
              ) : (
                <Typography variant="caption" sx={{ color: colors.muted }}>
                  {t('dueSoonEmpty')}
                </Typography>
              )}
            </>
          )}

          {generatePlan.isError ? (
            <Alert severity="warning" action={<Button size="small" color="inherit" onClick={regenerate}>{tCommon('retry')}</Button>}>
              {t('empty.planFailedBody')}
            </Alert>
          ) : null}
        </Stack>
      )}

      {/* 知识来源卡：第一屏就交代「这些建议是从哪来的」，并给到证据库入口。
          分成两条路径（计划/空态）都挂，避免用户因为没填档案而看不到来源说明。 */}
      <KnowledgeCard />

      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <Button
          component={Link}
          href={localePath(appLocale, '/help')}
          variant="outlined"
          startIcon={<ChatBubbleOutlineRoundedIcon fontSize="small" />}
        >
          {t('askAssistant')}
        </Button>
        <Button component={Link} href={localePath(appLocale, '/tasks')} variant="text">
          {t('viewTasks')}
        </Button>
      </Stack>
    </Stack>
  );
}

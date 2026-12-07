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
import LinearProgress from '@mui/material/LinearProgress';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import { useConfig, useGeneratePlan, usePlan, useProfile, useTasks } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { daysUntil, formatDate } from '@/lib/format';
import { EmptyState } from '@/ui/EmptyState';
import { colors } from '@/ui/theme';
import { KnowledgeCard } from './KnowledgeCard';

type EmptyKind = 'plan_failed' | 'no_plan' | 'no_arrival_date' | 'no_tasks';

/** 首页视觉稿：大标题 + 抵达卡 + 一个下一步 + 两个统计卡。 */
export function HomeScreen() {
  const t = useTranslations('home');
  const tTasks = useTranslations('tasks');
  const tDueSource = useTranslations('dueSource');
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
  const needsConfirmation = tasks.filter((task) => task.status === 'needs_confirmation').length;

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

  const city = (configQuery.data?.cities ?? []).find((item) => item.id === profile?.target_city_id);
  const cityName = city ? (appLocale === 'zh' ? city.name_zh : city.name_en) : null;
  const remaining = daysUntil(arrivalDate);
  const percent = applicableTasks.length > 0 ? Math.round((completedCount / applicableTasks.length) * 100) : 0;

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
        return { title: t('empty.planFailedTitle'), description: t('empty.planFailedBody'), actionLabel: t('empty.planFailedCta'), onAction: regenerate };
      case 'no_arrival_date':
        return { title: t('empty.noArrivalDateTitle'), description: t('empty.noArrivalDateBody'), actionLabel: t('empty.noArrivalDateCta'), onAction: () => router.push(localePath(appLocale, '/settings')) };
      case 'no_plan':
        return { title: t('empty.noPlanTitle'), description: t('empty.noPlanBody'), actionLabel: t('empty.noPlanCta'), onAction: () => router.push(localePath(appLocale, '/onboarding')) };
      default:
        return { title: t('empty.noTasksTitle'), description: t('empty.noTasksBody'), actionLabel: t('empty.noPlanCta'), onAction: () => router.push(localePath(appLocale, '/onboarding')) };
    }
  };

  return (
    <Stack spacing={2.25} className="cm-page-home">
      <header>
        <Typography className="cm-eyebrow" component="p">
          {t('heroEyebrow')}
        </Typography>
        <Typography variant="h1" component="h1" sx={{ mt: 0.75 }}>
          {t('heroGreeting')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>
          {t('heroSubtitle')}
        </Typography>
      </header>

      {profileQuery.data && !profileQuery.data.done ? (
        <Card>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="h5" component="h2">{t('setupBannerTitle')}</Typography>
                <Typography variant="caption" sx={{ color: colors.muted }}>{t('setupBannerBody')}</Typography>
              </Box>
              <Button size="small" variant="contained" onClick={() => router.push(localePath(appLocale, '/onboarding'))}>
                {t('setupBannerCta')}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {isLoading ? (
        <Stack spacing={2} aria-busy="true" aria-label={tCommon('loading')}>
          <Skeleton variant="rounded" height={180} sx={{ borderRadius: '28px' }} />
          <Skeleton variant="rounded" height={180} sx={{ borderRadius: '28px' }} />
        </Stack>
      ) : hardError ? (
        <EmptyState tone="error" title={tCommon('errorTitle')} description={tCommon('offlineBody')} actionLabel={tCommon('retry')} onAction={retryAll} />
      ) : (
        <Stack spacing={2}>
          <Card
            sx={{
              minHeight: 178,
              backgroundImage:
                'repeating-radial-gradient(circle at 76% 48%, rgba(255,255,255,0) 0 22px, rgba(255,255,255,0.48) 23px 24px)',
              backgroundColor: 'rgba(198, 226, 211, 0.82)',
            }}
          >
            <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
              <Typography className="cm-eyebrow" component="p">
                {cityName ? t('arrivalIn', { city: cityName.toUpperCase() }) : t('arrivalGeneric')}
              </Typography>
              {remaining !== null && remaining > 0 ? (
                <Typography
                  component="p"
                  sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '4.5rem', lineHeight: 1, mt: 0.5 }}
                >
                  {remaining}
                </Typography>
              ) : null}
              <Typography variant="body2" sx={{ color: colors.ink, mt: 0.5 }}>
                {remaining !== null && remaining > 0 ? t('daysUntil') : arrivalDate ? t('countdownPast', { days: Math.abs(remaining ?? 0) }) : t('countdownNoDateTitle')}
              </Typography>
            </CardContent>
          </Card>

          {emptyKind ? (
            <EmptyState {...emptyContent(emptyKind)} />
          ) : (
            <>
              {nextTask ? (
                <Card>
                  <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
                    <Stack spacing={1.5}>
                      <Box
                        sx={{
                          alignSelf: 'flex-start',
                          px: 1.5,
                          py: 0.5,
                          borderRadius: 999,
                          backgroundColor: 'rgba(198,226,211,0.78)',
                          color: colors.celadon,
                          fontSize: '0.6875rem',
                          fontWeight: 700,
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                        }}
                      >
                        {t('nextStepTitle')}
                      </Box>
                      <Typography variant="h3" component="h2">{nextTask.title}</Typography>
                      <Typography variant="body2" sx={{ color: colors.muted }}>
                        {nextTask.due_at ? tTasks('dueBasis', { date: formatDate(nextTask.due_at, appLocale), basis: tDueSource(nextTask.due_source ?? 'null') }) : tTasks('noDueDate')}
                      </Typography>
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        <Button
                          component={Link}
                          href={localePath(appLocale, `/tasks/${nextTask.id}`)}
                          variant="contained"
                          endIcon={<ArrowForwardRoundedIcon />}
                          sx={{ flex: 1, minWidth: 140 }}
                        >
                          {t('viewSteps')}
                        </Button>
                        <Button
                          component={Link}
                          href={localePath(appLocale, `/tasks/${nextTask.id}#apply`)}
                          variant="outlined"
                          sx={{ flex: 1, minWidth: 140 }}
                        >
                          {t('seeHow')}
                        </Button>
                      </Stack>
                    </Stack>
                  </CardContent>
                </Card>
              ) : null}

              <Stack direction="row" spacing={1.5}>
                <Card sx={{ flex: 1, backgroundColor: 'rgba(231, 228, 247, 0.88)' }}>
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Typography component="p" sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '2.25rem', lineHeight: 1 }}>
                      {completedCount}/{applicableTasks.length}
                    </Typography>
                    <Typography variant="caption" sx={{ color: colors.ink, display: 'block', mt: 0.5 }}>
                      {t('eligibleTasks')}
                    </Typography>
                    <LinearProgress variant="determinate" value={percent} sx={{ mt: 1.5, height: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.7)', '& .MuiLinearProgress-bar': { backgroundColor: colors.celadon, borderRadius: 999 } }} />
                  </CardContent>
                </Card>
                <Card sx={{ flex: 1, backgroundColor: 'rgba(248, 232, 201, 0.9)' }}>
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Typography component="p" sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '2.25rem', lineHeight: 1 }}>
                      {needsConfirmation}
                    </Typography>
                    <Typography variant="caption" sx={{ color: colors.ink, display: 'block', mt: 0.5 }}>
                      {t('needConfirmation')}
                    </Typography>
                  </CardContent>
                </Card>
              </Stack>

              {nextTask ? (
                <Card>
                  <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                    <Box
                      component={Link}
                      href={localePath(appLocale, `/tasks/${nextTask.id}`)}
                      sx={{ display: 'flex', alignItems: 'center', gap: 1.25, textDecoration: 'none', color: 'inherit' }}
                    >
                      <Box sx={{ width: 38, height: 38, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.9)', display: 'grid', placeItems: 'center' }}>
                        <SearchRoundedIcon fontSize="small" />
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="h5" component="p" noWrap>{t('continueTask', { title: nextTask.title })}</Typography>
                        <Typography variant="caption" sx={{ color: colors.muted }}>{t('continueSubtitle')}</Typography>
                      </Box>
                      <ArrowForwardRoundedIcon fontSize="small" />
                    </Box>
                  </CardContent>
                </Card>
              ) : null}
            </>
          )}

          {generatePlan.isError ? (
            <Alert severity="warning" action={<Button size="small" color="inherit" onClick={regenerate}>{tCommon('retry')}</Button>}>
              {t('empty.planFailedBody')}
            </Alert>
          ) : null}
        </Stack>
      )}

      <KnowledgeCard />

      <Button
        component={Link}
        href={localePath(appLocale, '/help?from=%2F' + appLocale + '%2Fhome')}
        variant="outlined"
        startIcon={<ChatBubbleOutlineRoundedIcon />}
        fullWidth
      >
        {t('askShort')}
      </Button>
    </Stack>
  );
}

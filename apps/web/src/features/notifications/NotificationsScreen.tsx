'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMarkNotification, useNotifications } from '@/lib/hooks';
import type { Notification, NotificationCategory } from '@cm/contracts';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { formatDate } from '@/lib/format';
import { EmptyState } from '@/ui/EmptyState';
import { MetaChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';

type Filter = 'all' | Extract<NotificationCategory, 'task' | 'schedule' | 'recommendation' | 'system'>;

const FILTERS: Filter[] = ['all', 'task', 'schedule', 'recommendation'];

const FILTER_LABEL: Record<Filter, string> = {
  all: 'filterAll',
  task: 'filterTask',
  schedule: 'filterSchedule',
  recommendation: 'filterRecommendation',
  system: 'filterSystem',
};

/** 通知中心：分类 + 未读 + 点击标已读并跳任务；诚实展示投递通道状态。 */
export function NotificationsScreen() {
  const t = useTranslations('notifications');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const router = useRouter();

  const [category, setCategory] = useState<Filter>('all');
  const query = useNotifications({
    category: category === 'all' ? undefined : category,
    limit: 50,
  });
  const markNotification = useMarkNotification();

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const unreadCount = query.data?.unread_count ?? 0;

  const openNotification = (notification: Notification) => {
    if (!notification.read_at) {
      markNotification.mutate({ id: notification.id, action: 'mark_read' });
    }
    const target =
      notification.deep_link ??
      (notification.task_id ? localePath(appLocale, `/tasks/${notification.task_id}`) : null);
    if (target) router.push(target);
  };

  return (
    <Stack spacing={2} className="cm-page-home">
      <VisualHeader backHref={localePath(appLocale, '/home')} trailing="Demo" />
      <header>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Typography variant="h1" component="h1">
            {t('title')}
          </Typography>
          {unreadCount > 0 ? <MetaChip label={t('unreadCount', { count: unreadCount })} tone="accent" /> : null}
        </Stack>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
          {t('subtitle')}
        </Typography>
      </header>

      <Box
        sx={{
          display: 'flex',
          gap: 0.75,
          overflowX: 'auto',
          pb: 0.5,
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
        role="group"
        aria-label={t('title')}
      >
        {FILTERS.map((item) => (
          <Button
            key={item}
            size="small"
            variant={category === item ? 'contained' : 'outlined'}
            onClick={() => setCategory(item)}
            aria-pressed={category === item}
            sx={{ flex: '0 0 auto', borderRadius: 999, minHeight: 44 }}
          >
            {t(FILTER_LABEL[item])}
          </Button>
        ))}
      </Box>

      {query.isLoading ? (
        <Stack spacing={1.25} aria-busy="true" aria-label={tCommon('loading')}>
          <Skeleton variant="rounded" height={88} />
          <Skeleton variant="rounded" height={88} />
          <Skeleton variant="rounded" height={88} />
        </Stack>
      ) : query.isError ? (
        <EmptyState
          tone="error"
          title={tCommon('errorTitle')}
          description={tCommon('offlineBody')}
          actionLabel={tCommon('retry')}
          onAction={() => void query.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title={category === 'all' ? t('emptyTitle') : t('emptyFilteredTitle')}
          description={category === 'all' ? t('emptyBody') : t('emptyFilteredBody')}
        />
      ) : (
        <Stack spacing={1.25}>
          {items.map((notification) => {
            const unread = !notification.read_at;
            const failedChannel = notification.channels.find((channel) => channel.status === 'failed');
            return (
              <Card
                key={notification.id}
                variant="outlined"
                sx={{
                  backgroundColor: unread ? colors.surface : '#F6F3EC',
                  borderColor: unread ? colors.celadon : colors.border,
                  borderWidth: unread ? 1.5 : 1,
                }}
              >
                <Box
                  component="button"
                  type="button"
                  onClick={() => openNotification(notification)}
                  sx={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    background: 'none',
                    border: 'none',
                    p: 2,
                    cursor: 'pointer',
                    color: 'inherit',
                    borderRadius: 2,
                    '&:hover': { backgroundColor: colors.paper },
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="flex-start">
                    <Box
                      aria-hidden
                      sx={{
                        mt: 0.75,
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: unread ? colors.celadon : 'transparent',
                        flex: '0 0 auto',
                      }}
                    />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="h5" component="h2" sx={{ lineHeight: 1.4 }}>
                        {notification.title}
                      </Typography>
                      {notification.body ? (
                        <Typography variant="body2" sx={{ color: colors.muted, mt: 0.25 }}>
                          {notification.body}
                        </Typography>
                      ) : null}

                      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 0.75 }} alignItems="center">
                        <MetaChip label={t(FILTER_LABEL[notification.category])} />
                        <Typography variant="caption" sx={{ color: colors.muted }}>
                          {formatDate(notification.sent_at ?? notification.scheduled_at, appLocale)}
                        </Typography>
                        {notification.status === 'cancelled' ? (
                          <MetaChip label={t('cancelled')} />
                        ) : null}
                        {notification.status === 'scheduled' ? (
                          <MetaChip label={t('scheduled')} />
                        ) : null}
                      </Stack>

                      {failedChannel ? (
                        <Typography variant="caption" sx={{ color: colors.amber, display: 'block', mt: 0.5 }}>
                          {t('channelFailed')} · {t('pushFallbackNote')}
                        </Typography>
                      ) : null}
                    </Box>
                  </Stack>
                </Box>

                {!unread && notification.task_id ? (
                  <Box sx={{ px: 2, pb: 1.5 }}>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => markNotification.mutate({ id: notification.id, action: 'mark_unread' })}
                    >
                      {t('markUnread')}
                    </Button>
                  </Box>
                ) : null}
              </Card>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}

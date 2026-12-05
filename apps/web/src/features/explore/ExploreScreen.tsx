'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { CultureCategory } from '@cm/contracts';
import { useCultureArticle, useCultureArticles, useProfile } from '@/lib/hooks';
import { EmptyState } from '@/ui/EmptyState';
import { MetaChip } from '@/ui/StatusChip';
import { colors } from '@/ui/theme';

const CATEGORIES: CultureCategory[] = ['food', 'festivals', 'daily_culture', 'city_discovery', 'useful_chinese'];

/**
 * Explore China：内容与真实任务场景绑定。
 * 城市未确定时只请求通用内容，不展示未经核验的城市专属信息（PRD 5.4）。
 */
export function ExploreScreen() {
  const t = useTranslations('explore');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';

  const [category, setCategory] = useState<CultureCategory | 'all'>('all');
  const [openArticleId, setOpenArticleId] = useState<string | null>(null);

  const profileQuery = useProfile();
  const cityId = profileQuery.data?.profile.target_city_id ?? undefined;

  const articlesQuery = useCultureArticles({
    category: category === 'all' ? undefined : category,
    cityId,
    limit: 20,
  });
  const articleQuery = useCultureArticle(openArticleId);

  const items = articlesQuery.data?.items ?? [];

  return (
    <Stack spacing={2}>
      <header>
        <Typography variant="h2" component="h1">
          {t('title')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>
          {t('subtitle')}
        </Typography>
      </header>

      {!cityId ? (
        <Alert severity="info" sx={{ backgroundColor: colors.celadonSoft, color: colors.celadon }}>
          {t('cityUnknownNote')}
        </Alert>
      ) : null}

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
        aria-label={t('filterCategory')}
      >
        <Button
          size="small"
          variant={category === 'all' ? 'contained' : 'outlined'}
          onClick={() => setCategory('all')}
          aria-pressed={category === 'all'}
          sx={{ flex: '0 0 auto', borderRadius: 999, minHeight: 44 }}
        >
          {tCommon('all')}
        </Button>
        {CATEGORIES.map((item) => (
          <Button
            key={item}
            size="small"
            variant={category === item ? 'contained' : 'outlined'}
            onClick={() => setCategory(item)}
            aria-pressed={category === item}
            sx={{ flex: '0 0 auto', borderRadius: 999, minHeight: 44, whiteSpace: 'nowrap' }}
          >
            {t(`categories.${item}`)}
          </Button>
        ))}
      </Box>

      {articlesQuery.isLoading ? (
        <Stack spacing={1.5} aria-busy="true" aria-label={t('loading')}>
          <Skeleton variant="rounded" height={120} />
          <Skeleton variant="rounded" height={120} />
        </Stack>
      ) : articlesQuery.isError ? (
        <EmptyState
          tone="error"
          title={tCommon('errorTitle')}
          description={tCommon('offlineBody')}
          actionLabel={tCommon('retry')}
          onAction={() => void articlesQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState title={t('emptyTitle')} description={t('emptyBody')} />
      ) : (
        <Stack spacing={1.5}>
          {items.map((article) => {
            const title = appLocale === 'zh' ? article.title_zh : article.title_en;
            const summary = appLocale === 'zh' ? article.summary_zh : article.summary_en;
            const expanded = openArticleId === article.id;
            return (
              <Card key={article.id} variant="outlined" sx={{ backgroundColor: colors.surface }}>
                <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                  <Stack spacing={1}>
                    <MetaChip label={t(`categories.${article.category}`)} />
                    <Typography variant="h4" component="h2" sx={{ lineHeight: 1.4 }}>
                      {title}
                    </Typography>
                    <Typography variant="body2" sx={{ color: colors.muted }}>
                      {summary}
                    </Typography>

                    {expanded ? (
                      articleQuery.isLoading ? (
                        <Skeleton variant="text" height={80} />
                      ) : articleQuery.isError ? (
                        <Typography variant="caption" sx={{ color: colors.danger }}>
                          {t('detailError')}
                        </Typography>
                      ) : articleQuery.data ? (
                        <Box>
                          <Typography
                            variant="body2"
                            component="div"
                            sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, color: colors.ink }}
                          >
                            {appLocale === 'zh' ? articleQuery.data.body_md_zh : articleQuery.data.body_md_en}
                          </Typography>
                          {articleQuery.data.source_url ? (
                            <Typography variant="caption" component="p" sx={{ mt: 1 }}>
                              <Link href={articleQuery.data.source_url} target="_blank" rel="noopener noreferrer">
                                {t('sourceLink')}
                              </Link>
                            </Typography>
                          ) : null}
                        </Box>
                      ) : null
                    ) : null}

                    <Box>
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => setOpenArticleId(expanded ? null : article.id)}
                        aria-expanded={expanded}
                      >
                        {expanded ? t('hide') : t('readMore')}
                      </Button>
                    </Box>
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}

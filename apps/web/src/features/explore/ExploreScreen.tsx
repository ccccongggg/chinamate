'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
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
import type { CultureCategory } from '@cm/contracts';
import { useCultureArticles, useProfile } from '@/lib/hooks';
import { EmptyState } from '@/ui/EmptyState';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';

const CATEGORIES: CultureCategory[] = ['food', 'festivals', 'daily_culture', 'city_discovery', 'useful_chinese'];
const CATEGORY_KEY = 'cm_explore_category';
const SCROLL_KEY = 'cm_explore_scroll';

/** Explore China 视觉稿：大标题 + 分类胶囊 + 大图场景卡 + 两条快捷入口。 */
export function ExploreScreen() {
  const t = useTranslations('explore');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';

  const [category, setCategory] = useState<CultureCategory | 'all'>('all');
  const profileQuery = useProfile();
  const cityId = profileQuery.data?.profile.target_city_id ?? undefined;

  const articlesQuery = useCultureArticles({
    category: category === 'all' ? undefined : category,
    cityId,
    limit: 20,
  });
  const items = articlesQuery.data?.items ?? [];

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedCategory = window.localStorage.getItem(CATEGORY_KEY);
    if (savedCategory === 'all' || CATEGORIES.includes(savedCategory as CultureCategory)) {
      setCategory(savedCategory as CultureCategory | 'all');
    }
    const savedScroll = Number(window.localStorage.getItem(SCROLL_KEY) ?? '0');
    if (savedScroll > 0) window.scrollTo(0, savedScroll);
  }, []);

  const chooseCategory = (next: CultureCategory | 'all') => {
    setCategory(next);
    if (typeof window !== 'undefined') window.localStorage.setItem(CATEGORY_KEY, next);
  };

  const detailHref = (articleId: string) =>
    localePath(appLocale, `/explore/${articleId}?from=${encodeURIComponent(`/${appLocale}/explore`)}`);
  const lessonHref = localePath(
    appLocale,
    `/learn/chinese/ordering?from=${encodeURIComponent(`/${appLocale}/explore`)}`,
  );

  const saveScroll = () => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SCROLL_KEY, String(window.scrollY));
    }
  };

  const noodleArticle = items.find((item) => item.id === 'art_001');

  return (
    <Stack spacing={2} className="cm-page-explore">
      <header>
        <Typography variant="h1" component="h1">
          {t('title')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>
          {t('subtitle')}
        </Typography>
      </header>

      {!cityId ? (
        <Alert severity="info" sx={{ backgroundColor: 'rgba(255,255,255,0.7)', color: colors.celadon }}>
          {t('cityUnknownNote')}
        </Alert>
      ) : null}

      <Box
        role="group"
        aria-label={t('filterCategory')}
        sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', pb: 0.5, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' }, maskImage: 'linear-gradient(90deg, #000 0, #000 calc(100% - 22px), transparent 100%)', WebkitMaskImage: 'linear-gradient(90deg, #000 0, #000 calc(100% - 22px), transparent 100%)' }}
      >
        <Button size="small" variant={category === 'all' ? 'contained' : 'outlined'} onClick={() => chooseCategory('all')} aria-pressed={category === 'all'} sx={{ flex: '0 0 auto', whiteSpace: 'nowrap', minHeight: 36, px: 1.75 }}>
          {tCommon('all')}
        </Button>
        {CATEGORIES.map((item) => (
          <Button key={item} size="small" variant={category === item ? 'contained' : 'outlined'} onClick={() => chooseCategory(item)} aria-pressed={category === item} sx={{ flex: '0 0 auto', whiteSpace: 'nowrap', minHeight: 36, px: 1.75 }}>
            {t(`categories.${item}`)}
          </Button>
        ))}
      </Box>

      {articlesQuery.isLoading ? (
        <Stack spacing={1.5} aria-busy="true">
          <Skeleton variant="rounded" height={320} sx={{ borderRadius: '28px' }} />
          <Skeleton variant="rounded" height={80} sx={{ borderRadius: '28px' }} />
        </Stack>
      ) : articlesQuery.isError ? (
        <EmptyState tone="error" title={tCommon('errorTitle')} description={tCommon('offlineBody')} actionLabel={tCommon('retry')} onAction={() => void articlesQuery.refetch()} />
      ) : (
        <>
          {noodleArticle && category === 'all' ? (
            <Card>
              <Box sx={{ position: 'relative', height: 176, overflow: 'hidden', borderRadius: '27px 27px 0 0' }}>
                <Image
                  src="/assets/noodle-editorial.png"
                  alt={noodleArticle.title_en}
                  fill
                  sizes="(max-width: 600px) 100vw, 520px"
                  style={{ objectFit: 'cover' }}
                />
                <Box
                  sx={{
                    position: 'absolute',
                    top: 14,
                    left: 14,
                    px: 1.5,
                    py: 0.5,
                    borderRadius: 999,
                    backgroundColor: 'rgba(255,255,255,0.92)',
                    fontSize: '0.6875rem',
                    fontWeight: 600,
                  }}
                >
                  {t('illustrativeImage')}
                </Box>
              </Box>
              <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 }, backgroundColor: 'rgba(248, 232, 201, 0.92)' }}>
                <Typography className="cm-eyebrow" component="p">{t('foodEyebrow')}</Typography>
                <Typography variant="h3" component="h2" sx={{ mt: 0.75 }}>
                  {appLocale === 'zh' ? noodleArticle.title_zh : noodleArticle.title_en}
                </Typography>
                <Typography variant="body2" sx={{ color: colors.muted, mt: 0.6, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {appLocale === 'zh' ? noodleArticle.summary_zh : noodleArticle.summary_en}
                </Typography>
                <Button component={Link} href={detailHref('art_001')} onClick={saveScroll} variant="contained" fullWidth sx={{ mt: 1.75 }}>
                  {t('featureCta')}
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.25 }}>
            {[
              { href: detailHref('art_004'), img: '/assets/scenes/explore-airport.jpg', alt: t('airportTitle'), title: t('airportTitle'), body: t('airportBody') },
              { href: lessonHref, img: '/assets/scenes/explore-chinese.jpg', alt: t('phraseTitle'), title: t('phraseTitle'), body: t('phraseBody') },
            ].map((item) => (
              <Card key={item.href} component={Link} href={item.href} onClick={saveScroll} sx={{ textDecoration: 'none', color: 'inherit', overflow: 'hidden' }}>
                <Box sx={{ position: 'relative', height: 92 }}>
                  <Image src={item.img} alt={item.alt} fill sizes="(max-width: 600px) 45vw, 220px" style={{ objectFit: 'cover' }} />
                </Box>
                <Box sx={{ p: 1.5 }}>
                  <Typography variant="h5" component="p" sx={{ fontSize: '0.875rem', lineHeight: 1.35 }}>
                    {item.title}
                  </Typography>
                  <Typography sx={{ fontSize: '0.6875rem', color: colors.muted, mt: 0.4, lineHeight: 1.45 }}>
                    {item.body}
                  </Typography>
                </Box>
              </Card>
            ))}
          </Box>

          <Card component={Link} href={detailHref('art_002')} onClick={saveScroll} sx={{ textDecoration: 'none', color: 'inherit', overflow: 'hidden' }}>
            <Box sx={{ position: 'relative', height: 128 }}>
              <Image
                src="/assets/scenes/explore-city.jpg"
                alt={t('cityCardTitle')}
                fill
                sizes="(max-width: 600px) 100vw, 480px"
                style={{ objectFit: 'cover' }}
              />
            </Box>
            <Box sx={{ p: 2 }}>
              <Typography className="cm-eyebrow" component="p">{t('cityEyebrow')}</Typography>
              <Typography variant="h4" component="p" sx={{ mt: 0.5 }}>{t('cityCardTitle')}</Typography>
              <Typography sx={{ fontSize: '0.75rem', color: colors.muted, mt: 0.4 }}>{t('cityCardBody')}</Typography>
            </Box>
          </Card>

          {items.length > 0 ? (
            <Stack spacing={1.25}>
              {items
                .filter((article) => article.id !== 'art_001' || category !== 'all')
                .map((article) => {
                  const title = appLocale === 'zh' ? article.title_zh : article.title_en;
                  const summary = appLocale === 'zh' ? article.summary_zh : article.summary_en;
                  return (
                    <Card key={article.id} component={Link} href={detailHref(article.id)} onClick={saveScroll} sx={{ textDecoration: 'none', color: 'inherit' }}>
                      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                        <Typography className="cm-eyebrow" component="p">{t(`categories.${article.category}`)}</Typography>
                        <Typography variant="h5" component="h2" sx={{ mt: 0.5 }}>{title}</Typography>
                        <Typography variant="body2" sx={{ color: colors.muted, mt: 0.5 }}>{summary}</Typography>
                      </CardContent>
                    </Card>
                  );
                })}
            </Stack>
          ) : null}
        </>
      )}
    </Stack>
  );
}

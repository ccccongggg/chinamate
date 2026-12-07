'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import SchoolRoundedIcon from '@mui/icons-material/SchoolRounded';
import { useConfig, useCultureArticle, useProfile, useTasks } from '@/lib/hooks';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';
import { CHINESE_LESSONS } from '@/features/learn/lessons';

type OrderState = { dish: string; spice: string; portion: string };
const DEFAULT_ORDER: OrderState = { dish: '牛肉面', spice: '不要辣', portion: '大碗' };
const ORDER_KEY = 'cm_order_scene_art_001';

/** 探索场景详情视觉稿：大图 + 场景卡 + 可执行沟通卡。 */
export function ArticleScreen({ articleId }: { articleId: string }) {
  const t = useTranslations('articleDetail');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const searchParams = useSearchParams();

  const articleQuery = useCultureArticle(articleId);
  const profileQuery = useProfile();
  const configQuery = useConfig();
  const tasksQuery = useTasks({ includeExcluded: true, limit: 100 });
  const article = articleQuery.data;

  const taskTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of tasksQuery.data?.items ?? []) map.set(task.id, task.title);
    return map;
  }, [tasksQuery.data]);

  const [order, setOrder] = useState<OrderState>(DEFAULT_ORDER);
  const [copied, setCopied] = useState(false);

  const fromParam = searchParams.get('from');
  const returnHref = useMemo(() => {
    if (fromParam && fromParam.startsWith(`/${appLocale}/`) && !fromParam.startsWith(`/${appLocale}/explore/`)) {
      return fromParam;
    }
    return localePath(appLocale, '/explore');
  }, [appLocale, fromParam]);

  const lessonId = articleId === 'art_001' ? 'ordering' : articleId === 'art_004' ? 'directions' : 'campus-help';
  const lesson = CHINESE_LESSONS.find((item) => item.id === lessonId);
  const firstPhrase = lesson?.phrases[0];

  useEffect(() => {
    if (typeof window === 'undefined' || articleId !== 'art_001') return;
    try {
      const raw = window.localStorage.getItem(ORDER_KEY);
      if (raw) setOrder({ ...DEFAULT_ORDER, ...(JSON.parse(raw) as Partial<OrderState>) });
    } catch {
      // 本地选择损坏时回到默认值。
    }
  }, [articleId]);

  const updateOrder = (patch: Partial<OrderState>) => {
    const next = { ...order, ...patch };
    setOrder(next);
    if (typeof window !== 'undefined') window.localStorage.setItem(ORDER_KEY, JSON.stringify(next));
  };

  const combo = appLocale === 'zh' ? `我要${order.portion}${order.dish}，${order.spice}。` : `One ${order.portion} ${order.dish}, ${order.spice}.`;
  const copyCombo = async () => {
    try {
      await navigator.clipboard.writeText(combo);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const profile = profileQuery.data?.profile;
  const city = (configQuery.data?.cities ?? []).find((item) => item.id === profile?.target_city_id);
  const school = (configQuery.data?.schools ?? []).find((item) => item.id === profile?.target_school_id);
  const destination = appLocale === 'zh' ? school?.name_zh : school?.name_en;
  const cityName = appLocale === 'zh' ? city?.name_zh : city?.name_en;

  const askHref = localePath(appLocale, `/help?mode=free_qa&from=${encodeURIComponent(`/${appLocale}/explore/${articleId}`)}`);
  const lessonHref = localePath(appLocale, `/learn/chinese/${lessonId}?from=${encodeURIComponent(`/${appLocale}/explore/${articleId}`)}`);

  if (articleQuery.isLoading) {
    return <Stack spacing={1.5} aria-busy="true"><Skeleton variant="rounded" height={320} sx={{ borderRadius: '28px' }} /></Stack>;
  }
  if (articleQuery.isError || !article) {
    return (
      <Stack spacing={2} className="cm-page-explore">
        <VisualHeader backHref={returnHref} trailing="Demo" />
        <Alert severity="error">{t('notFound')}</Alert>
      </Stack>
    );
  }

  const title = appLocale === 'zh' ? article.title_zh : article.title_en;
  const summary = appLocale === 'zh' ? article.summary_zh : article.summary_en;
  const body = appLocale === 'zh' ? article.body_md_zh : article.body_md_en;

  return (
    <Stack spacing={2} className="cm-page-explore">
      <VisualHeader backHref={returnHref} trailing="Demo" />

      {articleId === 'art_001' ? (
        <Card>
          <Box sx={{ position: 'relative', height: 230, overflow: 'hidden', borderRadius: '27px 27px 0 0' }}>
            <Image src="/assets/noodle-editorial.png" alt={title} fill sizes="(max-width: 600px) 100vw, 520px" style={{ objectFit: 'cover' }} />
            <Box sx={{ position: 'absolute', top: 14, left: 14, px: 1.5, py: 0.5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.92)', fontSize: '0.6875rem', fontWeight: 600 }}>
              Illustrative image
            </Box>
          </Box>
          <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 }, backgroundColor: 'rgba(248,232,201,0.92)' }}>
            <Typography className="cm-eyebrow" component="p">Food & ordering</Typography>
            <Typography variant="h2" component="h1" sx={{ fontSize: '1.9rem', mt: 0.75 }}>{title}</Typography>
            <Typography variant="body2" sx={{ color: colors.muted, mt: 0.75 }}>{summary}</Typography>
          </CardContent>
        </Card>
      ) : (
        <header>
          <Typography className="cm-eyebrow" component="p">{cityName ? t('cityScope', { city: cityName }) : t('generalScope')}</Typography>
          <Typography variant="h1" component="h1" sx={{ mt: 0.75 }}>{title}</Typography>
          <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>{summary}</Typography>
        </header>
      )}

      {articleId === 'art_001' ? (
        <>
          <Card>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography variant="h5" component="h2">{t('menuTitle')}</Typography>
              <Stack spacing={0.5} sx={{ mt: 1 }}>
                {['牛肉面 · 小碗 / 大碗', '凉皮 · 辣 / 不辣', '豆浆 · 热 / 冰'].map((item) => (
                  <Typography key={item} variant="body2">{item}</Typography>
                ))}
              </Stack>
            </CardContent>
          </Card>

          <Card sx={{ backgroundColor: 'rgba(233,230,247,0.9)' }}>
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography variant="h5" component="h2">{t('chooseTitle')}</Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1.25 }}>
                {[
                  { key: 'dish', options: ['牛肉面', '凉皮'] },
                  { key: 'spice', options: ['不要辣', '微辣'] },
                  { key: 'portion', options: ['大碗', '小碗'] },
                ].flatMap((group) =>
                  group.options.map((option) => (
                    <Button key={`${group.key}-${option}`} size="small" variant={order[group.key as keyof OrderState] === option ? 'contained' : 'outlined'} aria-pressed={order[group.key as keyof OrderState] === option} onClick={() => updateOrder({ [group.key]: option })}>
                      {option}
                    </Button>
                  )),
                )}
              </Stack>
              <Typography sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '1.5rem', mt: 2 }}>{combo}</Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                <Button size="small" variant="contained" startIcon={<ContentCopyRoundedIcon />} onClick={() => void copyCombo()}>{t('copyCombo')}</Button>
                <Button component={Link} href={lessonHref} size="small" variant="outlined">{t('learnThis')}</Button>
              </Stack>
              <Box sx={{ mt: 2, px: 1.5, py: 1, borderRadius: '18px', backgroundColor: 'rgba(251,240,225,0.82)' }}>
                <Typography variant="caption" sx={{ display: 'block', color: '#6B4A18', lineHeight: 1.6 }}>
                  {t('orderPlanned')}
                </Typography>
              </Box>
            </CardContent>
          </Card>
        </>
      ) : null}

      {articleId === 'art_004' ? (
        <Card>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography className="cm-eyebrow" component="p">{t('destinationTitle')}</Typography>
            {destination ? (
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 1 }}>
                <SchoolRoundedIcon sx={{ color: colors.celadon }} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h4" component="p">{destination}</Typography>
                  <Typography variant="caption" sx={{ color: colors.muted }}>{t('destinationFromProfile')}</Typography>
                </Box>
              </Stack>
            ) : <Alert severity="info" sx={{ mt: 1 }}>{t('destinationMissing')}</Alert>}
            <Typography variant="body2" sx={{ mt: 2, whiteSpace: 'pre-wrap' }}>{t('transportNote')}</Typography>
            <Button component={Link} href={lessonHref} size="small" variant="outlined" sx={{ mt: 2 }}>{t('learnThis')}</Button>
            <Box sx={{ mt: 2, px: 1.5, py: 1, borderRadius: '18px', backgroundColor: 'rgba(251,240,225,0.82)' }}>
              <Typography variant="caption" sx={{ display: 'block', color: '#6B4A18', lineHeight: 1.6 }}>
                {t('travelPlanned')}
              </Typography>
            </Box>
          </CardContent>
        </Card>
      ) : null}

      {firstPhrase ? (
        <Card>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography className="cm-eyebrow" component="p">{t('phraseTitle')}</Typography>
            <Typography sx={{ fontFamily: '"DM Serif Display", Georgia, serif', fontSize: '1.75rem', mt: 0.75 }}>{appLocale === 'zh' ? firstPhrase.zh : firstPhrase.en}</Typography>
            <Typography variant="body2" sx={{ color: colors.muted }}>{firstPhrase.pinyin}</Typography>
            <Button component={Link} href={lessonHref} size="small" sx={{ mt: 1 }}>{t('learnThis')}</Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
          <Typography variant="body2" component="div" sx={{ whiteSpace: 'pre-wrap', lineHeight: 1.75 }}>{body}</Typography>
          <Button component={Link} href={askHref} size="small" variant="outlined" sx={{ mt: 2 }}>{t('askAboutThis')}</Button>
        </CardContent>
      </Card>

      {article.related_task_ids.length > 0 ? (
        <Card>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Typography variant="h5" component="h2">{t('relatedTasks')}</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
              {article.related_task_ids.map((taskId) => (
                <Button key={taskId} component={Link} href={localePath(appLocale, `/tasks/${taskId}`)} size="small" variant="outlined">
                  {taskTitles.get(taskId) ?? t('relatedTaskFallback')}
                </Button>
              ))}
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      <Typography variant="caption" sx={{ color: colors.muted }}>
        {t('sourceNote', { source: article.source_url ?? t('sourceUnknown') })}
        {article.updated_at ? ` · ${t('updatedAt')} ${article.updated_at.slice(0, 10)}` : ''}
      </Typography>

      <Snackbar open={copied} autoHideDuration={2000} onClose={() => setCopied(false)} message={tCommon('saved')} />
    </Stack>
  );
}

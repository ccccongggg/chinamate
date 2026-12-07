'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import GraphicEqRoundedIcon from '@mui/icons-material/GraphicEqRounded';
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { VisualHeader } from '@/ui/VisualHeader';
import { getChineseLesson } from './lessons';

const LEARNED_KEY = 'cm_learned_phrases';

/** 中文场景教学视觉稿：淡紫主卡 + 超大中文 + 波形 + 大按钮。 */
export function ChineseLessonScreen({ lessonId }: { lessonId: string }) {
  const t = useTranslations('lesson');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const appLocale: AppLocale = locale === 'zh' ? 'zh' : 'en';
  const searchParams = useSearchParams();

  const lesson = getChineseLesson(lessonId);
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [learned, setLearned] = useState<string[]>([]);

  const returnHref = useMemo(() => {
    const from = searchParams.get('from');
    if (from && from.startsWith(`/${appLocale}/`) && !from.startsWith(`/${appLocale}/learn`)) return from;
    return localePath(appLocale, '/explore');
  }, [appLocale, searchParams]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(LEARNED_KEY);
      if (raw) setLearned(JSON.parse(raw) as string[]);
    } catch {
      // 本地标记损坏时不影响学习。
    }
  }, []);

  const phrase = lesson?.phrases[index];
  const phraseKey = lesson && phrase ? `${lesson.id}:${phrase.zh}` : '';

  const markLearned = () => {
    if (!phraseKey || learned.includes(phraseKey)) return;
    const next = [...learned, phraseKey];
    setLearned(next);
    if (typeof window !== 'undefined') window.localStorage.setItem(LEARNED_KEY, JSON.stringify(next));
  };

  const copyPhrase = async () => {
    if (!phrase) return;
    try {
      await navigator.clipboard.writeText(`${phrase.zh}\n${phrase.pinyin}\n${phrase.en}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (!lesson || !phrase) {
    return (
      <Stack spacing={2} className="cm-page-chinese">
        <VisualHeader backHref={returnHref} trailing="Demo" />
        <Alert severity="warning">{t('notFound')}</Alert>
      </Stack>
    );
  }

  return (
    <Stack spacing={2} className="cm-page-chinese">
      <VisualHeader backHref={returnHref} trailing="Demo" />

      <header>
        <Typography className="cm-eyebrow" component="p">
          {appLocale === 'zh' ? lesson.title.zh : lesson.title.en} · {t('title')} {index + 1} / {lesson.phrases.length}
        </Typography>
        <Typography variant="h1" component="h1" sx={{ mt: 0.75 }}>
          {t('title')}
        </Typography>
        <Typography variant="body2" sx={{ color: colors.muted, mt: 1 }}>
          {appLocale === 'zh' ? phrase.scene.zh : `Use this when ${phrase.scene.en.toLowerCase()}.`}
        </Typography>
      </header>

      <Card sx={{ backgroundColor: 'rgba(231, 228, 247, 0.92)' }}>
        <CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
          <Stack spacing={1.5} alignItems="center" sx={{ textAlign: 'center' }}>
            <Typography sx={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1.25 }}>{phrase.zh}</Typography>
            <Typography sx={{ color: colors.muted }}>{phrase.pinyin}</Typography>
            <Typography variant="body2" sx={{ color: colors.ink }}>{phrase.en}</Typography>
            <Box sx={{ display: 'flex', gap: '5px', alignItems: 'center', height: 34, mt: 0.5 }} aria-hidden>
              {[10, 20, 30, 18, 36, 24, 42, 28, 16, 32, 22, 12].map((h, i) => (
                <Box key={i} sx={{ width: 4, height: h, borderRadius: 4, backgroundColor: 'rgba(22,72,62,0.34)' }} />
              ))}
            </Box>
            <Stack direction="row" spacing={1} sx={{ width: '100%', mt: 1 }}>
              <Button
                variant="outlined"
                disabled
                startIcon={<VolumeUpRoundedIcon />}
                sx={{
                  flex: 1,
                  borderColor: 'rgba(255,255,255,0.9)',
                  backgroundColor: 'rgba(255,255,255,0.62)',
                  '&.Mui-disabled': { color: colors.muted, borderColor: 'rgba(255,255,255,0.9)' },
                }}
              >
                {t('playNormal')}
              </Button>
              <Button
                variant="outlined"
                disabled
                startIcon={<GraphicEqRoundedIcon />}
                sx={{
                  flex: 1,
                  borderColor: 'rgba(255,255,255,0.9)',
                  backgroundColor: 'rgba(255,255,255,0.62)',
                  '&.Mui-disabled': { color: colors.muted, borderColor: 'rgba(255,255,255,0.9)' },
                }}
              >
                {t('practiceParts')}
              </Button>
            </Stack>
            <Typography variant="caption" sx={{ color: colors.muted, alignSelf: 'flex-start' }}>{t('audioNote')}</Typography>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
          <Stack direction="row" spacing={1.25} alignItems="center">
            <MenuBookRoundedIcon sx={{ color: colors.celadon }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" component="p">{t('breakdown')}</Typography>
              <Typography variant="caption" sx={{ color: colors.muted }}>{phrase.zh} · {phrase.pinyin} · {phrase.en}</Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      <Stack direction="row" spacing={1}>
        <Button variant="contained" onClick={() => setCardOpen(true)} sx={{ flex: 1 }}>{t('showCard')}</Button>
        <Button variant="outlined" startIcon={<ContentCopyRoundedIcon />} onClick={() => void copyPhrase()} sx={{ flex: 1 }}>{t('copy')}</Button>
      </Stack>
      <Button variant="text" onClick={markLearned} disabled={learned.includes(phraseKey)}>{learned.includes(phraseKey) ? t('learned') : t('markLearned')}</Button>

      <Box sx={{ p: 2, borderRadius: '20px', backgroundColor: 'rgba(248,232,201,0.72)' }}>
        <Chip size="small" label={t('planned')} sx={{ mb: 1 }} />
        <Typography variant="body2" sx={{ color: colors.muted }}>{t('speechNote')}</Typography>
      </Box>

      <Button
        variant="outlined"
        fullWidth
        disabled={index === lesson.phrases.length - 1}
        onClick={() => setIndex((value) => Math.min(lesson.phrases.length - 1, value + 1))}
      >
        {t('next')} →
      </Button>

      <Snackbar open={copied} autoHideDuration={2000} onClose={() => setCopied(false)} message={t('copied')} />

      <Dialog open={cardOpen} onClose={() => setCardOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>{t('showCard')}</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} alignItems="center" sx={{ textAlign: 'center', py: 3 }}>
            <Typography sx={{ fontSize: '2.5rem', fontWeight: 700 }}>{phrase.zh}</Typography>
            <Typography sx={{ color: colors.muted }}>{phrase.pinyin}</Typography>
            <Typography variant="body2" sx={{ color: colors.muted }}>{phrase.en}</Typography>
          </Stack>
        </DialogContent>
      </Dialog>
    </Stack>
  );
}

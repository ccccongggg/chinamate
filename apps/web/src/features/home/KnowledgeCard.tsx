'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { CLIENT_META, CLIENT_STATS } from '@/zhihu/browser';

/**
 * 首页的「知识来源」卡：让用户第一屏就知道这些建议不是模型编的。
 *
 * 展示的是**语料规模**（`index.json` 的 meta）：已索引 52 条 / 采集 70 条 / 9 个主题。
 * 数字直接来自数据文件，不写死——加了一批语料，页面上的数字要跟着变。
 */
export function KnowledgeCard() {
  const t = useTranslations('home');
  const locale = useLocale() as AppLocale;

  return (
    <Card variant="outlined" sx={{ backgroundColor: colors.zhihuSoft, borderColor: '#DCE6F5' }}>
      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
        <Stack spacing={0.75}>
          <Stack direction="row" spacing={0.75} alignItems="center">
            <Box
              aria-hidden
              sx={{
                px: 0.7,
                py: 0.1,
                borderRadius: '6px',
                backgroundColor: colors.zhihu,
                color: '#FFFFFF',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              知乎
            </Box>
            <Typography variant="h5" component="h2" sx={{ color: colors.ink }}>
              {t('knowledgeTitle')}
            </Typography>
          </Stack>

          <Typography variant="caption" sx={{ color: '#40536B', lineHeight: 1.7 }}>
            {t('knowledgeBody', { docs: CLIENT_META.docs, authors: CLIENT_STATS.authors })}
          </Typography>

          <Typography variant="caption" sx={{ color: '#40536B', lineHeight: 1.7 }}>
            {t('knowledgeMeta', {
              docs: CLIENT_META.docs,
              fullDocs: CLIENT_META.full_docs,
              topics: CLIENT_META.topics,
            })}
          </Typography>

          <Typography variant="caption" sx={{ color: colors.muted, lineHeight: 1.6 }}>
            {t('knowledgeSourceLine')}
          </Typography>

          <Button
            component={Link}
            href={localePath(locale, '/evidence')}
            size="small"
            variant="text"
            sx={{ alignSelf: 'flex-start', px: 0.5, color: colors.zhihu }}
          >
            {t('knowledgeCta')}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

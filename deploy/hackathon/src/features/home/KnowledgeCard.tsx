'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { localePath } from '@/i18n/routing';
import type { AppLocale } from '@/i18n/routing';
import { colors } from '@/ui/theme';
import { CLIENT_STATS } from '@/zhihu/browser';

/** 首页的「知识来源」入口：让用户第一屏就知道这些建议不是模型编的。 */
export function KnowledgeCard() {
  const locale = useLocale() as AppLocale;
  const zh = locale === 'zh';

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
              {zh ? '这些建议从哪来' : 'Where these suggestions come from'}
            </Typography>
          </Stack>
          <Typography variant="caption" sx={{ color: '#40536B', lineHeight: 1.7 }}>
            {zh
              ? `${CLIENT_STATS.docs} 条知乎真实内容、${CLIENT_STATS.authors} 位作者，按任务逐条策展。每条都标了作者和赞同数，点开就是原文。`
              : `${CLIENT_STATS.docs} real Zhihu posts by ${CLIENT_STATS.authors} authors, curated per task. Each one shows its author and upvotes, and opens the original.`}
          </Typography>
          <Button
            component={Link}
            href={localePath(locale, '/evidence')}
            size="small"
            variant="text"
            sx={{ alignSelf: 'flex-start', px: 0.5, color: colors.zhihu }}
          >
            {zh ? '打开知乎知识库 →' : 'Open the Zhihu KB →'}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

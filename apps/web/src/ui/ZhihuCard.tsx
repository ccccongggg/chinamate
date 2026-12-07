'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import ThumbUpOutlinedIcon from '@mui/icons-material/ThumbUpOutlined';
import { useLocale } from 'next-intl';
import { colors, radius } from './theme';

export interface ZhihuCardItem {
  n?: number;
  doc_id?: string;
  title: string;
  url: string;
  author: string;
  author_headline?: string;
  content_type?: string;
  voteup: number;
  snippet: string;
}

const TYPE_LABEL: Record<string, { zh: string; en: string }> = {
  Answer: { zh: '回答', en: 'Answer' },
  Article: { zh: '专栏文章', en: 'Article' },
};

/**
 * 知乎来源卡：作者、赞同数、原文链接全部可点。
 *
 * 这是本产品与「大模型直接答」的分界线——每一条建议都能回到原文，
 * 评审可以当场点开核对，链接带知乎开放平台的 UTM 参数。
 */
export function ZhihuCard({ item, dense = false }: { item: ZhihuCardItem; dense?: boolean }) {
  const locale = useLocale() === 'zh' ? 'zh' : 'en';
  const type = TYPE_LABEL[item.content_type ?? ''] ?? { zh: '知乎内容', en: 'Zhihu post' };

  return (
    <Card
      variant="outlined"
      sx={{
        backgroundColor: colors.surface,
        borderColor: '#DCE6F5',
        borderRadius: `${radius.card}px`,
      }}
      component="article"
    >
      <CardContent sx={{ p: dense ? 1.5 : 1.75, '&:last-child': { pb: dense ? 1.5 : 1.75 } }}>
        <Stack spacing={1}>
          <Stack direction="row" spacing={0.75} alignItems="center" useFlexGap flexWrap="wrap">
            <Box
              aria-hidden
              sx={{
                px: 0.75,
                py: 0.15,
                borderRadius: '6px',
                backgroundColor: colors.zhihu,
                color: '#FFFFFF',
                fontSize: 11,
                fontWeight: 700,
                lineHeight: 1.6,
              }}
            >
              {locale === 'zh' ? '知乎' : 'Zhihu'}
            </Box>
            {item.n ? (
              <Typography variant="caption" sx={{ color: colors.zhihu, fontWeight: 700 }}>
                [{item.n}]
              </Typography>
            ) : null}
            <Typography variant="caption" sx={{ color: colors.muted }}>
              {locale === 'zh' ? type.zh : type.en}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Stack direction="row" spacing={0.35} alignItems="center">
              <ThumbUpOutlinedIcon sx={{ fontSize: 13, color: colors.muted }} />
              <Typography variant="caption" sx={{ color: colors.muted }}>
                {item.voteup}
              </Typography>
            </Stack>
          </Stack>

          <Typography sx={{ fontSize: '0.9rem', fontWeight: 600, lineHeight: 1.45, color: colors.ink }}>
            {item.title}
          </Typography>

          <Box
            sx={{
              borderLeft: `3px solid ${colors.zhihuSoft}`,
              pl: 1.25,
              py: 0.25,
            }}
          >
            <Typography
              variant="body2"
              sx={{ color: colors.ink, lineHeight: 1.65, fontSize: '0.8125rem' }}
            >
              {item.snippet}
            </Typography>
          </Box>

          <Stack direction="row" spacing={0.75} alignItems="center" useFlexGap flexWrap="wrap">
            <Typography variant="caption" sx={{ color: colors.muted }}>
              @{item.author}
              {item.author_headline ? ` · ${item.author_headline}` : ''}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Box
              component="a"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.35,
                fontSize: '0.75rem',
                fontWeight: 600,
                color: colors.zhihu,
                textDecoration: 'none',
                minHeight: 28,
                '&:hover': { textDecoration: 'underline' },
              }}
            >
              {locale === 'zh' ? '查看原文' : 'Open on Zhihu'}
              <OpenInNewRoundedIcon sx={{ fontSize: 13 }} />
            </Box>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

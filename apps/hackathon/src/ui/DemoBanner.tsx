'use client';

/**
 * 参赛版横幅：说明「哪些是真的、哪些是演示数据」。
 *
 * 刻意写死在这里（不进 i18n），因为它是比赛期的一次性标注，赛后随版本一起下线。
 * 保留「可展开看用户路径」的能力，方便评审 30 秒内摸清全站结构。
 */

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { useLocale } from 'next-intl';
import { colors } from './theme';
import { CLIENT_STATS } from '@/zhihu/browser';

const PATHS_EN = [
  '① Home — countdown, progress, one next step',
  '② Tasks — 11 tasks → open any detail',
  '③ Detail — steps + "what Zhihu users say" + official sources',
  '④ Ask — real retrieval over the Zhihu corpus, citations clickable',
  '⑤ Zhihu KB — browse all posts, filter by topic, open originals',
];
const PATHS_ZH = [
  '① 首页 — 倒计时、准备进度、唯一下一步',
  '② 任务 — 11 项事务 → 点开任意一项',
  '③ 详情 — 执行清单 +「知乎上大家怎么说」+ 官方来源',
  '④ 问一问 — 真检索知乎语料，引用可点开原文',
  '⑤ 知乎知识 — 浏览全部内容，按主题筛选，直达原文',
];

export function DemoBanner() {
  const locale = useLocale();
  const zh = locale === 'zh';
  const [open, setOpen] = useState(false);
  const paths = zh ? PATHS_ZH : PATHS_EN;

  return (
    <Card variant="outlined" sx={{ backgroundColor: colors.zhihuSoft, borderColor: '#DCE6F5', mb: 2 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 700, color: colors.zhihu }}>
              {zh ? '知乎黑客松 S3 · 参赛演示版' : 'Zhihu Hackathon S3 · demo build'}
            </Typography>
            <Typography variant="caption" sx={{ color: '#40536B', display: 'block' }}>
              {zh
                ? `知识来自知乎：${CLIENT_STATS.docs} 条真实内容、${CLIENT_STATS.authors} 位作者，条条可点开原文。`
                : `Knowledge from Zhihu: ${CLIENT_STATS.docs} real posts by ${CLIENT_STATS.authors} authors — every one clickable.`}
            </Typography>
          </Box>
          <Button
            size="small"
            variant="text"
            onClick={() => setOpen((value) => !value)}
            endIcon={<ExpandMoreRoundedIcon sx={{ transform: open ? 'rotate(180deg)' : 'none' }} />}
            sx={{ flex: '0 0 auto', color: colors.zhihu, minHeight: 36 }}
            aria-expanded={open}
          >
            {zh ? '怎么逛' : 'How to look'}
          </Button>
        </Stack>

        {open ? (
          <Box sx={{ mt: 1.25, pt: 1.25, borderTop: '1px solid #DCE6F5' }}>
            <Stack spacing={0.5}>
              {paths.map((line) => (
                <Typography key={line} variant="caption" sx={{ color: '#40536B', lineHeight: 1.7 }}>
                  {line}
                </Typography>
              ))}
            </Stack>
            <Typography variant="caption" sx={{ color: '#5A6B80', display: 'block', mt: 1 }}>
              {zh
                ? '边界说明：任务流（建档/计划/状态）为本地演示数据；知乎引用为 2026-12-04 真实采集快照，非官方规定。'
                : 'Scope: task flow uses local demo data; Zhihu citations are a real snapshot captured 2026-12-04, not official rules.'}
            </Typography>
          </Box>
        ) : null}
      </CardContent>
    </Card>
  );
}

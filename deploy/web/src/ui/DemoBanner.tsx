'use client';

/**
 * ⚠️ DEMO-ONLY / 临时演示横幅 —— 后端接通后删除本文件 + `[locale]/layout.tsx` 中的引用
 *
 * 作用：让队友一眼知道「当前看到的是写死的演示数据」，并能展开查看完整用户路径。
 * 文案刻意写死在这里（不进 i18n 文件），保证删除时不留残渣。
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

const PATHS_EN = [
  '① Home — countdown, progress, one next step',
  '② Tasks — filter 11 tasks → open detail',
  '③ Detail — steps, materials, official sources, status actions',
  '④ Floating orb (bottom-right) → Xiao Ban: 3 modes, citations & guardrails',
  '⑤ Notifications — categories, unread, failed-channel fallback',
  '⑥ Explore — culture content tied to real tasks',
  '⑦ Settings — profile, language, reminders, privacy',
  '⑧ Onboarding — 3-step progressive profile',
];
const PATHS_ZH = [
  '① 首页 — 倒计时、进度、唯一下一步',
  '② 我的任务 — 筛选 11 项任务 → 打开详情',
  '③ 任务详情 — 步骤、材料、官方来源、状态操作',
  '④ 点亮右下角浮窗小球「小伴」— 三种模式、引用与安全护栏',
  '⑤ 通知 — 分类、未读、投递失败降级',
  '⑥ 探索中国 — 与真实任务绑定的文化内容',
  '⑦ 设置 — 档案、语言、提醒、隐私',
  '⑧ 引导 — 三步渐进式建档',
];

export function DemoBanner() {
  const locale = useLocale();
  const zh = locale === 'zh';
  const [open, setOpen] = useState(false);
  const paths = zh ? PATHS_ZH : PATHS_EN;

  return (
    <Card
      variant="outlined"
      sx={{ backgroundColor: colors.amberSoft, borderColor: '#EBD3AE', mb: 2 }}
    >
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 700, color: '#6B4A18' }}>
              {zh ? '🧪 演示模式 · 当前为写死的演示数据' : '🧪 Demo mode · showing fixture data'}
            </Typography>
            <Typography variant="caption" sx={{ color: '#6B4A18' }}>
              {zh
                ? '可点击体验完整用户路径；数据为假，不接入后端。'
                : 'Everything is clickable for a full walkthrough; data is fake and offline.'}
            </Typography>
          </Box>
          <Button
            size="small"
            variant="text"
            onClick={() => setOpen((value) => !value)}
            endIcon={<ExpandMoreRoundedIcon sx={{ transform: open ? 'rotate(180deg)' : 'none' }} />}
            sx={{ flex: '0 0 auto', color: '#6B4A18', minHeight: 36 }}
            aria-expanded={open}
          >
            {zh ? '用户路径' : 'User path'}
          </Button>
        </Stack>

        {open ? (
          <Box sx={{ mt: 1.25, pt: 1.25, borderTop: '1px solid #EBD3AE' }}>
            <Stack spacing={0.5}>
              {paths.map((line) => (
                <Typography key={line} variant="caption" sx={{ color: '#6B4A18', lineHeight: 1.7 }}>
                  {line}
                </Typography>
              ))}
            </Stack>
            <Typography variant="caption" sx={{ color: '#8A6328', display: 'block', mt: 1 }}>
              {zh
                ? '开发者：NEXT_PUBLIC_DEMO_MODE=0 关闭演示，接入真实 API。'
                : 'Dev: set NEXT_PUBLIC_DEMO_MODE=0 to use the real API.'}
            </Typography>
          </Box>
        ) : null}
      </CardContent>
    </Card>
  );
}

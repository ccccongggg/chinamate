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
import { radius } from './theme';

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
      sx={{
        backgroundColor: 'rgba(251, 240, 225, 0.9)',
        borderColor: '#EBD3AE',
        mb: 1.75,
        // ⚠️ sx 里的数字 borderRadius 会被 MUI 乘以 theme.shape.borderRadius(28)：
        // 写 999 实际算出 27972px，卡片一展开就被裁成椭圆、标题行被 overflow:hidden 切掉。
        // 所以这里必须给字符串：收起时是胶囊，展开后回到常规卡片圆角。
        borderRadius: open ? `${radius.card}px` : '999px',
      }}
    >
      <CardContent sx={{ px: 1.75, py: 0.5, '&:last-child': { pb: 0.5 } }}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Box sx={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <Box
              aria-hidden
              sx={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: '#C9812F', flexShrink: 0 }}
            />
            <Typography
              variant="caption"
              sx={{ fontWeight: 600, color: '#6B4A18', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {zh ? '演示模式 · 数据为样例' : 'Demo mode · sample data'}
            </Typography>
          </Box>
          <Button
            size="small"
            variant="text"
            onClick={() => setOpen((value) => !value)}
            endIcon={<ExpandMoreRoundedIcon sx={{ transform: open ? 'rotate(180deg)' : 'none' }} />}
            sx={{ flex: '0 0 auto', color: '#6B4A18', minHeight: 32, py: 0.25, fontSize: '0.75rem' }}
            aria-expanded={open}
          >
            {zh ? '用户路径' : 'User path'}
          </Button>
        </Stack>

        {open ? (
          <Box sx={{ mt: 1, pt: 1, mb: 0.75, px: 0.25, borderTop: '1px solid #EBD3AE' }}>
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

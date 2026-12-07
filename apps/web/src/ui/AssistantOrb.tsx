'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Popover from '@mui/material/Popover';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import { colors } from './theme';

/**
 * 刘看山入口（页面冻结稿 v0.4 §1.1 / §4.7 的视觉升级版）。
 *
 * 交互按用户裁决改成两步，避免「一点就直接跳走」：
 *   1. 刘看山趴在底栏上沿，缓慢起伏呼吸；
 *   2. 第一次点它 → 弹出「问问华伴」小卡（含 3 个常见问题）；
 *   3. 点问题或「打开对话」→ 进入独立对话页 `/help`，并带上来源路径。
 *
 * 弹卡用 Portal 渲染（Popover），避免被页面卡片的层叠上下文压住。
 * 助手页与建档阶段不出现；真实语音/检索/翻译为未来实现功能。
 */
export function AssistantOrb() {
  const t = useTranslations('app.assistant');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const helpPath = `/${appLocale}/help`;
  const onboardingPath = `/${appLocale}/onboarding`;
  // 刘看山是「趴在底栏上」的入口：没有底栏的页面（对话页、建档、中文课等）不出现，
  // 否则它会悬空飘在页面右下角，看着像没加载完的挂件。
  const hasBottomNav = ['/home', '/tasks', '/explore', '/me'].some((item) => {
    const localized = `/${appLocale}${item}`;
    return pathname === localized || pathname.startsWith(`${localized}/`);
  });
  const hidden =
    !hasBottomNav ||
    pathname === helpPath ||
    pathname.startsWith(`${helpPath}/`) ||
    pathname === onboardingPath ||
    pathname.startsWith(`${onboardingPath}/`);

  if (hidden) return null;

  const goAssistant = (question?: string) => {
    setAnchorEl(null);
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    params.set('from', `${window.location.pathname}${window.location.search}`);
    if (question) params.set('q', question);

    const taskMatch = window.location.pathname.match(/\/(zh|en)\/tasks\/([^/]+)\/?$/);
    if (taskMatch?.[2]) {
      params.set('task', decodeURIComponent(taskMatch[2]));
      params.set('mode', 'task_assist');
    }
    router.push(`/${appLocale}/help?${params.toString()}`);
  };

  const quickQuestions = [t('quickVisa'), t('quickSim'), t('quickPayment')];
  const open = Boolean(anchorEl);

  return (
    <>
      <Box
        sx={{
          position: { xs: 'fixed', md: 'absolute' },
          zIndex: 1090,
          right: { xs: 4, md: 6 },
          // 底栏高度 72 + 底边距 12 = 84，再留 10 的呼吸位 → 94。
          // 早先是 62：浮球下半截会钻到导航胶囊底下，看着像被裁掉了一块（实测重叠 22px）。
          bottom: { xs: 'calc(94px + env(safe-area-inset-bottom))', md: 94 },
          pointerEvents: 'none',
        }}
      >
        <Box
          ref={btnRef}
          component="button"
          type="button"
          onClick={(event) => setAnchorEl(event.currentTarget)}
          aria-label={t('open')}
          aria-haspopup="dialog"
          aria-expanded={open}
          sx={{
            pointerEvents: 'auto',
            position: 'relative',
            width: 62,
            height: 58,
            p: 0,
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'end center',
            animation: 'cmPerch 3.4s ease-in-out infinite',
            '@keyframes cmPerch': {
              '0%, 100%': { transform: 'translateY(0)' },
              '50%': { transform: 'translateY(-3px)' },
            },
            '&:hover': { animationPlayState: 'paused' },
            '&:hover .cm-mascot': { transform: 'translateY(-2px) rotate(-2deg)' },
            '&:focus-visible': { outline: `2px solid ${colors.celadon}`, outlineOffset: 4, borderRadius: 16 },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              bottom: 2,
              width: 42,
              height: 9,
              borderRadius: '50%',
              backgroundColor: 'rgba(22, 72, 62, 0.14)',
              filter: 'blur(1px)',
            }}
          />
          <Image
            className="cm-mascot"
            src="/assets/kanshan/kanshan-mascot.png"
            alt={t('name')}
            width={62}
            height={58}
            priority
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              objectPosition: 'bottom center',
              display: 'block',
              transition: 'transform 180ms ease',
              filter: 'drop-shadow(0 6px 10px rgba(22, 72, 62, 0.18))',
            }}
          />
        </Box>
      </Box>

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        disableRestoreFocus
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              width: 258,
              maxWidth: 'calc(100vw - 24px)',
              p: 1.75,
              mb: 1,
              // 注意：sx 里 borderRadius 传数字会被乘以 theme.shape.borderRadius(28)，
              // 4.5 会变成 126px 把纸片压成椭圆，这里必须写 px 字符串。
              borderRadius: '20px',
              border: '1px solid rgba(22, 72, 62, 0.08)',
              backgroundColor: '#ffffff',
              boxShadow: '0 22px 48px rgba(22, 72, 62, 0.22)',
              backgroundImage: 'none',
            },
          },
        }}
      >
        <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: colors.ink }}>
          {t('popTitle')}
        </Typography>
        <Typography sx={{ fontSize: '0.6875rem', color: colors.muted, mt: 0.25, mb: 1.25 }}>
          {t('popSubtitle')}
        </Typography>

        <Stack spacing={0.75} sx={{ mb: 1.25 }}>
          {quickQuestions.map((question) => (
            <Box
              key={question}
              component="button"
              type="button"
              onClick={() => goAssistant(question)}
              sx={{
                textAlign: 'left',
                border: '1px solid rgba(22,72,62,0.10)',
                backgroundColor: 'rgba(230,237,232,0.62)',
                borderRadius: '12px',
                px: 1.25,
                py: 0.85,
                fontSize: '0.75rem',
                lineHeight: 1.45,
                color: colors.ink,
                cursor: 'pointer',
                '&:hover': { backgroundColor: 'rgba(230,237,232,0.98)' },
              }}
            >
              {question}
            </Box>
          ))}
        </Stack>

        <Button
          size="small"
          variant="contained"
          fullWidth
          endIcon={<ArrowForwardRoundedIcon sx={{ fontSize: 16 }} />}
          onClick={() => goAssistant()}
        >
          {t('openChat')}
        </Button>
      </Popover>
    </>
  );
}

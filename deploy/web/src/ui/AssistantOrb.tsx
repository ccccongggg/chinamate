'use client';

/**
 * 助手浮窗（AI 智能体入口）。
 *
 * 产品决策：助手不是一个导航标签页，而是一个**常驻的智能体角色**。
 * - 右下角一颗呼吸感小球，不占据任何页面空间；
 * - 点开才进入对话（右侧抽屉 / 手机全屏），关掉回到原页面，不打断浏览；
 * - 助手有独立人格名（`app.assistant.name`），页面上不叫"智能帮助"。
 *
 * 为什么用抽屉而不是跳 `/help` 页面：
 * 用户在任务列表看到一半想问一句，跳页会丢上下文（滚动位置、筛选条件）。
 * 抽屉保留现场，这是"智能体"和"一个页面"的本质区别。
 *
 * `/help` 页面仍然保留：任务详情里的「问这个任务」需要 `?task=` 深链，
 * 那种场景更适合整页。浮窗在这条路由上自动隐藏，避免"人在助手里还弹入口"。
 */

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import { HelpScreen } from '@/features/help/HelpScreen';
import { colors } from './theme';

/** 提示气泡只出现一次（同一个标签页会话内），避免每次进页面都弹。 */
const HINT_KEY = 'cm_assistant_hint_seen';

export function AssistantOrb() {
  const t = useTranslations('app.assistant');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const pathname = usePathname() ?? '';

  const [open, setOpen] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);

  // 首次进入展示一次引导气泡，8 秒后自动收起
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.sessionStorage.getItem(HINT_KEY) === '1') return;
    setHintVisible(true);
    const timer = window.setTimeout(() => setHintVisible(false), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  const openAssistant = () => {
    setHintVisible(false);
    if (typeof window !== 'undefined') window.sessionStorage.setItem(HINT_KEY, '1');
    setOpen(true);
  };

  // 已经在助手页（整页形态）时不再显示入口
  const helpPath = `/${appLocale}/help`;
  if (pathname === helpPath || pathname.startsWith(`${helpPath}/`)) {
    return null;
  }

  return (
    <>
      {/* ---------- 浮窗小球 ---------- */}
      <Box
        sx={{
          position: 'fixed',
          zIndex: 1090,
          // 贴住内容列的右下角；窄屏退回普通 16px 边距。
          // 宽屏内容列是 560（见 `.cm-app-shell`）→ 50% - 280 + 16 内缩 = 264。
          // 底栏在宽屏变成 16px 处的浮动胶囊（高 56），所以浮窗要整体上抬到 88。
          right: { xs: 'max(16px, calc(50% - 224px))', md: 'max(24px, calc(50% - 264px))' },
          bottom: { xs: 'calc(80px + env(safe-area-inset-bottom))', md: 88 },
          display: 'flex',
          /**
           * 窄屏（360px）：气泡**叠在浮球正上方**，不与浮球并排。
           *
           * 为什么：360px 下内容列是满宽的（左右各 16px），并排的气泡会横在
           * 「下一步」卡片的正文行上——线上实测它盖住了卡片里的到期日尾巴，
           * 阴影还正好压在「来源待核验」徽章上。叠到浮球上方后，气泡落在卡片
           * 右上角的空白处（标题行的文字只到卡片左侧一半），不再压住任何内容。
           *
           * 宽屏（≥900px）保持原来的并排形态：那里内容列只有 560 宽，
           * 右侧留着一整条空白走廊，气泡躺在走廊里最自然。
           */
          flexDirection: { xs: 'column', md: 'row' },
          alignItems: 'flex-end',
          gap: 1,
          pointerEvents: 'none',
        }}
      >
        {hintVisible ? (
          <Box
            sx={{
              // 气泡只是提示，不接收点击：否则它会挡住它正好覆盖的那个按钮
              pointerEvents: 'none',
              mb: { xs: 0, md: 1.25 },
              px: { xs: 1.25, md: 1.5 },
              py: { xs: 0.5, md: 0.75 },
              maxWidth: { xs: 132, md: 168 },
              borderRadius: { xs: '14px 14px 14px 4px', md: '14px 14px 4px 14px' },
              backgroundColor: colors.surface,
              border: `1px solid ${colors.border}`,
              // 阴影只做「浮起一层」的提示，不能糊到下方的卡片文字上。
              boxShadow: { xs: '0 4px 12px rgba(27, 26, 23, 0.10)', md: '0 8px 20px rgba(27, 26, 23, 0.12)' },
              animation: 'cmHintIn 240ms ease-out',
              '@keyframes cmHintIn': {
                from: { opacity: 0, transform: 'translateY(6px)' },
                to: { opacity: 1, transform: 'translateY(0)' },
              },
              /**
               * 极窄屏（<360px）专属收窄。
               *
               * 为什么单独断点：360px 是「刚好够放得下」的宽度，再窄一点
               * （320px）首页「准备进度」卡的百分比数字会退到卡片最右边，
               * 而浮球也在最右边——气泡正好垫在「20%」正下方，字形只差
               * 1.33px 就贴上（QA 实测）。这里用两招把它彻底让开：
               * 1) `mr: 72px`：气泡整体退到「20%」那一列的**左边**，
               *    横向彻底不与百分比数字共线（不再依赖任何具体文案宽度）；
               * 2) 更小的字号与内边距：气泡高度 26.19px → 20.3px，
               *    底部贴着浮球不变，顶部因此下移，离「20%」更远。
               *
               * 为什么不用 `xs` 断点统一改：360 / 390 / 1440 当前是零重叠，
               * 动了反而会把已经修好的宽度弄坏。
               */
              '@media (max-width: 359px)': {
                // 注意：MUI 的 spacing 数值会乘以主题间距（8px），
                // `mr: 72` 会变成 576px，必须写成字符串 '72px'。
                mr: '72px',
                px: 1,
                py: 0.25,
                maxWidth: 120,
              },
            }}
          >
            <Typography
              sx={{
                fontSize: '0.75rem',
                color: colors.ink,
                lineHeight: 1.35,
                '@media (max-width: 359px)': { fontSize: '0.6875rem', lineHeight: 1.3 },
              }}
            >
              {t('hint')}
            </Typography>
          </Box>
        ) : null}

        <Box
          component="button"
          type="button"
          onClick={openAssistant}
          aria-label={t('open')}
          sx={{
            pointerEvents: 'auto',
            position: 'relative',
            width: 58,
            height: 58,
            border: 'none',
            borderRadius: '50%',
            cursor: 'pointer',
            color: '#FFFFFF',
            display: 'grid',
            placeItems: 'center',
            background: `radial-gradient(circle at 30% 25%, #1C7A67 0%, ${colors.celadon} 55%, #0B4438 100%)`,
            boxShadow: '0 10px 24px rgba(15, 91, 78, 0.32), inset 0 1px 0 rgba(255,255,255,0.25)',
            transition: 'transform 140ms ease',
            // 呼吸感只做**光晕**，不做缩放：
            // 按钮本体一旦动起来，点击目标就在漂（自动化测试会判 "element is not stable"，
            // 真人也更难一次点中）。动 box-shadow 不影响布局与命中区域。
            animation: 'cmOrbGlow 3.6s ease-in-out infinite',
            '@keyframes cmOrbGlow': {
              '0%, 100%': {
                boxShadow: '0 10px 24px rgba(15, 91, 78, 0.28), 0 0 0 0 rgba(15, 91, 78, 0.22), inset 0 1px 0 rgba(255,255,255,0.25)',
              },
              '50%': {
                boxShadow: '0 14px 30px rgba(15, 91, 78, 0.40), 0 0 0 10px rgba(15, 91, 78, 0), inset 0 1px 0 rgba(255,255,255,0.3)',
              },
            },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            '&:active': { transform: 'scale(0.94)' },
            '&:focus-visible': { outline: `2px solid ${colors.celadon}`, outlineOffset: 3 },
          }}
        >
          <AutoAwesomeRoundedIcon sx={{ fontSize: 26 }} />
          {/* 右下角小绿点：表示"在线" */}
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              right: 2,
              bottom: 2,
              width: 10,
              height: 10,
              borderRadius: '50%',
              backgroundColor: '#3FBF8F',
              border: '2px solid #FFFFFF',
            }}
          />
        </Box>
      </Box>

      {/* ---------- 对话抽屉 ---------- */}
      <Drawer
        anchor="right"
        open={open}
        onClose={() => setOpen(false)}
        PaperProps={{
          sx: {
            width: { xs: '100%', sm: 440 },
            maxWidth: '100%',
            backgroundColor: colors.paper,
            display: 'flex',
            flexDirection: 'column',
          },
        }}
      >
        <Stack
          direction="row"
          spacing={1.25}
          alignItems="center"
          sx={{
            px: 2,
            py: 1.5,
            borderBottom: `1px solid ${colors.border}`,
            backgroundColor: colors.surface,
          }}
        >
          <Box
            aria-hidden
            sx={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              color: '#FFFFFF',
              background: `radial-gradient(circle at 30% 25%, #1C7A67 0%, ${colors.celadon} 60%, #0B4438 100%)`,
              flexShrink: 0,
            }}
          >
            <AutoAwesomeRoundedIcon sx={{ fontSize: 18 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: '1rem', fontWeight: 700, lineHeight: 1.2, color: colors.ink }}>
              {t('name')}
            </Typography>
            <Typography sx={{ fontSize: '0.75rem', color: colors.muted, lineHeight: 1.3 }}>
              {t('tagline')}
            </Typography>
          </Box>
          <IconButton onClick={() => setOpen(false)} aria-label={t('close')} size="small">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Stack>

        <Box sx={{ flex: 1, overflowY: 'auto', px: 2, py: 2 }}>
          <HelpScreen embedded />
        </Box>
      </Drawer>
    </>
  );
}

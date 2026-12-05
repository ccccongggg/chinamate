'use client';

import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import HomeRoundedIcon from '@mui/icons-material/HomeRounded';
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { SvgIconComponent } from '@mui/icons-material';
import { localePath } from '@/i18n/routing';
import { colors } from './theme';

interface NavItem {
  href: '/home' | '/tasks' | '/explore' | '/evidence' | '/settings';
  key: 'home' | 'tasks' | 'explore' | 'evidence' | 'settings';
  Icon: SvgIconComponent;
}

/**
 * 导航项刻意**不含助手**：助手是常驻浮窗（`AssistantOrb`），不是一个页面。
 * 放进底栏会让它退化成"第六个标签"，点开是跳页，会丢掉当前浏览位置。
 * `/help` 路由仍存在，只服务于任务详情里的 `?task=` / `?q=` 深链。
 *
 * 第 4 项「知乎知识」（`/evidence`）是数据来源页：产品里每一句「大家都这么做」
 * 都能在这里逐条点回原文。它是**来源**，不是第二个助手 —— 所以进底栏，
 * 而助手留浮窗。
 */
const NAV_ITEMS: NavItem[] = [
  { href: '/home', key: 'home', Icon: HomeRoundedIcon },
  { href: '/tasks', key: 'tasks', Icon: ChecklistRoundedIcon },
  { href: '/explore', key: 'explore', Icon: PublicRoundedIcon },
  { href: '/evidence', key: 'evidence', Icon: MenuBookRoundedIcon },
  { href: '/settings', key: 'settings', Icon: SettingsRoundedIcon },
];

/**
 * 底部 5 项导航，带图标 + 文字，并适配 iOS 安全区。
 *
 * 5 列在 360px 窄屏上每列只有 72px：标签必须单行且不能被挤压（`whiteSpace: nowrap`），
 * 英文文案也相应取短形态（Explore / Zhihu KB），否则 360px 下会折成两行把图标顶出底栏。
 */
export function BottomNav() {
  const t = useTranslations('app.nav');
  const locale = useLocale();
  const appLocale = locale === 'zh' ? 'zh' : 'en';
  const pathname = usePathname() ?? '';

  return (
    <Paper
      elevation={0}
      component="nav"
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 1100,
        borderTop: `1px solid ${colors.border}`,
        borderRadius: 0,
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        backdropFilter: 'blur(10px)',
        pb: 'env(safe-area-inset-bottom)',
        // 宽屏：底栏从「贴边横条」变成浮动胶囊，宽度与内容卡对齐（560）。
        // 否则 1440px 屏幕上五个图标会被拉到屏幕两端，手指/鼠标都要跑很远。
        //
        // 注意：MUI v5 的 sx 只支持把断点写成**值**（`width: { xs, md }`），
        // 把断点当**顶层键**（`md: { ... }`）会被当成 CSS 选择器原样输出成 `md { }`，
        // 结果是宽屏样式一条都不生效。所以这里必须写字面量的 media query。
        '@media (min-width: 900px)': {
          left: '50%',
          right: 'auto',
          transform: 'translateX(-50%)',
          bottom: 16,
          width: 'min(560px, calc(100% - 32px))',
          border: `1px solid ${colors.border}`,
          borderRadius: '16px',
          boxShadow: '0 12px 28px rgba(27, 26, 23, 0.10)',
          pb: 0,
        },
      }}
    >
      <Box
        sx={{
          maxWidth: { xs: 480, md: 'none' },
          mx: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
        }}
      >
        {NAV_ITEMS.map(({ href, key, Icon }) => {
          const localized = localePath(appLocale, href);
          const active = pathname === localized || pathname.startsWith(`${localized}/`);
          return (
            <Box
              key={href}
              component={Link}
              href={localized}
              aria-current={active ? 'page' : undefined}
              sx={{
                minHeight: 56,
                // 5 列比 4 列窄 20%，左右内边距必须收掉，否则「探索中国」会被压出省略号。
                px: 0.25,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.25,
                textDecoration: 'none',
                color: active ? colors.celadon : colors.muted,
                position: 'relative',
                '&:focus-visible': {
                  outline: `2px solid ${colors.celadon}`,
                  outlineOffset: -2,
                },
              }}
            >
              {active ? (
                <Box
                  aria-hidden
                  sx={{
                    position: 'absolute',
                    top: 0,
                    width: 28,
                    height: 3,
                    borderRadius: '0 0 3px 3px',
                    backgroundColor: colors.celadon,
                  }}
                />
              ) : null}
              <Icon fontSize="small" />
              <Typography
                component="span"
                sx={{
                  fontSize: '0.6875rem',
                  fontWeight: active ? 600 : 500,
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {t(key)}
              </Typography>
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
}

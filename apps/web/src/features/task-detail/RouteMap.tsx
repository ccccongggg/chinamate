'use client';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useLocale, useTranslations } from 'next-intl';
import { colors } from '@/ui/theme';
import type { TaskRoute } from './route-data';

const W = 320;
const H = 132;

/**
 * 路线示意卡：当地图用，不当导航用。
 *
 * 只做一件事——让人一眼看出「先在哪、再去哪、最后到哪」。
 * 因此没有接地图 SDK：真地图要经纬度、要瓦片、要联网，而这一步需要的是顺序。
 * 三个编号点 + 虚线路径，配上「示意」标注，信息就完整了。
 */
export function RouteMap({ route }: { route: TaskRoute }) {
  const locale = useLocale();
  const t = useTranslations('taskDetail');
  const zh = locale === 'zh';
  const label = zh ? route.zh : route.en;

  const points = route.stops.map((stop) => ({
    ...stop,
    label: zh ? stop.zh : stop.en,
    cx: (stop.x / 100) * W,
    cy: (stop.y / 100) * H,
  }));

  const [first, ...rest] = points;
  const path = rest.reduce((acc, point, index) => {
    const prev = index === 0 ? first : rest[index - 1];
    const mx = (prev.cx + point.cx) / 2;
    const my = (prev.cy + point.cy) / 2 - 18;
    return `${acc} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${point.cx.toFixed(1)} ${point.cy.toFixed(1)}`;
  }, `M ${first.cx.toFixed(1)} ${first.cy.toFixed(1)}`);

  return (
    <Card sx={{ mt: 1.5, overflow: 'hidden' }}>
      <Box sx={{ position: 'relative', backgroundColor: '#E9EFE6' }}>
        <Box
          component="svg"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${label}: ${points.map((point, index) => `${index + 1} ${point.label}`).join(', ')}`}
          sx={{ display: 'block', width: '100%', height: 'auto' }}
        >
          {/* 街区与绿地：只是让底色不像一块空白，不承载信息 */}
          <rect x="0" y="0" width={W} height={H} fill="#E9EFE6" />
          <rect x="14" y="12" width="72" height="40" rx="10" fill="#DFE9DD" />
          <rect x="112" y="8" width="56" height="30" rx="10" fill="#E4EDE0" />
          <rect x="206" y="14" width="76" height="36" rx="10" fill="#DFE9DD" />
          <rect x="30" y="98" width="78" height="30" rx="10" fill="#E4EDE0" />
          <rect x="150" y="100" width="62" height="28" rx="10" fill="#DFE9DD" />
          <ellipse cx="286" cy="112" rx="42" ry="24" fill="#DCE8D8" />

          {/* 主干道 */}
          <path d={`M -10 86 C 70 62, 150 104, ${W + 10} 70`} stroke="#F7F5EC" strokeWidth="13" fill="none" />
          <path
            d={`M -10 86 C 70 62, 150 104, ${W + 10} 70`}
            stroke="#D6DFCF"
            strokeWidth="1"
            strokeDasharray="5 6"
            fill="none"
          />

          {/* 路线 */}
          <path d={path} stroke="#2F7F6B" strokeWidth="2.4" strokeDasharray="7 6" fill="none" strokeLinecap="round" />

          {points.map((point, index) => {
            // 贴边的点把标签收回画布内：右侧的右对齐、左侧的左对齐，避免被卡片裁掉。
            const anchor = point.x > 72 ? 'end' : point.x < 24 ? 'start' : 'middle';
            const labelX = anchor === 'end' ? point.cx - 12 : anchor === 'start' ? point.cx + 12 : point.cx;
            return (
              <g key={`${point.x}-${point.y}`}>
                <circle cx={point.cx} cy={point.cy} r="11" fill="#FFFFFF" opacity="0.95" />
                <circle cx={point.cx} cy={point.cy} r="8.5" fill="#16483E" />
                <text
                  x={point.cx}
                  y={point.cy + 3.2}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="700"
                  fill="#FFFFFF"
                  fontFamily="DM Sans, sans-serif"
                >
                  {index + 1}
                </text>
                <text
                  x={labelX}
                  y={point.cy + 22}
                  textAnchor={anchor}
                  fontSize="8.5"
                  fontWeight="600"
                  fill="#2C3D36"
                  fontFamily="DM Sans, sans-serif"
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </Box>
      </Box>

      <CardContent sx={{ p: 1.75, '&:last-child': { pb: 1.75 } }}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: colors.ink }}>{label}</Typography>
          <Box sx={{ flex: 1 }} />
          <Typography
            sx={{
              fontSize: '0.625rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: colors.muted,
              border: `1px solid ${colors.border}`,
              borderRadius: 999,
              px: 0.75,
              py: 0.2,
            }}
          >
            {t('routeIllustrative')}
          </Typography>
        </Stack>
        <Typography sx={{ fontSize: '0.6875rem', color: colors.muted, mt: 0.4, lineHeight: 1.5 }}>
          {t('routeNote')}
        </Typography>
      </CardContent>
    </Card>
  );
}

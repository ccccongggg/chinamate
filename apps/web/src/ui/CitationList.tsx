'use client';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import NorthEastRoundedIcon from '@mui/icons-material/NorthEastRounded';
import { colors } from './theme';

export interface CitationItem {
  id: string;
  /** 序号与正文里的 [1][2] 对应。 */
  index: number;
  title: string;
  url: string;
  /** 站点名，默认知乎。 */
  site?: string;
}

/**
 * 出处列表：一行一条「图标 + 标题 + 外链」。
 *
 * 为什么不做成卡片：读者要的不是原文，而是「这话有出处」。卡片占掉半屏反而
 * 让人以为要他读；一行标题足够建立信任，想深究的人点进去自己看。
 */
export function CitationList({ items }: { items: CitationItem[] }) {
  if (items.length === 0) return null;

  return (
    <Stack spacing={0} sx={{ borderRadius: '14px', backgroundColor: 'rgba(255,255,255,0.62)', overflow: 'hidden' }}>
      {items.map((item, position) => (
        <Box
          key={item.id}
          component="a"
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            px: 1.25,
            py: 0.85,
            textDecoration: 'none',
            color: colors.ink,
            borderTop: position === 0 ? 'none' : '1px solid rgba(22,72,62,0.07)',
            '&:hover': { backgroundColor: 'rgba(230,237,232,0.7)' },
            '&:focus-visible': { outline: `2px solid ${colors.celadon}`, outlineOffset: -2 },
          }}
        >
          <Box
            aria-hidden
            sx={{
              flex: '0 0 auto',
              width: 20,
              height: 20,
              borderRadius: '6px',
              display: 'grid',
              placeItems: 'center',
              backgroundColor: 'rgba(0,132,255,0.10)',
              color: '#0B6BCB',
              fontSize: '0.625rem',
              fontWeight: 700,
              lineHeight: 1,
            }}
          >
            {item.site === 'Zhihu' || !item.site ? '知' : item.site.slice(0, 1)}
          </Box>

          <Typography
            sx={{
              flex: 1,
              minWidth: 0,
              fontSize: '0.75rem',
              lineHeight: 1.45,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            <Box component="span" sx={{ color: colors.muted, mr: 0.5, fontVariantNumeric: 'tabular-nums' }}>
              [{item.index}]
            </Box>
            {item.title}
          </Typography>

          <NorthEastRoundedIcon sx={{ fontSize: 13, color: colors.muted, flex: '0 0 auto' }} />
        </Box>
      ))}
    </Stack>
  );
}

import Box from '@mui/material/Box';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';

/**
 * 路由切换时的骨架屏。
 *
 * 为什么需要：App Router 的跳转要等服务端把新页面渲染完才换屏，
 * 如果中间 150ms 什么都不画，用户会以为「点了没反应」。
 * 这里用一个和真实版式同构的骨架占位，让点击后立刻有变化。
 */
export default function AppLoading() {
  return (
    <Stack spacing={2.25} aria-busy="true" aria-live="polite" sx={{ pt: 1 }}>
      <Box>
        <Skeleton variant="text" width={132} height={14} />
        <Skeleton variant="text" width="78%" height={44} sx={{ mt: 0.5 }} />
        <Skeleton variant="text" width="62%" height={18} />
      </Box>
      <Skeleton variant="rounded" height={178} sx={{ borderRadius: '28px' }} />
      <Skeleton variant="rounded" height={168} sx={{ borderRadius: '28px' }} />
      <Stack direction="row" spacing={1.5}>
        <Skeleton variant="rounded" height={106} sx={{ borderRadius: '28px', flex: 1 }} />
        <Skeleton variant="rounded" height={106} sx={{ borderRadius: '28px', flex: 1 }} />
      </Stack>
      <Skeleton variant="rounded" height={64} sx={{ borderRadius: '28px' }} />
    </Stack>
  );
}

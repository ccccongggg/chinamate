'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import ZoomOutMapRoundedIcon from '@mui/icons-material/ZoomOutMapRounded';
import { colors, radius } from '@/ui/theme';
import type { LatLng, MapSize } from './projection';
import { formatScale, fitZoom, isInsideFrame, projectToPercent, scaleBarFor } from './projection';

export interface StaticMapMarker {
  id: string;
  /** 无障碍用的完整名称；视觉上只显示序号。 */
  title: string;
  lat: number;
  lng: number;
}

export interface StaticMapCardLabels {
  openInMap: string;
  viewLarge: string;
  close: string;
  copyright: string;
  schematic: string;
}

export interface StaticMapCardProps {
  center: LatLng;
  zoom: number;
  markers: StaticMapMarker[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** 某一点的深链（L0）；不传则不渲染「在地图中查看」。 */
  openMapHref?: string;
  size?: MapSize;
  labels: StaticMapCardLabels;
  ariaLabel: string;
}

// 卡片实际显示宽度约 356 CSS px（手机），按 3:2 取 360×240 就够清晰了。
// 早前写的是 600×400：上游要出 1200×800 的图，字节数翻四倍、冷启动多等好几秒，
// 而多出来的像素全被浏览器缩掉了——纯浪费配额。
const DEFAULT_SIZE: MapSize = { width: 360, height: 240 };

/**
 * 静态图地址只走自己的 BFF。
 *
 * 绝不在这里拼 `apis.map.qq.com?...&key=xxx`——前端一旦出现 Key，
 * 就等于把它印在产品上：任何人都能抄走并刷爆配额。
 */
export function staticMapSrc(center: LatLng, zoom: number, size: MapSize): string {
  const query = [
    `center=${center.lat},${center.lng}`,
    `zoom=${zoom}`,
    `size=${size.width}*${size.height}`,
    'scale=2',
  ].join('&');
  return `/api/static-map?${query}`;
}

/**
 * 没有底图时的占位画布。
 *
 * 早先这里画的是「假街区」，被一眼识破是半成品——因为它试图冒充地图却冒充不像。
 * 现在改成一张明确的**区位示意画布**：淡网格 + 指北针 + 真实比例尺。
 * 三样东西都是真算出来的（比例尺由 zoom 与纬度换算），所以它读起来是「一张图」，
 * 而不是「地图没加载出来」。真正的底图仍然只有配 Key 才有——这里不冒充。
 */
function SchematicBackdrop({ center, zoom, size }: { center: LatLng; zoom: number; size: MapSize }) {
  const bar = scaleBarFor(zoom, center.lat, size.width * 0.3);
  const pad = 18;
  const barY = size.height - pad - 6;
  const compassX = size.width - 30;
  const compassY = 30;

  return (
    <Box
      component="svg"
      viewBox={`0 0 ${size.width} ${size.height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', backgroundColor: colors.paper }}
    >
      <defs>
        <pattern id="cm-schematic-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0 H0 V32" fill="none" stroke={colors.border} strokeWidth="0.6" opacity="0.5" />
        </pattern>
      </defs>

      <rect width={size.width} height={size.height} fill="url(#cm-schematic-grid)" />

      <g stroke={colors.muted} strokeWidth="1.2" opacity="0.85">
        <line x1={pad} y1={barY} x2={pad + bar.px} y2={barY} />
        <line x1={pad} y1={barY - 4} x2={pad} y2={barY + 4} />
        <line x1={pad + bar.px} y1={barY - 4} x2={pad + bar.px} y2={barY + 4} />
      </g>
      <text x={pad} y={barY - 8} fontSize="11" fill={colors.muted}>
        ≈ {formatScale(bar.meters)}
      </text>

      <g transform={`translate(${compassX} ${compassY})`}>
        <circle r="11" fill={colors.surface} stroke={colors.border} strokeWidth="0.8" />
        <path d="M0 -6 L3.4 4 L0 1.8 L-3.4 4 Z" fill={colors.celadon} />
        <text y="20" textAnchor="middle" fontSize="9" fill={colors.muted}>
          N
        </text>
      </g>
    </Box>
  );
}

function MapCanvas({
  center,
  zoom,
  size,
  markers,
  selectedId,
  onSelect,
  ariaLabel,
  showBadges,
  failed,
  onFail,
}: {
  center: LatLng;
  zoom: number;
  size: MapSize;
  markers: StaticMapMarker[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  ariaLabel: string;
  showBadges: boolean;
  failed: boolean;
  onFail: () => void;
}) {
  // 加载态由每个画布自己管：卡片和小图尺寸不同，是两次独立请求，不能共用一个 loaded。
  const [loaded, setLoaded] = useState(false);

  // 多个点时按实际画布尺寸算缩放，不用写死的 zoom。
  // 写死过一次的教训：图从 600×400 缩到 360×240 后视野变小，最南边的点直接被底边切掉，
  // 而且同一个 zoom 在弹窗（480×320）里又会框得不一样。算出来就没有这类问题了。
  const effectiveZoom =
    markers.length > 1 ? fitZoom(center, markers.map((m) => ({ lat: m.lat, lng: m.lng })), size, 30) : zoom;

  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        // 宽高比必须等于请求 size 的比例，否则底图会被裁切/拉伸，气泡随之偏移。
        aspectRatio: `${size.width} / ${size.height}`,
        borderRadius: `${radius.card}px`,
        border: `1px solid ${colors.border}`,
        overflow: 'hidden',
        backgroundColor: colors.paper,
      }}
    >
      <Box
        component="img"
        src={staticMapSrc(center, effectiveZoom, size)}
        alt=""
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={onFail}
        sx={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'fill',
          display: failed ? 'none' : 'block',
          // 底图首屏要等腾讯出图（冷缓存数秒），直接「啪」地换上去会闪；
          // 淡入让人感觉是图在下载，而不是页面坏了。
          opacity: loaded ? 1 : 0,
          transition: 'opacity 220ms ease',
        }}
      />

      {/* 加载中的骨架：只铺底色 + 轻微呼吸，不放「加载中…」文字——
          文字会让人盯着等，底色只会让人感觉「图快出来了」。 */}
      {!loaded && !failed ? (
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            inset: 0,
            backgroundColor: colors.surface,
            backgroundImage: `linear-gradient(100deg, ${colors.surface} 30%, ${colors.paper} 50%, ${colors.surface} 70%)`,
            backgroundSize: '220% 100%',
            animation: 'cm-map-sheen 1.4s ease-in-out infinite',
            '@keyframes cm-map-sheen': {
              '0%': { backgroundPosition: '120% 0' },
              '100%': { backgroundPosition: '-120% 0' },
            },
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        />
      ) : null}

      {failed ? <SchematicBackdrop center={center} zoom={effectiveZoom} size={size} /> : null}

      <Box role="group" aria-label={ariaLabel} sx={{ position: 'absolute', inset: 0, zIndex: 1 }}>
        {markers.map((marker, index) => {
          const position = projectToPercent(center, effectiveZoom, size, marker);
          const inside = isInsideFrame(position);
          const selected = marker.id === selectedId;
          return (
            <Box
              key={marker.id}
              component="button"
              type="button"
              onClick={() => onSelect?.(marker.id)}
              aria-label={`${index + 1}. ${marker.title}`}
              aria-pressed={selected}
              sx={{
                position: 'absolute',
                left: `${position.x}%`,
                top: `${position.y}%`,
                transform: 'translate(-50%, -50%)',
                width: 26,
                height: 26,
                p: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '50%',
                border: `2px solid ${colors.surface}`,
                backgroundColor: selected ? colors.amber : colors.celadon,
                color: colors.surface,
                fontSize: 12,
                fontWeight: 600,
                fontFamily: 'inherit',
                cursor: onSelect ? 'pointer' : 'default',
                opacity: inside ? 1 : 0.55,
                boxShadow: '0 1px 3px rgba(27, 26, 23, 0.25)',
                transition: 'background-color 120ms ease',
                '&:focus-visible': { outline: `2px solid ${colors.ink}`, outlineOffset: 2 },
              }}
            >
              {showBadges ? index + 1 : null}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/**
 * L1 静态地图卡片 + L0 跳转按钮。
 *
 * 交互边界说清楚：这张图**不能拖、不能缩放**，它是「一张懂坐标的图片」。
 * 用户想深入看，只有两条路——点「查看大图」放大同一张图，或点「在地图中查看」跳到腾讯地图 App。
 * 不要在这里偷偷加手势，那会让人以为它是真地图。
 */
export function StaticMapCard({
  center,
  zoom,
  markers,
  selectedId,
  onSelect,
  openMapHref,
  size = DEFAULT_SIZE,
  labels,
  ariaLabel,
}: StaticMapCardProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const multiple = markers.length > 1;

  return (
    <Box>
      <MapCanvas
        center={center}
        zoom={zoom}
        size={size}
        markers={markers}
        selectedId={selectedId}
        onSelect={onSelect}
        ariaLabel={ariaLabel}
        showBadges={multiple}
        failed={imageFailed}
        onFail={() => setImageFailed(true)}
      />

      {/* 按钮单独一行、版权另起一行：文案随语言长短变化，混排时容易把按钮挤成两行。 */}
      <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="flex-end" sx={{ mt: 0.5 }}>
        {openMapHref ? (
          <Button
            size="small"
            variant="text"
            href={openMapHref}
            target="_blank"
            rel="noreferrer"
            startIcon={<NearMeRoundedIcon fontSize="small" />}
            sx={{ minHeight: 36, px: 1 }}
          >
            {labels.openInMap}
          </Button>
        ) : null}
        <IconButton
          size="small"
          onClick={() => setDialogOpen(true)}
          aria-label={labels.viewLarge}
          sx={{ width: 36, height: 36 }}
        >
          <ZoomOutMapRoundedIcon fontSize="small" />
        </IconButton>
      </Stack>

      <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 0.25 }}>
        {imageFailed ? labels.schematic : labels.copyright}
      </Typography>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        fullWidth
        maxWidth="sm"
        aria-label={labels.viewLarge}
      >
        <Box sx={{ position: 'relative', p: 1.5 }}>
          <IconButton
            onClick={() => setDialogOpen(false)}
            aria-label={labels.close}
            sx={{ position: 'absolute', top: 4, right: 4, zIndex: 2, backgroundColor: colors.surface }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
          <Box sx={{ pt: 4 }}>
            <MapCanvas
              center={center}
              zoom={zoom}
              // 大图比卡片大一档就够：再大就要 1280px 宽，超出腾讯静态图单边限制，还会白等更久。
              size={{ width: 480, height: 320 }}
              markers={markers}
              selectedId={selectedId}
              onSelect={onSelect}
              ariaLabel={ariaLabel}
              showBadges={multiple}
              failed={imageFailed}
              onFail={() => setImageFailed(true)}
            />
            <Typography variant="caption" sx={{ color: colors.muted, display: 'block', mt: 1 }}>
              {imageFailed ? labels.schematic : labels.copyright}
            </Typography>
          </Box>
        </Box>
      </Dialog>
    </Box>
  );
}

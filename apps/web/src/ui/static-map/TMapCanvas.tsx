'use client';

import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import { colors, radius } from '@/ui/theme';
import { fitZoom, isInsideFrame, projectToPercent } from './projection';
import type { LatLng, MapSize } from './projection';
import { staticMapSrc } from './StaticMapCard';
import type { StaticMapMarker } from './StaticMapCard';

/**
 * L2：腾讯地图 GL JS 交互地图。
 *
 * 与 L1 静态图的分工：
 *   - 静态图回答「大概在哪一带」，一张图、不可操作、极省配额；
 *   - 交互地图回答「这几处彼此什么关系」，可拖可缩、点标记联动列表。
 * 两者不是替代关系：GL 加载失败（无 Key / 网络不通 / 鉴权失败）时自动退回静态图，
 * 静态图再失败退回示意画布。三层降级都要保住，演示现场才不会白块。
 *
 * 几条必须遵守的约束（都是踩过的坑）：
 *   1. `viewMode: '2D'` —— 默认 3D，手机上两指很容易把地图拧斜旋转，看着像坏了。
 *   2. **不要传 `mapStyleId`** —— 个性化样式要在控制台单独激活，默认 Key 传了会得到纯灰白页。
 *   3. 初始 `draggable: false` —— 否则地图会吃掉页面上下滑动，用户划不动正文。
 *      点一下「轻触激活」才开拖拽，这是地图嵌在长页面里的通行做法。
 *   4. 组件卸载必须 `destroy()`，否则来回切 Tab 会累积 canvas 与会话。
 */

interface TMapNamespace {
  Map: new (dom: string | HTMLElement, options: Record<string, unknown>) => TMapInstance;
  LatLng: new (lat: number, lng: number) => unknown;
  MultiMarker: new (options: Record<string, unknown>) => TMapLayer;
  MultiLabel: new (options: Record<string, unknown>) => TMapLayer;
  MarkerStyle: new (options: Record<string, unknown>) => unknown;
  LabelStyle: new (options: Record<string, unknown>) => unknown;
}

interface TMapInstance {
  setCenter: (center: unknown) => void;
  setZoom: (zoom: number) => void;
  setDraggable: (draggable: boolean) => void;
  setScrollable: (scrollable: boolean) => void;
  setDoubleClickZoom: (enabled: boolean) => void;
  destroy: () => void;
  on: (event: string, handler: () => void) => void;
}

interface TMapLayer {
  setGeometries: (geometries: unknown[]) => void;
  on: (event: string, handler: (event: { geometry: { id: string } }) => void) => void;
}

declare global {
  interface Window {
    TMap?: TMapNamespace;
  }
}

/** 脚本只加载一次；并发调用共用同一个 Promise。 */
let sdkPromise: Promise<TMapNamespace> | null = null;

function loadGlSdk(key: string): Promise<TMapNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no-window'));
  if (window.TMap) return Promise.resolve(window.TMap);
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise<TMapNamespace>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://map.qq.com/api/gljs?v=1.exp&key=${encodeURIComponent(key)}`;
    script.async = true;
    script.onload = () => {
      if (window.TMap) resolve(window.TMap);
      else reject(new Error('tmap-missing'));
    };
    script.onerror = () => reject(new Error('tmap-script-error'));
    document.head.appendChild(script);
  });

  // 失败后允许下次重试（例如用户刚把网络恢复）
  sdkPromise.catch(() => {
    sdkPromise = null;
  });

  return sdkPromise;
}

/** 标记图标：内联 SVG，序号直接画在图钉里，不引用任何外部图片。 */
function pinIcon(number: number | null, active: boolean): string {
  const fill = active ? colors.amber : colors.celadon;
  const label =
    number === null
      ? ''
      : `<text x="16" y="16" text-anchor="middle" dominant-baseline="central" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="12" font-weight="600" fill="#FFFFFF">${number}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40" fill="none"><path d="M16 38c0 0-14-15.2-14-24A14 14 0 0 1 30 14c0 8.8-14 24-14 24Z" fill="${fill}" stroke="#FFFFFF" stroke-width="2"/><circle cx="16" cy="14" r="${number === null ? 4.5 : 0}" fill="#FFFFFF"/>${label}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface TMapCanvasProps {
  center: LatLng;
  zoom: number;
  markers: StaticMapMarker[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  height?: number;
  ariaLabel: string;
  /** 任何一步失败时通知父组件退回静态图。 */
  onUnavailable: () => void;
}

export function TMapCanvas({
  center,
  zoom,
  markers,
  selectedId,
  onSelect,
  height = 260,
  ariaLabel,
  onUnavailable,
}: TMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<TMapInstance | null>(null);
  const markerLayerRef = useRef<TMapLayer | null>(null);
  const [ready, setReady] = useState(false);
  /** 底图是否已经画上屏。`idle` 在真实浏览器里代表首帧渲染完成，用它收起骨架。 */
  const [painted, setPainted] = useState(false);
  /** GL 是否已经画上首帧、可以接管图钉了。是的话撤掉我们自己叠的那套编号点。 */
  const [pinsHandedOff, setPinsHandedOff] = useState(false);
  /** 是否已经滚进视野。地图在页面下方，没必要跟首屏抢带宽。 */
  const [inView, setInView] = useState(false);
  /** 容器实际尺寸（CSS px），用来请求同尺寸的预热静态图，保证与 GL 的视野一致。 */
  const [boxSize, setBoxSize] = useState<MapSize | null>(null);
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const previewRef = useRef<HTMLImageElement | null>(null);

  const multi = markers.length > 1;

  // 量一次容器尺寸。用舍入后的整数，与请求静态图时的 size 完全一致（差 1px 都会让预热的图偏移）。
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const width = Math.round(node.clientWidth);
    const height = Math.round(node.clientHeight);
    if (width >= 100 && height >= 100) setBoxSize({ width, height });
  }, []);

  // 预热图加载完成 → 淡入。
  // 不只用 onLoad：图若命中浏览器缓存，可能在 React 挂上回调之前就已经 complete，
  // 那样 onLoad 永远不触发、图一直是透明的（实测踩过一次）。这里同时兜住"已经完成"的情况。
  useEffect(() => {
    const img = previewRef.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) {
      setPreviewLoaded(true);
      return;
    }
    const onLoad = () => setPreviewLoaded(true);
    img.addEventListener('load', onLoad);
    return () => img.removeEventListener('load', onLoad);
  }, [boxSize]);

  // 懒加载：滚到附近才建图。
  // 这一块在任务详情页的「步骤」之后，用户首屏根本看不到；一上来就下 SDK（几 MB）+ 瓦片，
  // 会把首屏正文和字体的带宽抢掉，整页就显得「慢」。等快滚到了再加载，首屏立刻轻快，
  // 而用户真要看地图时，通常还在滚动的这一两秒里就加载完了。
  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      // 提前 300px 就开始加载，滚到时基本已有内容，不至于盯着一块骨架。
      { rootMargin: '300px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // 建图：滚进视野后跑一次
  useEffect(() => {
    if (!inView) return;
    // 用哪个 Key：
    //   这里专读 `NEXT_PUBLIC_TMAP_KEY_GL`，**不回退**到静态图那个 `NEXT_PUBLIC_TMAP_KEY`。
    //   原因是「地图建出来了」不等于「底图出来了」——控件、比例尺、图钉都会正常，
    //   但如果 Key 这一层有问题，画布会是纯色空白，比不显示更像坏的。分开两个变量，
    //   出现问题时是「忘了开 GL」，而不是「悄悄显示一个空壳」。
    //
    //   ⚠️ 排查时踩过的一个假象，写在这里免得再误判一次：
    //   本项目的 Key 是好的（同一个 Key 在最小页面里底图正常、`tilesloaded` 正常触发）。
    //   曾经在「画布已建、瓦片还没画上屏」的那几秒截了一张图，看到控件图钉都在、底图全白，
    //   于是误判成「瓦片权限没开通」。实际上只是**截早了** —— 这份 SDK 首载要 25 秒。
    //   要判断到底通不通，必须等 `tilesloaded` 或 SDK 尺寸稳定后再看。
    //
    //   另一个已知限制：无头 Chromium 里画布有时不上屏（GPU 与 SwiftShader 都一样），
    //   自动化截图可能截到空白，以有头浏览器为准。
    const key = process.env.NEXT_PUBLIC_TMAP_KEY_GL;
    if (!key) {
      onUnavailable();
      return;
    }

    let disposed = false;
    let created = false;

    // 兜底超时：SDK 有时既不 resolve 也不 reject（网络被劫持、脚本被拦），
    // 光靠 catch 会永远停在占位态。放长到 60 秒是因为这份 SDK 有 1.5MB，跨境线路实测 25 秒才到；
    // 20 秒会把「还能建成图」误判成失败。
    //
    // 放长不会让用户多等：超时之前铺在下面的是**同一份坐标算出的静态真底图**，
    // 用户一直看到一张完整的地图，只是还不能拖。
    const watchdog = window.setTimeout(() => {
      if (!disposed && !created) onUnavailable();
    }, 60000);

    loadGlSdk(key)
      .then((TMap) => {
        if (disposed || !containerRef.current) return;

        // 视野按点位包围盒算。**不要加 dpr 修正**：腾讯 GL JS 的 zoom 与静态图是同一口径
        // （都是 CSS 像素 + 256 瓦片），之前按 `log2(dpr)` 减一档是错的——截图实测同一批点位
        // 在 GL 里比在预热图里散开小一半（正好差一档），两套图钉因此错开约 30px，看着像"点标歪了"。
        const fittedZoom = fitZoom(
          center,
          markers.map((marker) => ({ lat: marker.lat, lng: marker.lng })),
          {
            width: containerRef.current.clientWidth,
            height: containerRef.current.clientHeight,
          },
          28,
        );

        const map = new TMap.Map(containerRef.current, {
          center: new TMap.LatLng(center.lat, center.lng),
          zoom: fittedZoom,
          viewMode: '2D',
          // 可拖动（手机上才能平移），但关掉滚轮缩放：
          // 鼠标停在图上滚页面时若被地图吃掉，整页就划不动了——这是嵌图最常见的投诉。
          draggable: true,
          scrollable: false,
          doubleClickZoom: true,
          showControl: true,
        });

        created = true;
        window.clearTimeout(watchdog);
        mapRef.current = map;

        // 只画到片区名称，不再叠一层英文标签层：底图自带中文路名，
        // 我们额外叠英文会让图面变吵；英文信息已经在图上方的标题条里。
        // 每个序号有自己的图标，所以按「序号 × 选中态」预生成样式表
        const allStyles: Record<string, unknown> = {};
        markers.forEach((_, index) => {
          allStyles[`idle-${index}`] = new TMap.MarkerStyle({
            width: 32,
            height: 40,
            anchor: { x: 16, y: 38 },
            src: pinIcon(multi ? index + 1 : null, false),
          });
          allStyles[`active-${index}`] = new TMap.MarkerStyle({
            width: 32,
            height: 40,
            anchor: { x: 16, y: 38 },
            src: pinIcon(multi ? index + 1 : null, true),
          });
        });
        const markerLayer = new TMap.MultiMarker({
          map,
          styles: allStyles,
          // 建层时就带上几何：先建空层再 setGeometries，GL JS 有时不落图（实测过一次空白）
          geometries: markers.map((marker, index) => ({
            id: marker.id,
            styleId: marker.id === selectedId ? `active-${index}` : `idle-${index}`,
            position: new TMap.LatLng(marker.lat, marker.lng),
          })),
        });
        markerLayerRef.current = markerLayer;
        markerLayer.on('click', (event) => {
          const id = event?.geometry?.id;
          if (id) onSelect?.(id);
        });

        // 首帧画上屏再收骨架。GL 首屏要等 SDK + 样式 + 瓦片，真实网络下能到十秒级；
        // 这期间让人看到「正在加载」比看到一块空白踏实得多。
        // `tilesloaded` 在腾讯 2D 光栅模式下实测**不会触发**，只有 `idle` 可靠，所以监听 idle。
        map.on('idle', () => {
          if (!disposed) setPainted(true);
        });
        // 20 秒还没 idle（弱网/被限速）就先撤骨架，把地图本身的交互还给用户。
        // 太早撤会露出空白画布——那正是「半成品」观感的来源，宁可多等几秒骨架。
        window.setTimeout(() => {
          if (!disposed) setPainted(true);
        }, 20000);

        setReady(true);
      })
      .catch(() => {
        if (!disposed) onUnavailable();
      });

    return () => {
      disposed = true;
      window.clearTimeout(watchdog);
      markerLayerRef.current = null;
      mapRef.current?.destroy();
      mapRef.current = null;
    };
    // 中心点/缩放/标记集合由下方 effect 负责更新，这里只管建图。
    // 依赖里必须有 inView：否则懒加载把 inView 置 true 后不会重新跑这个 effect，地图永远不建。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);

  // 选中变化：换图标 + 把选中点移到视野中心
  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer || !ready) return;

    layer.setGeometries(
      markers.map((marker, index) => ({
        id: marker.id,
        styleId: marker.id === selectedId ? `active-${index}` : `idle-${index}`,
        position: new (window.TMap as TMapNamespace).LatLng(marker.lat, marker.lng),
      })),
    );

    // 只有一个点时才把它居中；多点视图保持原视野，否则选中一个点会把其余点挤出画面
    const selected = markers.find((marker) => marker.id === selectedId);
    if (selected && markers.length === 1) {
      map.setCenter(new (window.TMap as TMapNamespace).LatLng(selected.lat, selected.lng));
    }
  }, [markers, selectedId, ready]);

  // 图钉什么时候交接给 GL：**用户第一次碰到地图**的时候。
  //
  // 为什么不按"加载完成"交接（三条路都试过，走不通，记在这里免得再走一遍）：
  //   1. 数 DOM 里 32×40 的 <img> —— 探针实测 GL 的 markers 是画进 canvas 的，
  //      容器里的 <img> 只有控件精灵（11×28 / 6×17 / 8×4 / 24×24 的 png data URL），永远数不到；
  //   2. 用 `painted`（来自 `idle`）—— 无头环境下画布明明是空的，`idle` 照样 1 秒内触发，
  //      一撤就变成"有一张地图、但一个点都没有"；
  //   3. `tilesloaded` —— 2D 光栅模式下根本不触发。
  // 而"用户碰地图"这个时机是确定可测的，且恰好是"我们这套静态坐标要失准"的临界点：
  // 拖动/缩放之前，两套图钉的图形、锚点、坐标完全一致（同一份投影 + 同一个 fitZoom），
  // 叠着也看不出来；一旦开始动，我们这套不会跟着动，才必须让位给 GL。
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const handoffOnTouch = () => setPinsHandedOff(true);
    node.addEventListener('pointerdown', handoffOnTouch, { passive: true });
    return () => node.removeEventListener('pointerdown', handoffOnTouch);
  }, []);

  // 预热图的缩放：与 GL 用**同一个**包围盒算法、同样不带 bias。
  // 两层的视野必须一模一样，否则预热图换成 GL 那一刻画面会跳，而且叠在预热图上的编号点
  // 会跟 GL 自己的标注错开（踩过：错开约 30px，用户读成"点标错位置"）。
  const previewZoom = boxSize
    ? fitZoom(
        center,
        markers.map((marker) => ({ lat: marker.lat, lng: marker.lng })),
        boxSize,
        28,
      )
    : zoom;

  return (
    <Box
      sx={{
        position: 'relative',
        height,
        borderRadius: `${radius.card}px`,
        border: `1px solid ${colors.border}`,
        overflow: 'hidden',
        backgroundColor: colors.paper,
      }}
    >
      {/* 预热层：GL 首屏要等 SDK + 样式 + 瓦片（真实网络下数秒），这期间先把 L1 静态真底图铺上。
          静态图走服务端缓存，命中时几乎瞬时，所以用户的等待从「看骨架」变成「先看到真地图，
          然后它变得可以拖动」。GL 画上屏后这层淡出，两层的 zoom 是同一套算法算的，不会跳。
          放在 GL 容器之前 = 被 GL 画布盖住，不会干扰拖动（且 pointer-events 关掉）。 */}
      {boxSize ? (
        <Box
          component="img"
          ref={previewRef}
          src={staticMapSrc(center, previewZoom, boxSize)}
          alt=""
          aria-hidden="true"
          decoding="async"
          onLoad={() => setPreviewLoaded(true)}
          onError={() => setPreviewFailed(true)}
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'fill',
            pointerEvents: 'none',
            // 加载完成后**不淡出**。GL 画布是不透明的，瓦片画上去自然把它盖住；
            // 而万一 GL 这一层出了任何问题（SDK 静默失败、画布不上屏），
            // 留在下面的就是一张真底图——比一个空白框体面得多。
            opacity: previewLoaded ? 1 : 0,
            transition: 'opacity 240ms ease',
            display: previewFailed ? 'none' : 'block',
          }}
        />
      ) : null}

      <Box
        ref={containerRef}
        role="application"
        aria-label={ariaLabel}
        sx={{ position: 'absolute', inset: 0 }}
      />

      {/* 自己叠的编号点——**一开始就在**。
          GL 的标注要等它画完首帧才出现，用户先看到的是一张「没有点」的图，根本不知道有哪几处、
          更没法选。所以在 GL 画出首帧之前，用同一套投影把 1/2/3/4 压在图上，可点可选。
          图形与 GL 的 MarkerStyle 共用 `pinIcon()`（32×40，锚点在 (16, 38)），所以交接的一瞬间
          视觉上不跳；`idle` 之后 600ms 撤掉这一层，避免两套图钉同时存在。
          整层 `pointer-events: none`，只有按钮本身可点——否则它会盖住 GL 画布，把拖动也吃掉。 */}
      {boxSize && !pinsHandedOff ? (
        <Box
          role="group"
          aria-label={ariaLabel}
          sx={{ position: 'absolute', inset: 0, zIndex: 4, pointerEvents: 'none' }}
        >
          {markers.map((marker, index) => {
            const position = projectToPercent(center, previewZoom, boxSize, marker);
            const inside = isInsideFrame(position);
            const active = marker.id === selectedId;
            return (
              <Box
                key={marker.id}
                component="button"
                type="button"
                onClick={() => onSelect?.(marker.id)}
                aria-label={`${index + 1}. ${marker.title}`}
                aria-pressed={active}
                sx={{
                  position: 'absolute',
                  left: `${position.x}%`,
                  top: `${position.y}%`,
                  // 与 GL 的 MarkerStyle 完全对齐：32×40 的图标，锚点 (16, 38) = 针尖落在坐标上
                  transform: 'translate(-16px, -38px)',
                  width: 32,
                  height: 40,
                  p: 0,
                  border: 0,
                  background: 'none',
                  lineHeight: 0,
                  pointerEvents: 'auto',
                  cursor: onSelect ? 'pointer' : 'default',
                  opacity: inside ? 1 : 0.55,
                  '&:focus-visible': { outline: `2px solid ${colors.ink}`, outlineOffset: 2 },
                }}
              >
                <Box
                  component="img"
                  src={pinIcon(multi ? index + 1 : null, active)}
                  alt=""
                  aria-hidden="true"
                  sx={{
                    display: 'block',
                    width: 32,
                    height: 40,
                    filter: 'drop-shadow(0 1px 2px rgba(27, 26, 23, 0.28))',
                  }}
                />
              </Box>
            );
          })}
        </Box>
      ) : null}

      {/* 骨架只在「静态图还没到、GL 也还没画」的空窗期出现，通常一闪而过。 */}
      {!previewLoaded && !painted ? (
        <Box
          aria-hidden="true"
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 3,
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

    </Box>
  );
}

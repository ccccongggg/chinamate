/**
 * 静态图点位投影：把经纬度换算成「相对底图容器的百分比坐标」。
 *
 * 为什么不用地图 SDK 的投影能力：L1 是服务端出图的静态图，前端没有地图实例，
 * 但序号气泡仍必须落在正确位置，否则「点编号看位置」就退化成瞎猜。
 *
 * 这里用标准 Web Mercator（腾讯/高德底图同源），只用 center + zoom + size 三个参数，
 * 结果以百分比表达——因此底图放大（scale=2 取高清图）或被 CSS 缩放到任意宽度都不会漂移。
 * 前提：容器宽高比必须等于请求 size 的宽高比，否则 `object-fit` 会裁切/拉伸并破坏对位。
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapSize {
  width: number;
  height: number;
}

export interface MapPercent {
  x: number;
  y: number;
}

/** 与主流底图一致的瓦片尺寸。 */
const TILE_SIZE = 256;

/** Web Mercator 的纬度上限（超过这个纬度投影会发散）。 */
const MAX_LATITUDE = 85.05112878;

function worldX(lng: number, scale: number): number {
  return ((lng + 180) / 360) * scale;
}

function worldY(lat: number, scale: number): number {
  const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat));
  const rad = (clamped * Math.PI) / 180;
  const mercator = Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return ((1 - mercator / Math.PI) / 2) * scale;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

/**
 * 返回点位在底图上的百分比坐标（左上角为 0,0）。
 *
 * - `x`、`y` 均被夹紧到 0~100：越界的点会贴在边缘，而不是被渲染到容器外。
 *   调用方可用 `isInsideFrame()` 判断它是否真的在画面内，据此调整文案。
 */
export function projectToPercent(
  center: LatLng,
  zoom: number,
  size: MapSize,
  point: LatLng,
): MapPercent {
  const scale = TILE_SIZE * 2 ** zoom;
  const dx = worldX(point.lng, scale) - worldX(center.lng, scale);
  const dy = worldY(point.lat, scale) - worldY(center.lat, scale);

  return {
    x: clampPercent(50 + (dx / size.width) * 100),
    y: clampPercent(50 + (dy / size.height) * 100),
  };
}

/** 点位是否真的落在底图画面内（留 2% 边距，避免气泡压住边框）。 */
export function isInsideFrame(percent: MapPercent, margin = 2): boolean {
  return (
    percent.x >= margin &&
    percent.x <= 100 - margin &&
    percent.y >= margin &&
    percent.y <= 100 - margin
  );
}

/**
 * 两个坐标的直线距离（公里，Haversine）。
 *
 * 只用来判断「几个点是不是挤在同一个片区」，不用于展示给用户的步行/骑行时间——
 * 距离能由坐标算出，时间必须有路网数据，不能编。
 */
export function straightLineKm(a: LatLng, b: LatLng): number {
  const earthRadiusKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface ScaleBar {
  /** 取整到「好看」的米数（1 / 2 / 5 × 10^n），不要出现 1.37 km 这种读数。 */
  meters: number;
  /** 该米数在底图上的像素长度（与 `MapSize` 同一坐标系）。 */
  px: number;
}

const NICE_METERS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];

/**
 * 比例尺：由缩放级别和纬度算出「多少米 = 多少像素」。
 *
 * 没有底图时它是唯一能让画布显得可信的东西——读者一眼知道这块范围大约两公里，
 * 而不是一块随便画的格子。数值是真算的，不是装饰。
 */
export function scaleBarFor(zoom: number, latitude: number, maxPx: number): ScaleBar {
  const metersPerPx = (156543.03392 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom;
  let meters = NICE_METERS[0];
  for (const candidate of NICE_METERS) {
    if (candidate / metersPerPx <= maxPx) meters = candidate;
  }
  return { meters, px: meters / metersPerPx };
}

export function formatScale(meters: number): string {
  return meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
}

/**
 * 按点位包围盒算出一个「刚好装得下」的缩放级别。
 *
 * 为什么需要它：写死 zoom 在不同机型上框不住同一批点——容器宽高变了、设备像素比变了，
 * 同一个 zoom 看到的范围就不一样，手机上经常只剩一半的点在画面里。
 *
 * `bias` 用来吸收「引擎缩放口径」的差异：不同地图引擎对 `zoom` 的定义可能差一档。
 * **腾讯 GL JS 实测不需要修正**——早期按 `log2(devicePixelRatio)` 减了一档，是错的：
 * 同一批点位在 GL 里比在静态图里散开小一半，两套图钉错开约 30px，看着像「点标歪了」。
 * 这个参数留着只为将来换引擎时有余量，不是推导值，必须用截图校准后才敢填。
 */
export function fitZoom(
  center: LatLng,
  points: LatLng[],
  size: MapSize,
  padding = 28,
  bias = 0,
): number {
  if (size.width <= 0 || size.height <= 0) return 14;
  if (points.length < 2) return 15;

  // 在 2^16 的参考比例下求跨度，再反解所需缩放，避免多次浮点累乘。
  const reference = 256 * 2 ** 16;
  const xs = points.map((point) => worldX(point.lng, reference));
  const ys = points.map((point) => worldY(point.lat, reference));
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);

  const usableWidth = Math.max(size.width - padding * 2, 1);
  const usableHeight = Math.max(size.height - padding * 2, 1);

  const zoomX = spanX > 0.5 ? 16 + Math.log2(usableWidth / spanX) : Infinity;
  const zoomY = spanY > 0.5 ? 16 + Math.log2(usableHeight / spanY) : Infinity;
  const fitted = Math.min(zoomX, zoomY) - bias;

  if (!Number.isFinite(fitted)) return 15;
  return Math.max(3, Math.min(18, Math.floor(fitted)));
}

/**
 * L0：不带 Key 的深链跳转。
 *
 * 这是「L1 静态图 + 在地图中查看」里的后半句——静态图只负责让人看懂「在哪一片」，
 * 真正的门牌级定位交给用户手机上的地图 App，我们不必承担导航责任。
 *
 * 为何选腾讯：底图（L1）与跳转（L0）共用 GCJ-02，一处都不用做坐标转换。
 * 若改用百度，必须先把 GCJ-02 转成 BD-09，否则会偏几百米。
 */

import type { LatLng } from './projection';

export interface MapMarkerLinkInput {
  point: LatLng;
  /** 地图 App 里显示的标题（建议用中文名，方便司机/路人看懂）。 */
  title: string;
  /** 详细地址，可省略。 */
  address?: string;
  /** 在腾讯位置服务控制台配置的 referer 名称，用于统计来源。 */
  referer?: string;
}

const DEFAULT_REFERER = 'ChinaMate';

/** 保留 6 位小数（约 0.1 米精度），避免 URL 被浮点尾巴撑长。 */
function fixed(value: number): string {
  return value.toFixed(6);
}

/**
 * 腾讯地图「标注点」URI。
 *
 * 注意分隔符：`;` 与 `,` 是协议的一部分，必须保持字面量；
 * 只有标题、地址这类自由文本做 encodeURIComponent。
 */
export function tencentMarkerUrl({
  point,
  title,
  address,
  referer = DEFAULT_REFERER,
}: MapMarkerLinkInput): string {
  const parts = [`coord:${fixed(point.lat)},${fixed(point.lng)}`, `title:${encodeURIComponent(title)}`];
  if (address && address.trim().length > 0) {
    parts.push(`addr:${encodeURIComponent(address.trim())}`);
  }
  return `https://apis.map.qq.com/uri/v1/marker?marker=${parts.join(';')}&referer=${encodeURIComponent(referer)}`;
}

/**
 * 「查看全部点位」——腾讯地图没有多点的 URI 协议，
 * 所以退回网页版并带上中心点与缩放级别，让用户从同一片区开始看。
 */
export function tencentAreaUrl({ center, zoom, referer = DEFAULT_REFERER }: {
  center: LatLng;
  zoom: number;
  referer?: string;
}): string {
  const params = [
    `center=${fixed(center.lat)},${fixed(center.lng)}`,
    `zoom=${Math.round(zoom)}`,
    `referer=${encodeURIComponent(referer)}`,
  ];
  return `https://map.qq.com/?${params.join('&')}`;
}

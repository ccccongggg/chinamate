import { describe, expect, it } from 'vitest';
import {
  isInsideFrame,
  projectToPercent,
  straightLineKm,
  formatScale,
  scaleBarFor,
  type LatLng,
  type MapSize,
} from '@/ui/static-map/projection';
import { tencentAreaUrl, tencentMarkerUrl } from '@/ui/static-map/map-links';

/**
 * 静态图的两个纯函数必须锁住：
 * - 投影错了，气泡和底图错位，用户看到的是「编号指着马路对面」；
 * - 深链格式错了，按钮点了没反应，且线上很难发现（本地永远不点）。
 * 两者都不依赖网络与 DOM，适合放在这里做断言。
 */

const CENTER: LatLng = { lat: 39.991, lng: 116.3261 };
const SIZE: MapSize = { width: 600, height: 400 };
const ZOOM = 13;

describe('projectToPercent', () => {
  it('把中心点放在画面正中', () => {
    const center = projectToPercent(CENTER, ZOOM, SIZE, CENTER);
    expect(center.x).toBeCloseTo(50, 5);
    expect(center.y).toBeCloseTo(50, 5);
  });

  it('东边偏右、北边偏上（屏幕坐标 y 向下增长）', () => {
    const east = projectToPercent(CENTER, ZOOM, SIZE, { lat: CENTER.lat, lng: CENTER.lng + 0.01 });
    const north = projectToPercent(CENTER, ZOOM, SIZE, { lat: CENTER.lat + 0.01, lng: CENTER.lng });

    expect(east.x).toBeGreaterThan(50);
    expect(east.y).toBeCloseTo(50, 5);
    expect(north.y).toBeLessThan(50);
    expect(north.x).toBeCloseTo(50, 5);
  });

  it('缩放级别每加 1，偏移量翻倍', () => {
    const point = { lat: CENTER.lat, lng: CENTER.lng + 0.01 };
    const atZ13 = projectToPercent(CENTER, 13, SIZE, point).x - 50;
    const atZ14 = projectToPercent(CENTER, 14, SIZE, point).x - 50;
    expect(atZ14 / atZ13).toBeCloseTo(2, 3);
  });

  it('越界点被夹到画面边缘，并被标记为画面外', () => {
    const far = projectToPercent(CENTER, ZOOM, SIZE, { lat: 31.23, lng: 121.47 });
    expect(far.x).toBe(100);
    expect(far.y).toBe(100);
    expect(isInsideFrame(far)).toBe(false);
  });

  it('画面内的点不会被误判为越界', () => {
    const near = projectToPercent(CENTER, ZOOM, SIZE, { lat: CENTER.lat + 0.008, lng: CENTER.lng + 0.01 });
    expect(isInsideFrame(near)).toBe(true);
  });
});

describe('straightLineKm', () => {
  it('同一点距离为 0', () => {
    expect(straightLineKm(CENTER, CENTER)).toBe(0);
  });

  it('学校到首都机场约 25 公里', () => {
    const airport = { lat: 40.0525, lng: 116.6103 };
    expect(straightLineKm(CENTER, airport)).toBeGreaterThan(20);
    expect(straightLineKm(CENTER, airport)).toBeLessThan(30);
  });
});

describe('tencentMarkerUrl', () => {
  it('保留协义分隔符，坐标固定 6 位小数', () => {
    const url = tencentMarkerUrl({
      point: { lat: 39.9925, lng: 116.3375 },
      title: '五道口',
      address: '北京市海淀区五道口',
    });

    expect(url.startsWith('https://apis.map.qq.com/uri/v1/marker?')).toBe(true);
    expect(url).toContain('coord:39.992500,116.337500');
    // 分隔符必须是字面量 `;`，被编码成 %3B 后腾讯侧会解析失败。
    expect(url).toContain(';title:');
    expect(url).toContain(';addr:');
  });

  it('中文标题被正确编码，且不携带任何 Key', () => {
    const url = tencentMarkerUrl({ point: CENTER, title: '国际学生办公室' });
    expect(url).toContain(encodeURIComponent('国际学生办公室'));
    expect(url).not.toContain('key=');
  });

  it('没有地址时不拼接空的 addr', () => {
    const url = tencentMarkerUrl({ point: CENTER, title: 'Test' });
    expect(url).not.toContain('addr:');
  });
});

describe('tencentAreaUrl', () => {
  it('带上中心点与整数缩放级别', () => {
    const url = tencentAreaUrl({ center: CENTER, zoom: 13.4 });
    expect(url).toContain('center=39.991000,116.326100');
    expect(url).toContain('zoom=13');
  });
});

describe('scaleBarFor', () => {
  it('取整到好看的米数，且像素长度不超出给定上限', () => {
    const bar = scaleBarFor(13, CENTER.lat, 180);
    expect([1000, 2000]).toContain(bar.meters);
    expect(bar.px).toBeLessThanOrEqual(180);
    expect(bar.px).toBeGreaterThan(30);
  });

  it('放大一级，每像素代表的米数减半', () => {
    const z13 = scaleBarFor(13, CENTER.lat, 180);
    const z14 = scaleBarFor(14, CENTER.lat, 180);
    // 允许取整到不同档位，只比较「米数/像素」这个比例
    const metersPerPx13 = z13.meters / z13.px;
    const metersPerPx14 = z14.meters / z14.px;
    expect(metersPerPx13 / metersPerPx14).toBeCloseTo(2, 2);
  });

  it('比例尺文案按公里/米切换', () => {
    expect(formatScale(500)).toBe('500 m');
    expect(formatScale(2000)).toBe('2 km');
  });
});

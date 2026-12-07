import type { LatLng } from '@/ui/static-map/projection';

/**
 * 任务地点的参考数据（L1 静态图的数据源）。
 *
 * 三条自我约束，别破：
 * 1. **只画到片区**，不画到门牌。地图的职责是让新生看懂「大概在哪一带」，
 *    精确位置由「在地图中查看」交给手机上的地图 App——我们不承担导航责任，
 *    也不需要为此申请导航类资质。
 * 2. **坐标是公开地标的近似值**，仅用于示意，一律 `verified: false`。
 *    真实地址必须由学校住宿办/官方通知确认；界面上有对应提示，不要删。
 * 3. **不编数据**：没有路网就不要写「步行 12 分钟」，只写片区性质（校内 / 校外 / 地铁沿线）。
 *    步行时间需要路径规划接口（L3），那是下一步的事。
 */

export interface BilingualText {
  en: string;
  zh: string;
}

export interface PlacePoint {
  id: string;
  title: BilingualText;
  note: BilingualText;
  /** 传给腾讯地图深链的地址；留空时只按坐标标注。 */
  address?: string;
  lat: number;
  lng: number;
}

export interface PlaceGroup {
  taskId: string;
  center: LatLng;
  /** 静态图缩放级别：13 约等于「一个街道片区」，15 约等于「一栋楼周边」。 */
  zoom: number;
  verified: boolean;
  points: PlacePoint[];
}

const GROUPS: PlaceGroup[] = [
  {
    taskId: 'ut_06',
    // center 取四个点的包围盒中心（不是随手挑一个点）：缩放是按包围盒算的，
    // 中心一旦偏，包围盒就会顶到边上，最南的点会被底边切掉半截。
    center: { lat: 39.9875, lng: 116.32695 },
    zoom: 13,
    verified: false,
    points: [
      {
        id: 'campus-dorm',
        title: { en: 'On-campus dormitory area', zh: '校内宿舍区' },
        note: { en: 'Allocated by the housing office', zh: '由学校住宿办统一分配' },
        address: '清华大学紫荆公寓',
        lat: 39.9995,
        lng: 116.3266,
      },
      {
        id: 'wudaokou',
        title: { en: 'Wudaokou', zh: '五道口' },
        note: { en: 'Off-campus, metro line 13', zh: '校外 · 地铁 13 号线' },
        address: '北京市海淀区五道口',
        lat: 39.9925,
        lng: 116.3375,
      },
      {
        id: 'zhongguancun',
        title: { en: 'Zhongguancun', zh: '中关村' },
        note: { en: 'Off-campus, most listings here', zh: '校外 · 房源最集中的一带' },
        address: '北京市海淀区中关村',
        lat: 39.9836,
        lng: 116.3164,
      },
      {
        id: 'zhichunlu',
        title: { en: 'Zhichunlu', zh: '知春路' },
        note: { en: 'Off-campus, metro lines 10 / 13', zh: '校外 · 地铁 10 / 13 号线换乘' },
        address: '北京市海淀区知春路',
        lat: 39.9755,
        lng: 116.3236,
      },
    ],
  },
  {
    taskId: 'ut_01',
    center: { lat: 39.9995, lng: 116.3266 },
    zoom: 15,
    verified: false,
    points: [
      {
        id: 'iso-office',
        title: { en: 'International students office', zh: '国际学生办公室' },
        note: { en: 'Registration and residence permit', zh: '报到与居留许可办理' },
        address: '清华大学国际学生学者中心',
        lat: 39.9995,
        lng: 116.3266,
      },
    ],
  },
  {
    taskId: 'ut_07',
    center: { lat: 40.0525, lng: 116.6103 },
    zoom: 13,
    verified: false,
    points: [
      {
        id: 'pek-t3',
        title: { en: 'Beijing Capital Airport, Terminal 3', zh: '首都机场 T3 航站楼' },
        note: { en: 'Most international arrivals land here', zh: '多数国际航班在此抵达' },
        address: '北京首都国际机场 3 号航站楼',
        lat: 40.0525,
        lng: 116.6103,
      },
    ],
  },
  {
    taskId: 'ut_08',
    // 同上：机场与住处两点的连线中点。
    center: { lat: 40.026, lng: 116.46845 },
    zoom: 11,
    verified: false,
    points: [
      {
        id: 'arrival-airport',
        title: { en: 'Arrival airport', zh: '抵达机场' },
        note: { en: 'Where your route starts', zh: '路线的起点' },
        address: '北京首都国际机场 3 号航站楼',
        lat: 40.0525,
        lng: 116.6103,
      },
      {
        id: 'arrival-home',
        title: { en: 'Your accommodation', zh: '你的住处' },
        note: { en: 'Confirm the Chinese address before you fly', zh: '起飞前先确认中文地址' },
        address: '清华大学紫荆公寓',
        lat: 39.9995,
        lng: 116.3266,
      },
    ],
  },
];

const BY_TASK = new Map(GROUPS.map((group) => [group.taskId, group]));

/** 任务没有地点时返回 `undefined`，调用方据此整段不渲染。 */
export function placeGroupFor(taskId: string): PlaceGroup | undefined {
  return BY_TASK.get(taskId);
}

/** 深链标题统一用中文：给司机、路人、宿管看的是中文，不是英文。 */
export function localizeForMap(text: BilingualText): string {
  return text.zh;
}

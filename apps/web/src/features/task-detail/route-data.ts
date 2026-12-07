export interface RouteStop {
  zh: string;
  en: string;
  /** 0-100 的画布坐标，由下方 SVG 统一缩放。 */
  x: number;
  y: number;
}

export interface TaskRoute {
  zh: string;
  en: string;
  stops: RouteStop[];
}

/**
 * 需要「从一个地方到另一个地方」的任务，才配一条示意路线。
 *
 * 说明：这是**示意图**，不是导航——坐标只用于排出 1→2→3 的先后与走向，
 * 不代表真实经纬度。演示数据里没有地理字段，也不该为了好看去伪造精确位置。
 */
export const TASK_ROUTES: Record<string, TaskRoute> = {
  ut_08: {
    zh: '抵达当晚的典型走法',
    en: 'A typical arrival-night route',
    stops: [
      { zh: '机场到达层', en: 'Airport arrivals', x: 15, y: 74 },
      { zh: '地铁 / 机场大巴', en: 'Metro or airport bus', x: 49, y: 34 },
      { zh: '你的住处', en: 'Your accommodation', x: 84, y: 63 },
    ],
  },
};

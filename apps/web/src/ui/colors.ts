/**
 * 设计令牌（服务端安全：不 import 任何 MUI 模块）。
 *
 * 服务端组件（布局、落地页）只允许从这里取色值；`ui/theme.ts` 会再导出同一份常量，
 * 供客户端组件使用，避免两套色板漂移。
 */
export const colors = {
  paper: '#FAF8F3',
  surface: '#FFFFFF',
  celadon: '#0F5B4E',
  celadonSoft: '#E7F0EC',
  amber: '#C9812F',
  amberSoft: '#FBF0E1',
  ink: '#1B1A17',
  muted: '#6B6660',
  border: '#E8E3D9',
  danger: '#A33A2B',
  dangerSoft: '#FBEAE7',
  // 知乎品牌色：仅用于「来源标识」（来源卡、知识库页），不改变产品主色，
  // 否则绿色（华伴）与蓝色（知乎）会互相打架，用户分不清谁在说话。
  zhihu: '#0B6BCB',
  zhihuSoft: '#EAF2FE',
} as const;

export const radius = {
  card: 14,
  control: 12,
  pill: 999,
} as const;

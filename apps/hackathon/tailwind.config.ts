import type { Config } from 'tailwindcss';

/**
 * Tailwind 只负责 layout / spacing / typography 的原子类。
 * 颜色、圆角、阴影一律走 `src/ui/theme.ts`（MUI theme），避免两套设计体系漂移。
 * `preflight` 关闭：MUI 自带 CssBaseline，两套 reset 同时开启会互相覆盖。
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      spacing: {
        'safe-bottom': 'env(safe-area-inset-bottom)',
      },
      maxWidth: {
        content: '480px',
      },
      fontFamily: {
        sans: ['Inter', '"Noto Sans SC"', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;

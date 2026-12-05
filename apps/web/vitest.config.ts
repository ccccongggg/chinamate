import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * `@cm/web` 的单测配置。
 *
 * 只测纯函数（检索层、分词层、限流器），不拉起浏览器与 Next 运行时——
 * 这些逻辑才是「改一次阈值就悄悄跑偏」的高风险区，必须有独立的、可跑的断言。
 */
const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // 语料检索要算 IDF/PMI，本身就有计算量；给个宽裕的超时，别让 CI 偶发红。
    testTimeout: 30_000,
  },
  resolve: {
    alias: {
      '@': resolve(root, 'src'),
    },
  },
});

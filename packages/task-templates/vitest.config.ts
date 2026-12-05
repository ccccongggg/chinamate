import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

/**
 * 模板包只做内容校验，不需要覆盖率门禁（覆盖率门禁在 rule-engine）。
 *
 * `@cm/rule-engine` 直接指向源码：即使还没有执行 workspace install，
 * 测试也能跑起来（monorepo 内部包不需要独立构建产物）。
 */
export default defineConfig({
  resolve: {
    alias: {
      '@cm/rule-engine': fileURLToPath(new URL('../rule-engine/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.spec.ts'],
  },
});

import { defineConfig } from 'vitest/config';

/**
 * rule-engine 的测试配置。
 *
 * 覆盖率门禁对应架构文档 §11.1：
 * - 分支覆盖率 ≥ 90%（目标 95%）
 * - predicate.ts / state-machine.ts 行覆盖率 100%
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.spec.ts'],
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/**/*.ts'],
      // 纯类型模块与纯 re-export 模块不计入分母（无可执行分支）
      exclude: ['src/types.ts', 'src/index.ts'],
      thresholds: {
        branches: 90,
        functions: 90,
        lines: 90,
        statements: 90,
        // 架构文档 §11.1：predicate.ts / state-machine.ts 行覆盖率必须 100%。
        // 分支阈值保留 90 —— 少量分支是"类型/运行时防御兜底"，不值得为覆盖率硬造输入。
        'src/predicate.ts': {
          branches: 90,
          functions: 100,
          lines: 100,
          statements: 100,
        },
        'src/state-machine.ts': {
          branches: 90,
          functions: 100,
          lines: 100,
          statements: 100,
        },
      },
    },
  },
});

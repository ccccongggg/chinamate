/**
 * DEMO-ONLY：演示模式开关。
 *
 * 默认开启（让队友零配置就能看到完整前端）；设置 `NEXT_PUBLIC_DEMO_MODE=0`
 * 即关闭，走真实 API。删除演示数据时整个 `src/demo/` 目录可移除。
 *
 * 注意：Next.js 的 NEXT_PUBLIC_* 在构建时内联，改开关后需重新 build/start。
 */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE !== '0';

/**
 * `@cm/contracts` —— ChinaMate 契约单一来源。
 *
 * 所有跨包/跨端的数据形状只允许从这里导入；`apps/web` 与 `apps/api` 不得各自定义 DTO。
 * 分层规则（docs/02 §2.2）：本包只允许依赖 zod，禁止依赖 db / rule-engine / 任何 SDK。
 */
export * from './common.js';
export * from './errors.js';
export * from './profile.js';
export * from './plans.js';
export * from './tasks.js';
export * from './assistant.js';
export * from './notifications.js';
export * from './knowledge.js';

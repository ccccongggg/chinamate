/**
 * Drizzle schema barrel —— 所有表、枚举、自定义类型的唯一出口。
 *
 * `client.ts` 与 drizzle-kit 都只从这里读取 schema，保证"迁移生成"与"运行时查询"
 * 使用的是同一份定义。
 */
export * from './custom-types.js';
export * from './enums.js';
export * from './users.js';
export * from './config.js';
export * from './profile.js';
export * from './templates.js';
export * from './plans.js';
export * from './knowledge.js';
export * from './assistant.js';
export * from './notifications.js';
export * from './culture.js';

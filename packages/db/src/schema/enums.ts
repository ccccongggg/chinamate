/**
 * 全部 PostgreSQL 枚举集中定义。
 *
 * 集中而不分散的原因：同一个 pgEnum 在多张表复用（如 `verification_enum` 同时被
 * `schools` 与 `knowledge_sources` 使用），分散定义会在 generate 时产生同名类型冲突。
 */
import { pgEnum } from 'drizzle-orm/pg-core';

/** 任务状态（5 态）。completed / not_applicable 是用户终态。 */
export const taskStatusEnum = pgEnum('task_status_enum', [
  'needs_confirmation',
  'to_do',
  'in_progress',
  'completed',
  'not_applicable',
]);

/** 三态适用性。 */
export const applicabilityEnum = pgEnum('applicability_enum', ['applies', 'not_applies', 'needs_confirmation']);

/** 字段值来源（写入 meta 时必须显式传入）。 */
export const fieldSourceEnum = pgEnum('field_source_enum', ['user_input', 'system_inferred', 'imported', 'rule_derived']);

/** 置信状态。`inferred` 对规则引擎等价于 unknown。 */
export const confidenceEnum = pgEnum('confidence_enum', ['confirmed', 'inferred', 'unknown']);

/** 截止日期来源（可解释性）。 */
export const dueSourceEnum = pgEnum('due_source_enum', [
  'official',
  'template_default',
  'anchor_derived',
  'dependency_derived',
  'user_set',
]);

/** 模板生命周期。 */
export const templateStatusEnum = pgEnum('template_status_enum', ['draft', 'active', 'retired']);

/** 模板升级策略。 */
export const rolloutPolicyEnum = pgEnum('rollout_policy_enum', ['pin', 'upgrade_if_not_started']);

/** 内容核验状态。 */
export const verificationEnum = pgEnum('verification_enum', [
  'unverified',
  'pending_review',
  'verified',
  'stale',
  'deprecated',
]);

/** 风险级别。high 强制 requires_verified_source。 */
export const riskLevelEnum = pgEnum('risk_level_enum', ['high', 'medium', 'low']);

/** 通知记录状态。 */
export const notificationStatusEnum = pgEnum('notification_status_enum', [
  'scheduled',
  'sent',
  'read',
  'cancelled',
  'failed',
]);

/** 投递通道。 */
export const deliveryChannelEnum = pgEnum('delivery_channel_enum', ['in_app', 'web_push', 'email']);

/** 单通道投递状态。 */
export const deliveryStatusEnum = pgEnum('delivery_status_enum', ['pending', 'sent', 'failed', 'skipped', 'revoked']);

/** 消息角色。 */
export const messageRoleEnum = pgEnum('message_role_enum', ['user', 'assistant', 'system']);

/** 助手对话模式。 */
export const assistantModeEnum = pgEnum('assistant_mode_enum', ['free_qa', 'task_assist', 'translate']);

/** 文化内容分类。 */
export const cultureCategoryEnum = pgEnum('culture_category_enum', [
  'food',
  'festivals',
  'daily_culture',
  'city_discovery',
  'useful_chinese',
]);

/** 用户角色。 */
export const userRoleEnum = pgEnum('user_role_enum', ['student', 'admin', 'content_reviewer']);

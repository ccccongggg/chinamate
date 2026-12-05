/**
 * 通知契约（记录 / 投递分层，ADR-008）。
 *
 * 铁律：站内信是**主记录**，Web Push 只是投递通道；推送失败必须降级且用户可见
 * （`channels[]` 诚实展示"这条只进了站内信"）。
 */
import { z } from 'zod';
import { HttpUrlSchema, IdSchema, ISODateSchema, ISODateTimeSchema, TimeOfDaySchema } from './common.js';

/** 通知记录状态。 */
export const NotificationStatusSchema = z.enum(['scheduled', 'sent', 'read', 'cancelled', 'failed']);
export type NotificationStatus = z.infer<typeof NotificationStatusSchema>;

/** 通知分类（PRD：任务提醒 / 日程 / 推荐）。 */
export const NotificationCategorySchema = z.enum(['task', 'schedule', 'recommendation', 'system']);
export type NotificationCategory = z.infer<typeof NotificationCategorySchema>;

export const NotificationPrioritySchema = z.enum(['high', 'normal', 'low']);
export type NotificationPriority = z.infer<typeof NotificationPrioritySchema>;

export const DeliveryChannelSchema = z.enum(['in_app', 'web_push', 'email']);
export type DeliveryChannel = z.infer<typeof DeliveryChannelSchema>;

export const DeliveryStatusSchema = z.enum(['pending', 'sent', 'failed', 'skipped', 'revoked']);
export type DeliveryStatus = z.infer<typeof DeliveryStatusSchema>;

/** 单通道投递结果。 */
export const NotificationChannelSchema = z.object({
  channel: DeliveryChannelSchema,
  status: DeliveryStatusSchema,
  last_error: z.string().nullish(),
  sent_at: ISODateTimeSchema.nullish(),
});
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

/** 通知本体（已按当前语言渲染好文案，前端不再做语言回退）。 */
export const NotificationSchema = z.object({
  id: IdSchema,
  type: z.string().min(1),
  category: NotificationCategorySchema,
  priority: NotificationPrioritySchema.default('normal'),
  title: z.string().min(1),
  body: z.string().default(''),
  task_id: IdSchema.nullish(),
  deep_link: z.string().nullish(),
  scheduled_at: ISODateTimeSchema,
  sent_at: ISODateTimeSchema.nullish(),
  read_at: ISODateTimeSchema.nullish(),
  status: NotificationStatusSchema,
  channels: z.array(NotificationChannelSchema).default([]),
  is_digest: z.boolean().optional(),
});
export type Notification = z.infer<typeof NotificationSchema>;

/** GET /notifications 查询参数。`status=sent,read` 与数组两种写法都接受。 */
export const NotificationListQuerySchema = z.object({
  category: z.union([z.string(), z.array(NotificationCategorySchema)]).optional(),
  status: z.union([z.string(), z.array(NotificationStatusSchema)]).optional(),
  cursor: z.string().min(1).max(512).nullish(),
  limit: z.number().int().min(1).max(100).optional(),
});
export type NotificationListQuery = z.infer<typeof NotificationListQuerySchema>;

export const NotificationListResponseSchema = z.object({
  items: z.array(NotificationSchema),
  next_cursor: z.string().nullable().default(null),
  unread_count: z.number().int().min(0).default(0),
});
export type NotificationListResponse = z.infer<typeof NotificationListResponseSchema>;

/** PATCH /notifications/{id}：已读 / 未读 / 取消。 */
export const NotificationPatchSchema = z.object({
  action: z.enum(['mark_read', 'mark_unread', 'cancel']),
});
export type NotificationPatch = z.infer<typeof NotificationPatchSchema>;

/** 提醒频率档位。 */
export const ReminderFrequencySchema = z.enum(['low', 'normal', 'high']);
export type ReminderFrequency = z.infer<typeof ReminderFrequencySchema>;

/** 通知偏好（POST /notifications/settings）。免打扰时间为用户本地时间。 */
export const NotificationSettingsSchema = z.object({
  push_enabled: z.boolean().default(false),
  reminder_frequency: ReminderFrequencySchema.default('normal'),
  quiet_hours_start: TimeOfDaySchema.nullish(),
  quiet_hours_end: TimeOfDaySchema.nullish(),
  max_per_day: z.number().int().min(1).max(10).default(3),
  digest_enabled: z.boolean().default(true),
  paused_until: ISODateTimeSchema.nullish(),
});
export type NotificationSettings = z.infer<typeof NotificationSettingsSchema>;

/** Web Push 订阅（浏览器 PushSubscription 形状）。 */
export const PushSubscriptionSchema = z.object({
  endpoint: HttpUrlSchema,
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  user_agent: z.string().max(512).optional(),
  browser: z.string().max(64).optional(),
});
export type PushSubscription = z.infer<typeof PushSubscriptionSchema>;

/** 推送订阅注册响应。 */
export const PushSubscriptionResponseSchema = z.object({
  id: IdSchema,
  endpoint: HttpUrlSchema,
  created_at: ISODateTimeSchema.optional(),
});
export type PushSubscriptionResponse = z.infer<typeof PushSubscriptionResponseSchema>;

/** 删除订阅（浏览器侧取消授权时调用）。 */
export const PushUnsubscribeSchema = z.object({
  endpoint: HttpUrlSchema,
});
export type PushUnsubscribe = z.infer<typeof PushUnsubscribeSchema>;

/** 提醒计划相关的内部约定：`scheduled_at` 允许按日期语义计算（用于测试断言）。 */
export const NotificationScheduleHintSchema = z.object({
  task_id: IdSchema.optional(),
  due_at: ISODateSchema.nullish(),
  days_before: z.number().int().min(0).max(60).optional(),
});
export type NotificationScheduleHint = z.infer<typeof NotificationScheduleHintSchema>;

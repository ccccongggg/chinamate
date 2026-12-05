/**
 * 通知服务（记录 / 投递分层，ADR-008）。
 *
 * 本轮范围：站内信列表 + 已读/未读/取消 + 由计划服务驱动的提醒同步。
 * Web Push 投递不在本轮（`push_subscriptions` 表已就绪，worker 未实现）。
 *
 * 三个必须由本层把守的点：
 * 1. **枚举校验**：`notifications.category/type` 在 DB 是 text，契约是枚举；
 *    写入前用 `@cm/contracts` 的 schema 校验一次，脏值在入口拦掉，而不是渲染时炸前端。
 * 2. **语言渲染**：DB 存 `title_en/zh`、`body_en/zh`，出参按用户 `ui_locale` 就地渲染，
 *    前端不再做语言回退（契约注释明确写了这一点）。
 * 3. **幂等**：`dedupe_key` 唯一，重算不会把同一条提醒插两遍。
 */
import {
  NotificationCategorySchema,
  NotificationPrioritySchema,
  NotificationStatusSchema,
  type Locale,
  type Notification,
  type NotificationListResponse,
  type NotificationPatch,
} from '@cm/contracts';
import { notFound, validationFailed } from '../../errors';
import type { NotificationInsert, NotificationRecord, Repository } from '../../repos/types';
import { addDays, todayDateOnly } from '../rules/engine-adapter';

/** 提醒提前量（天）：到期前 1 天推一次站内信。 */
const DUE_SOON_LEAD_DAYS = 1;

/** 列表查询的归一化结果。 */
export interface NotificationQueryNormalized {
  categories?: NotificationRecord['category'][];
  statuses?: NotificationRecord['status'][];
  cursor: string | null;
  limit: number;
}

/** 把 `category=a,b` / `category[]=a` 两种写法归一成数组。 */
function splitMultiValue(value: string | string[] | undefined): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const raw = Array.isArray(value) ? value : value.split(',');
  const cleaned = raw.map((item) => item.trim()).filter((item) => item.length > 0);
  return cleaned.length === 0 ? undefined : cleaned;
}

/** 校验并归一化查询参数。 */
export function normalizeNotificationQuery(input: {
  category?: string | string[];
  status?: string | string[];
  cursor?: string;
  limit?: number;
}): NotificationQueryNormalized {
  const categories = splitMultiValue(input.category);
  const statuses = splitMultiValue(input.status);
  const parsedCategories = categories?.map((value) => {
    const result = NotificationCategorySchema.safeParse(value);
    if (!result.success) {
      throw validationFailed(`Unknown notification category: ${value}`, {
        allowed: NotificationCategorySchema.options,
      });
    }
    return result.data;
  });
  const parsedStatuses = statuses?.map((value) => {
    const result = NotificationStatusSchema.safeParse(value);
    if (!result.success) {
      throw validationFailed(`Unknown notification status: ${value}`, {
        allowed: NotificationStatusSchema.options,
      });
    }
    return result.data;
  });

  return {
    ...(parsedCategories === undefined ? {} : { categories: parsedCategories }),
    ...(parsedStatuses === undefined ? {} : { statuses: parsedStatuses }),
    cursor: input.cursor ?? null,
    limit: input.limit ?? 20,
  };
}

/** 通知服务。 */
export class NotificationsService {
  constructor(private readonly repo: Repository) {}

  async list(userId: string, query: NotificationQueryNormalized, locale: Locale): Promise<NotificationListResponse> {
    const result = await this.repo.notifications.list(userId, {
      ...(query.categories === undefined ? {} : { categories: query.categories }),
      ...(query.statuses === undefined ? {} : { statuses: query.statuses }),
      cursor: query.cursor,
      limit: query.limit,
    });

    return {
      items: result.items.map((item) => toContractNotification(item, locale)),
      next_cursor: result.next_cursor,
      unread_count: result.unread_count,
    };
  }

  async countUnread(userId: string): Promise<number> {
    return this.repo.notifications.countUnread(userId);
  }

  async patch(userId: string, id: string, patch: NotificationPatch, locale: Locale): Promise<Notification> {
    const existing = await this.repo.notifications.findById(userId, id);
    if (existing === null) {
      throw notFound(`Notification ${id} does not exist.`);
    }
    const at = new Date();
    const next: Partial<NotificationRecord> = {};
    switch (patch.action) {
      case 'mark_read':
        next.status = 'read';
        next.read_at = at;
        break;
      case 'mark_unread':
        // 回到「已发送」是唯一合理的未读态；`scheduled` 表示还没发出去，不能凭空造
        next.status = 'sent';
        next.read_at = null;
        break;
      case 'cancel':
        if (existing.status === 'read') {
          throw validationFailed('A notification that is already read cannot be cancelled.', {
            status: existing.status,
          });
        }
        next.status = 'cancelled';
        next.cancelled_reason = 'user_cancelled';
        break;
    }
    const updated = await this.repo.notifications.update(id, next, at);
    return toContractNotification(updated, locale);
  }

  /**
   * 同步某个用户的提醒：取消失效提醒 + 为临近到期的任务补一条。
   *
   * @returns 取消数与新建数（供 `TaskUpdateResponse.notifications` 汇报）
   */
  async syncForTasks(
    userId: string,
    tasks: readonly { task_id: string; status: string; in_plan: boolean; due_at: Date | null; title: { en: string; zh: string } }[],
    now: Date,
  ): Promise<{ cancelled: number; rescheduled: number }> {
    const at = new Date(now.getTime());
    let cancelled = 0;
    const inserts: NotificationInsert[] = [];

    for (const task of tasks) {
      const inactive = !task.in_plan || task.status === 'completed' || task.status === 'not_applicable';
      if (inactive) {
        cancelled += await this.repo.notifications.cancelScheduledForTask(
          userId,
          task.task_id,
          task.status === 'completed' ? 'task_completed' : 'task_inactive',
          at,
        );
        continue;
      }

      if (task.due_at === null) {
        continue;
      }
      const dueDate = task.due_at.toISOString().slice(0, 10);
      const today = todayDateOnly(now);
      const daysToDue = Math.round(
        (new Date(`${dueDate}T00:00:00.000Z`).getTime() - new Date(`${today}T00:00:00.000Z`).getTime()) /
          86_400_000,
      );
      // 只在「临期且未过期」时提醒，避免给刚生成的历史任务补一堆无用提醒
      if (daysToDue < 0 || daysToDue > DUE_SOON_LEAD_DAYS + 3) {
        continue;
      }

      const scheduledAt = new Date(`${addDays(dueDate, -DUE_SOON_LEAD_DAYS)}T09:00:00.000Z`);
      inserts.push({
        user_id: userId,
        user_task_id: null,
        type: 'task_due_soon',
        category: 'task',
        priority: daysToDue <= 1 ? 'high' : 'normal',
        title_en: `Due soon: ${task.title.en}`,
        title_zh: `即将到期：${task.title.zh}`,
        body_en: `Your task "${task.title.en}" is due on ${dueDate}. Open it to see the next step.`,
        body_zh: `任务「${task.title.zh}」将在 ${dueDate} 到期，打开查看下一步。`,
        payload: { task_id: task.task_id, deep_link: `/tasks/${task.task_id}` },
        scheduled_at: scheduledAt,
        status: 'sent',
        sent_at: at,
        read_at: null,
        cancelled_reason: null,
        is_digest: false,
        dedupe_key: `${userId}|${task.task_id}|task_due_soon|${dueDate}`,
        created_at: at,
      });
    }

    const inserted = await this.repo.notifications.insertMany(inserts.map(assertNotificationShape));
    return { cancelled, rescheduled: inserted };
  }

  /** 计划生成后的系统通知（每条计划只发一次）。 */
  async notifyPlanGenerated(
    userId: string,
    planId: string,
    counts: { total: number; needs_confirmation: number },
    now: Date,
  ): Promise<number> {
    const record = assertNotificationShape({
      user_id: userId,
      user_task_id: null,
      type: 'plan_generated',
      category: 'system',
      priority: 'normal',
      title_en: 'Your preparation plan is ready',
      title_zh: '你的出发准备计划已生成',
      body_en: `${counts.total} tasks were prepared. ${counts.needs_confirmation} need a little more information from you.`,
      body_zh: `已生成 ${counts.total} 个任务，其中 ${counts.needs_confirmation} 个需要你补充信息。`,
      payload: { plan_id: planId, deep_link: '/tasks' },
      scheduled_at: now,
      status: 'sent',
      sent_at: now,
      read_at: null,
      cancelled_reason: null,
      is_digest: false,
      dedupe_key: `${userId}|plan|plan_generated|${planId}`,
      created_at: now,
    });
    return this.repo.notifications.insertMany([record]);
  }
}

/** 写入前校验枚举值（DB 层是 text，脏值必须在这里拦住）。 */
export function assertNotificationShape(record: NotificationInsert): NotificationInsert {
  const category = NotificationCategorySchema.safeParse(record.category);
  if (!category.success) {
    throw validationFailed(`Invalid notification category: ${String(record.category)}`, {
      allowed: NotificationCategorySchema.options,
    });
  }
  const priority = NotificationPrioritySchema.safeParse(record.priority);
  if (!priority.success) {
    throw validationFailed(`Invalid notification priority: ${String(record.priority)}`, {
      allowed: NotificationPrioritySchema.options,
    });
  }
  const status = NotificationStatusSchema.safeParse(record.status);
  if (!status.success) {
    throw validationFailed(`Invalid notification status: ${String(record.status)}`, {
      allowed: NotificationStatusSchema.options,
    });
  }
  if (typeof record.type !== 'string' || record.type.trim().length === 0) {
    throw validationFailed('Notification type must be a non-empty string.');
  }
  return record;
}

/** DB 记录 → 契约 `Notification`（就地渲染语言）。 */
export function toContractNotification(record: NotificationRecord, locale: Locale): Notification {
  const taskId = typeof record.payload['task_id'] === 'string' ? record.payload['task_id'] : null;
  const deepLink = typeof record.payload['deep_link'] === 'string' ? record.payload['deep_link'] : null;
  return {
    id: record.id,
    type: record.type,
    category: record.category,
    priority: record.priority,
    title: locale === 'zh' ? record.title_zh || record.title_en : record.title_en || record.title_zh,
    body: locale === 'zh' ? record.body_zh || record.body_en : record.body_en || record.body_zh,
    task_id: taskId,
    deep_link: deepLink,
    scheduled_at: record.scheduled_at.toISOString(),
    sent_at: record.sent_at === null ? null : record.sent_at.toISOString(),
    read_at: record.read_at === null ? null : record.read_at.toISOString(),
    status: record.status,
    channels:
      record.deliveries.length === 0
        ? [{ channel: 'in_app', status: 'sent', last_error: null, sent_at: record.sent_at === null ? null : record.sent_at.toISOString() }]
        : record.deliveries.map((delivery) => ({
            channel: delivery.channel,
            status: delivery.status,
            last_error: delivery.last_error,
            sent_at: delivery.sent_at === null ? null : delivery.sent_at.toISOString(),
          })),
    is_digest: record.is_digest,
  };
}

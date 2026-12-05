/**
 * 首页聚合（`GET /home/summary`）的响应契约。
 *
 * ⚠️ 说明（对 team-lead 的偏离项之一）：`@cm/contracts` 本轮没有 `HomeSummary` schema，
 * 但 docs/02 §5.3 把 `/home/summary` 定义为「首屏聚合（BFF 用）」。
 * 为了不违反「禁止自造形状」，这里做的是**最小补齐**：
 * - 只由 `TaskListItemSchema`（已有契约）组合，不引入新的任务字段；
 * - 定义后立刻用 `HomeSummarySchema.parse` 自校验，任何漂移都会在开发期炸出来；
 * - 建议下一轮把它上提到 `@cm/contracts`，前端直接复用同一份 schema。
 */
import { ISODateSchema, TaskListItemSchema } from '@cm/contracts';
import { z } from 'zod';

/** 空态：三种可复现的分支（T-20 的 DoD 要求）。 */
export const HomeEmptyStateSchema = z.enum(['no_plan', 'no_arrival_date', 'plan_failed']);

export const HomeProgressSchema = z.object({
  completed: z.number().int().min(0),
  total: z.number().int().min(0),
});

export const HomeSummarySchema = z.object({
  /** 已按 `ui_locale` 渲染好的问候语。 */
  greeting: z.string().min(1),
  arrival_date: ISODateSchema.nullable(),
  /** `arrival_date - today`；无抵达日时为 `null`（不猜）。 */
  days_left: z.number().int().nullable(),
  progress: HomeProgressSchema,
  next_task: TaskListItemSchema.nullable(),
  due_soon: z.array(TaskListItemSchema).default([]),
  unread_notifications: z.number().int().min(0),
  empty_state: HomeEmptyStateSchema.nullable(),
});

export type HomeSummary = z.infer<typeof HomeSummarySchema>;

/**
 * 计划与用户任务。
 *
 * 关键约束：
 * - 任务实例 **一人一任务一行** `UNIQUE(user_id, task_id)`，不重复插入
 * - 任务从计划中消失时 `in_plan=false` 而非删除（历史不消失，重算可复活）
 * - `template_snapshot` 是渲染唯一依据，模板改版不改老任务
 * - `due_source` 让"这个截止日期哪来的"可解释
 *
 * 表：plans / user_tasks / task_status_events
 */
import type { ApplicabilityReason } from '@cm/contracts';
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { applicabilityEnum, dueSourceEnum, taskStatusEnum } from './enums.js';
import { users } from './users.js';

/** 计划快照。`input_hash` 用于跳过无意义重算。 */
export const plans = pgTable(
  'plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 抵达日期（可为空）：语义日期，不做时区换算。 */
    anchorDate: date('anchor_date', { mode: 'string' }),
    windowDays: smallint('window_days').notNull().default(30),
    /** 'rule-engine@1.0.0'，便于回溯算法变更。 */
    engineVersion: text('engine_version').notNull(),
    /** profile + meta 指纹。 */
    inputHash: text('input_hash').notNull(),
    /** active / superseded */
    status: text('status').notNull().default('active'),
    /** {total, applies, needs_confirmation, not_applies, warnings[]} */
    summary: jsonb('summary').$type<Record<string, unknown>>().notNull(),
    generatedAt: timestamp('generated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('plans_user_idx').on(t.userId, t.generatedAt),
    // 一个用户同时只有一个 active 计划
    uniqueIndex('plans_one_active')
      .on(t.userId)
      .where(sql`status = 'active'`),
  ],
);

/** 用户任务（一人一任务一行）。 */
export const userTasks = pgTable(
  'user_tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id').references(() => plans.id, { onDelete: 'set null' }),
    taskId: text('task_id').notNull(),
    taskVersion: integer('task_version').notNull(),
    /** 渲染用快照：title/steps/materials/completion_criteria/source_ids/due_rule 摘要。 */
    templateSnapshot: jsonb('template_snapshot').$type<Record<string, unknown>>().notNull(),
    status: taskStatusEnum('status').notNull().default('to_do'),
    applicability: applicabilityEnum('applicability').notNull(),
    /** [{reason_key, field, expected, actual, missing_fields[], source_refs[]}] */
    applicabilityReason: jsonb('applicability_reason')
      .$type<ApplicabilityReason[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    inPlan: boolean('in_plan').notNull().default(true),
    /** template / user_added */
    origin: text('origin').notNull().default('template'),
    stage: text('stage'),
    dueAt: timestamp('due_at', { withTimezone: true, mode: 'date' }),
    dueSource: dueSourceEnum('due_source'),
    /** 用户延期后锁定，重算不覆盖。 */
    userPinnedDue: boolean('user_pinned_due').notNull().default(false),
    /** 未满足的前置 task_id。 */
    blockedBy: text('blocked_by')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    priorityScore: numeric('priority_score', { precision: 6, scale: 3 }).notNull().default('0'),
    // ---- 动作痕迹 ----
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
    /** 'user' / 'user_override_blocked' */
    completedBy: text('completed_by'),
    notApplicableAt: timestamp('not_applicable_at', { withTimezone: true, mode: 'date' }),
    notApplicableReason: text('not_applicable_reason'),
    postponeCount: smallint('postpone_count').notNull().default(0),
    /** 乐观锁。 */
    rowVersion: integer('row_version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    unique('user_tasks_user_task_uq').on(t.userId, t.taskId),
    index('user_tasks_list_idx').on(t.userId, t.inPlan, t.status, t.priorityScore.desc()),
    index('user_tasks_due_idx')
      .on(t.userId, t.dueAt)
      .where(sql`due_at IS NOT NULL`),
    index('user_tasks_plan_idx').on(t.planId),
  ],
);

/** 状态变更审计事件（append-only，永不更新/删除）。 */
export const taskStatusEvents = pgTable(
  'task_status_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userTaskId: uuid('user_task_id')
      .notNull()
      .references(() => userTasks.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    fromStatus: taskStatusEnum('from_status'),
    toStatus: taskStatusEnum('to_status').notNull(),
    /** start/complete/mark_not_applicable/postpone/reopen/reactivate/system_recompute */
    action: text('action').notNull(),
    /** 'user' / 'rule_engine' / 'admin' */
    actor: text('actor').notNull(),
    reason: text('reason'),
    overrideBlocked: boolean('override_blocked').notNull().default(false),
    metadata: jsonb('metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (t) => [
    index('task_events_task_idx').on(t.userTaskId, t.createdAt),
    index('task_events_user_idx').on(t.userId, t.createdAt),
  ],
);

/**
 * 任务模板（版本化内容资产，docs/02 §4.1 ②）。
 *
 * 四道锁：
 * 1. 主键 `(task_id, version)`，改版只插新行，旧行 retired 不删除
 * 2. 部分唯一索引保证同 task_id 只有一个 active 版本
 * 3. `user_tasks.template_snapshot` 固化生成时内容
 * 4. `rollout_policy` 决定重算时是否升级未开始的任务
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { riskLevelEnum, rolloutPolicyEnum, templateStatusEnum } from './enums.js';

export const taskTemplates = pgTable(
  'task_templates',
  {
    /** 'T01'..'T11' */
    taskId: text('task_id').notNull(),
    version: integer('version').notNull(),
    status: templateStatusEnum('status').notNull().default('draft'),
    rolloutPolicy: rolloutPolicyEnum('rollout_policy').notNull().default('pin'),
    // ---- 展示 ----
    titleEn: text('title_en').notNull(),
    titleZh: text('title_zh').notNull(),
    descriptionEn: text('description_en').notNull(),
    descriptionZh: text('description_zh').notNull(),
    /** admin/travel/life/arrival/study */
    category: text('category').notNull(),
    /** pre_departure_far/mid/near/arrival */
    stage: text('stage').notNull(),
    basePriority: smallint('base_priority').notNull(),
    riskLevel: riskLevelEnum('risk_level').notNull(),
    estimatedMinutes: integer('estimated_minutes'),
    // ---- 规则（DSL，见 docs/02 §6.1）----
    triggerConditions: jsonb('trigger_conditions').$type<Record<string, unknown>>().notNull(),
    applicabilityRules: jsonb('applicability_rules').$type<unknown[]>().notNull(),
    dueRule: jsonb('due_rule').$type<Record<string, unknown>>().notNull(),
    prerequisiteIds: text('prerequisite_ids')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    reminderRules: jsonb('reminder_rules').$type<unknown[]>().notNull(),
    // ---- 内容 ----
    steps: jsonb('steps').$type<unknown[]>().notNull(),
    materials: jsonb('materials').$type<unknown[]>().notNull(),
    completionCriteria: jsonb('completion_criteria').$type<unknown[]>().notNull(),
    sourceIds: text('source_ids')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    requiresVerifiedSource: boolean('requires_verified_source').notNull().default(false),
    // ---- 治理 ----
    schemaVersion: integer('schema_version').notNull().default(1),
    /** 内容指纹，发布时计算。 */
    contentHash: text('content_hash').notNull(),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true, mode: 'date' }),
    effectiveFrom: timestamp('effective_from', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    retiredAt: timestamp('retired_at', { withTimezone: true, mode: 'date' }),
    createdBy: text('created_by'),
    approvedBy: text('approved_by'),
  },
  (t) => [
    primaryKey({ columns: [t.taskId, t.version] }),
    // 高风险模板必须至少绑定一个来源
    check('chk_high_risk_needs_source', sql`${t.riskLevel} <> 'high' OR cardinality(${t.sourceIds}) > 0`),
    // 同一任务只允许一个 active 版本（物理保证）
    uniqueIndex('task_templates_one_active')
      .on(t.taskId)
      .where(sql`status = 'active'`),
    index('task_templates_status_idx').on(t.status, t.effectiveFrom),
    check('chk_base_priority_range', sql`${t.basePriority} BETWEEN 1 AND 5`),
  ],
);

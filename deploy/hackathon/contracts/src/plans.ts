/**
 * 计划契约（规则引擎输出 → API → 前端）。
 *
 * 铁律：`applicability` / `due_at` / `due_source` / `priority_score` / `blocked_by`
 * 全部由规则引擎计算，前端只渲染，不得自行推断。
 */
import { z } from 'zod';
import { IdSchema, ISODateSchema, ISODateTimeSchema } from './common.js';

/** 三态适用性。`needs_confirmation` 是"信息不足，不猜"的显式表达。 */
export const ApplicabilitySchema = z.enum(['applies', 'not_applies', 'needs_confirmation']);
export type Applicability = z.infer<typeof ApplicabilitySchema>;

export const RiskLevelSchema = z.enum(['high', 'medium', 'low']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const TaskCategorySchema = z.enum(['admin', 'travel', 'life', 'arrival', 'study']);
export type TaskCategory = z.infer<typeof TaskCategorySchema>;

export const TaskStageSchema = z.enum([
  'pre_departure_far',
  'pre_departure_mid',
  'pre_departure_near',
  'arrival',
]);
export type TaskStage = z.infer<typeof TaskStageSchema>;

/**
 * 截止日期来源：可解释性的核心字段。
 * - official：官方明文规定
 * - template_default：模板默认偏移
 * - anchor_derived：由抵达日推算
 * - dependency_derived：由前置任务推算
 * - user_set：用户手动设定（postpone 后置 user_pinned_due）
 * - 'null'：无截止日期（契约冻结的字符串哨兵，见下方 DueSourceFieldSchema）
 */
export const DueSourceSchema = z.enum([
  'official',
  'user_set',
  'template_default',
  'anchor_derived',
  'dependency_derived',
  'null',
]);
export type DueSource = z.infer<typeof DueSourceSchema>;

/** 实际传输时的 due_source：既接受字符串哨兵 `'null'`，也接受 JSON `null`。 */
export const DueSourceFieldSchema = z.union([DueSourceSchema, z.null()]);
export type DueSourceField = z.infer<typeof DueSourceFieldSchema>;

/** 适用性原因：只返回 reason_key，不返回人话（文案由 i18n 层决定）。 */
export const ApplicabilityReasonSchema = z.object({
  reason_key: z.string().min(1),
  /** 触发该判定的字段（缺失或取值不符）。 */
  field: z.string().min(1).nullish(),
  expected: z.unknown().optional(),
  actual: z.unknown().optional(),
  /** 详情页用的细化分类（docs/02 §5.4.4）。 */
  kind: z.enum(['missing_info', 'policy', 'rule', 'dependency']).optional(),
  /** 缺失字段列表（kind=missing_info 时必有）。 */
  missing_fields: z.array(z.string()).optional(),
  /** 前端可见的下一步动作提示（如 complete_profile / view_sources）。 */
  action: z.string().min(1).optional(),
  source_refs: z.array(z.string()).optional(),
});
export type ApplicabilityReason = z.infer<typeof ApplicabilityReasonSchema>;

/** 计划生成请求。 */
export const PlanGenerateRequestSchema = z.object({
  /** true = 忽略 input_hash 命中，强制重算。 */
  force: z.boolean().default(false),
  reason: z.enum(['initial', 'profile_changed', 'manual_retry']).optional(),
  recompute_from: z.string().min(1).nullish(),
  expected_version: z.number().int().min(0).optional(),
});
export type PlanGenerateRequest = z.infer<typeof PlanGenerateRequestSchema>;

/** 计划中的单个任务（生成响应体）。 */
export const PlanTaskSchema = z.object({
  /**
   * user_task id（一人一任务一行）。
   *
   * ⚠️ 键名固定为 `id`：与 `TaskListItemSchema` / `TaskDetailSchema` 以及
   * docs/02 §5.4.2 的响应示例（`"id": "ut_01HX..."`）保持一致。
   *
   * **不要写成 `user_task_id`**：本 schema 是 zod 默认 strip 模式，未知键会被
   * **静默剔除**（HTTP 200、校验通过、前端却拿不到 id，详情页与 PATCH /tasks/{id}
   * 直接断链，日志干净）。这类问题比 400 难查一个数量级。
   * 引擎侧的 TS 属性名 `userTaskId` 不上线，映射时必须落到本键。
   */
  id: IdSchema.optional(),
  task_id: IdSchema,
  version: z.number().int().min(1),
  title: z.string().min(1),
  category: TaskCategorySchema,
  stage: TaskStageSchema,
  priority: z.number().int().min(1).max(5).optional(),
  priority_score: z.number().min(0).max(1),
  due_at: ISODateTimeSchema.nullable(),
  due_source: DueSourceFieldSchema,
  applicability: ApplicabilitySchema,
  applicability_reason: z.array(ApplicabilityReasonSchema).default([]),
  blocked_by: z.array(IdSchema).default([]),
  risk_level: RiskLevelSchema,
});
export type PlanTask = z.infer<typeof PlanTaskSchema>;

/** 计划警告：既允许纯文案，也允许结构化对象（docs/02 §5.4.2）。 */
export const PlanWarningDetailSchema = z.object({
  code: z.string().min(1),
  level: z.enum(['info', 'warning', 'error']),
  affected_task_ids: z.array(IdSchema).default([]),
  message: z.string().optional(),
});
export type PlanWarningDetail = z.infer<typeof PlanWarningDetailSchema>;

export const PlanWarningSchema = z.union([z.string(), PlanWarningDetailSchema]);
export type PlanWarning = z.infer<typeof PlanWarningSchema>;

/** 计划计数摘要。 */
export const PlanCountsSchema = z.object({
  total: z.number().int().min(0),
  applies: z.number().int().min(0),
  needs_confirmation: z.number().int().min(0),
  not_applies: z.number().int().min(0),
});
export type PlanCounts = z.infer<typeof PlanCountsSchema>;

/** POST /plans/generate 与 GET /plans/current 的响应。 */
export const PlanResponseSchema = z.object({
  plan_id: IdSchema,
  generated_at: ISODateTimeSchema,
  arrival_date: ISODateSchema.nullable(),
  /** 规划窗口：以抵达日为锚点的 30 天。 */
  window_days: z.number().int().min(1).max(365).default(30),
  engine_version: z.string().min(1).optional(),
  tasks: z.array(PlanTaskSchema),
  warnings: z.array(PlanWarningSchema).default([]),
  counts: PlanCountsSchema.optional(),
});
export type PlanResponse = z.infer<typeof PlanResponseSchema>;

/**
 * 任务契约（列表 / 详情 / 状态变更 / 延期）。
 *
 * 铁律（docs/02 §2.3）：`allowed_actions` 由服务端按状态机 + guard 计算返回，
 * 前端禁止自拼动作列表；状态只能通过 `action` 变更。
 */
import { z } from 'zod';
import { HttpUrlSchema, IdSchema, ISODateSchema, ISODateTimeSchema, PaginationSchema } from './common.js';
import { VerificationStatusSchema } from './knowledge.js';
import { ApplicabilityReasonSchema, ApplicabilitySchema, DueSourceFieldSchema, RiskLevelSchema, TaskCategorySchema, TaskStageSchema } from './plans.js';

/** 任务状态（5 态）。`not_applicable` 与 `completed` 是用户终态，重算不得改写。 */
export const TaskStatusSchema = z.enum(['needs_confirmation', 'to_do', 'in_progress', 'completed', 'not_applicable']);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

/**
 * 状态变更动作。
 * 契约冻结集合：start / complete / mark_not_applicable / reopen / postpone。
 * 另补 docs/02 §6.8 状态机必需的 confirm_applicable（补全信息后确认适用）与
 * reactivate（not_applicable → needs_confirmation），否则这两个合法迁移无法表达。
 */
export const TaskActionSchema = z.enum([
  'start',
  'complete',
  'mark_not_applicable',
  'reopen',
  'postpone',
  'confirm_applicable',
  'reactivate',
]);
export type TaskAction = z.infer<typeof TaskActionSchema>;

/**
 * 需要服务端校验 `confirmed: true` 的动作（PRD：误点代价高）。
 *
 * 注意：`@cm/rule-engine` 内有同集合的 `CONFIRMATION_REQUIRED_ACTIONS`
 * （引擎侧状态机 guard 用）。两者内容必须一致，但**不要再写第三份**：
 * 契约侧这份给 API 校验入参，引擎侧那份给状态机求值，职责不同。
 * 若将来要调整，两处同改，`pnpm check:refs` 之外需人工确认。
 */
export const ACTIONS_REQUIRING_CONFIRMATION = ['complete', 'mark_not_applicable', 'reopen', 'confirm_applicable'] as const;

/** 来源（详情页展示官方链接 + 核验状态 + 更新时间，T03 必需）。 */
export const TaskSourceSchema = z.object({
  source_id: z.string().min(1),
  title: z.string().min(1),
  url: HttpUrlSchema,
  publisher: z.string().min(1),
  last_verified_at: ISODateTimeSchema.nullable(),
  verification_status: VerificationStatusSchema,
  /** 高风险内容风险级别（详情页用于决定是否显示"待确认"条）。 */
  risk_level: RiskLevelSchema.optional(),
  /** 该来源是否适用于当前用户（scope 过滤结果）。 */
  applies_to_you: z.boolean().optional(),
  /**
   * 核验人。`'demo-seed'` 表示这是演示数据，前端必须渲染 "Demo data" 徽标
   * （UI 语义诚实：不能把 demo 的 verified 伪装成生产核验）。
   * 详情页来源卡片是用户唯一能看到高风险来源的地方，故此处必须透出。
   */
  verified_by: z.string().nullish(),
  /** 适用范围说明（如 "Applies to applicants in Nigeria"）。 */
  scope_note: z.string().nullish(),
  /** 引用片段（AI 引用时使用）。 */
  quote: z.string().optional(),
});
export type TaskSource = z.infer<typeof TaskSourceSchema>;

export const TaskStepSchema = z.object({
  order: z.number().int().min(1),
  text: z.string().min(1),
  help_key: z.string().nullish(),
});
export type TaskStep = z.infer<typeof TaskStepSchema>;

export const TaskMaterialSchema = z.object({
  item: z.string().min(1),
  required: z.boolean().default(true),
  note: z.string().nullish(),
});
export type TaskMaterial = z.infer<typeof TaskMaterialSchema>;

export const TaskCompletionCriterionSchema = z.object({
  key: z.string().min(1),
  text: z.string().min(1),
});
export type TaskCompletionCriterion = z.infer<typeof TaskCompletionCriterionSchema>;

/** 列表项。`has_unverified_source=true` 时前端必须显示"待核验"标记。 */
export const TaskListItemSchema = z.object({
  id: IdSchema,
  task_id: IdSchema,
  title: z.string().min(1),
  category: TaskCategorySchema,
  stage: TaskStageSchema,
  status: TaskStatusSchema,
  applicability: ApplicabilitySchema,
  priority_score: z.number().min(0).max(1),
  due_at: ISODateTimeSchema.nullable(),
  due_source: DueSourceFieldSchema,
  is_blocked: z.boolean().default(false),
  blocked_by: z.array(IdSchema).default([]),
  risk_level: RiskLevelSchema,
  has_unverified_source: z.boolean().default(false),
  row_version: z.number().int().min(0).default(1),
  updated_at: ISODateTimeSchema.optional(),
});
export type TaskListItem = z.infer<typeof TaskListItemSchema>;

/** 详情页的适用性解释（比列表多 kind / action）。 */
export const TaskApplicabilityExplanationSchema = z.object({
  reason_key: z.string().min(1),
  kind: z.enum(['missing_info', 'policy', 'rule', 'dependency']).default('rule'),
  missing_fields: z.array(z.string()).optional(),
  action: z.string().min(1).optional(),
  field: z.string().nullable().optional(),
  expected: z.unknown().optional(),
  actual: z.unknown().optional(),
});
export type TaskApplicabilityExplanation = z.infer<typeof TaskApplicabilityExplanationSchema>;

/** 详情。渲染以 `template_snapshot` 为准，不渲染当前模板（模板改版不改老任务）。 */
export const TaskDetailSchema = z.object({
  id: IdSchema,
  task_id: IdSchema,
  task_version: z.number().int().min(1),
  title: z.string().min(1),
  description: z.string().default(''),
  status: TaskStatusSchema,
  applicability: ApplicabilitySchema,
  applicability_explained: z.array(TaskApplicabilityExplanationSchema).default([]),
  steps: z.array(TaskStepSchema).default([]),
  materials: z.array(TaskMaterialSchema).default([]),
  completion_criteria: z.array(TaskCompletionCriterionSchema).default([]),
  sources: z.array(TaskSourceSchema).default([]),
  due_at: ISODateTimeSchema.nullable(),
  due_source: DueSourceFieldSchema,
  blocked_by: z.array(IdSchema).default([]),
  allowed_actions: z.array(z.string().min(1)).default([]),
  last_reviewed_at: ISODateTimeSchema.nullable().optional(),
  risk_level: RiskLevelSchema.optional(),
  user_pinned_due: z.boolean().optional(),
  postpone_count: z.number().int().min(0).optional(),
  row_version: z.number().int().min(0).default(1),
});
export type TaskDetail = z.infer<typeof TaskDetailSchema>;

/** 列表查询参数。`status=to_do,needs_confirmation` 与 `status[]=to_do` 两种写法都接受。 */
export const TaskListQuerySchema = z.object({
  status: z.union([z.string(), z.array(TaskStatusSchema)]).optional(),
  category: z.union([z.string(), z.array(TaskCategorySchema)]).optional(),
  stage: z.union([z.string(), z.array(TaskStageSchema)]).optional(),
  priority: z.union([z.string(), z.number(), z.array(z.number())]).optional(),
  sort: z.enum(['priority', 'due', 'created']).optional(),
  cursor: z.string().min(1).max(512).nullish(),
  limit: z.number().int().min(1).max(100).optional(),
  include_excluded: z.boolean().optional(),
});
export type TaskListQuery = z.infer<typeof TaskListQuerySchema>;

/** 列表响应：带 facets，供前端渲染筛选器计数。 */
export const TaskFacetsSchema = z
  .object({
    needs_confirmation: z.number().int().min(0).default(0),
    to_do: z.number().int().min(0).default(0),
    in_progress: z.number().int().min(0).default(0),
    completed: z.number().int().min(0).default(0),
    not_applicable: z.number().int().min(0).default(0),
  })
  .partial();
export type TaskFacets = z.infer<typeof TaskFacetsSchema>;

export const TaskListResponseSchema = z.object({
  items: z.array(TaskListItemSchema),
  next_cursor: z.string().nullable().default(null),
  facets: TaskFacetsSchema.optional(),
});
export type TaskListResponse = z.infer<typeof TaskListResponseSchema>;

/** PATCH /tasks/{id} 请求体。 */
export const StatusPatchSchema = z.object({
  action: TaskActionSchema,
  /** 期望的目标状态；服务端以状态机计算结果为准，不匹配即 409。 */
  status: TaskStatusSchema.optional(),
  expected_version: z.number().int().min(0).optional(),
  /** 需二次确认的动作必须为 true。 */
  confirmed: z.boolean().default(false),
  /** `complete` 时前置未完成，显式越过阻塞（记 override_blocked=true）。 */
  override: z.boolean().default(false),
  /** 兼容 docs/02 §5.4.5 的字段名。 */
  override_blocked: z.boolean().optional(),
  note: z.string().max(2000).nullish(),
  /** `mark_not_applicable` / `confirm_applicable` 必填原因或说明。 */
  reason: z.string().max(2000).nullish(),
});
export type StatusPatch = z.infer<typeof StatusPatchSchema>;

/** POST /tasks/{id}/postpone 请求体。`days` 与 `postpone_to` 至少给一个。 */
export const PostponeRequestSchema = z
  .object({
    days: z.number().int().min(1).max(30).optional(),
    postpone_to: ISODateSchema.optional(),
    reason: z.string().max(2000).nullish(),
    expected_version: z.number().int().min(0).optional(),
  })
  .refine((value) => value.days !== undefined || value.postpone_to !== undefined, {
    message: 'either days or postpone_to is required',
    path: ['days'],
  });
export type PostponeRequest = z.infer<typeof PostponeRequestSchema>;

/** 状态变更后的重算摘要：让前端能解释"为什么别的任务变了"。 */
export const ReplanSummarySchema = z.object({
  trigger: z.string().min(1),
  updated_task_ids: z.array(IdSchema).default([]),
  unlocked_task_ids: z.array(IdSchema).default([]),
  counts: TaskFacetsSchema.optional(),
});
export type ReplanSummary = z.infer<typeof ReplanSummarySchema>;

export const NotificationShiftSummarySchema = z.object({
  cancelled: z.number().int().min(0).default(0),
  rescheduled: z.number().int().min(0).default(0),
});
export type NotificationShiftSummary = z.infer<typeof NotificationShiftSummarySchema>;

/** PATCH /tasks/{id} 响应。 */
export const TaskUpdateResponseSchema = z.object({
  task: TaskDetailSchema,
  replan: ReplanSummarySchema.optional(),
  notifications: NotificationShiftSummarySchema.optional(),
});
export type TaskUpdateResponse = z.infer<typeof TaskUpdateResponseSchema>;

/** POST /tasks/{id}/postpone 响应。 */
export const PostponeResponseSchema = z.object({
  task: TaskDetailSchema,
  recalculated_dependents: z
    .array(
      z.object({
        task_id: IdSchema,
        due_at: ISODateTimeSchema.nullable(),
      }),
    )
    .default([]),
  rescheduled_notifications: z.number().int().min(0).default(0),
});
export type PostponeResponse = z.infer<typeof PostponeResponseSchema>;

/** 详情页 aggregate（GET /tasks/{id} 直接返回 TaskDetail）。 */
export type TaskApplicabilityReason = z.infer<typeof ApplicabilityReasonSchema>;

/** 列表查询的分页兜底（服务端解析 query 时复用）。 */
export const TaskListPaginationSchema = PaginationSchema;

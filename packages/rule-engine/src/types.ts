/**
 * @cm/rule-engine 的领域类型。
 *
 * 设计约束（架构文档 §6 / §11.1「rule-engine 纯净性」）：
 * - 本包是**纯函数包**：不读系统时间、不用随机数、不读环境变量、不做 IO。
 * - 本文件的类型全部是可 JSON 序列化的纯数据，方便做 `inputHash` 与快照测试。
 * - 时间一律通过 `EngineContext.now` 注入。
 */

/* -------------------------------------------------------------------------- */
/* 三值逻辑                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * 三值逻辑真值。
 *
 * `UNKNOWN` **不等于** `FALSE`：把 UNKNOWN 当 FALSE 会让「用户没填信息」变成
 * 「任务消失」，这是产品级事故（架构文档 §6.2）。
 */
export type Truth = 'TRUE' | 'FALSE' | 'UNKNOWN';

/* -------------------------------------------------------------------------- */
/* 字段与档案                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * 字段值的来源。
 *
 * - `user_confirmed`：用户明确确认（唯一可以作为事实参与判定的来源）
 * - `inferred`：系统推断 —— **判定时一律视为 UNKNOWN**
 * - `unknown`：未知/未填写
 */
export type Provenance = 'user_confirmed' | 'inferred' | 'unknown';

/** 带来源的字段值。 */
export interface FieldValue<T = unknown> {
  value: T | null;
  provenance: Provenance;
}

/** 全限定字段表：`profile.*` / `meta.*` / `config.*`。 */
export type FieldValueMap = Record<string, FieldValue>;

/** 任务状态快照，供 `task.<id>.<prop>` 字段与依赖判定使用。 */
export interface TaskStateSnapshot {
  status: TaskStatus;
  applicability?: Applicability;
  dueAt?: string | null;
}

/**
 * 档案快照 —— 规则求值的唯一输入之一。
 *
 * `fields` 使用**全限定键**（如 `profile.target_school_id`）。
 * 键不存在 与 键存在但 `value=null` 语义不同：
 * - 键不存在 → 字段引用无法解析 → 谓词求值为 UNKNOWN
 * - 键存在但 `value=null` → 「已知没有值」→ `exists` 可判定为 FALSE
 *
 * @example
 * ```ts
 * const profile: ProfileSnapshot = {
 *   userId: 'u_1',
 *   arrivalDate: '2027-08-20',
 *   fields: {
 *     'profile.target_school_id': { value: 'SCH_001', provenance: 'user_confirmed' },
 *     'profile.study_level': { value: null, provenance: 'unknown' },
 *   },
 * };
 * ```
 */
export interface ProfileSnapshot {
  userId: string;
  /** `profile.arrival_date` 的唯一事实源，`YYYY-MM-DD`；未知为 `null`。 */
  arrivalDate: string | null;
  fields: FieldValueMap;
  taskStates?: Record<string, TaskStateSnapshot>;
  timezone?: string | null;
}

/* -------------------------------------------------------------------------- */
/* 模板 DSL                                                                    */
/* -------------------------------------------------------------------------- */

/** 双语文本。英文为源语言（ADR-010）。 */
export interface LocalizedText {
  en: string;
  zh: string;
}

export type RiskLevel = 'low' | 'medium' | 'high';
export type TaskCategory = 'admin' | 'travel' | 'life' | 'arrival';
export type Stage = 'pre_departure_far' | 'pre_departure_mid' | 'pre_departure_near' | 'arrival';

/** 三态适用性。 */
export type Applicability = 'applies' | 'not_applies' | 'needs_confirmation';

/** 任务状态（PRD 7.2 + §6.8 状态机）。 */
export type TaskStatus =
  | 'needs_confirmation'
  | 'to_do'
  | 'in_progress'
  | 'completed'
  | 'not_applicable';

/** 优先级基数，3 = 最高（PRD 7「优先级」列映射：中→1 / 高→2 / 最高→3）。 */
export type PriorityBase = 1 | 2 | 3;

export type TemplateStatus = 'draft' | 'active' | 'retired';

/* ---------------------------- 谓词 ---------------------------------------- */

/** 8 个比较算子（团队约定）。 */
export type ComparisonOp =
  | 'eq'
  | 'neq'
  | 'in'
  | 'not_in'
  | 'gte'
  | 'lte'
  | 'exists'
  | 'truthy';

/** 操作数：标量或标量数组。 */
export type OperandScalar = string | number | boolean | null;
export type Operand = OperandScalar | OperandScalar[];

/** 字段比较。`field` 必须是全限定字段名（`profile.*` / `meta.*` / `task.*` / `derived.*` / `config.*`）。 */
export interface Comparison {
  op: ComparisonOp;
  field: string;
  value?: Operand;
}

/** 全部为真。 */
export interface AllPredicate {
  all: Predicate[];
}

/** 任一为真。 */
export interface AnyPredicate {
  any: Predicate[];
}

/** 逻辑非。 */
export interface NotPredicate {
  not: Predicate;
}

export type Predicate = Comparison | AllPredicate | AnyPredicate | NotPredicate;

/* ------------------------- 适用性规则 ------------------------------------- */

/**
 * 一条适用性规则。
 *
 * `reason_key` 必须是 i18n key —— 规则引擎**不返回人话文案**（架构文档 §6.1 硬约定 3）。
 * `applies` 规则的 `reason_key` 仅在该规则求值为 FALSE（即判定为不适用）时使用，
 * 因此写法上应表述为「缺少/不满足 X」。
 */
export interface ApplicabilityRuleDef {
  id: string;
  when: Predicate;
  verdict: Applicability;
  reason_key: string;
  missing_fields?: string[];
}

/* ---------------------------- 截止日规则 ---------------------------------- */

/**
 * 相对抵达日的偏移。
 * - `offset_days === 0` → `anchor_derived`（抵达当天，硬时点）
 * - `offset_days < 0` → `template_default`（抵达前 N 天，建议值）
 * - `offset_days > 0` → `anchor_derived`（抵达后 N 天）
 */
export interface AnchorOffsetDueRule {
  kind: 'anchor_offset';
  anchor: 'arrival_date';
  offset_days: number;
}

/**
 * 与抵达日无关的固定偏移（相对计划生成日）。
 *
 * 唯一不依赖锚点的规则：用于「无论何时加入都必须尽快做」的任务。
 * 由于会随生成日漂移，模板中应谨慎使用（当前 11 个模板均未使用）。
 */
export interface FixedOffsetDueRule {
  kind: 'fixed_offset';
  offset_days: number;
}

/** 相对前置任务的截止日（前置 due + offset）。 */
export interface AfterPrerequisiteDueRule {
  kind: 'after_prerequisite';
  prerequisite_id: string;
  offset_days: number;
}

/** 官方时限（只有来源已核验才能产出日期）。 */
export interface OfficialWindowDueRule {
  kind: 'official_window';
  source_id: string;
  days_before_anchor: number;
  tolerance_days?: number;
}

/** 无可靠依据 —— 不给日期，绝不伪造。 */
export interface UnknownDueRule {
  kind: 'unknown';
}

export type DueRule =
  | AnchorOffsetDueRule
  | FixedOffsetDueRule
  | AfterPrerequisiteDueRule
  | OfficialWindowDueRule
  | UnknownDueRule;

export type DueRuleKind = DueRule['kind'];

/* ---------------------------- 提醒规则 ------------------------------------ */

export type ReminderKind = 'before_due' | 'on_due' | 'after_due';
export type ReminderChannel = 'in_app' | 'push';

/** 提醒规则（DSL 的简化形态，求值在通知模块）。 */
export interface ReminderRule {
  id?: string;
  kind: ReminderKind;
  /** `before_due`/`after_due` 的天数；`on_due` 必须为 0。 */
  days: number;
  channel: ReminderChannel;
  /** 相似低优先级提醒是否可合并（PRD 8.3）。 */
  mergeable: boolean;
}

/* ------------------------------ 模板 -------------------------------------- */

export interface TemplateStep extends LocalizedText {
  help_key?: string | null;
}

export interface TemplateMaterial extends LocalizedText {
  required: boolean;
  note_key?: string | null;
}

export interface CompletionCriterion extends LocalizedText {
  key?: string;
}

/** 任务模板 V1 —— 唯一允许定义业务规则的地方。 */
export interface TemplateV1 {
  /** `^T(0[1-9]|1[0-9])$` */
  template_id: string;
  version: number;
  status?: TemplateStatus;
  title: LocalizedText;
  description: LocalizedText;
  category: TaskCategory;
  stage: Stage;
  risk_level: RiskLevel;
  priority_base: PriorityBase;
  /** 生成条件：FALSE 直接不生成（`inPlan=false`）。 */
  trigger_conditions: Predicate;
  applicability_rules: ApplicabilityRuleDef[];
  due_rule: DueRule;
  prerequisite_ids: string[];
  steps: TemplateStep[];
  materials: TemplateMaterial[];
  source_ids: string[];
  /** 高风险模板无已核验来源时强制降级为 `needs_confirmation`。 */
  requires_verified_source?: boolean;
  completion_criteria: CompletionCriterion[];
  reminder_rules: ReminderRule[];
  estimated_minutes?: number;
  last_reviewed_at?: string | null;
}

/* -------------------------------------------------------------------------- */
/* 计划生成                                                                    */
/* -------------------------------------------------------------------------- */

/** 截止日来源 6 档（架构文档 §6.5）。 */
export type DueSource =
  | 'official'
  | 'user_set'
  | 'template_default'
  | 'anchor_derived'
  | 'dependency_derived';

/** 无日期时为 `null`。 */
export type DueSourceOrNull = DueSource | null;

/** 一条适用性判定原因。只返回 key，不返回文案。 */
export interface ApplicabilityReason {
  ruleId: string;
  verdict: Applicability;
  /** i18n key（`reason.*`），**不是**人话文案。 */
  reasonKey: string;
  /** 需要用户补充的字段名（已去掉命名空间前缀，如 `study_level`）。 */
  missingFields: string[];
  /**
   * 触发本条判定的主字段（契约 `applicability_reason[].field`）。
   *
   * 只在"缺信息"场景有值；没有具体字段时**不出现该键**（契约里是 optional，
   * 传 `null` 会被 zod 的 `optional()` 拒绝，所以必须省略而不是给 null）。
   */
  field?: string;
}

/** 单个任务的决策结果。 */
export interface Decision {
  taskId: string;
  templateVersion: number;
  title: LocalizedText;
  category: TaskCategory;
  stage: Stage;
  riskLevel: RiskLevel;
  priorityBase: PriorityBase;
  applicability: Applicability;
  reasons: ApplicabilityReason[];
  /** 需要用户补充的字段名（已去掉命名空间前缀，如 `study_level`）。 */
  missingFields: string[];
  /** `YYYY-MM-DD`，无可靠依据时为 `null`。 */
  dueAt: string | null;
  dueSource: DueSourceOrNull;
  priorityScore: number;
  /** 未满足的前置任务 id 列表。 */
  blockedBy: string[];
  prerequisiteIds: string[];
  /** 是否进入计划（trigger 命中且未被排除）。 */
  inPlan: boolean;
  /** 模板定义顺序，用于稳定 tie-break。 */
  templateOrder: number;
  /**
   * 对应用户任务的 id（契约 `PlanTask.user_task_id`）。
   *
   * 引擎是纯函数、不知道数据库 id，因此 `evaluatePlan` 不填该字段；
   * 由调用方用 `attachUserTaskIds(decisions, existingTasks)` 补水（同样是纯函数）。
   */
  userTaskId?: string;
}

export type WarningCode =
  | 'NO_ARRIVAL_DATE'
  | 'WINDOW_ALREADY_PASSED'
  | 'OFFICIAL_SOURCE_UNVERIFIED'
  | 'HIGH_RISK_SOURCE_PENDING_REVIEW'
  | 'CLAMPED_AFTER_PREREQUISITE'
  | 'MISSING_PREREQUISITE_DUE'
  | 'TRIGGER_NOT_MET';

export interface EvaluationWarning {
  code: WarningCode;
  level: 'info' | 'warning' | 'error';
  taskIds: string[];
  /** i18n key（不是人话文案）。 */
  messageKey: string;
}

export interface PlanCounts {
  total: number;
  applies: number;
  needsConfirmation: number;
  notApplies: number;
  inPlan: number;
}

/** `evaluatePlan` 的输出。纯数据，可直接快照比对。 */
export interface PlanResult {
  decisions: Decision[];
  warnings: EvaluationWarning[];
  counts: PlanCounts;
  engineVersion: string;
  /** 对相同输入稳定、对任一输入字段敏感。 */
  inputHash: string;
}

/** 已存在的用户任务（重算输入）。 */
export interface ExistingTask {
  userTaskId: string;
  taskId: string;
  status: TaskStatus;
  applicability: Applicability;
  dueAt: string | null;
  dueSource: DueSourceOrNull;
  blockedBy: string[];
  priorityScore: number;
  /** 用户手动设置过截止日（`postpone` / 手工改期），重算不得覆盖。 */
  userPinnedDue: boolean;
}

/** `evaluatePlan` 的输入。 */
export interface PlanInput {
  profile: ProfileSnapshot;
  templates: TemplateV1[];
  existingTasks?: ExistingTask[];
}

/* -------------------------------------------------------------------------- */
/* 引擎上下文                                                                  */
/* -------------------------------------------------------------------------- */

export interface PriorityWeights {
  base: number;
  urgency: number;
  blocking: number;
  stage: number;
}

/** 权重覆盖（可只改其中一项）。 */
export type PriorityWeightsOverride = Partial<PriorityWeights>;

export interface PriorityConfig {
  /** 临近出发（≤ `nearDepartureDays`）时的权重。 */
  weightsNear: PriorityWeights;
  weightsFar: PriorityWeights;
  nearDepartureDays: number;
  /** 优先级基数上限（当前 3）。 */
  maxBase: number;
  /** 用于归一化「解锁下游数」。 */
  maxDownstream: number;
  /** 紧急度爬升窗口（默认 14 天）。 */
  urgencyWindowDays: number;
  needsConfirmationPenalty: number;
  blockedPenalty: number;
}

/** 部分覆盖配置（用于 `app_config` 灰度调参）。 */
export interface PriorityConfigOverride {
  weightsNear?: PriorityWeightsOverride;
  weightsFar?: PriorityWeightsOverride;
  nearDepartureDays?: number;
  maxBase?: number;
  maxDownstream?: number;
  urgencyWindowDays?: number;
  needsConfirmationPenalty?: number;
  blockedPenalty?: number;
}

/** 来源可用性索引（由调用方从 knowledge_sources 注入）。 */
export interface SourceAvailabilityIndex {
  verifiedSourceIds: string[];
}

/**
 * 引擎上下文。
 *
 * `now` 是**唯一**的时间入口：引擎内部不读系统时间。
 */
export interface EngineContext {
  now: string | Date;
  /** 规划窗口天数，默认 30（PRD 8.1）。 */
  windowDays?: number;
  /** 用户置顶的截止日：taskId → `YYYY-MM-DD`。 */
  pinnedDue?: Record<string, string>;
  sourceIndex?: SourceAvailabilityIndex;
  priorityConfig?: PriorityConfigOverride;
}

/* -------------------------------------------------------------------------- */
/* 状态机                                                                      */
/* -------------------------------------------------------------------------- */

/** 用户可执行的动作（契约 `TaskActionSchema` 的 7 个，不含 `system_*`）。 */
export type UserTaskAction =
  | 'start'
  | 'complete'
  | 'mark_not_applicable'
  | 'reopen'
  | 'postpone'
  | 'confirm_applicable'
  | 'reactivate';

/** 全部动作（7 个用户动作 + 2 个系统动作，对应 §6.8 的 13 条迁移）。 */
export type TaskAction = UserTaskAction | 'system_generate' | 'system_recompute';

export type TransitionFailureReason =
  | 'ILLEGAL_TRANSITION'
  | 'CONFIRMATION_REQUIRED'
  | 'PRECONDITION_BLOCKED';

export interface TransitionInput {
  /** `null` 表示任务尚不存在（仅 `system_generate` / `system_recompute` 合法）。 */
  from: TaskStatus | null;
  action: TaskAction;
  /** 系统动作的目标状态。 */
  to?: TaskStatus | null;
  /** 用户二次确认（`complete` / `mark_not_applicable` / `reopen` / `confirm_applicable` 必填）。 */
  confirmed?: boolean;
  /** `mark_not_applicable` 必填。 */
  reason?: string | null;
  /** 前置未完成时显式越过（留痕）。 */
  overrideBlocked?: boolean;
  blockedBy?: string[];
  /** `confirm_applicable` 时用于判断"是否仍有缺字段"（有则 422 `PROFILE_INCOMPLETE`）。 */
  missingFields?: string[];
  /** `postpone` 必填，必须晚于今天。 */
  postponeTo?: string | null;
  /** 今天（`YYYY-MM-DD`），用于校验 `postponeTo`。由调用方注入。 */
  today?: string;
  applicability?: Applicability;
}

export interface TransitionSuccess {
  ok: true;
  next: TaskStatus;
  /** 该迁移本身要求用户二次确认（服务端已校验 `confirmed === true`）。 */
  requiresConfirmation: boolean;
  /** 是否越过了未完成的前置（需要写 `completed_by='user_override_blocked'` 留痕）。 */
  overrodeBlocked: boolean;
  messageKey: string;
}

export interface TransitionFailure {
  ok: false;
  reason: TransitionFailureReason;
  messageKey: string;
  /** 前端可提示「仍要继续吗」。 */
  canOverride?: boolean;
  /** 当前状态下的合法**用户**动作（契约 `allowed_actions`，永远是 7 个动作的子集）。 */
  allowedActions: UserTaskAction[];
}

export type StateTransitionResult = TransitionSuccess | TransitionFailure;

/* -------------------------------------------------------------------------- */
/* 重算                                                                        */
/* -------------------------------------------------------------------------- */

export type ReplanTrigger =
  | 'arrival_date_changed'
  | 'prerequisite_not_applicable'
  | 'prerequisite_completed'
  | 'profile_changed'
  | 'postpone'
  | 'initial';

export interface TaskPatchSet {
  status?: TaskStatus;
  applicability?: Applicability;
  inPlan?: boolean;
  dueAt?: string | null;
  dueSource?: DueSourceOrNull;
  blockedBy?: string[];
  priorityScore?: number;
}

export interface TaskStatusEvent {
  action: string;
  from: TaskStatus | null;
  to: TaskStatus;
  reason: string;
}

/** 重算输出的补丁（纯数据，不碰数据库）。 */
export interface TaskPatch {
  userTaskId: string;
  taskId: string;
  /** `true` 表示需要新建用户任务。 */
  create: boolean;
  set: TaskPatchSet;
  events: TaskStatusEvent[];
}

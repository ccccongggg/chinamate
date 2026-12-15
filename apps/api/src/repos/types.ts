/**
 * Repository 契约（数据访问层唯一接口定义）。
 *
 * 分层规则（docs/02 §2.2）：service 只依赖本文件的接口，不依赖任何仓储实现。
 * 因此「内存仓储」与「Postgres 仓储」可以互换，而 service 与路由零改动。
 *
 * 记录形状说明：字段命名刻意与 `packages/db` 的 drizzle 列（snake_case）对齐，
 * 让 Postgres 仓储的实现几乎是「1:1 取值 + 转换」，不需要中间 DTO 层。
 */
import type {
  ApplicabilityReason,
  AssistantMode,
  Confidence,
  FieldSource,
  KnowledgeScope,
  Locale,
  NotificationCategory,
  NotificationPriority,
  NotificationStatus,
  RiskLevel,
  VerificationStatus,
} from '@cm/contracts';

/* -------------------------------------------------------------------------- */
/* 身份与会话                                                                  */
/* -------------------------------------------------------------------------- */

export type UserRole = 'student' | 'admin' | 'content_reviewer';

export interface UserRecord {
  id: string;
  email: string | null;
  role: UserRole;
  is_anonymous: boolean;
  email_verified_at: Date | null;
  created_at: Date;
  last_seen_at: Date | null;
  deleted_at: Date | null;
}

export interface SessionRecord {
  /** 即 `cm_sid` cookie 的值。 */
  id: string;
  user_id: string;
  user_agent: string | null;
  created_at: Date;
  last_used_at: Date;
  expires_at: Date;
}

/* -------------------------------------------------------------------------- */
/* 档案                                                                        */
/* -------------------------------------------------------------------------- */

/** 档案行（`user_profiles`）。`arrival_date` 用 `YYYY-MM-DD` 字符串，不做时区换算。 */
export interface ProfileRecord {
  user_id: string;
  ui_locale: Locale;
  ai_locale: Locale;
  nationality_code: string | null;
  current_country_code: string | null;
  current_city: string | null;
  target_city_id: string | null;
  target_school_id: string | null;
  arrival_date: string | null;
  study_level: string | null;
  program_type: string | null;
  visa_type: string | null;
  visa_status: string | null;
  accommodation_status: string | null;
  flight_status: string | null;
  timezone: string;
  onboarding_stage: number;
  onboarding_completed_at: Date | null;
  extra: Record<string, unknown>;
  row_version: number;
  created_at: Date;
  updated_at: Date;
}

/** 可写入档案主表的列（`PATCH /profile` 的落库集合）。 */
export type ProfileWritableValues = Partial<
  Pick<
    ProfileRecord,
    | 'ui_locale'
    | 'ai_locale'
    | 'nationality_code'
    | 'current_country_code'
    | 'current_city'
    | 'target_city_id'
    | 'target_school_id'
    | 'arrival_date'
    | 'study_level'
    | 'program_type'
    | 'visa_type'
    | 'visa_status'
    | 'accommodation_status'
    | 'flight_status'
    | 'timezone'
    | 'onboarding_stage'
    | 'onboarding_completed_at'
    | 'extra'
  >
>;

/** 字段级元信息（`profile_field_meta`）。 */
export interface ProfileFieldMetaRecord {
  user_id: string;
  field_name: string;
  source: FieldSource;
  confidence: Confidence;
  updated_at: Date;
  confirmed_at: Date | null;
  raw_input: string | null;
}

/* -------------------------------------------------------------------------- */
/* 计划与任务                                                                  */
/* -------------------------------------------------------------------------- */

export type PlanStatus = 'active' | 'superseded';

export interface PlanRecord {
  id: string;
  user_id: string;
  anchor_date: string | null;
  window_days: number;
  engine_version: string;
  input_hash: string;
  status: PlanStatus;
  /** `{total, applies, needs_confirmation, not_applies, in_plan, warnings[]}`。 */
  summary: Record<string, unknown>;
  generated_at: Date;
}

export type TaskStatusValue =
  | 'needs_confirmation'
  | 'to_do'
  | 'in_progress'
  | 'completed'
  | 'not_applicable';

export type ApplicabilityValue = 'applies' | 'not_applies' | 'needs_confirmation';

export type DueSourceValue =
  | 'official'
  | 'template_default'
  | 'anchor_derived'
  | 'dependency_derived'
  | 'user_set';

/**
 * 模板快照（`user_tasks.template_snapshot`）。
 *
 * 渲染唯一依据：模板改版不改老任务。因此这里存的是生成时刻的完整展示内容，
 * 而不是 task_id 引用。
 */
export interface TemplateSnapshot {
  task_id: string;
  version: number;
  title: { en: string; zh: string };
  description: { en: string; zh: string };
  category: string;
  stage: string;
  risk_level: RiskLevel;
  priority_base: number;
  estimated_minutes: number | null;
  steps: { en: string; zh: string; help_key: string | null }[];
  materials: { en: string; zh: string; required: boolean; note_key: string | null }[];
  completion_criteria: { en: string; zh: string; key: string | null }[];
  source_ids: string[];
  requires_verified_source: boolean;
  due_rule: { kind: string; offset_days: number | null; prerequisite_id: string | null };
  last_reviewed_at: string | null;
}

export interface UserTaskRecord {
  id: string;
  user_id: string;
  plan_id: string | null;
  task_id: string;
  task_version: number;
  template_snapshot: TemplateSnapshot;
  status: TaskStatusValue;
  applicability: ApplicabilityValue;
  applicability_reason: ApplicabilityReason[];
  in_plan: boolean;
  origin: 'template' | 'user_added';
  stage: string | null;
  due_at: Date | null;
  due_source: DueSourceValue | null;
  user_pinned_due: boolean;
  blocked_by: string[];
  priority_score: number;
  started_at: Date | null;
  completed_at: Date | null;
  completed_by: string | null;
  not_applicable_at: Date | null;
  not_applicable_reason: string | null;
  postpone_count: number;
  row_version: number;
  created_at: Date;
  updated_at: Date;
}

/** 一次任务写入要落库的字段集合（`apply` 语义：只覆盖出现的键）。 */
export interface TaskApplyValues {
  status?: TaskStatusValue;
  applicability?: ApplicabilityValue;
  applicability_reason?: ApplicabilityReason[];
  in_plan?: boolean;
  stage?: string | null;
  due_at?: Date | null;
  due_source?: DueSourceValue | null;
  user_pinned_due?: boolean;
  blocked_by?: string[];
  priority_score?: number;
  started_at?: Date | null;
  completed_at?: Date | null;
  completed_by?: string | null;
  not_applicable_at?: Date | null;
  not_applicable_reason?: string | null;
  postpone_count?: number;
  plan_id?: string | null;
  task_version?: number;
  template_snapshot?: TemplateSnapshot;
}

/** 状态事件写入输入（`task_status_events`，append-only）。 */
export interface TaskEventInput {
  user_task_id: string;
  user_id: string;
  from_status: TaskStatusValue | null;
  to_status: TaskStatusValue;
  action: string;
  actor: 'user' | 'rule_engine' | 'admin' | 'system';
  reason: string | null;
  override_blocked: boolean;
  metadata: Record<string, unknown>;
}

export interface TaskStatusEventRecord extends TaskEventInput {
  id: number;
  created_at: Date;
}

/**
 * 一条任务写入指令。
 *
 * `create=true` 表示新任务（`task_id` 尚不存在），否则按 `task_id` 定位更新。
 * 所有写入在同一事务内完成（Postgres 实现用 `withTx`；内存实现用同步块）。
 */
export interface TaskWrite {
  task_id: string;
  create: boolean;
  /** 新建任务时必须提供快照。 */
  snapshot?: TemplateSnapshot;
  apply: TaskApplyValues;
  events: Omit<TaskEventInput, 'user_task_id' | 'user_id'>[];
}

/** 计划生成/重算的一次性写入包（单事务）。 */
export interface PlanBundle {
  plan: Omit<PlanRecord, 'id'> & { id?: string };
  tasks: TaskWrite[];
}

export interface ApplyWritesResult {
  /** 实际发生变化的 `task_id`。 */
  changed_task_ids: string[];
  /** 因前置满足而解锁（`blocked_by` 由非空变空）的 `task_id`。 */
  unlocked_task_ids: string[];
}

/* -------------------------------------------------------------------------- */
/* 通知                                                                        */
/* -------------------------------------------------------------------------- */

export interface NotificationDeliveryRecord {
  channel: 'in_app' | 'web_push' | 'email';
  status: 'pending' | 'sent' | 'failed' | 'skipped' | 'revoked';
  last_error: string | null;
  sent_at: Date | null;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  user_task_id: string | null;
  /** `task_due_soon` / `prerequisite_nudge` / `plan_generated` / `system` 等。 */
  type: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title_en: string;
  title_zh: string;
  body_en: string;
  body_zh: string;
  payload: Record<string, unknown>;
  scheduled_at: Date;
  status: NotificationStatus;
  sent_at: Date | null;
  read_at: Date | null;
  cancelled_reason: string | null;
  is_digest: boolean;
  dedupe_key: string;
  deliveries: NotificationDeliveryRecord[];
  created_at: Date;
  updated_at: Date;
}

/** 新建通知输入（`dedupe_key` 命中已存在记录时不重复插入）。 */
export type NotificationInsert = Omit<
  NotificationRecord,
  'id' | 'created_at' | 'updated_at' | 'deliveries'
> & {
  deliveries?: NotificationDeliveryRecord[];
  /** 创建时间（种子数据固定时间用；缺省取 `scheduled_at`）。 */
  created_at?: Date;
};

export interface NotificationListFilter {
  categories?: NotificationCategory[];
  statuses?: NotificationStatus[];
  cursor?: string | null;
  limit: number;
}

export interface NotificationListResult {
  items: NotificationRecord[];
  next_cursor: string | null;
  unread_count: number;
}

/* -------------------------------------------------------------------------- */
/* 幂等                                                                        */
/* -------------------------------------------------------------------------- */

export interface IdempotencyRecord {
  user_id: string;
  key: string;
  endpoint: string;
  request_hash: string;
  response_status: number;
  response_body: unknown;
  created_at: Date;
  expires_at: Date;
}

/* -------------------------------------------------------------------------- */
/* 配置（城市 / 学校）                                                         */
/* -------------------------------------------------------------------------- */

export interface CityRecord {
  id: string;
  name_en: string;
  name_zh: string;
  country_code: string;
  timezone: string;
  is_active: boolean;
}

export interface SchoolRecord {
  id: string;
  city_id: string | null;
  name_en: string;
  name_zh: string;
  intl_office_url: string | null;
  verification_status: VerificationStatus;
  last_verified_at: Date | null;
  is_active: boolean;
}

/* -------------------------------------------------------------------------- */
/* 知识与文化                                                                  */
/* -------------------------------------------------------------------------- */

export interface KnowledgeSourceRecord {
  source_id: string;
  title: string;
  publisher: string;
  url: string;
  jurisdiction: string | null;
  risk_level: RiskLevel;
  applicable_scope: KnowledgeScope;
  scope_specificity: number;
  verification_status: VerificationStatus;
  last_verified_at: Date | null;
  verified_by: string | null;
  review_due_at: Date | null;
  lang: string;
  ingest_status: 'pending' | 'chunked' | 'failed';
  /** 检索用摘要（不对外暴露全文时用它填充 citation.quote）。 */
  summary_en: string;
  summary_zh: string;
  /** 来源层级 L1–L4；缺省视为 L2。 */
  source_tier?: 'L1' | 'L2' | 'L3' | 'L4';
  /** 来源类型标签。 */
  source_type?: string;
  /** 相互印证的独立官方来源数量。 */
  consensus_count?: number;
  /** 复核周期（天）。 */
  review_cycle_days?: number;
  /** 许可证 / 引用合规备注。 */
  license_note?: string;
  updated_at: Date;
}

export interface CultureArticleRecord {
  id: string;
  category: 'food' | 'festivals' | 'daily_culture' | 'city_discovery' | 'useful_chinese';
  scope: Record<string, string[]>;
  title_en: string;
  title_zh: string;
  summary_en: string;
  summary_zh: string;
  body_md_en: string;
  body_md_zh: string;
  tags: string[];
  related_task_ids: string[];
  source_url: string | null;
  status: 'draft' | 'published';
  published_at: Date | null;
  updated_at: Date;
}

export interface CultureListFilter {
  category?: CultureArticleRecord['category'];
  related_task_id?: string;
  city_id?: string;
  limit: number;
  cursor?: string | null;
}

/* -------------------------------------------------------------------------- */
/* 助手会话（conversations / messages）                                        */
/* -------------------------------------------------------------------------- */

/**
 * 会话行（`conversations`）。
 *
 * 设计：一个会话绑定一个用户，可选绑定一个任务（任务页内的追问）。
 * `last_message_at` 单独存一列，列表排序只读它，避免对 messages 做聚合。
 */
export interface ConversationRecord {
  id: string;
  user_id: string;
  task_id: string | null;
  mode: AssistantMode;
  ai_locale: Locale;
  title: string | null;
  created_at: Date;
  last_message_at: Date;
}

/** 会话内单条消息（`messages`）。`structured` 只对助手消息有值。 */
export interface ChatMessageRecord {
  id: string;
  conversation_id: string;
  user_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** 助手消息的结构化回答（原样落库，用于历史回放时保持引用与护栏）。 */
  structured: Record<string, unknown> | null;
  created_at: Date;
}

export interface ConversationCreateInput {
  user_id: string;
  task_id?: string | null;
  mode: AssistantMode;
  ai_locale: Locale;
  title?: string | null;
  at: Date;
}

export interface ConversationListFilter {
  /** 只看某个任务下的会话（任务详情页用）。 */
  task_id?: string | null;
  limit: number;
}

/* -------------------------------------------------------------------------- */
/* 身份 / 会话仓储                                                            */
/* -------------------------------------------------------------------------- */

export interface UserRepository {
  createAnonymous(input: { user_agent: string | null; at: Date }): Promise<UserRecord>;
  findById(id: string): Promise<UserRecord | null>;
  touchLastSeen(id: string, at: Date): Promise<void>;
}

export interface SessionRepository {
  create(input: { user_id: string; ttl_days: number; user_agent: string | null; at: Date }): Promise<SessionRecord>;
  /** 只返回未过期的会话。 */
  findValid(id: string, at: Date): Promise<SessionRecord | null>;
  touch(id: string, at: Date, expires_at: Date): Promise<void>;
  delete(id: string): Promise<void>;
}

/* -------------------------------------------------------------------------- */
/* 档案仓储                                                                    */
/* -------------------------------------------------------------------------- */

export interface ProfileRepository {
  get(user_id: string): Promise<ProfileRecord | null>;
  /** 不存在则建默认行（幂等）；默认值：en/en/Asia/Shanghai/row_version=1。 */
  ensure(user_id: string, at: Date): Promise<ProfileRecord>;
  /**
   * 部分更新：只覆盖 `values` 中出现的键，`row_version + 1`。
   *
   * @throws ApiError CONFLICT 当 `expected_version` 与当前版本不一致
   */
  update(
    user_id: string,
    values: ProfileWritableValues,
    options: { expected_version?: number; at: Date },
  ): Promise<ProfileRecord>;
  listFieldMeta(user_id: string): Promise<ProfileFieldMetaRecord[]>;
  upsertFieldMeta(entries: ProfileFieldMetaRecord[]): Promise<void>;
}

/* -------------------------------------------------------------------------- */
/* 计划 / 任务仓储                                                             */
/* -------------------------------------------------------------------------- */

export interface PlanTaskRepository {
  listTasks(user_id: string): Promise<UserTaskRecord[]>;
  findTaskByTaskId(user_id: string, task_id: string): Promise<UserTaskRecord | null>;
  findByUserTaskId(user_id: string, id: string): Promise<UserTaskRecord | null>;
  getPlan(id: string): Promise<PlanRecord | null>;
  getActivePlan(user_id: string): Promise<PlanRecord | null>;
  getLatestPlan(user_id: string): Promise<PlanRecord | null>;
  /**
   * 单事务写入：把旧 active 计划置为 superseded → 插入新计划 → 应用任务写入 → 追加事件。
   *
   * @returns 新建计划（含 `id`）与写入结果
   */
  savePlanBundle(bundle: PlanBundle, at: Date): Promise<{ plan: PlanRecord; result: ApplyWritesResult }>;
  /** 不换计划、只应用任务写入（状态变更 / 延期 / 重算）。 */
  applyWrites(
    user_id: string,
    writes: TaskWrite[],
    at: Date,
    options?: { plan_id?: string | null },
  ): Promise<ApplyWritesResult>;
  listEvents(user_id: string, user_task_id?: string): Promise<TaskStatusEventRecord[]>;
}

/* -------------------------------------------------------------------------- */
/* 通知仓储                                                                    */
/* -------------------------------------------------------------------------- */

export interface NotificationRepository {
  list(user_id: string, filter: NotificationListFilter): Promise<NotificationListResult>;
  countUnread(user_id: string): Promise<number>;
  findById(user_id: string, id: string): Promise<NotificationRecord | null>;
  insertMany(records: NotificationInsert[]): Promise<number>;
  update(id: string, patch: Partial<NotificationRecord>, at: Date): Promise<NotificationRecord>;
  /** 取消某任务下仍为 `scheduled` 的提醒（任务完成/离开计划时）。 */
  cancelScheduledForTask(user_id: string, task_id: string, reason: string, at: Date): Promise<number>;
}

/* -------------------------------------------------------------------------- */
/* 幂等仓储                                                                    */
/* -------------------------------------------------------------------------- */

export interface IdempotencyRepository {
  get(user_id: string, endpoint: string, key: string): Promise<IdempotencyRecord | null>;
  save(record: IdempotencyRecord): Promise<void>;
}

/* -------------------------------------------------------------------------- */
/* 只读配置 / 知识 / 文化仓储                                                  */
/* -------------------------------------------------------------------------- */

export interface ConfigRepository {
  listCities(): Promise<CityRecord[]>;
  listSchools(): Promise<SchoolRecord[]>;
}

export interface KnowledgeRepository {
  getSource(source_id: string): Promise<KnowledgeSourceRecord | null>;
  listSources(): Promise<KnowledgeSourceRecord[]>;
}

export interface CultureRepository {
  listArticles(filter: CultureListFilter): Promise<{ items: CultureArticleRecord[]; next_cursor: string | null }>;
  getArticle(id: string): Promise<CultureArticleRecord | null>;
}

/* -------------------------------------------------------------------------- */
/* 助手会话仓储                                                                */
/* -------------------------------------------------------------------------- */

/**
 * 会话仓储。
 *
 * 所有读方法都带 `user_id`：会话是用户私有数据，越权读必须在仓储层就被拦住，
 * 不能依赖路由层记得校验（漏一次就是数据泄露）。
 */
export interface ConversationRepository {
  create(input: ConversationCreateInput): Promise<ConversationRecord>;
  /** 越权或不存在都返回 `null`（不区分，避免探测他人会话是否存在）。 */
  findById(user_id: string, id: string): Promise<ConversationRecord | null>;
  /** 按 `last_message_at` 倒序。 */
  list(user_id: string, filter: ConversationListFilter): Promise<ConversationRecord[]>;
  /** 追加消息并推进 `last_message_at`（同一事务语义）。 */
  appendMessages(records: ChatMessageRecord[], at: Date): Promise<void>;
  /** 按 `created_at` 升序（对话回放顺序）。 */
  listMessages(user_id: string, conversation_id: string, limit: number): Promise<ChatMessageRecord[]>;
}

/* -------------------------------------------------------------------------- */
/* 聚合仓储                                                                    */
/* -------------------------------------------------------------------------- */

/** 服务层唯一依赖的仓储聚合类型。 */
export interface Repository {
  readonly kind: 'memory' | 'postgres';
  readonly users: UserRepository;
  readonly sessions: SessionRepository;
  readonly profiles: ProfileRepository;
  readonly plans: PlanTaskRepository;
  readonly notifications: NotificationRepository;
  readonly idempotency: IdempotencyRepository;
  readonly config: ConfigRepository;
  readonly knowledge: KnowledgeRepository;
  readonly culture: CultureRepository;
  readonly conversations: ConversationRepository;
  /** 启动自检（`/health` 用）。 */
  ping(): Promise<boolean>;
}

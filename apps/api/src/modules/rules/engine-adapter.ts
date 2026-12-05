/**
 * 规则引擎适配层 —— **全仓库唯一 import `@cm/rule-engine` 的文件**。
 *
 * 为什么集中在一处（docs/02 §2.2 分层规则 + ADR-003 修订）：
 * - 引擎是纯函数包，它的类型命名（`Decision` / `TaskPatch` / `ApplicabilityReason`）
 *   与对外契约（`PlanTask` / `TaskDetail`）刻意不同。若让 service 直接 import 引擎，
 *   契约与引擎的差异会渗透到各业务文件里，改一处要改十处。
 * - 这里做三件翻译：**结构翻译**（快照/快照反向）、**命名翻译**（engine reason → 契约 reason）、
 *   **数据归一化**（`due_source` 的字符串 `'null'` → JSON `null`、日期 → ISO 时间点）。
 *
 * 同时本文件也是模板的唯一加载点：`loadTemplates()` 在启动时跑一遍
 * `parseTemplate()`，模板写坏会立刻抛错（fail fast），不会产出半坏任务。
 */
import { createHash } from 'node:crypto';
import type {
  ApplicabilityReason as ContractApplicabilityReason,
  Locale,
  RiskLevel,
} from '@cm/contracts';
import {
  ENGINE_VERSION,
  allowedActions as engineAllowedActions,
  assertTransition as engineAssertTransition,
  evaluatePlan as engineEvaluatePlan,
  parseTemplate,
  replan as engineReplan,
  type Decision,
  type DueSource as EngineDueSource,
  type EngineContext,
  type ExistingTask,
  type PlanInput,
  type PlanResult,
  type ProfileSnapshot,
  type ReplanTrigger,
  type SourceAvailabilityIndex,
  type StateTransitionResult,
  type TaskAction as EngineTaskAction,
  type TaskPatch,
  type TaskStatus as EngineTaskStatus,
  type TemplateV1,
  type TransitionInput,
} from '@cm/rule-engine';
import type { ReplanOptions } from '@cm/rule-engine';
import type {
  ApplicabilityValue,
  DueSourceValue,
  ProfileFieldMetaRecord,
  ProfileRecord,
  TaskStatusValue,
  TemplateSnapshot,
  UserTaskRecord,
} from '../../repos/types';
import { TEMPLATES } from '@cm/task-templates';

/**
 * 引擎类型的**再导出**（转口贸易）。
 *
 * 目的是让「只有本文件 import `@cm/rule-engine`」这条约束在物理上成立：
 * service 需要 `Decision` / `ReplanTrigger` 等类型时，从这里拿，而不是自己 import 引擎。
 * 好处是将来引擎换版本或换实现，只需要改本文件。
 */
export type { Decision, EvaluationWarning, PlanResult, ReplanTrigger, TaskPatch } from '@cm/rule-engine';

/** 对外可执行的用户动作（契约 `TaskActionSchema` 的 7 个，排除 system_*）。 */
export const CONTRACT_TASK_ACTIONS = [
  'start',
  'complete',
  'mark_not_applicable',
  'reopen',
  'postpone',
  'confirm_applicable',
  'reactivate',
] as const;

export type ContractTaskAction = (typeof CONTRACT_TASK_ACTIONS)[number];

/* -------------------------------------------------------------------------- */
/* 模板                                                                        */
/* -------------------------------------------------------------------------- */

let templateCache: TemplateV1[] | null = null;

/**
 * 加载并校验全部模板（进程内缓存）。
 *
 * @throws Error 任一模板不符合 DSL（含高风险模板缺来源、依赖成环等）
 */
export function loadTemplates(): TemplateV1[] {
  if (templateCache !== null) {
    return templateCache;
  }
  const parsed = TEMPLATES.map((template) => parseTemplate(template));
  // 契约要求 task_id 唯一；重复会让 user_tasks 的唯一键语义失真
  const ids = new Set<string>();
  for (const template of parsed) {
    if (ids.has(template.template_id)) {
      throw new Error(`[cm/api] duplicate template_id: ${template.template_id}`);
    }
    ids.add(template.template_id);
  }
  templateCache = parsed.sort((left, right) => left.template_id.localeCompare(right.template_id));
  return templateCache;
}

/** 按 task_id 取模板。 */
export function getTemplate(taskId: string): TemplateV1 | null {
  return loadTemplates().find((template) => template.template_id === taskId) ?? null;
}

/** 引擎版本（写入 `plans.engine_version`）。 */
export const ENGINE_VERSION_STRING = ENGINE_VERSION;

/** 把模板压成渲染用快照（`user_tasks.template_snapshot`）。 */
export function toTemplateSnapshot(template: TemplateV1): TemplateSnapshot {
  const dueRule = template.due_rule;
  let offsetDays: number | null = null;
  let prerequisiteId: string | null = null;
  switch (dueRule.kind) {
    case 'anchor_offset':
      offsetDays = dueRule.offset_days;
      break;
    case 'fixed_offset':
      offsetDays = dueRule.offset_days;
      break;
    case 'after_prerequisite':
      offsetDays = dueRule.offset_days;
      prerequisiteId = dueRule.prerequisite_id;
      break;
    case 'official_window':
      offsetDays = -dueRule.days_before_anchor;
      break;
    case 'unknown':
      break;
  }

  return {
    task_id: template.template_id,
    version: template.version,
    title: { ...template.title },
    description: { ...template.description },
    category: template.category,
    stage: template.stage,
    risk_level: template.risk_level as RiskLevel,
    priority_base: template.priority_base,
    estimated_minutes: template.estimated_minutes ?? null,
    steps: template.steps.map((step) => ({ en: step.en, zh: step.zh, help_key: step.help_key ?? null })),
    materials: template.materials.map((material) => ({
      en: material.en,
      zh: material.zh,
      required: material.required,
      note_key: material.note_key ?? null,
    })),
    completion_criteria: template.completion_criteria.map((criterion) => ({
      en: criterion.en,
      zh: criterion.zh,
      key: criterion.key ?? null,
    })),
    source_ids: [...template.source_ids],
    requires_verified_source: template.requires_verified_source === true,
    due_rule: { kind: dueRule.kind, offset_days: offsetDays, prerequisite_id: prerequisiteId },
    last_reviewed_at: template.last_reviewed_at ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* 档案快照（DB 行 → 引擎输入）                                                */
/* -------------------------------------------------------------------------- */

/** 参与规则判定的档案字段（全限定键 → 主表列名）。导出供字段一致性门禁使用。 */
export const PROFILE_FIELD_MAP: ReadonlyArray<readonly [string, keyof ProfileRecord]> = [
  ['profile.nationality_code', 'nationality_code'],
  ['profile.current_country_code', 'current_country_code'],
  ['profile.current_city', 'current_city'],
  ['profile.target_city_id', 'target_city_id'],
  ['profile.target_school_id', 'target_school_id'],
  ['profile.arrival_date', 'arrival_date'],
  ['profile.study_level', 'study_level'],
  ['profile.program_type', 'program_type'],
  ['profile.visa_type', 'visa_type'],
  ['profile.visa_status', 'visa_status'],
  ['profile.accommodation_status', 'accommodation_status'],
  ['profile.flight_status', 'flight_status'],
  ['profile.ui_locale', 'ui_locale'],
  ['profile.ai_locale', 'ai_locale'],
  ['profile.timezone', 'timezone'],
];

/**
 * 模板谓词用的字段名与 DB 列名并不一致（同一类跨文件字符串契约问题，
 * 与 source_id 的 `SRC-*` vs `SRC_*` 同源）。例如模板写 `profile.nationality`，
 * 而主表列是 `nationality_code`；另有 3 个渐进式采集字段只存在于 extra。
 * 不做这层别名，11 个任务会全部停在 needs_confirmation，主链路一条都走不通。
 * 导出供字段一致性门禁使用。
 */
export const PROGRESSIVE_ALIASES: ReadonlyArray<{
  qualified: string;
  extraKey: string;
  metaKey: string;
  fallbackColumn: keyof ProfileRecord | null;
}> = [
  { qualified: 'profile.nationality', extraKey: 'nationality', metaKey: 'nationality', fallbackColumn: 'nationality_code' },
  { qualified: 'profile.current_country', extraKey: 'current_location', metaKey: 'current_location', fallbackColumn: 'current_country_code' },
  { qualified: 'profile.plan_to_study_in_china', extraKey: 'plan_to_study_in_china', metaKey: 'plan_to_study_in_china', fallbackColumn: null },
  { qualified: 'profile.has_admission_offer', extraKey: 'has_admission_offer', metaKey: 'has_admission_offer', fallbackColumn: null },
  { qualified: 'profile.passport_valid_6m', extraKey: 'passport_valid_6m', metaKey: 'passport_valid_6m', fallbackColumn: null },
];

/** 已存在任务的当前状态（供 `task.<id>.status` 谓词使用）。 */
const TASK_STATES_STATUS: Readonly<Record<TaskStatusValue, EngineTaskStatus>> = {
  needs_confirmation: 'needs_confirmation',
  to_do: 'to_do',
  in_progress: 'in_progress',
  completed: 'completed',
  not_applicable: 'not_applicable',
};

/**
 * 这些列在 DB 里是 text，默认值是字符串 `'unknown'`，语义上等于「没有值」。
 *
 * 必须在这里归一成 `null`：否则谓词 `not exists profile.visa_status` 会因为
 * 「字符串 'unknown' 存在」而判 FALSE，导致「缺信息 → 待确认」这条安全侧逻辑失效
 * （任务会被误判为适用，用户看到的是确定结论）。
 */
const UNKNOWN_AS_NULL_FIELDS = new Set(['visa_status', 'accommodation_status', 'flight_status']);

/**
 * 构造引擎所需的档案快照。
 *
 * 关键语义（docs/02 §4.1 ①）：**`confidence='inferred'` 的值对规则引擎等价于 unknown**。
 * 主表存值、`profile_field_meta` 存可信度，这里合成 `provenance`，规则层不重复判断。
 *
 * @param profile 档案主表行
 * @param metaRows 字段级元信息
 * @param existingTasks 已存在的用户任务（用于 `task.*` 谓词与依赖判定）
 */
export function buildProfileSnapshot(
  profile: ProfileRecord,
  metaRows: readonly ProfileFieldMetaRecord[],
  existingTasks: readonly UserTaskRecord[],
): ProfileSnapshot {
  const metaByField = new Map(metaRows.map((row) => [row.field_name, row]));

  const fields: ProfileSnapshot['fields'] = {};
  for (const [qualified, column] of PROFILE_FIELD_MAP) {
    const fieldName = qualified.slice('profile.'.length);
    const meta = metaByField.get(fieldName);
    const rawValue = profile[column];
    const normalized = rawValue === undefined ? null : (rawValue as string | null);
    const value = UNKNOWN_AS_NULL_FIELDS.has(fieldName) && normalized === 'unknown' ? null : normalized;
    let provenance: ProfileSnapshot['fields'][string]['provenance'];
    if (meta === undefined) {
      provenance = 'unknown';
    } else if (meta.confidence === 'confirmed') {
      provenance = 'user_confirmed';
    } else if (meta.confidence === 'inferred') {
      provenance = 'inferred';
    } else {
      provenance = 'unknown';
    }
    fields[qualified] = { value, provenance };
  }

  for (const alias of PROGRESSIVE_ALIASES) {
    const fromExtra = profile.extra[alias.extraKey];
    const fallback = alias.fallbackColumn === null ? null : profile[alias.fallbackColumn];
    const raw = fromExtra !== undefined ? fromExtra : fallback;
    const meta = metaByField.get(alias.metaKey);
    const aliasProvenance: ProfileSnapshot['fields'][string]['provenance'] =
      meta?.confidence === 'confirmed'
        ? 'user_confirmed'
        : meta?.confidence === 'inferred'
          ? 'inferred'
          : 'unknown';
    fields[alias.qualified] = { value: raw ?? null, provenance: aliasProvenance };
  }

  const taskStates: Record<string, { status: EngineTaskStatus; applicability?: ApplicabilityValue; dueAt?: string | null }> = {};
  for (const task of existingTasks) {
    taskStates[task.task_id] = {
      status: TASK_STATES_STATUS[task.status],
      applicability: task.applicability,
      dueAt: toDateOnly(task.due_at),
    };
  }

  return {
    userId: profile.user_id,
    arrivalDate: profile.arrival_date,
    fields,
    taskStates,
    timezone: profile.timezone,
  };
}

/** DB 行 → 引擎的重算输入。 */
export function toExistingTask(task: UserTaskRecord): ExistingTask {
  return {
    userTaskId: task.id,
    taskId: task.task_id,
    status: TASK_STATES_STATUS[task.status],
    applicability: task.applicability,
    dueAt: toDateOnly(task.due_at),
    dueSource: task.due_source,
    blockedBy: [...task.blocked_by],
    priorityScore: task.priority_score,
    userPinnedDue: task.user_pinned_due,
  };
}

/** 模板版本串（`T01@1,T02@1,...`），参与档案指纹。 */
export function templatesVersion(): string {
  return loadTemplates()
    .map((template) => `${template.template_id}@${template.version}`)
    .join(',');
}

/**
 * 档案指纹（**不含任务状态**）。
 *
 * 用途：判断「能不能跳过重算」。引擎的 `inputHash` 把 `existingTasks` 也算进去了，
 * 于是「用户点了一下开始」就会让 hash 变化，进而生成一份新计划——那不是我们要的语义。
 * 真正决定「计划内容会不会变」的是档案与模板版本，故单独算一个指纹。
 *
 * 只覆盖参与判定的字段与 provenance，因此：
 * - 用户改了无关字段（如 `current_city`）也会变——这是可接受的保守行为；
 * - 任何字段从 confirmed 降级为 inferred 都会变（必须重算，因为结果会变）。
 */
export function profileFingerprint(
  profile: ProfileRecord,
  metaRows: readonly ProfileFieldMetaRecord[],
  templateVersion: string,
): string {
  const snapshot = buildProfileSnapshot(profile, metaRows, []);
  const parts = Object.entries(snapshot.fields)
    .map(([field, entry]) => `${field}=${JSON.stringify(entry.value)}:${entry.provenance}`)
    .sort();
  const payload = [
    `templates=${templateVersion}`,
    `arrival=${snapshot.arrivalDate ?? 'null'}`,
    `timezone=${snapshot.timezone ?? 'null'}`,
    ...parts,
  ].join('|');
  return createHash('sha256').update(payload).digest('hex');
}

export interface PlanPassInput {
  profile: ProfileRecord;
  metaRows: readonly ProfileFieldMetaRecord[];
  existingTasks: readonly UserTaskRecord[];
  now: Date;
  windowDays: number;
  verifiedSourceIds: readonly string[];
}

/** 跑一次 `evaluatePlan`（纯计算，不落库）。 */
export function evaluatePlanPass(input: PlanPassInput): PlanResult {
  const templates = loadTemplates();
  const snapshot = buildProfileSnapshot(input.profile, input.metaRows, input.existingTasks);
  const planInput: PlanInput = {
    profile: snapshot,
    templates,
    existingTasks: input.existingTasks.map(toExistingTask),
  };

  const sourceIndex: SourceAvailabilityIndex = { verifiedSourceIds: [...input.verifiedSourceIds] };
  const pinnedDue: Record<string, string> = {};
  for (const task of input.existingTasks) {
    const dateOnly = toDateOnly(task.due_at);
    if (task.user_pinned_due && dateOnly !== null) {
      pinnedDue[task.task_id] = dateOnly;
    }
  }

  const ctx: EngineContext = {
    now: input.now,
    windowDays: input.windowDays,
    pinnedDue,
    sourceIndex,
  };
  return engineEvaluatePlan(planInput, ctx);
}

/** 把「新决策 + 旧任务」转成补丁（纯函数）。 */
export function buildPatches(
  existingTasks: readonly UserTaskRecord[],
  decisions: readonly Decision[],
  trigger: ReplanTrigger,
  options?: ReplanOptions,
): TaskPatch[] {
  return engineReplan(existingTasks.map(toExistingTask), decisions, trigger, options);
}

/* -------------------------------------------------------------------------- */
/* 状态机                                                                      */
/* -------------------------------------------------------------------------- */

/** 当前状态下允许的用户动作（供 `allowed_actions`）。 */
export function allowedTaskActions(status: TaskStatusValue): ContractTaskAction[] {
  const engineStatus: EngineTaskStatus = TASK_STATES_STATUS[status];
  const allowed = new Set<string>(engineAllowedActions(engineStatus));
  return CONTRACT_TASK_ACTIONS.filter((action) => allowed.has(action));
}

/** 状态迁移请求（契约字段命名）。 */
export interface TransitionRequest {
  from: TaskStatusValue;
  action: ContractTaskAction;
  confirmed: boolean;
  reason?: string | null;
  blockedBy: readonly string[];
  overrideBlocked: boolean;
  missingFields?: readonly string[];
  postponeTo?: string | null;
  today: string;
  applicability: ApplicabilityValue;
}

/** 执行一次状态迁移校验（不落库）。 */
export function runTransition(request: TransitionRequest): StateTransitionResult {
  const input: TransitionInput = {
    from: TASK_STATES_STATUS[request.from],
    action: request.action as EngineTaskAction,
    confirmed: request.confirmed,
    reason: request.reason ?? null,
    blockedBy: [...request.blockedBy],
    overrideBlocked: request.overrideBlocked,
    missingFields: request.missingFields === undefined ? undefined : [...request.missingFields],
    postponeTo: request.postponeTo ?? null,
    today: request.today,
    applicability: request.applicability,
  };
  return engineAssertTransition(input);
}

/** 引擎状态 → 契约状态（同一个字符串集合，这里只是显式化以隔离类型）。 */
export function toContractStatus(status: EngineTaskStatus): TaskStatusValue {
  return status;
}

/* -------------------------------------------------------------------------- */
/* 数据归一化                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `due_source` 归一化。
 *
 * 引擎用 `null` 表达「无截止日」，DB 的 enum 列没有 `'null'`，但历史上出现过
 * 字符串 `'null'` 被写进 JSON 的情况（前端 `JSON.stringify` 后回来就是这样）。
 * 契约的 `DueSourceFieldSchema` 同时接受两者，但**响应里统一用 JSON null**，
 * 否则前端 `if (dueSource === null)` 判断会失效。
 */
export function normalizeDueSource(
  raw: EngineDueSource | DueSourceValue | string | null | undefined,
): DueSourceValue | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (raw === 'null') {
    return null;
  }
  switch (raw) {
    case 'official':
    case 'user_set':
    case 'template_default':
    case 'anchor_derived':
    case 'dependency_derived':
      return raw;
    default:
      return null;
  }
}

/** `YYYY-MM-DD` → ISO 时间点（当日 00:00:00Z），契约要求 `due_at` 是带时区的时间点。 */
export function dateOnlyToIso(dateOnly: string | null | undefined): string | null {
  if (typeof dateOnly !== 'string' || dateOnly.length === 0) {
    return null;
  }
  const parsed = new Date(`${dateOnly}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

/** ISO 时间点 / Date → `YYYY-MM-DD`（`arrival_date` 这类语义日期不做时区换算）。 */
export function toDateOnly(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  if (Number.isNaN(value.getTime())) {
    return null;
  }
  return value.toISOString().slice(0, 10);
}

/** UUID / 任务编号 → 契约 `IdSchema` 允许的形状（防御：只保留合法字符集）。 */
export function toContractId(value: string): string {
  const trimmed = value.trim();
  if (/^[A-Za-z0-9._:-]{1,64}$/.test(trimmed)) {
    return trimmed;
  }
  return trimmed.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 64) || 'unknown';
}

/** 引擎原因 → 契约 `ApplicabilityReason`（detail 页直接渲染）。 */
export function toContractReasons(
  reasons: readonly { reasonKey: string; missingFields: readonly string[] }[],
): ContractApplicabilityReason[] {
  return reasons.map((reason) => {
    const missing = [...reason.missingFields];
    const kind: ContractApplicabilityReason['kind'] =
      missing.length > 0 ? 'missing_info' : reason.reasonKey.includes('high_risk') ? 'policy' : 'rule';
    return {
      reason_key: reason.reasonKey,
      kind,
      ...(missing.length > 0 ? { missing_fields: missing, action: 'complete_profile' } : {}),
    };
  });
}

/** 按语言取双语文本（EN 为源语言，缺 ZH 时回退 EN）。 */
export function localized(text: { en: string; zh: string }, locale: Locale): string {
  return locale === 'zh' ? text.zh || text.en : text.en;
}

/** 计算两个 `YYYY-MM-DD` 之间的天数差（`to - from`）。 */
export function daysBetween(from: string, to: string): number {
  const fromDate = new Date(`${from}T00:00:00.000Z`);
  const toDate = new Date(`${to}T00:00:00.000Z`);
  return Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000);
}

/** 今天（`YYYY-MM-DD`，UTC 语义）。 */
export function todayDateOnly(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** 加天数（保持 `YYYY-MM-DD` 语义）。 */
export function addDays(dateOnly: string, days: number): string {
  const base = new Date(`${dateOnly}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

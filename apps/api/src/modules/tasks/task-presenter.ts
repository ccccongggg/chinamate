/**
 * 任务呈现层（DB 行 → 对外契约）。
 *
 * 为什么单独一层（docs/02 §3.7 `task-presenter.ts`）：
 * 同一个任务在列表、详情、首页聚合里的字段子集不同，但**可解释性字段必须一致**
 * （`applicability_reason` / `sources[].verification_status` / `allowed_actions`）。
 * 如果让每个 service 各拼一次，迟早出现「列表说适用、详情说不适用」这种自相矛盾。
 *
 * 铁律：渲染以 `template_snapshot` 为准，**不读当前模板**
 * （模板改版不改老任务）。因此这里所有展示内容都从快照取。
 */
import {
  ApplicabilitySchema,
  TaskCategorySchema,
  TaskStageSchema,
  TaskStatusSchema,
  type Applicability,
  type Locale,
  type TaskCategory,
  type TaskDetail,
  type TaskListItem,
  type TaskSource,
  type TaskStage,
  type TaskStatus,
} from '@cm/contracts';
import type { KnowledgeSourceRecord, UserTaskRecord } from '../../repos/types';
import { allowedTaskActions, localized, normalizeDueSource } from '../rules/engine-adapter';

/** 呈现上下文：语言 + 来源索引（避免每条任务单独查库）。 */
export interface PresenterContext {
  locale: Locale;
  sources: ReadonlyMap<string, KnowledgeSourceRecord>;
}

/** 容错枚举解析：内容里出现脏值时降级而不是 500（并有日志可查）。 */
export function asCategory(value: string): TaskCategory {
  const parsed = TaskCategorySchema.safeParse(value);
  if (!parsed.success) {
    console.warn(`[cm/api] unknown task category "${value}", falling back to "admin"`);
    return 'admin';
  }
  return parsed.data;
}

export function asStage(value: string | null): TaskStage {
  const parsed = TaskStageSchema.safeParse(value);
  if (!parsed.success) {
    return 'pre_departure_far';
  }
  return parsed.data;
}

function asStatus(value: string): TaskStatus {
  const parsed = TaskStatusSchema.safeParse(value);
  if (!parsed.success) {
    return 'needs_confirmation';
  }
  return parsed.data;
}

function asApplicability(value: string): Applicability {
  const parsed = ApplicabilitySchema.safeParse(value);
  if (!parsed.success) {
    return 'needs_confirmation';
  }
  return parsed.data;
}

/** 任务是否被前置阻塞（终态不再显示为阻塞，否则用户会困惑）。 */
export function isBlocked(task: UserTaskRecord): boolean {
  if (task.status === 'completed' || task.status === 'not_applicable') {
    return false;
  }
  return task.blocked_by.length > 0;
}

/** 任务是否有未核验来源（前端必须显示「待核验」标记）。 */
export function hasUnverifiedSource(task: UserTaskRecord, ctx: PresenterContext): boolean {
  if (task.template_snapshot.source_ids.length === 0) {
    return false;
  }
  return task.template_snapshot.source_ids.some((sourceId) => {
    const source = ctx.sources.get(sourceId);
    return source === undefined || source.verification_status !== 'verified' || source.last_verified_at === null;
  });
}

/** 组装详情页来源列表（含核验状态 + 更新时间 + 适用范围说明）。 */
export function buildSources(task: UserTaskRecord, ctx: PresenterContext): TaskSource[] {
  const result: TaskSource[] = [];
  for (const sourceId of task.template_snapshot.source_ids) {
    const source = ctx.sources.get(sourceId);
    if (source === undefined) {
      // 模板引用了目录里不存在的来源：跳过而不是伪造一条「官方链接」
      console.warn(`[cm/api] template ${task.task_id} references unknown source ${sourceId}`);
      continue;
    }
    result.push({
      source_id: source.source_id,
      title: source.title,
      url: source.url,
      publisher: source.publisher,
      last_verified_at: source.last_verified_at === null ? null : source.last_verified_at.toISOString(),
      verification_status: source.verification_status,
      risk_level: source.risk_level,
      applies_to_you: source.scope_specificity > 0,
      scope_note: source.jurisdiction === null ? null : `Jurisdiction: ${source.jurisdiction}`,
      quote: localized({ en: source.summary_en, zh: source.summary_zh }, ctx.locale),
    });
  }
  return result;
}

/** 列表项。 */
export function toTaskListItem(task: UserTaskRecord, ctx: PresenterContext): TaskListItem {
  return {
    id: task.id,
    task_id: task.task_id,
    title: localized(task.template_snapshot.title, ctx.locale),
    category: asCategory(task.template_snapshot.category),
    stage: asStage(task.stage ?? task.template_snapshot.stage),
    status: asStatus(task.status),
    applicability: asApplicability(task.applicability),
    priority_score: Math.min(1, Math.max(0, task.priority_score)),
    due_at: task.due_at === null ? null : task.due_at.toISOString(),
    due_source: normalizeDueSource(task.due_source),
    is_blocked: isBlocked(task),
    blocked_by: [...task.blocked_by],
    risk_level: task.template_snapshot.risk_level,
    has_unverified_source: hasUnverifiedSource(task, ctx),
    row_version: task.row_version,
    updated_at: task.updated_at.toISOString(),
  };
}

/** 详情页。 */
export function toTaskDetail(task: UserTaskRecord, ctx: PresenterContext): TaskDetail {
  const snapshot = task.template_snapshot;
  return {
    id: task.id,
    task_id: task.task_id,
    task_version: task.task_version,
    title: localized(snapshot.title, ctx.locale),
    description: localized(snapshot.description, ctx.locale),
    status: asStatus(task.status),
    applicability: asApplicability(task.applicability),
    applicability_explained: task.applicability_reason.map((reason) => ({
      reason_key: reason.reason_key,
      kind: reason.kind ?? 'rule',
      ...(reason.missing_fields === undefined ? {} : { missing_fields: [...reason.missing_fields] }),
      ...(reason.action === undefined ? {} : { action: reason.action }),
      ...(reason.field === undefined ? {} : { field: reason.field }),
      ...(reason.expected === undefined ? {} : { expected: reason.expected }),
      ...(reason.actual === undefined ? {} : { actual: reason.actual }),
    })),
    steps: snapshot.steps.map((step, index) => ({
      order: index + 1,
      text: localized({ en: step.en, zh: step.zh }, ctx.locale),
      help_key: step.help_key,
    })),
    materials: snapshot.materials.map((material) => ({
      item: localized({ en: material.en, zh: material.zh }, ctx.locale),
      required: material.required,
      note: material.note_key,
    })),
    completion_criteria: snapshot.completion_criteria.map((criterion, index) => ({
      key: criterion.key ?? `criteria.${index + 1}`,
      text: localized({ en: criterion.en, zh: criterion.zh }, ctx.locale),
    })),
    sources: buildSources(task, ctx),
    due_at: task.due_at === null ? null : task.due_at.toISOString(),
    due_source: normalizeDueSource(task.due_source),
    blocked_by: [...task.blocked_by],
    allowed_actions: allowedTaskActions(task.status),
    last_reviewed_at: snapshot.last_reviewed_at,
    risk_level: snapshot.risk_level,
    user_pinned_due: task.user_pinned_due,
    postpone_count: task.postpone_count,
    row_version: task.row_version,
  };
}

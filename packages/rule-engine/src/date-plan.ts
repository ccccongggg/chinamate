/**
 * 截止日分配（以抵达日为锚点，30 天窗口）。
 *
 * **核心原则：没有可靠依据就不给日期。** 宁可显示"日期待确认"，
 * 也不能编一个看起来专业的截止日 —— 用户会按它安排行程。
 *
 * 6 档 `due_source`（架构文档 §6.5）：
 * 1. `official`（官方时限且来源已核验）
 * 2. `user_set`（用户手动设置，任何重算不覆盖）
 * 3. `template_default`（模板经验值）
 * 4. `anchor_derived`（抵达日当天/前后）
 * 5. `dependency_derived`（前置 due + offset）
 * 6. `null`（无可靠依据）
 */
import { addDays, isDateOnly, maxDate, parseDateOnly } from './dates';
import { createWarning } from './reasons';
import type {
  Decision,
  DueSourceOrNull,
  EvaluationWarning,
  SourceAvailabilityIndex,
  TemplateV1,
  WarningCode,
} from './types';

/** 分配输入。 */
export interface DueDateInput {
  /** 拓扑序决策（保证前置先算）。 */
  ordered: readonly Decision[];
  templateById: ReadonlyMap<string, TemplateV1>;
  /** 抵达日 `YYYY-MM-DD`；未知为 `null`。 */
  anchor: string | null;
  /** 今天 `YYYY-MM-DD`。 */
  today: string;
  /** 用户置顶的截止日：taskId → `YYYY-MM-DD`。 */
  pinnedDue: Record<string, string>;
  sourceIndex: SourceAvailabilityIndex;
}

/** 分配结果（返回新数组，不修改入参）。 */
export interface DueDateResult {
  decisions: Decision[];
  warnings: EvaluationWarning[];
}

interface SettledDue {
  dueAt: string | null;
  dueSource: DueSourceOrNull;
}

/** 告警聚合器（同一 code 只保留一条，合并 taskIds）。 */
class WarningCollector {
  private readonly entries = new Map<WarningCode, EvaluationWarning>();

  add(code: WarningCode, taskId: string): void {
    const existing = this.entries.get(code);
    if (existing === undefined) {
      this.entries.set(code, createWarning(code, [taskId]));
      return;
    }
    if (!existing.taskIds.includes(taskId)) {
      existing.taskIds.push(taskId);
    }
  }

  toArray(): EvaluationWarning[] {
    return [...this.entries.values()];
  }
}

/**
 * 今天之后的第一天（避免产出过去日期）。
 *
 * 已过窗口的任务顺延为"今天 + 1"，并附带 `WINDOW_ALREADY_PASSED` 告警。
 */
function nextDayAfter(today: string): string {
  const tomorrow = addDays(today, 1);
  return tomorrow === '' ? today : tomorrow;
}

/** 比较两个 `YYYY-MM-DD` 的先后（左早于右返回 true）。 */
function isBefore(left: string, right: string): boolean {
  const leftDay = parseDateOnly(left);
  const rightDay = parseDateOnly(right);
  if (leftDay === null || rightDay === null) {
    return false;
  }
  return leftDay < rightDay;
}

/**
 * 计算单个任务的原始截止日（未夹紧）。
 */
function resolveDue(
  decision: Decision,
  template: TemplateV1,
  input: DueDateInput,
  settled: ReadonlyMap<string, SettledDue>,
  warnings: WarningCollector,
): SettledDue {
  const rule = template.due_rule;

  switch (rule.kind) {
    case 'anchor_offset': {
      if (input.anchor === null) {
        warnings.add('NO_ARRIVAL_DATE', decision.taskId);
        return { dueAt: null, dueSource: null };
      }
      const candidate = addDays(input.anchor, rule.offset_days);
      if (candidate === '') {
        return { dueAt: null, dueSource: null };
      }
      if (isBefore(candidate, input.today)) {
        warnings.add('WINDOW_ALREADY_PASSED', decision.taskId);
        return { dueAt: nextDayAfter(input.today), dueSource: 'template_default' };
      }
      return {
        dueAt: candidate,
        // 抵达当天/之后是硬时点（航班、报到）；抵达前是经验值
        dueSource: rule.offset_days >= 0 ? 'anchor_derived' : 'template_default',
      };
    }

    // 唯一与锚点无关的规则：相对生成日的固定偏移
    case 'fixed_offset': {
      const candidate = addDays(input.today, rule.offset_days);
      if (candidate === '') {
        return { dueAt: null, dueSource: null };
      }
      return { dueAt: candidate, dueSource: 'template_default' };
    }

    case 'after_prerequisite': {
      const prerequisite = settled.get(rule.prerequisite_id);
      if (prerequisite === undefined || prerequisite.dueAt === null) {
        warnings.add('MISSING_PREREQUISITE_DUE', decision.taskId);
        return { dueAt: null, dueSource: null };
      }
      const candidate = addDays(prerequisite.dueAt, rule.offset_days);
      if (candidate === '') {
        return { dueAt: null, dueSource: null };
      }
      if (isBefore(candidate, input.today)) {
        warnings.add('WINDOW_ALREADY_PASSED', decision.taskId);
        return { dueAt: nextDayAfter(input.today), dueSource: 'dependency_derived' };
      }
      return { dueAt: candidate, dueSource: 'dependency_derived' };
    }

    case 'official_window': {
      if (!input.sourceIndex.verifiedSourceIds.includes(rule.source_id)) {
        warnings.add('OFFICIAL_SOURCE_UNVERIFIED', decision.taskId);
        return { dueAt: null, dueSource: null };
      }
      if (input.anchor === null) {
        warnings.add('NO_ARRIVAL_DATE', decision.taskId);
        return { dueAt: null, dueSource: null };
      }
      const candidate = addDays(input.anchor, -rule.days_before_anchor);
      if (candidate === '') {
        return { dueAt: null, dueSource: null };
      }
      if (isBefore(candidate, input.today)) {
        warnings.add('WINDOW_ALREADY_PASSED', decision.taskId);
        return { dueAt: nextDayAfter(input.today), dueSource: 'official' };
      }
      return { dueAt: candidate, dueSource: 'official' };
    }

    case 'unknown':
    default:
      return { dueAt: null, dueSource: null };
  }
}

/**
 * 分配截止日 + 单调性夹紧。
 *
 * @param input 分配输入
 * @returns 新的决策数组与告警
 */
export function assignDueDates(input: DueDateInput): DueDateResult {
  const warnings = new WarningCollector();
  const settled = new Map<string, SettledDue>();
  const decisions: Decision[] = [];

  // (a) 逐条算原始 due（拓扑序保证前置先算）
  for (const decision of input.ordered) {
    const next: Decision = { ...decision, blockedBy: [...decision.blockedBy] };

    if (!next.inPlan) {
      next.dueAt = null;
      next.dueSource = null;
      decisions.push(next);
      continue;
    }

    // 用户锁定优先：任何重算不覆盖
    const pinned = input.pinnedDue[next.taskId];
    if (pinned !== undefined && isDateOnly(pinned)) {
      next.dueAt = pinned;
      next.dueSource = 'user_set';
      settled.set(next.taskId, { dueAt: next.dueAt, dueSource: next.dueSource });
      decisions.push(next);
      continue;
    }

    const template = input.templateById.get(next.taskId);
    if (template === undefined) {
      next.dueAt = null;
      next.dueSource = null;
      settled.set(next.taskId, { dueAt: null, dueSource: null });
      decisions.push(next);
      continue;
    }

    const resolved = resolveDue(next, template, input, settled, warnings);
    next.dueAt = resolved.dueAt;
    next.dueSource = resolved.dueSource;
    settled.set(next.taskId, { dueAt: next.dueAt, dueSource: next.dueSource });
    decisions.push(next);
  }

  // (b) 单调性夹紧：建议值不得早于前置（不夹紧 official / user_set）
  for (const decision of decisions) {
    if (!decision.inPlan || decision.dueAt === null) {
      continue;
    }
    if (decision.dueSource === 'official' || decision.dueSource === 'user_set') {
      continue;
    }
    let latestPrerequisiteDue: string | null = null;
    for (const prerequisiteId of decision.prerequisiteIds) {
      const prerequisite = settled.get(prerequisiteId);
      if (prerequisite !== undefined && prerequisite.dueAt !== null) {
        latestPrerequisiteDue = maxDate(latestPrerequisiteDue, prerequisite.dueAt);
      }
    }
    if (latestPrerequisiteDue !== null && isBefore(decision.dueAt, latestPrerequisiteDue)) {
      const clamped = addDays(latestPrerequisiteDue, 1);
      decision.dueAt = isBefore(clamped, input.today) ? nextDayAfter(input.today) : clamped;
      decision.dueSource = 'dependency_derived';
      warnings.add('CLAMPED_AFTER_PREREQUISITE', decision.taskId);
      settled.set(decision.taskId, { dueAt: decision.dueAt, dueSource: decision.dueSource });
    }
  }

  return { decisions, warnings: warnings.toArray() };
}

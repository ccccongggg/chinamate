/**
 * 谓词求值器（Kleene 三值逻辑）。
 *
 * 语义表（架构文档 §6.2）：
 * | 情形 | 结果 |
 * |---|---|
 * | 字段引用不存在 | UNKNOWN（不抛错，避免一个拼写错误炸掉整个计划） |
 * | `provenance='inferred'` | UNKNOWN（系统推断不能当事实） |
 * | 左值为 null（值相关算子） | UNKNOWN |
 * | `exists` / `truthy` | 总是可判定 |
 * | `all` 含 FALSE | FALSE（短路） |
 * | `all` 含 UNKNOWN 且无 FALSE | UNKNOWN |
 * | `any` 含 TRUE | TRUE（短路） |
 * | `any` 含 UNKNOWN 且无 TRUE | UNKNOWN |
 * | `not UNKNOWN` | UNKNOWN |
 */
import { diffDays, parseDateOnly } from './dates';
import type { Comparison, Predicate, ProfileSnapshot, Provenance, Truth } from './types';

/** 临近出发的阈值（天）。 */
export const NEAR_DEPARTURE_DAYS = 7;

const TASK_FIELD_PATTERN = /^task\.(T(?:0[1-9]|1[0-9]))\.(status|applicability|due_at)$/;

/** 字段解析结果。 */
export interface ResolvedField {
  /** 字段引用是否可解析（区别于「解析到了但值为空」）。 */
  found: boolean;
  value: unknown;
  provenance: Provenance;
}

/** 谓词求值作用域。时间与窗口都从外部注入。 */
export interface PredicateScope {
  profile: ProfileSnapshot;
  /** `YYYY-MM-DD` */
  today: string;
  /** 规划窗口天数 */
  windowDays: number;
}

const NOT_FOUND_RESULT: ResolvedField = { found: false, value: null, provenance: 'unknown' };

/**
 * 构造求值作用域。
 *
 * @param profile 档案快照
 * @param today 今天（`YYYY-MM-DD`）
 * @param windowDays 规划窗口天数，默认 30
 */
export function createPredicateScope(
  profile: ProfileSnapshot,
  today: string,
  windowDays = 30,
): PredicateScope {
  return { profile, today, windowDays };
}

function isNullish(value: unknown): boolean {
  return value === null || value === undefined;
}

/**
 * 字段解析 —— **「不猜」原则的唯一执行点**。
 *
 * 所有 `inferred` 值在这里被降级为 UNKNOWN，规则层不需要重复判断。
 */
export function resolveField(field: string, scope: PredicateScope): ResolvedField {
  if (field === 'profile.arrival_date') {
    return scope.profile.arrivalDate === null
      ? { found: true, value: null, provenance: 'unknown' }
      : { found: true, value: scope.profile.arrivalDate, provenance: 'user_confirmed' };
  }

  if (field === 'derived.has_arrival_date') {
    return { found: true, value: scope.profile.arrivalDate !== null, provenance: 'user_confirmed' };
  }

  if (field === 'derived.window_days') {
    return { found: true, value: scope.windowDays, provenance: 'user_confirmed' };
  }

  if (field === 'derived.days_to_arrival') {
    const days = diffDays(scope.profile.arrivalDate, scope.today);
    return days === null
      ? { found: true, value: null, provenance: 'unknown' }
      : { found: true, value: days, provenance: 'user_confirmed' };
  }

  if (field === 'derived.is_near_departure') {
    const days = diffDays(scope.profile.arrivalDate, scope.today);
    return days === null
      ? { found: true, value: null, provenance: 'unknown' }
      : {
          found: true,
          value: days >= 0 && days <= NEAR_DEPARTURE_DAYS,
          provenance: 'user_confirmed',
        };
  }

  const taskMatch = TASK_FIELD_PATTERN.exec(field);
  if (taskMatch !== null) {
    const taskId = taskMatch[1] as string;
    const property = taskMatch[2] as string;
    const state = scope.profile.taskStates?.[taskId];
    if (state === undefined) {
      return NOT_FOUND_RESULT;
    }
    if (property === 'status') {
      return { found: true, value: state.status, provenance: 'user_confirmed' };
    }
    if (property === 'applicability') {
      return state.applicability === undefined
        ? NOT_FOUND_RESULT
        : { found: true, value: state.applicability, provenance: 'user_confirmed' };
    }
    return state.dueAt === null || state.dueAt === undefined
      ? { found: true, value: null, provenance: 'unknown' }
      : { found: true, value: state.dueAt, provenance: 'user_confirmed' };
  }

  const entry = scope.profile.fields[field];
  if (entry === undefined) {
    return NOT_FOUND_RESULT;
  }
  return { found: true, value: entry.value, provenance: entry.provenance };
}

function isTruthyValue(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value.length > 0;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value !== 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return false;
}

function looseEquals(left: unknown, right: unknown): boolean {
  if (isNullish(left) || isNullish(right)) {
    return isNullish(left) && isNullish(right);
  }
  return left === right;
}

/**
 * 有序比较。数字比较数值，字符串优先按日期比较（ISO 字面序与日期序一致）。
 *
 * @returns 负数/0/正数；不可比较返回 `null`（→ UNKNOWN，不抛错）
 */
function compareOrdered(left: unknown, right: unknown): number | null {
  if (typeof left === 'number' && typeof right === 'number') {
    if (!Number.isFinite(left) || !Number.isFinite(right)) {
      return null;
    }
    return left < right ? -1 : left > right ? 1 : 0;
  }
  if (typeof left === 'string' && typeof right === 'string') {
    const leftDay = parseDateOnly(left);
    const rightDay = parseDateOnly(right);
    if (leftDay !== null && rightDay !== null) {
      return leftDay < rightDay ? -1 : leftDay > rightDay ? 1 : 0;
    }
    return left < right ? -1 : left > right ? 1 : 0;
  }
  return null;
}

/**
 * 求值单个字段比较。
 *
 * @param comparison 比较表达式
 * @param scope 求值作用域
 */
export function evaluateComparison(comparison: Comparison, scope: PredicateScope): Truth {
  const resolved = resolveField(comparison.field, scope);

  // 拼错的字段名 / 未提供的字段 → UNKNOWN，绝不抛错
  if (!resolved.found) {
    return 'UNKNOWN';
  }

  // 系统推断不能当事实
  if (resolved.provenance === 'inferred') {
    return 'UNKNOWN';
  }

  // 存在性算子总是可判定
  if (comparison.op === 'exists') {
    return isNullish(resolved.value) ? 'FALSE' : 'TRUE';
  }
  if (comparison.op === 'truthy') {
    return isTruthyValue(resolved.value) ? 'TRUE' : 'FALSE';
  }

  // 值相关算子：无值或来源未知 → UNKNOWN
  if (isNullish(resolved.value) || resolved.provenance === 'unknown') {
    return 'UNKNOWN';
  }

  const expected = comparison.value;
  if (expected === undefined) {
    return 'UNKNOWN';
  }

  switch (comparison.op) {
    case 'eq':
      return looseEquals(resolved.value, expected) ? 'TRUE' : 'FALSE';
    case 'neq':
      return looseEquals(resolved.value, expected) ? 'FALSE' : 'TRUE';
    case 'in': {
      if (!Array.isArray(expected)) {
        return 'UNKNOWN';
      }
      return expected.some((candidate) => looseEquals(resolved.value, candidate)) ? 'TRUE' : 'FALSE';
    }
    case 'not_in': {
      if (!Array.isArray(expected)) {
        return 'UNKNOWN';
      }
      return expected.some((candidate) => looseEquals(resolved.value, candidate)) ? 'FALSE' : 'TRUE';
    }
    case 'gte': {
      const comparisonResult = compareOrdered(resolved.value, expected);
      return comparisonResult === null ? 'UNKNOWN' : comparisonResult >= 0 ? 'TRUE' : 'FALSE';
    }
    case 'lte': {
      const comparisonResult = compareOrdered(resolved.value, expected);
      return comparisonResult === null ? 'UNKNOWN' : comparisonResult <= 0 ? 'TRUE' : 'FALSE';
    }
    default:
      // 枚举已穷尽；新增算子必须在此显式实现
      return 'UNKNOWN';
  }
}

function evaluateAll(predicates: readonly Predicate[], scope: PredicateScope): Truth {
  let hasUnknown = false;
  for (const predicate of predicates) {
    const truth = evaluatePredicate(predicate, scope);
    if (truth === 'FALSE') {
      return 'FALSE';
    }
    if (truth === 'UNKNOWN') {
      hasUnknown = true;
    }
  }
  return hasUnknown ? 'UNKNOWN' : 'TRUE';
}

function evaluateAny(predicates: readonly Predicate[], scope: PredicateScope): Truth {
  let hasUnknown = false;
  for (const predicate of predicates) {
    const truth = evaluatePredicate(predicate, scope);
    if (truth === 'TRUE') {
      return 'TRUE';
    }
    if (truth === 'UNKNOWN') {
      hasUnknown = true;
    }
  }
  return hasUnknown ? 'UNKNOWN' : 'FALSE';
}

/**
 * 求值任意谓词。
 *
 * @param predicate 谓词
 * @param scope 求值作用域
 */
export function evaluatePredicate(predicate: Predicate, scope: PredicateScope): Truth {
  if ('all' in predicate) {
    return evaluateAll(predicate.all, scope);
  }
  if ('any' in predicate) {
    return evaluateAny(predicate.any, scope);
  }
  if ('not' in predicate) {
    const inner = evaluatePredicate(predicate.not, scope);
    if (inner === 'UNKNOWN') {
      return 'UNKNOWN';
    }
    return inner === 'TRUE' ? 'FALSE' : 'TRUE';
  }
  return evaluateComparison(predicate, scope);
}

/** 收集谓词引用到的全部字段名（用于定位缺失信息）。 */
export function collectFields(predicate: Predicate): string[] {
  const fields: string[] = [];
  const walk = (node: Predicate): void => {
    if ('all' in node) {
      node.all.forEach(walk);
      return;
    }
    if ('any' in node) {
      node.any.forEach(walk);
      return;
    }
    if ('not' in node) {
      walk(node.not);
      return;
    }
    if (!fields.includes(node.field)) {
      fields.push(node.field);
    }
  };
  walk(predicate);
  return fields;
}

/** 该字段当前是否无法确定取值。 */
export function isUnknownField(field: string, scope: PredicateScope): boolean {
  const resolved = resolveField(field, scope);
  if (!resolved.found) {
    return true;
  }
  if (resolved.provenance === 'inferred' || resolved.provenance === 'unknown') {
    return true;
  }
  return isNullish(resolved.value);
}

/**
 * 把全限定字段名转成「要问用户的字段名」。
 *
 * `profile.study_level` → `study_level`；`derived.has_arrival_date` → `arrival_date`。
 */
export function toMissingFieldName(field: string): string {
  if (field === 'derived.has_arrival_date') {
    return 'arrival_date';
  }
  if (field === 'derived.days_to_arrival' || field === 'derived.is_near_departure') {
    return 'arrival_date';
  }
  const dotIndex = field.indexOf('.');
  return dotIndex === -1 ? field : field.slice(dotIndex + 1);
}

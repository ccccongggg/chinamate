import { describe, expect, it } from 'vitest';

import {
  collectFields,
  createPredicateScope,
  evaluatePredicate,
  isUnknownField,
  resolveField,
  toMissingFieldName,
} from '../src/predicate';
import type { Comparison, Predicate, Truth } from '../src/types';
import { TODAY, field, makeProfile } from './helpers';

const scope = createPredicateScope(
  makeProfile({
    arrivalDate: '2027-08-20',
    fields: {
      'profile.present': field('alpha'),
      'profile.false_flag': field(false),
      'profile.true_flag': field(true),
      'profile.null_value': field(null, 'unknown'),
      'profile.inferred_value': field('alpha', 'inferred'),
      'profile.num': field(10),
      'profile.date': field('2027-08-20'),
      'profile.object': field({ nested: 1 }),
      'profile.empty_array': field([]),
      'profile.empty_string': field(''),
      'profile.zero': field(0),
    },
    taskStates: {
      T03: { status: 'in_progress', applicability: 'applies', dueAt: '2027-07-10' },
      T04: { status: 'to_do', dueAt: null },
    },
  }),
  TODAY,
);

/** 恒真的谓词（字段存在且有值）。 */
const P_TRUE: Predicate = { op: 'exists', field: 'profile.present' };
/** 恒假的谓词（字段存在但值为 null）。 */
const P_FALSE: Predicate = { op: 'exists', field: 'profile.null_value' };
/** 恒为 UNKNOWN 的谓词（字段引用不存在）。 */
const P_UNKNOWN: Predicate = { op: 'exists', field: 'profile.not_a_field' };

function truthOf(predicate: Predicate): Truth {
  return evaluatePredicate(predicate, scope);
}

describe('predicate — 8 个比较算子', () => {
  const cases: Array<{ name: string; comparison: Comparison; expected: Truth }> = [
    { name: 'eq 命中', comparison: { op: 'eq', field: 'profile.present', value: 'alpha' }, expected: 'TRUE' },
    { name: 'eq 未命中', comparison: { op: 'eq', field: 'profile.present', value: 'beta' }, expected: 'FALSE' },
    { name: 'neq 未命中', comparison: { op: 'neq', field: 'profile.present', value: 'alpha' }, expected: 'FALSE' },
    { name: 'neq 命中', comparison: { op: 'neq', field: 'profile.present', value: 'beta' }, expected: 'TRUE' },
    {
      name: 'in 命中',
      comparison: { op: 'in', field: 'profile.present', value: ['alpha', 'gamma'] },
      expected: 'TRUE',
    },
    {
      name: 'in 未命中',
      comparison: { op: 'in', field: 'profile.present', value: ['gamma'] },
      expected: 'FALSE',
    },
    {
      name: 'not_in 命中',
      comparison: { op: 'not_in', field: 'profile.present', value: ['gamma'] },
      expected: 'TRUE',
    },
    {
      name: 'not_in 未命中',
      comparison: { op: 'not_in', field: 'profile.present', value: ['alpha'] },
      expected: 'FALSE',
    },
    { name: 'gte 数字边界', comparison: { op: 'gte', field: 'profile.num', value: 10 }, expected: 'TRUE' },
    { name: 'gte 数字超出', comparison: { op: 'gte', field: 'profile.num', value: 11 }, expected: 'FALSE' },
    { name: 'lte 数字边界', comparison: { op: 'lte', field: 'profile.num', value: 10 }, expected: 'TRUE' },
    { name: 'lte 数字超出', comparison: { op: 'lte', field: 'profile.num', value: 9 }, expected: 'FALSE' },
    {
      name: 'gte 日期比较',
      comparison: { op: 'gte', field: 'profile.date', value: '2027-08-01' },
      expected: 'TRUE',
    },
    {
      name: 'lte 日期比较',
      comparison: { op: 'lte', field: 'profile.date', value: '2027-08-01' },
      expected: 'FALSE',
    },
    {
      name: 'gte 普通字符串比较',
      comparison: { op: 'gte', field: 'profile.present', value: 'aaa' },
      expected: 'TRUE',
    },
    { name: 'exists 有值', comparison: { op: 'exists', field: 'profile.present' }, expected: 'TRUE' },
    { name: 'exists 值为 null', comparison: { op: 'exists', field: 'profile.null_value' }, expected: 'FALSE' },
    { name: 'truthy 布尔真', comparison: { op: 'truthy', field: 'profile.true_flag' }, expected: 'TRUE' },
    { name: 'truthy 布尔假', comparison: { op: 'truthy', field: 'profile.false_flag' }, expected: 'FALSE' },
    { name: 'truthy 非空字符串', comparison: { op: 'truthy', field: 'profile.present' }, expected: 'TRUE' },
    { name: 'truthy 空字符串', comparison: { op: 'truthy', field: 'profile.empty_string' }, expected: 'FALSE' },
    { name: 'truthy 非零数字', comparison: { op: 'truthy', field: 'profile.num' }, expected: 'TRUE' },
    { name: 'truthy 零', comparison: { op: 'truthy', field: 'profile.zero' }, expected: 'FALSE' },
    { name: 'truthy 空数组', comparison: { op: 'truthy', field: 'profile.empty_array' }, expected: 'FALSE' },
    { name: 'truthy 普通对象', comparison: { op: 'truthy', field: 'profile.object' }, expected: 'FALSE' },
    { name: 'truthy null 值', comparison: { op: 'truthy', field: 'profile.null_value' }, expected: 'FALSE' },
    { name: '未实现算子（运行时兜底）', comparison: { op: 'bogus' as Comparison['op'], field: 'profile.present', value: 'alpha' }, expected: 'UNKNOWN' },
  ];

  it.each(cases)('$name', ({ comparison, expected }) => {
    expect(evaluatePredicate(comparison, scope)).toBe(expected);
  });
});

describe('predicate — UNKNOWN 传播（Kleene 三值逻辑）', () => {
  const values: Array<[Truth, Predicate]> = [
    ['TRUE', P_TRUE],
    ['FALSE', P_FALSE],
    ['UNKNOWN', P_UNKNOWN],
  ];

  const ALL_TABLE: Record<string, Truth> = {
    'TRUE|TRUE': 'TRUE',
    'TRUE|FALSE': 'FALSE',
    'TRUE|UNKNOWN': 'UNKNOWN',
    'FALSE|TRUE': 'FALSE',
    'FALSE|FALSE': 'FALSE',
    'FALSE|UNKNOWN': 'FALSE',
    'UNKNOWN|TRUE': 'UNKNOWN',
    'UNKNOWN|FALSE': 'FALSE',
    'UNKNOWN|UNKNOWN': 'UNKNOWN',
  };

  const ANY_TABLE: Record<string, Truth> = {
    'TRUE|TRUE': 'TRUE',
    'TRUE|FALSE': 'TRUE',
    'TRUE|UNKNOWN': 'TRUE',
    'FALSE|TRUE': 'TRUE',
    'FALSE|FALSE': 'FALSE',
    'FALSE|UNKNOWN': 'UNKNOWN',
    'UNKNOWN|TRUE': 'TRUE',
    'UNKNOWN|FALSE': 'UNKNOWN',
    'UNKNOWN|UNKNOWN': 'UNKNOWN',
  };

  it.each(values.flatMap(([leftName, left]) => values.map(([rightName, right]) => ({
    key: `${leftName}|${rightName}` as keyof typeof ALL_TABLE,
    left,
    right,
  }))))('all: $key', ({ key, left, right }) => {
    expect(truthOf({ all: [left, right] })).toBe(ALL_TABLE[key]);
  });

  it.each(values.flatMap(([leftName, left]) => values.map(([rightName, right]) => ({
    key: `${leftName}|${rightName}` as keyof typeof ANY_TABLE,
    left,
    right,
  }))))('any: $key', ({ key, left, right }) => {
    expect(truthOf({ any: [left, right] })).toBe(ANY_TABLE[key]);
  });

  it.each([
    ['TRUE', 'FALSE'],
    ['FALSE', 'TRUE'],
    ['UNKNOWN', 'UNKNOWN'],
  ] as Array<[Truth, Truth]>)('not: %s → %s', (input, expected) => {
    const operand: Predicate =
      input === 'TRUE' ? P_TRUE : input === 'FALSE' ? P_FALSE : P_UNKNOWN;
    expect(truthOf({ not: operand })).toBe(expected);
  });

  it('all 短路：先遇到 FALSE 就不再求值后续（用不存在字段制造 UNKNOWN 不影响结果）', () => {
    expect(truthOf({ all: [P_FALSE, P_UNKNOWN] })).toBe('FALSE');
  });

  it('any 短路：先遇到 TRUE 就返回 TRUE', () => {
    expect(truthOf({ any: [P_TRUE, P_UNKNOWN] })).toBe('TRUE');
  });

  it('嵌套组合保持三值语义', () => {
    const predicate: Predicate = {
      all: [
        { not: { any: [P_FALSE, P_UNKNOWN] } },
        { any: [P_FALSE, P_TRUE] },
      ],
    };
    // not(UNKNOWN) = UNKNOWN；all(UNKNOWN, TRUE) = UNKNOWN
    expect(truthOf(predicate)).toBe('UNKNOWN');
  });

  it('空 all 视为 TRUE、空 any 视为 FALSE（防御性语义）', () => {
    expect(truthOf({ all: [] })).toBe('TRUE');
    expect(truthOf({ any: [] })).toBe('FALSE');
  });
});

describe('predicate — 字段解析与「不猜」原则', () => {
  it('引用不存在的字段返回 UNKNOWN 且不抛错', () => {
    expect(() => truthOf({ op: 'eq', field: 'profile.typo_field', value: 'x' })).not.toThrow();
    expect(truthOf({ op: 'eq', field: 'profile.typo_field', value: 'x' })).toBe('UNKNOWN');
  });

  it('provenance=inferred 的值一律当 UNKNOWN', () => {
    expect(truthOf({ op: 'eq', field: 'profile.inferred_value', value: 'alpha' })).toBe('UNKNOWN');
    expect(truthOf({ op: 'exists', field: 'profile.inferred_value' })).toBe('UNKNOWN');
    expect(truthOf({ op: 'neq', field: 'profile.inferred_value', value: 'beta' })).toBe('UNKNOWN');
  });

  it('值为 null 时值相关算子返回 UNKNOWN，而 exists 可判定为 FALSE', () => {
    expect(truthOf({ op: 'in', field: 'profile.null_value', value: ['a'] })).toBe('UNKNOWN');
    expect(truthOf({ op: 'gte', field: 'profile.null_value', value: 1 })).toBe('UNKNOWN');
    expect(truthOf({ op: 'exists', field: 'profile.null_value' })).toBe('FALSE');
  });

  it('value 缺省时值相关算子返回 UNKNOWN', () => {
    expect(truthOf({ op: 'eq', field: 'profile.present' })).toBe('UNKNOWN');
  });

  it('in / not_in 的 value 不是数组时返回 UNKNOWN', () => {
    expect(truthOf({ op: 'in', field: 'profile.present', value: 'alpha' })).toBe('UNKNOWN');
    expect(truthOf({ op: 'not_in', field: 'profile.present', value: 'alpha' })).toBe('UNKNOWN');
  });

  it('不可比较的类型（数字 vs 字符串）返回 UNKNOWN', () => {
    expect(truthOf({ op: 'gte', field: 'profile.num', value: '10' })).toBe('UNKNOWN');
  });

  it('非有限数字不可比较 → UNKNOWN', () => {
    expect(truthOf({ op: 'gte', field: 'profile.num', value: Number.POSITIVE_INFINITY })).toBe('UNKNOWN');
  });

  it('in 的候选值包含 null 时按"两者皆空"比较（不会误判命中）', () => {
    expect(truthOf({ op: 'in', field: 'profile.present', value: ['zzz', null] })).toBe('FALSE');
  });

  it('派生字段：has_arrival_date / days_to_arrival / is_near_departure / window_days', () => {
    expect(resolveField('derived.has_arrival_date', scope)).toEqual({
      found: true,
      value: true,
      provenance: 'user_confirmed',
    });
    expect(resolveField('derived.days_to_arrival', scope).value).toBe(50);
    expect(resolveField('derived.is_near_departure', scope).value).toBe(false);
    expect(resolveField('derived.window_days', scope).value).toBe(30);
  });

  it('无抵达日时派生字段为 UNKNOWN 语义', () => {
    const noAnchorScope = createPredicateScope(makeProfile({ arrivalDate: null }), TODAY, 30);
    expect(resolveField('derived.has_arrival_date', noAnchorScope).value).toBe(false);
    expect(resolveField('derived.days_to_arrival', noAnchorScope).provenance).toBe('unknown');
    expect(resolveField('derived.is_near_departure', noAnchorScope).provenance).toBe('unknown');
    expect(
      evaluatePredicate({ op: 'gte', field: 'derived.days_to_arrival', value: 0 }, noAnchorScope),
    ).toBe('UNKNOWN');
  });

  it('临近出发时 is_near_departure 为 TRUE', () => {
    const nearScope = createPredicateScope(makeProfile({ arrivalDate: '2027-07-05' }), TODAY, 30);
    expect(resolveField('derived.is_near_departure', nearScope).value).toBe(true);
  });

  it('任务字段：status / applicability / due_at', () => {
    expect(resolveField('task.T03.status', scope).value).toBe('in_progress');
    expect(resolveField('task.T03.applicability', scope).value).toBe('applies');
    expect(resolveField('task.T03.due_at', scope).value).toBe('2027-07-10');
    expect(resolveField('task.T04.due_at', scope).provenance).toBe('unknown');
    expect(resolveField('task.T04.applicability', scope).found).toBe(false);
    expect(resolveField('task.T09.status', scope).found).toBe(false);
  });

  it('`profile.arrival_date` 由快照注入', () => {
    expect(resolveField('profile.arrival_date', scope).value).toBe('2027-08-20');
    expect(resolveField('profile.arrival_date', createPredicateScope(makeProfile({ arrivalDate: null }), TODAY)).provenance).toBe('unknown');
  });
});

describe('predicate — 字段收集辅助', () => {
  it('collectFields 去重并覆盖所有分支', () => {
    const predicate: Predicate = {
      all: [
        { op: 'exists', field: 'profile.a' },
        { any: [{ op: 'exists', field: 'profile.b' }, { not: { op: 'exists', field: 'profile.a' } }] },
      ],
    };
    expect(collectFields(predicate)).toEqual(['profile.a', 'profile.b']);
  });

  it('isUnknownField 覆盖缺失 / 推断 / null / 有值', () => {
    expect(isUnknownField('profile.not_a_field', scope)).toBe(true);
    expect(isUnknownField('profile.inferred_value', scope)).toBe(true);
    expect(isUnknownField('profile.null_value', scope)).toBe(true);
    expect(isUnknownField('profile.present', scope)).toBe(false);
  });

  it('toMissingFieldName 去掉命名空间', () => {
    expect(toMissingFieldName('profile.study_level')).toBe('study_level');
    expect(toMissingFieldName('meta.arrival_date.confidence')).toBe('arrival_date.confidence');
    expect(toMissingFieldName('derived.has_arrival_date')).toBe('arrival_date');
    expect(toMissingFieldName('derived.days_to_arrival')).toBe('arrival_date');
    expect(toMissingFieldName('derived.is_near_departure')).toBe('arrival_date');
    expect(toMissingFieldName('plain')).toBe('plain');
  });
});

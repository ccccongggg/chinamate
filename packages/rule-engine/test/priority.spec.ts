import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PRIORITY_CONFIG,
  applyPriorities,
  computePriority,
  resolvePriorityConfig,
  sortByPriority,
} from '../src/priority';
import type { Decision } from '../src/types';
import { ARRIVAL, TODAY, makeDecision } from './helpers';

const FAR_ANCHOR = '2027-09-20';
const NEAR_ANCHOR = '2027-07-05';

function score(decision: Decision, options: { anchor?: string | null; downstreamCount?: number } = {}): number {
  return computePriority({
    decision,
    downstreamCount: options.downstreamCount ?? 0,
    anchor: options.anchor === undefined ? FAR_ANCHOR : options.anchor,
    today: TODAY,
    config: DEFAULT_PRIORITY_CONFIG,
  });
}

describe('priority — 打分构成', () => {
  it('基数、紧急度、阻塞、阶段共同决定分数，并保留 3 位小数', () => {
    const decision = makeDecision({ taskId: 'T03', priorityBase: 3, stage: 'pre_departure_near', dueAt: '2027-07-08' });
    // base=1, urgency=(14-7)/14=0.5, blocking=0, stage=0.85
    // far: .4*1 + .3*.5 + .2*0 + .1*.85 = 0.635
    expect(score(decision)).toBe(0.635);
  });

  it('无截止日的任务取中低紧急度（0.3）', () => {
    const withDue = makeDecision({ taskId: 'T01', priorityBase: 1, dueAt: '2027-08-01', stage: 'pre_departure_far' });
    const withoutDue = makeDecision({ taskId: 'T01', priorityBase: 1, dueAt: null, stage: 'pre_departure_far' });
    expect(score(withoutDue)).toBeGreaterThan(score(withDue));
  });

  it('解锁下游越多分数越高', () => {
    const decision = makeDecision({ taskId: 'T01', priorityBase: 2, dueAt: '2027-08-01' });
    expect(score(decision, { downstreamCount: 3 })).toBeGreaterThan(score(decision, { downstreamCount: 0 }));
  });

  it('已逾期时紧急度被夹到 1', () => {
    const overdue = makeDecision({ taskId: 'T01', priorityBase: 1, dueAt: '2027-06-01', stage: 'pre_departure_far' });
    const justDue = makeDecision({ taskId: 'T01', priorityBase: 1, dueAt: TODAY, stage: 'pre_departure_far' });
    expect(score(overdue)).toBe(score(justDue));
  });

  it('待确认与被阻塞都会降权，但不会被隐藏', () => {
    const base = makeDecision({ taskId: 'T01', priorityBase: 2, dueAt: '2027-07-20' });
    const needsConfirmation = makeDecision({
      taskId: 'T01',
      priorityBase: 2,
      dueAt: '2027-07-20',
      applicability: 'needs_confirmation',
    });
    const blocked = makeDecision({ taskId: 'T01', priorityBase: 2, dueAt: '2027-07-20', blockedBy: ['T00'] });
    expect(score(needsConfirmation)).toBeCloseTo(score(base) - 0.15, 3);
    expect(score(blocked)).toBeCloseTo(score(base) - 0.1, 3);
  });

  it('分数始终落在 [0,1]', () => {
    const worst = makeDecision({
      taskId: 'T11',
      priorityBase: 1,
      stage: 'pre_departure_far',
      dueAt: '2028-01-01',
      applicability: 'needs_confirmation',
      blockedBy: ['T03'],
    });
    const best = makeDecision({ taskId: 'T03', priorityBase: 3, stage: 'arrival', dueAt: TODAY });
    expect(score(worst)).toBeGreaterThanOrEqual(0);
    expect(score(best)).toBeLessThanOrEqual(1);
  });
});

describe('priority — 临近出发的权重切换', () => {
  const longTerm = makeDecision({
    taskId: 'T01',
    priorityBase: 3,
    stage: 'pre_departure_far',
    dueAt: '2027-07-21', // 今天 + 20
  });
  const timeSensitive = makeDecision({
    taskId: 'T11',
    priorityBase: 1,
    stage: 'pre_departure_near',
    dueAt: '2027-07-03', // 今天 + 2
  });

  it('远离出发日时长期高优任务排在前面', () => {
    expect(score(longTerm, { anchor: FAR_ANCHOR })).toBeGreaterThan(score(timeSensitive, { anchor: FAR_ANCHOR }));
  });

  it('≤7 天时时间敏感任务反超（权重切换生效）', () => {
    expect(score(timeSensitive, { anchor: NEAR_ANCHOR })).toBeGreaterThan(score(longTerm, { anchor: NEAR_ANCHOR }));
  });

  it('无抵达日时使用远期权重', () => {
    expect(score(longTerm, { anchor: null })).toBe(score(longTerm, { anchor: FAR_ANCHOR }));
  });

  it('自定义 nearDepartureDays 生效', () => {
    const config = resolvePriorityConfig({ nearDepartureDays: 60 });
    const withCustom = computePriority({
      decision: longTerm,
      downstreamCount: 0,
      anchor: ARRIVAL,
      today: TODAY,
      config,
    });
    const far = computePriority({
      decision: longTerm,
      downstreamCount: 0,
      anchor: ARRIVAL,
      today: TODAY,
      config: DEFAULT_PRIORITY_CONFIG,
    });
    expect(withCustom).not.toBe(far);
  });
});

describe('priority — 稳定排序', () => {
  it('同分时按 priority_base desc → 模板顺序 asc → taskId asc 决定', () => {
    const input: Decision[] = [
      makeDecision({ taskId: 'T05', priorityScore: 0.5, priorityBase: 2, templateOrder: 4 }),
      makeDecision({ taskId: 'T03', priorityScore: 0.5, priorityBase: 3, templateOrder: 2 }),
      makeDecision({ taskId: 'T02', priorityScore: 0.5, priorityBase: 2, templateOrder: 1 }),
      makeDecision({ taskId: 'T01', priorityScore: 0.5, priorityBase: 2, templateOrder: 1 }),
      makeDecision({ taskId: 'T09', priorityScore: 0.7, priorityBase: 1, templateOrder: 8 }),
    ];
    const ordered = sortByPriority(input).map((decision) => decision.taskId);
    expect(ordered).toEqual(['T09', 'T03', 'T01', 'T02', 'T05']);
  });

  it('同一输入两次排序结果完全一致', () => {
    const input: Decision[] = Array.from({ length: 6 }, (_, index) =>
      makeDecision({ taskId: `T0${index + 1}`, priorityScore: 0.5, templateOrder: 0 }),
    );
    expect(sortByPriority(input).map((d) => d.taskId)).toEqual(sortByPriority([...input].reverse()).map((d) => d.taskId));
  });
});

describe('priority — 批量打分', () => {
  it('不进入计划的任务分数为 0 且排在最后', () => {
    const decisions: Decision[] = [
      makeDecision({ taskId: 'T01', priorityBase: 1, dueAt: '2027-08-01' }),
      makeDecision({ taskId: 'T02', priorityBase: 3, dueAt: '2027-07-02', inPlan: false }),
    ];
    const ordered = applyPriorities({
      decisions,
      downstreamCounts: new Map(),
      anchor: FAR_ANCHOR,
      today: TODAY,
      config: DEFAULT_PRIORITY_CONFIG,
    });
    expect(ordered[ordered.length - 1]?.taskId).toBe('T02');
    expect(ordered[ordered.length - 1]?.priorityScore).toBe(0);
    expect(ordered[0]?.priorityScore).toBeGreaterThan(0);
  });

  it('不修改入参', () => {
    const decision = makeDecision({ taskId: 'T01', dueAt: '2027-08-01' });
    applyPriorities({
      decisions: [decision],
      downstreamCounts: new Map(),
      anchor: FAR_ANCHOR,
      today: TODAY,
      config: DEFAULT_PRIORITY_CONFIG,
    });
    expect(decision.priorityScore).toBe(0);
  });

  it('resolvePriorityConfig 支持部分覆盖且不污染默认值', () => {
    const custom = resolvePriorityConfig({
      weightsNear: { urgency: 0.9 },
      maxDownstream: 10,
    });
    expect(custom.weightsNear.urgency).toBe(0.9);
    expect(custom.weightsNear.base).toBe(DEFAULT_PRIORITY_CONFIG.weightsNear.base);
    expect(custom.maxDownstream).toBe(10);
    expect(DEFAULT_PRIORITY_CONFIG.weightsNear.urgency).toBe(0.4);
  });

  it('resolvePriorityConfig 无参数时返回默认值的副本', () => {
    const config = resolvePriorityConfig();
    expect(config).toEqual(DEFAULT_PRIORITY_CONFIG);
    expect(config.weightsNear).not.toBe(DEFAULT_PRIORITY_CONFIG.weightsNear);
  });
});

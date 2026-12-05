import { describe, expect, it } from 'vitest';

import {
  TemplateGraphCycleError,
  buildPrerequisiteMap,
  computeBlockedBy,
  computeDownstreamCounts,
  findCycle,
  isApplicabilitySatisfied,
  isSatisfied,
  topologicalSort,
} from '../src/dependency';
import type { Applicability, Decision, TaskStatus, TemplateV1 } from '../src/types';
import { makeDecision, makeTemplate } from './helpers';

function graph(ids: string[], prerequisites: Record<string, string[]>): TemplateV1[] {
  return ids.map((id, index) =>
    makeTemplate({
      template_id: id,
      prerequisite_ids: prerequisites[id] ?? [],
      stage: 'pre_departure_far',
      // 保留定义顺序信息（在决策里体现为 templateOrder）
      version: index + 1,
    }),
  );
}

function decisionsOf(templates: TemplateV1[], overrides: Record<string, Partial<Decision>> = {}): Decision[] {
  return templates.map((template, index) =>
    makeDecision({
      taskId: template.template_id,
      prerequisiteIds: [...template.prerequisite_ids],
      templateOrder: index,
      ...(overrides[template.template_id] ?? {}),
    }),
  );
}

const CHAIN = graph(['T01', 'T02', 'T03', 'T04', 'T05'], {
  T03: ['T01', 'T02'],
  T04: ['T03'],
  T05: ['T04'],
});

describe('dependency — 拓扑排序', () => {
  it('按依赖先后输出，且同层保持模板定义顺序', () => {
    const ordered = topologicalSort(decisionsOf(CHAIN)).map((decision) => decision.taskId);
    expect(ordered).toEqual(['T01', 'T02', 'T03', 'T04', 'T05']);
  });

  it('同层节点的顺序由 templateOrder 决定（稳定）', () => {
    const templates = graph(['T01', 'T02'], {});
    const decisions = decisionsOf(templates).reverse(); // 打乱输入顺序
    const first = topologicalSort(decisions).map((decision) => decision.taskId);
    const second = topologicalSort([...decisions].reverse()).map((decision) => decision.taskId);
    expect(first).toEqual(['T01', 'T02']);
    expect(second).toEqual(first);
  });

  it('inPlan=false 的节点不进入拓扑序', () => {
    const ordered = topologicalSort(decisionsOf(CHAIN, { T02: { inPlan: false } })).map(
      (decision) => decision.taskId,
    );
    expect(ordered).not.toContain('T02');
    expect(ordered).toEqual(['T01', 'T03', 'T04', 'T05']);
  });

  it('指向不存在模板的前置被忽略（不让内容缺陷炸掉计划）', () => {
    const templates = graph(['T01'], { T01: ['T09'] });
    const ordered = topologicalSort(decisionsOf(templates));
    expect(ordered.map((decision) => decision.taskId)).toEqual(['T01']);
    expect(buildPrerequisiteMap(templates).get('T01')).toEqual([]);
  });
});

describe('dependency — 环检测', () => {
  it('有环时抛 TemplateGraphCycleError 并带上环上节点', () => {
    const cyclic = graph(['T01', 'T02', 'T03'], { T01: ['T03'], T02: ['T01'], T03: ['T02'] });
    const decisions = decisionsOf(cyclic);
    expect(() => topologicalSort(decisions)).toThrow(TemplateGraphCycleError);
    try {
      topologicalSort(decisions);
    } catch (error) {
      expect(error).toBeInstanceOf(TemplateGraphCycleError);
      expect((error as TemplateGraphCycleError).cycle.length).toBeGreaterThanOrEqual(2);
      expect((error as TemplateGraphCycleError).message).toContain('cycle');
    }
  });

  it('自依赖也会被识别为环', () => {
    const selfCycle = graph(['T01'], { T01: ['T01'] });
    expect(() => topologicalSort(decisionsOf(selfCycle))).toThrow(TemplateGraphCycleError);
  });

  it('findCycle 对无环图返回 null，对有环图返回环路径', () => {
    expect(findCycle(CHAIN)).toBeNull();
    const cyclic = graph(['T01', 'T02'], { T01: ['T02'], T02: ['T01'] });
    expect(findCycle(cyclic)).not.toBeNull();
  });
});

describe('dependency — 依赖满足语义', () => {
  it('completed 与 not_applicable 都视为已满足', () => {
    expect(isSatisfied('completed')).toBe(true);
    expect(isSatisfied('not_applicable')).toBe(true);
    expect(isSatisfied('to_do')).toBe(false);
    expect(isSatisfied('in_progress')).toBe(false);
    expect(isSatisfied('needs_confirmation')).toBe(false);
    expect(isSatisfied(null)).toBe(false);
    expect(isSatisfied(undefined)).toBe(false);
  });

  it('not_applies 视为依赖已满足', () => {
    expect(isApplicabilitySatisfied('not_applies')).toBe(true);
    expect(isApplicabilitySatisfied('applies')).toBe(false);
    expect(isApplicabilitySatisfied('needs_confirmation')).toBe(false);
    expect(isApplicabilitySatisfied(null)).toBe(false);
    expect(isApplicabilitySatisfied(undefined)).toBe(false);
  });

  it('blocked_by 只包含未满足的前置', () => {
    const decision = makeDecision({ taskId: 'T05', prerequisiteIds: ['T04', 'T03'] });
    const statuses: Record<string, TaskStatus> = { T04: 'completed', T03: 'to_do' };
    const applicability: Record<string, Applicability> = {};
    const blockedBy = computeBlockedBy(decision, {
      statusOf: (taskId) => statuses[taskId],
      applicabilityOf: (taskId) => applicability[taskId],
    });
    expect(blockedBy).toEqual(['T03']);
  });

  it('前置标记 not_applicable 后解除阻塞', () => {
    const decision = makeDecision({ taskId: 'T08', prerequisiteIds: ['T06', 'T07'] });
    const blockedBy = computeBlockedBy(decision, {
      statusOf: (taskId) => (taskId === 'T06' ? 'not_applicable' : 'to_do'),
      applicabilityOf: () => undefined,
    });
    expect(blockedBy).toEqual(['T07']);
  });

  it('前置模板判定为 not_applies 时也算满足（下游不被机械阻塞）', () => {
    const decision = makeDecision({ taskId: 'T08', prerequisiteIds: ['T06'] });
    const blockedBy = computeBlockedBy(decision, {
      statusOf: () => undefined,
      applicabilityOf: (taskId) => (taskId === 'T06' ? 'not_applies' : 'applies'),
    });
    expect(blockedBy).toEqual([]);
  });
});

describe('dependency — 下游任务计数', () => {
  it('统计直接与间接下游数量', () => {
    const counts = computeDownstreamCounts(decisionsOf(CHAIN));
    expect(counts.get('T01')).toBe(3); // T03 -> T04 -> T05
    expect(counts.get('T02')).toBe(3);
    expect(counts.get('T03')).toBe(2);
    expect(counts.get('T04')).toBe(1);
    expect(counts.get('T05')).toBe(0);
  });

  it('只统计进入计划的任务', () => {
    const counts = computeDownstreamCounts(decisionsOf(CHAIN, { T05: { inPlan: false } }));
    expect(counts.get('T04')).toBe(0);
    expect(counts.has('T05')).toBe(false);
  });
});

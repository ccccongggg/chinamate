/**
 * 依赖图：构建、环检测、拓扑排序、`blocked_by` 计算。
 *
 * 关键语义（架构文档 §6.4）：
 * - `completed` 与 `not_applicable` 都视为"已满足" —— 一件不需要做的事不应该继续阻塞下游；
 * - 拓扑排序只决定先后顺序，**不决定能不能做**；`blocked_by` 单独算，因为用户仍要能看到
 *   被阻塞任务的详情（"为什么现在还不能做"）。
 */
import type { Applicability, Decision, TaskStatus, TemplateV1 } from './types';

/** 模板依赖图存在环。CI 中必须为 0；运行时出现说明有人绕过 CI 改了模板。 */
export class TemplateGraphCycleError extends Error {
  readonly cycle: string[];

  constructor(cycle: readonly string[]) {
    super(`task template dependency graph contains a cycle: ${[...cycle].join(' -> ')}`);
    this.name = 'TemplateGraphCycleError';
    this.cycle = [...cycle];
  }
}

/** 状态是否已满足下游前置要求。 */
export function isSatisfied(status: TaskStatus | null | undefined): boolean {
  return status === 'completed' || status === 'not_applicable';
}

/** 适用性为 `not_applies` 的模板视为不需要做 → 依赖已满足。 */
export function isApplicabilitySatisfied(applicability: Applicability | null | undefined): boolean {
  return applicability === 'not_applies';
}

/** 稳定的 task 比较（模板定义顺序 → taskId 字典序）。 */
function compareDecisions(left: Decision, right: Decision): number {
  if (left.templateOrder !== right.templateOrder) {
    return left.templateOrder - right.templateOrder;
  }
  if (left.taskId === right.taskId) {
    return 0;
  }
  return left.taskId < right.taskId ? -1 : 1;
}

/** 在已排序数组中按稳定序插入。 */
function insertSorted(queue: Decision[], node: Decision): void {
  let index = queue.length;
  for (let i = 0; i < queue.length; i += 1) {
    if (compareDecisions(node, queue[i] as Decision) < 0) {
      index = i;
      break;
    }
  }
  queue.splice(index, 0, node);
}

/**
 * 从模板列表构建 `taskId → prerequisite_ids` 映射。
 *
 * 只保留存在的模板作为节点；指向不存在模板的前置会被 `graph.spec.ts` 断言拦下，
 * 运行时则直接忽略（不让内容缺陷炸掉计划）。
 */
export function buildPrerequisiteMap(templates: readonly TemplateV1[]): Map<string, string[]> {
  const known = new Set(templates.map((template) => template.template_id));
  const map = new Map<string, string[]>();
  for (const template of templates) {
    map.set(
      template.template_id,
      template.prerequisite_ids.filter((id) => known.has(id)),
    );
  }
  return map;
}

/**
 * 检测依赖环。
 *
 * @returns 环上的节点序列；无环返回 `null`
 */
export function findCycle(templates: readonly TemplateV1[]): string[] | null {
  const prerequisites = buildPrerequisiteMap(templates);
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const stack: string[] = [];
  let cycle: string[] | null = null;

  const walk = (node: string): boolean => {
    if (inStack.has(node)) {
      const start = stack.indexOf(node);
      cycle = stack.slice(start >= 0 ? start : 0).concat(node);
      return true;
    }
    if (visited.has(node)) {
      return false;
    }
    visited.add(node);
    inStack.add(node);
    stack.push(node);
    for (const prerequisite of prerequisites.get(node) ?? []) {
      if (walk(prerequisite)) {
        return true;
      }
    }
    stack.pop();
    inStack.delete(node);
    return false;
  };

  for (const node of prerequisites.keys()) {
    if (walk(node)) {
      break;
    }
  }
  return cycle;
}

/**
 * Kahn 拓扑排序（稳定序）。
 *
 * @param decisions 决策列表（只有 `inPlan` 的参与排序）
 * @returns 拓扑序决策（新数组，`inPlan=false` 的元素不包含在内）
 * @throws {TemplateGraphCycleError} 存在环
 */
export function topologicalSort(decisions: readonly Decision[]): Decision[] {
  const nodes = decisions.filter((decision) => decision.inPlan);
  const byId = new Map(nodes.map((decision) => [decision.taskId, decision]));
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const node of nodes) {
    const prerequisites = node.prerequisiteIds.filter((id) => byId.has(id));
    indegree.set(node.taskId, prerequisites.length);
    for (const prerequisite of prerequisites) {
      const list = dependents.get(prerequisite);
      if (list === undefined) {
        dependents.set(prerequisite, [node.taskId]);
      } else {
        list.push(node.taskId);
      }
    }
  }

  const ready: Decision[] = nodes
    .filter((node) => (indegree.get(node.taskId) ?? 0) === 0)
    .sort(compareDecisions);

  const ordered: Decision[] = [];
  let cursor = 0;
  while (cursor < ready.length) {
    const current = ready[cursor] as Decision;
    cursor += 1;
    ordered.push(current);
    for (const dependentId of dependents.get(current.taskId) ?? []) {
      const remaining = (indegree.get(dependentId) ?? 1) - 1;
      indegree.set(dependentId, remaining);
      if (remaining === 0) {
        const dependent = byId.get(dependentId);
        if (dependent !== undefined) {
          insertSorted(ready, dependent);
        }
      }
    }
  }

  if (ordered.length !== nodes.length) {
    const orderedIds = new Set(ordered.map((decision) => decision.taskId));
    const residual = nodes
      .filter((node) => !orderedIds.has(node.taskId))
      .map((node) => node.taskId)
      .sort();
    throw new TemplateGraphCycleError(residual);
  }

  return ordered;
}

/** 状态/适用性查询函数集合。 */
export interface TaskStateAccessors {
  statusOf: (taskId: string) => TaskStatus | undefined;
  applicabilityOf: (taskId: string) => Applicability | undefined;
}

/**
 * 计算未满足的前置任务。
 *
 * @param decision 目标决策
 * @param accessors 状态查询函数
 */
export function computeBlockedBy(decision: Decision, accessors: TaskStateAccessors): string[] {
  return decision.prerequisiteIds.filter((prerequisiteId) => {
    const status = accessors.statusOf(prerequisiteId);
    if (isSatisfied(status)) {
      return false;
    }
    return !isApplicabilitySatisfied(accessors.applicabilityOf(prerequisiteId));
  });
}

/**
 * 计算每个任务解锁的下游任务数（用于优先级 `blocking` 项）。
 *
 * @param decisions 决策列表
 * @returns `taskId → 下游任务数`（含间接下游）
 */
export function computeDownstreamCounts(decisions: readonly Decision[]): Map<string, number> {
  const inPlan = decisions.filter((decision) => decision.inPlan);
  const directChildren = new Map<string, string[]>();
  for (const decision of inPlan) {
    for (const prerequisiteId of decision.prerequisiteIds) {
      const children = directChildren.get(prerequisiteId);
      if (children === undefined) {
        directChildren.set(prerequisiteId, [decision.taskId]);
      } else {
        children.push(decision.taskId);
      }
    }
  }

  const counts = new Map<string, number>();
  for (const decision of inPlan) {
    const seen = new Set<string>();
    const queue = [...(directChildren.get(decision.taskId) ?? [])];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      if (seen.has(current)) {
        continue;
      }
      seen.add(current);
      queue.push(...(directChildren.get(current) ?? []));
    }
    counts.set(decision.taskId, seen.size);
  }
  return counts;
}

/**
 * 重算策略（架构文档 §6.9）。
 *
 * `replan(existing, newDecisions, trigger)` 是**纯函数**：接收旧状态与新决策，
 * 输出 `TaskPatch[]`，不碰数据库。这样"抵达日变更后 T05 的 due 应该是什么"
 * 可以写成表驱动测试，而不是点着页面手工验。
 *
 * 铁律：`completed` 与 `not_applicable` 是用户终态，系统永不改写。
 * 唯一例外（架构 §6.9 明确要求）：档案字段变更时，`not_applicable` 需要**重新求值**——
 * 若规则现已判定适用，则唤醒为 `needs_confirmation` 并推送"情况有变"通知，
 * 由用户确认。绝不允许静默复活。
 */
import { isSatisfied } from './dependency';
import type {
  Decision,
  ExistingTask,
  ReplanTrigger,
  TaskPatch,
  TaskPatchSet,
  TaskStatus,
} from './types';

/** 重算选项。 */
export interface ReplanOptions {
  /**
   * 是否允许档案变更唤醒 `not_applicable`（默认 `false`，需显式开启）。
   *
   * 开启后必须同时发送"情况有变，这个任务回来了"的通知，由用户确认。
   */
  allowReactivateOnProfileChange?: boolean;
}

interface FieldScope {
  due: boolean;
  blocked: boolean;
  priority: boolean;
  applicability: boolean;
  status: boolean;
}

const FULL_SCOPE: FieldScope = {
  due: true,
  blocked: true,
  priority: true,
  applicability: true,
  status: true,
};

/**
 * 每种触发源允许改写的字段范围。
 *
 * 抵达日变更只改时间与排序 —— 不动适用性，避免"改个日期把任务改没了"。
 */
const TRIGGER_SCOPES: Record<ReplanTrigger, FieldScope> = {
  initial: { due: false, blocked: false, priority: false, applicability: false, status: false },
  arrival_date_changed: { due: true, blocked: false, priority: true, applicability: false, status: false },
  prerequisite_not_applicable: { due: true, blocked: true, priority: true, applicability: true, status: true },
  prerequisite_completed: { due: true, blocked: true, priority: true, applicability: true, status: true },
  profile_changed: FULL_SCOPE,
  postpone: { due: true, blocked: false, priority: true, applicability: false, status: false },
};

function sameList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((value, index) => value === right[index]);
}

function isTerminalStatus(status: TaskStatus): boolean {
  return status === 'completed' || status === 'not_applicable';
}

/**
 * 计算下一个状态（仅对非终态生效）。
 *
 * - 规则现已判定适用且无阻塞 → `to_do`
 * - 规则判定待确认 → `needs_confirmation`
 * - `in_progress` 保持用户已开始的事实，不被规则改写
 */
function nextStatusFor(task: ExistingTask, decision: Decision): TaskStatus {
  if (task.status === 'in_progress') {
    return 'in_progress';
  }
  if (decision.applicability === 'applies') {
    return 'to_do';
  }
  if (decision.applicability === 'needs_confirmation') {
    return 'needs_confirmation';
  }
  return task.status;
}

/**
 * 计算重算补丁。
 *
 * @param existing 现有用户任务
 * @param nextDecisions `evaluatePlan` 的新决策
 * @param trigger 触发源
 * @param options 重算选项
 */
export function replan(
  existing: readonly ExistingTask[],
  nextDecisions: readonly Decision[],
  trigger: ReplanTrigger,
  options: ReplanOptions = {},
): TaskPatch[] {
  const scope = TRIGGER_SCOPES[trigger];
  const existingByTask = new Map(existing.map((task) => [task.taskId, task]));
  const decisionByTask = new Map(nextDecisions.map((decision) => [decision.taskId, decision]));
  const patches: TaskPatch[] = [];

  // 1) 已有任务：按触发源的可改字段范围更新，终态一律不动
  for (const task of existing) {
    const decision = decisionByTask.get(task.taskId);

    if (decision === undefined) {
      // 模板已下线 / 不再生成：离开计划，但绝不改写用户终态
      if (!isTerminalStatus(task.status)) {
        patches.push({
          userTaskId: task.userTaskId,
          taskId: task.taskId,
          create: false,
          set: { inPlan: false },
          events: [
            { action: 'system_recompute', from: task.status, to: task.status, reason: 'template_unavailable' },
          ],
        });
      }
      continue;
    }

    // 用户终态：completed 永不改写
    if (task.status === 'completed') {
      continue;
    }

    // not_applicable：只有"档案变更 + 显式开启"才允许唤醒为用户确认
    if (task.status === 'not_applicable') {
      const canReactivate =
        scope.applicability &&
        trigger === 'profile_changed' &&
        options.allowReactivateOnProfileChange === true &&
        decision.applicability === 'applies';
      if (canReactivate) {
        patches.push({
          userTaskId: task.userTaskId,
          taskId: task.taskId,
          create: false,
          set: {
            status: 'needs_confirmation',
            applicability: 'needs_confirmation',
            inPlan: true,
            ...(scope.due ? { dueAt: decision.dueAt, dueSource: decision.dueSource } : {}),
            ...(scope.blocked ? { blockedBy: [...decision.blockedBy] } : {}),
            ...(scope.priority ? { priorityScore: decision.priorityScore } : {}),
          },
          events: [
            {
              action: 'reactivate',
              from: 'not_applicable',
              to: 'needs_confirmation',
              reason: 'profile_changed',
            },
          ],
        });
      }
      continue;
    }

    const set: TaskPatchSet = {};
    if (scope.due && !task.userPinnedDue) {
      if (decision.dueAt !== task.dueAt || decision.dueSource !== task.dueSource) {
        set.dueAt = decision.dueAt;
        set.dueSource = decision.dueSource;
      }
    }
    if (scope.blocked && !sameList(decision.blockedBy, task.blockedBy)) {
      set.blockedBy = [...decision.blockedBy];
    }
    if (scope.priority && decision.priorityScore !== task.priorityScore) {
      set.priorityScore = decision.priorityScore;
    }
    if (scope.applicability && decision.applicability !== task.applicability) {
      set.applicability = decision.applicability;
    }

    let nextStatus: TaskStatus = task.status;
    if (scope.status) {
      nextStatus = nextStatusFor(task, decision);
      if (nextStatus !== task.status) {
        set.status = nextStatus;
      }
    }

    if (scope.applicability && !decision.inPlan) {
      // 规则判定不再适用 → 离开计划（状态保持不变，前端提示"情况有变"）
      set.inPlan = false;
    }

    if (Object.keys(set).length === 0) {
      continue;
    }

    patches.push({
      userTaskId: task.userTaskId,
      taskId: task.taskId,
      create: false,
      set,
      events:
        nextStatus === task.status
          ? []
          : [{ action: 'system_recompute', from: task.status, to: nextStatus, reason: trigger }],
    });
  }

  // 2) 新任务：进入计划且不属于不适用
  for (const decision of nextDecisions) {
    if (existingByTask.has(decision.taskId) || !decision.inPlan) {
      continue;
    }
    const status: TaskStatus = decision.applicability === 'applies' ? 'to_do' : 'needs_confirmation';
    patches.push({
      userTaskId: '',
      taskId: decision.taskId,
      create: true,
      set: {
        status,
        applicability: decision.applicability,
        inPlan: true,
        dueAt: decision.dueAt,
        dueSource: decision.dueSource,
        blockedBy: [...decision.blockedBy],
        priorityScore: decision.priorityScore,
      },
      events: [{ action: 'system_generate', from: null, to: status, reason: trigger }],
    });
  }

  return patches;
}

/** 判断某个前置集合是否都已饱和（供调用方复用同一语义）。 */
export function allPrerequisitesSatisfied(
  prerequisiteIds: readonly string[],
  statusOf: (taskId: string) => TaskStatus | undefined,
): boolean {
  return prerequisiteIds.every((taskId) => isSatisfied(statusOf(taskId)));
}

/**
 * 给决策补上 `userTaskId`（契约 `PlanTask.user_task_id`）。
 *
 * 引擎不知道数据库 id，所以 `evaluatePlan` 输出里没有这个字段；
 * 这里是纯函数补水，API 层不需要写 mapper 逻辑。
 * 找不到对应用户任务（新建）时保持字段缺失，而不是填 `null`——
 * 契约里 `user_task_id` 是 `optional()`，给 `null` 会被拒。
 *
 * @param decisions `evaluatePlan` 的输出
 * @param existingTasks 该用户当前的全部任务
 */
export function attachUserTaskIds(
  decisions: readonly Decision[],
  existingTasks: readonly ExistingTask[],
): Decision[] {
  const userTaskIdByTask = new Map(existingTasks.map((task) => [task.taskId, task.userTaskId]));
  return decisions.map((decision) => {
    const userTaskId = userTaskIdByTask.get(decision.taskId);
    if (userTaskId === undefined) {
      return { ...decision };
    }
    return { ...decision, userTaskId };
  });
}

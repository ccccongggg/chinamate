/**
 * 任务状态机（架构文档 §6.8 的 13 条迁移）。
 *
 * 设计要点：
 * - `complete` / `mark_not_applicable` / `reopen` / `confirm_applicable` 必须带
 *   `confirmed: true`（前端二次确认，服务端校验），否则 `CONFIRMATION_REQUIRED`。
 * - 前置未完成**不硬禁止** `complete`，而是 `PRECONDITION_BLOCKED` + 允许显式 override
 *   并留痕（`completed_by='user_override_blocked'`）。硬禁止只会逼用户撒谎。
 * - `not_applicable → completed` 与 `completed → mark_not_applicable` **永久非法**：
 *   让"我判断错了"这件事显式发生，避免绕过适用性判断。
 */
import { diffDays, isDateOnly } from './dates';
import type {
  StateTransitionResult,
  TaskAction,
  TaskStatus,
  TransitionFailureReason,
  TransitionInput,
  UserTaskAction,
} from './types';

/**
 * 用户可执行的 7 个动作（与契约 `TaskActionSchema` 一一对应，**不得自造别名**）。
 *
 * 服务端返回 `allowed_actions` 时必须用 {@link allowedUserActions}，
 * 它只产出这 7 个字符串，不会漏出 `system_generate` / `system_recompute`。
 */
export const USER_TASK_ACTIONS: readonly UserTaskAction[] = [
  'start',
  'complete',
  'mark_not_applicable',
  'reopen',
  'postpone',
  'confirm_applicable',
  'reactivate',
];

/** 全部动作（用于穷举矩阵测试）。 */
export const ALL_TASK_ACTIONS: readonly TaskAction[] = [
  'system_generate',
  'confirm_applicable',
  'start',
  'complete',
  'mark_not_applicable',
  'reopen',
  'reactivate',
  'postpone',
  'system_recompute',
];

/** 全部状态（`null` 表示任务尚不存在）。 */
export const ALL_TASK_STATUSES: readonly (TaskStatus | null)[] = [
  null,
  'needs_confirmation',
  'to_do',
  'in_progress',
  'completed',
  'not_applicable',
];

/** 需要用户显式确认的动作。 */
export const CONFIRMATION_REQUIRED_ACTIONS: readonly TaskAction[] = [
  'complete',
  'mark_not_applicable',
  'reopen',
  'confirm_applicable',
];

/**
 * 结构合法性表：`from` → 允许的动作。
 *
 * 第 12 / 13 条迁移（`not_applicable → complete`、`completed → mark_not_applicable`）
 * 通过"不出现在表中"实现永久非法。
 */
const STRUCTURAL_TABLE: Record<string, readonly TaskAction[]> = {
  __new__: ['system_generate', 'system_recompute'],
  needs_confirmation: ['confirm_applicable', 'mark_not_applicable', 'postpone', 'system_recompute'],
  to_do: ['start', 'complete', 'mark_not_applicable', 'postpone', 'system_recompute'],
  in_progress: ['complete', 'mark_not_applicable', 'postpone', 'system_recompute'],
  completed: ['reopen', 'system_recompute'],
  not_applicable: ['reactivate', 'system_recompute'],
};

/** 永久非法的迁移（规则 12 / 13）。 */
const FORBIDDEN_FOREVER: readonly string[] = ['not_applicable>complete', 'completed>mark_not_applicable'];

/** 状态是否可迁移到该动作（结构性判断，不含 guard）。 */
export function isStructurallyAllowed(from: TaskStatus | null, action: TaskAction): boolean {
  const key = from === null ? '__new__' : from;
  return (STRUCTURAL_TABLE[key] ?? []).includes(action);
}

/** 当前状态下结构合法的动作列表（供前端渲染按钮）。 */
export function allowedActions(from: TaskStatus | null): TaskAction[] {
  const key = from === null ? '__new__' : from;
  return [...(STRUCTURAL_TABLE[key] ?? [])];
}

/** 是否是已知动作（防御绕过类型系统的调用）。 */
export function isKnownTaskAction(action: string): action is TaskAction {
  return (ALL_TASK_ACTIONS as readonly string[]).includes(action);
}

/** 是否是用户可执行动作（契约 7 个之一）。 */
export function isUserTaskAction(action: string): action is UserTaskAction {
  return (USER_TASK_ACTIONS as readonly string[]).includes(action);
}

/**
 * 当前状态下**用户**可执行的动作（`allowed_actions` 响应用这个）。
 *
 * 顺序固定为 {@link USER_TASK_ACTIONS} 的定义顺序，保证同一状态两次调用结果一致。
 */
export function allowedUserActions(from: TaskStatus | null): UserTaskAction[] {
  const structural = new Set<string>(allowedActions(from));
  return USER_TASK_ACTIONS.filter((action) => structural.has(action));
}

/** 状态是否属于用户终态（系统重算不得改写）。 */
export function isTerminalForSystem(status: TaskStatus): boolean {
  return status === 'completed' || status === 'not_applicable';
}

function failure(
  from: TaskStatus | null,
  reason: TransitionFailureReason,
  messageKey: string,
  canOverride?: boolean,
): StateTransitionResult {
  return {
    ok: false,
    reason,
    messageKey,
    ...(canOverride === undefined ? {} : { canOverride }),
    // 响应里只暴露用户可执行动作，避免 API 把 system_* 透给前端
    allowedActions: allowedUserActions(from),
  };
}

/**
 * 校验并执行一次状态迁移。
 *
 * @param input 迁移输入（`from` / `action` + 各动作的 guard 参数）
 * @returns 成功时返回 `{ok:true, next}`；失败时返回原因与当前状态的合法动作
 */
export function assertTransition(input: TransitionInput): StateTransitionResult {
  const { from, action } = input;
  const confirmed = input.confirmed === true;
  const requiresConfirmation = CONFIRMATION_REQUIRED_ACTIONS.includes(action);

  // 防御：调用方绕过类型系统传入未知动作
  if (!isKnownTaskAction(action)) {
    return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.unknown_action');
  }

  // 规则 12 / 13：永久非法（需先 reactivate / reopen）
  const transitionKey = `${from ?? '__new__'}>${action}`;
  if (FORBIDDEN_FOREVER.includes(transitionKey)) {
    return failure(from, 'ILLEGAL_TRANSITION', `transition.forbidden.${action}_from_${from as TaskStatus}`);
  }

  // 规则 1 / 2：从"不存在"生成
  if (action === 'system_generate') {
    if (from !== null) {
      return failure(from, 'ILLEGAL_TRANSITION', `transition.illegal.system_generate_from_${from}`);
    }
    if (input.applicability === 'not_applies') {
      return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.system_generate_not_applies');
    }
    const derived: TaskStatus = input.applicability === 'applies' ? 'to_do' : 'needs_confirmation';
    const target = input.to ?? derived;
    if (target !== 'to_do' && target !== 'needs_confirmation') {
      return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.system_generate_target');
    }
    if (input.applicability !== undefined && target !== derived) {
      return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.system_generate_mismatch');
    }
    return {
      ok: true,
      next: target,
      requiresConfirmation: false,
      overrodeBlocked: false,
      messageKey: `transition.ok.system_generate.${target}`,
    };
  }

  // 规则 11：系统重算（不能改写用户终态）
  if (action === 'system_recompute') {
    const target = input.to ?? from ?? 'needs_confirmation';
    if (from === 'completed' && target !== 'completed') {
      return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.recompute_completed');
    }
    if (from === 'not_applicable' && target !== 'not_applicable') {
      return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.recompute_not_applicable');
    }
    return {
      ok: true,
      next: target,
      requiresConfirmation: false,
      overrodeBlocked: false,
      messageKey: `transition.ok.system_recompute.${target}`,
    };
  }

  // 其余动作要求任务已存在
  if (from === null) {
    return failure(from, 'ILLEGAL_TRANSITION', `transition.illegal.${action}_from_new`);
  }

  if (!isStructurallyAllowed(from, action)) {
    return failure(from, 'ILLEGAL_TRANSITION', `transition.illegal.${action}_from_${from}`);
  }

  switch (action) {
    // 规则 3
    case 'confirm_applicable': {
      if (!confirmed) {
        return failure(from, 'CONFIRMATION_REQUIRED', 'transition.confirmation_required.confirm_applicable');
      }
      if (input.applicability === 'not_applies') {
        return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.confirm_applicable_not_applies');
      }
      if ((input.missingFields ?? []).length > 0) {
        return failure(from, 'ILLEGAL_TRANSITION', 'transition.profile_incomplete');
      }
      return {
        ok: true,
        next: 'to_do',
        requiresConfirmation,
        overrodeBlocked: false,
        messageKey: 'transition.ok.confirm_applicable',
      };
    }

    // 规则 5
    case 'start':
      return {
        ok: true,
        next: 'in_progress',
        requiresConfirmation,
        overrodeBlocked: false,
        messageKey: 'transition.ok.start',
      };

    // 规则 6
    case 'complete': {
      if (!confirmed) {
        return failure(from, 'CONFIRMATION_REQUIRED', 'transition.confirmation_required.complete');
      }
      const blockedBy = input.blockedBy ?? [];
      if (blockedBy.length > 0 && input.overrideBlocked !== true) {
        return failure(from, 'PRECONDITION_BLOCKED', 'transition.precondition_blocked', true);
      }
      const overrodeBlocked = blockedBy.length > 0 && input.overrideBlocked === true;
      return {
        ok: true,
        next: 'completed',
        requiresConfirmation,
        overrodeBlocked,
        messageKey: overrodeBlocked ? 'transition.ok.complete_override_blocked' : 'transition.ok.complete',
      };
    }

    // 规则 4 / 7
    case 'mark_not_applicable': {
      if (!confirmed) {
        return failure(from, 'CONFIRMATION_REQUIRED', 'transition.confirmation_required.mark_not_applicable');
      }
      if (typeof input.reason !== 'string' || input.reason.trim().length === 0) {
        return failure(from, 'ILLEGAL_TRANSITION', 'transition.reason_required');
      }
      return {
        ok: true,
        next: 'not_applicable',
        requiresConfirmation,
        overrodeBlocked: false,
        messageKey: 'transition.ok.mark_not_applicable',
      };
    }

    // 规则 8
    case 'reopen': {
      if (!confirmed) {
        return failure(from, 'CONFIRMATION_REQUIRED', 'transition.confirmation_required.reopen');
      }
      return {
        ok: true,
        next: 'in_progress',
        requiresConfirmation,
        overrodeBlocked: false,
        messageKey: 'transition.ok.reopen',
      };
    }

    // 规则 9
    case 'reactivate':
      return {
        ok: true,
        next: 'needs_confirmation',
        requiresConfirmation,
        overrodeBlocked: false,
        messageKey: 'transition.ok.reactivate',
      };

    // 规则 10
    case 'postpone': {
      const postponeTo = input.postponeTo;
      if (typeof postponeTo !== 'string' || !isDateOnly(postponeTo)) {
        return failure(from, 'ILLEGAL_TRANSITION', 'transition.postpone_to_required');
      }
      if (typeof input.today === 'string' && isDateOnly(input.today)) {
        const delta = diffDays(postponeTo, input.today);
        if (delta === null || delta <= 0) {
          return failure(from, 'ILLEGAL_TRANSITION', 'transition.postpone_to_must_be_future');
        }
      }
      return {
        ok: true,
        next: from,
        requiresConfirmation,
        overrodeBlocked: false,
        messageKey: 'transition.ok.postpone',
      };
    }
  }

  /* v8 ignore next 3 -- switch 已穷尽 TaskAction，此行仅用于类型完备性 */
  return failure(from, 'ILLEGAL_TRANSITION', 'transition.illegal.unknown_action');
}

/** 便捷判断：能否从 `from` 执行 `action`（只做结构判断）。 */
export function canTransition(from: TaskStatus | null, action: TaskAction): boolean {
  return isStructurallyAllowed(from, action);
}

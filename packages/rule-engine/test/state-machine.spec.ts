import { describe, expect, it } from 'vitest';

import {
  ALL_TASK_ACTIONS,
  ALL_TASK_STATUSES,
  CONFIRMATION_REQUIRED_ACTIONS,
  USER_TASK_ACTIONS,
  allowedActions,
  allowedUserActions,
  assertTransition,
  canTransition,
  isKnownTaskAction,
  isStructurallyAllowed,
  isTerminalForSystem,
  isUserTaskAction,
} from '../src/state-machine';
import type { TaskAction, TaskStatus, TransitionInput } from '../src/types';
import { TODAY } from './helpers';

/** 结构合法表（与架构文档 §6.8 的 13 条迁移一一对应）。 */
const ALLOWED: Record<string, TaskAction[]> = {
  __new__: ['system_generate', 'system_recompute'],
  needs_confirmation: ['confirm_applicable', 'mark_not_applicable', 'postpone', 'system_recompute'],
  to_do: ['start', 'complete', 'mark_not_applicable', 'postpone', 'system_recompute'],
  in_progress: ['complete', 'mark_not_applicable', 'postpone', 'system_recompute'],
  completed: ['reopen', 'system_recompute'],
  not_applicable: ['reactivate', 'system_recompute'],
};

/**
 * 构造"一切 guard 都满足"的输入。
 *
 * 这样矩阵测试只反映**结构合法性 + 规则 12/13**，不会被 guard 干扰。
 */
function generousInput(from: TaskStatus | null, action: TaskAction): TransitionInput {
  const input: TransitionInput = {
    from,
    action,
    confirmed: true,
    reason: 'user confirmed not applicable',
    blockedBy: [],
    overrideBlocked: false,
    postponeTo: '2027-08-01',
    today: TODAY,
    applicability: 'applies',
  };
  if (action === 'system_recompute') {
    input.to = from ?? 'needs_confirmation';
  }
  return input;
}

const MATRIX = ALL_TASK_STATUSES.flatMap((from) =>
  ALL_TASK_ACTIONS.map((action) => ({ from, action })),
);

describe('state-machine — from × action 全矩阵（6 × 9 = 54）', () => {
  it.each(MATRIX)('from=$from action=$action', ({ from, action }) => {
    const result = assertTransition(generousInput(from, action));
    const fromKey = from === null ? '__new__' : from;
    const expectedOk = ALLOWED[fromKey]?.includes(action) ?? false;

    expect(result.ok).toBe(expectedOk);

    if (result.ok) {
      expect(result.next).toBeTypeOf('string');
      expect(result.messageKey.length).toBeGreaterThan(0);
    } else {
      expect(['ILLEGAL_TRANSITION', 'CONFIRMATION_REQUIRED', 'PRECONDITION_BLOCKED']).toContain(
        result.reason,
      );
      expect(result.messageKey.length).toBeGreaterThan(0);
      expect(result.allowedActions).toEqual(allowedUserActions(from));
    }
  });

  it('规则 12：not_applicable → complete 永久非法（需先 reactivate）', () => {
    const result = assertTransition({
      from: 'not_applicable',
      action: 'complete',
      confirmed: true,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('ILLEGAL_TRANSITION');
      expect(result.messageKey).toContain('forbidden');
    }
  });

  it('规则 13：completed → mark_not_applicable 永久非法（需先 reopen）', () => {
    const result = assertTransition({
      from: 'completed',
      action: 'mark_not_applicable',
      confirmed: true,
      reason: 'x',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('ILLEGAL_TRANSITION');
      expect(result.messageKey).toContain('forbidden');
    }
  });
});

describe('state-machine — 13 条迁移的关键 guard', () => {
  it('规则 1：system_generate + applies → to_do', () => {
    const result = assertTransition({ from: null, action: 'system_generate', applicability: 'applies' });
    expect(result).toMatchObject({ ok: true, next: 'to_do', requiresConfirmation: false });
  });

  it('规则 2：system_generate + needs_confirmation → needs_confirmation', () => {
    const result = assertTransition({
      from: null,
      action: 'system_generate',
      applicability: 'needs_confirmation',
    });
    expect(result).toMatchObject({ ok: true, next: 'needs_confirmation' });
  });

  it('规则 2：未给 applicability 时按安全侧生成 needs_confirmation', () => {
    const result = assertTransition({ from: null, action: 'system_generate' });
    expect(result).toMatchObject({ ok: true, next: 'needs_confirmation' });
  });

  it('system_generate 拒绝 not_applies / 非法目标 / 与 applicability 不一致', () => {
    expect(
      assertTransition({ from: null, action: 'system_generate', applicability: 'not_applies' }).ok,
    ).toBe(false);
    expect(
      assertTransition({ from: null, action: 'system_generate', to: 'completed', applicability: 'applies' })
        .ok,
    ).toBe(false);
    expect(
      assertTransition({ from: null, action: 'system_generate', to: 'needs_confirmation', applicability: 'applies' })
        .ok,
    ).toBe(false);
    expect(
      assertTransition({ from: 'to_do', action: 'system_generate', applicability: 'applies' }).ok,
    ).toBe(false);
  });

  it('规则 3：confirm_applicable 必须二次确认', () => {
    const result = assertTransition({ from: 'needs_confirmation', action: 'confirm_applicable' });
    expect(result).toMatchObject({ ok: false, reason: 'CONFIRMATION_REQUIRED' });
  });

  it('规则 3：applicability=not_applies 时拒绝（409）', () => {
    const result = assertTransition({
      from: 'needs_confirmation',
      action: 'confirm_applicable',
      confirmed: true,
      applicability: 'not_applies',
    });
    expect(result.ok).toBe(false);
  });

  it('规则 3：仍有缺字段时返回 PROFILE_INCOMPLETE', () => {
    const result = assertTransition({
      from: 'needs_confirmation',
      action: 'confirm_applicable',
      confirmed: true,
      applicability: 'applies',
      missingFields: ['study_level'],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.messageKey).toBe('transition.profile_incomplete');
    }
  });

  it('规则 5：start 无需确认，直接 in_progress', () => {
    expect(assertTransition({ from: 'to_do', action: 'start' })).toMatchObject({
      ok: true,
      next: 'in_progress',
    });
  });

  it('规则 6：complete 必须二次确认', () => {
    expect(assertTransition({ from: 'to_do', action: 'complete' })).toMatchObject({
      ok: false,
      reason: 'CONFIRMATION_REQUIRED',
    });
  });

  it('规则 6：前置未完成 → PRECONDITION_BLOCKED 且允许 override', () => {
    const result = assertTransition({
      from: 'to_do',
      action: 'complete',
      confirmed: true,
      blockedBy: ['T03'],
    });
    expect(result).toMatchObject({
      ok: false,
      reason: 'PRECONDITION_BLOCKED',
      canOverride: true,
    });
  });

  it('规则 6：显式 override 后成功并留痕', () => {
    const result = assertTransition({
      from: 'in_progress',
      action: 'complete',
      confirmed: true,
      blockedBy: ['T03'],
      overrideBlocked: true,
    });
    expect(result).toMatchObject({
      ok: true,
      next: 'completed',
      overrodeBlocked: true,
      messageKey: 'transition.ok.complete_override_blocked',
    });
  });

  it('规则 4/7：mark_not_applicable 必须带 reason', () => {
    expect(
      assertTransition({ from: 'to_do', action: 'mark_not_applicable', confirmed: true }),
    ).toMatchObject({ ok: false, messageKey: 'transition.reason_required' });
    expect(
      assertTransition({ from: 'to_do', action: 'mark_not_applicable', confirmed: true, reason: '   ' }).ok,
    ).toBe(false);
    expect(
      assertTransition({ from: 'needs_confirmation', action: 'mark_not_applicable', confirmed: true, reason: '已在别处办理' }),
    ).toMatchObject({ ok: true, next: 'not_applicable' });
  });

  it('规则 4/7：mark_not_applicable 必须二次确认', () => {
    expect(
      assertTransition({ from: 'to_do', action: 'mark_not_applicable', reason: 'x' }),
    ).toMatchObject({ ok: false, reason: 'CONFIRMATION_REQUIRED' });
  });

  it('规则 8：reopen 必须二次确认，成功后回到 in_progress', () => {
    expect(assertTransition({ from: 'completed', action: 'reopen' })).toMatchObject({
      ok: false,
      reason: 'CONFIRMATION_REQUIRED',
    });
    expect(assertTransition({ from: 'completed', action: 'reopen', confirmed: true })).toMatchObject({
      ok: true,
      next: 'in_progress',
    });
  });

  it('规则 9：reactivate 无需确认，回到 needs_confirmation', () => {
    expect(assertTransition({ from: 'not_applicable', action: 'reactivate' })).toMatchObject({
      ok: true,
      next: 'needs_confirmation',
      requiresConfirmation: false,
    });
  });

  it('规则 10：postpone 保持原状态，且新日期必须晚于今天', () => {
    expect(
      assertTransition({ from: 'to_do', action: 'postpone', postponeTo: '2027-08-01', today: TODAY }),
    ).toMatchObject({ ok: true, next: 'to_do' });
    expect(
      assertTransition({ from: 'to_do', action: 'postpone', postponeTo: TODAY, today: TODAY }),
    ).toMatchObject({ ok: false, messageKey: 'transition.postpone_to_must_be_future' });
    expect(
      assertTransition({ from: 'to_do', action: 'postpone', postponeTo: '2027-06-01', today: TODAY }).ok,
    ).toBe(false);
  });

  it('规则 10：postpone 缺少 / 非法 postpone_to 被拒绝', () => {
    expect(assertTransition({ from: 'to_do', action: 'postpone' })).toMatchObject({
      ok: false,
      messageKey: 'transition.postpone_to_required',
    });
    expect(
      assertTransition({ from: 'to_do', action: 'postpone', postponeTo: '2027-02-30' }).ok,
    ).toBe(false);
  });

  it('规则 10：未提供 today 时只校验格式', () => {
    expect(assertTransition({ from: 'to_do', action: 'postpone', postponeTo: '2027-08-01' })).toMatchObject({
      ok: true,
    });
  });

  it('规则 11：system_recompute 不能把 completed 改回其它状态', () => {
    expect(
      assertTransition({ from: 'completed', action: 'system_recompute', to: 'to_do' }),
    ).toMatchObject({ ok: false, messageKey: 'transition.illegal.recompute_completed' });
    expect(
      assertTransition({ from: 'completed', action: 'system_recompute', to: 'completed' }),
    ).toMatchObject({ ok: true, next: 'completed' });
  });

  it('规则 11：system_recompute 不能改写 not_applicable，但允许从"不存在"生成', () => {
    expect(
      assertTransition({ from: 'not_applicable', action: 'system_recompute', to: 'needs_confirmation' }),
    ).toMatchObject({ ok: false, messageKey: 'transition.illegal.recompute_not_applicable' });
    expect(assertTransition({ from: null, action: 'system_recompute' })).toMatchObject({
      ok: true,
      next: 'needs_confirmation',
    });
  });

  it('未知动作（绕过类型系统）被拒绝而不是崩溃', () => {
    const result = assertTransition({ from: 'to_do', action: 'self_destruct' as TaskAction });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.messageKey).toBe('transition.illegal.unknown_action');
    }
  });
});

describe('state-machine — 辅助 API', () => {
  it('allowedActions 覆盖全部状态', () => {
    for (const status of ALL_TASK_STATUSES) {
      const fromKey = status === null ? '__new__' : status;
      expect(allowedActions(status)).toEqual(ALLOWED[fromKey]);
    }
  });

  it('allowedActions 返回副本（外部修改不影响表）', () => {
    const actions = allowedActions('to_do');
    actions.push('reactivate');
    expect(allowedActions('to_do')).not.toContain('reactivate');
  });

  it('isStructurallyAllowed / canTransition 与表一致', () => {
    for (const from of ALL_TASK_STATUSES) {
      for (const action of ALL_TASK_ACTIONS) {
        const fromKey = from === null ? '__new__' : from;
        const expected = ALLOWED[fromKey]?.includes(action) ?? false;
        expect(isStructurallyAllowed(from, action)).toBe(expected);
        expect(canTransition(from, action)).toBe(expected);
      }
    }
  });

  it('isTerminalForSystem：只有 completed / not_applicable 是用户终态', () => {
    expect(isTerminalForSystem('completed')).toBe(true);
    expect(isTerminalForSystem('not_applicable')).toBe(true);
    expect(isTerminalForSystem('to_do')).toBe(false);
    expect(isTerminalForSystem('in_progress')).toBe(false);
    expect(isTerminalForSystem('needs_confirmation')).toBe(false);
  });

  it('需要二次确认的动作集合与架构文档一致', () => {
    expect([...CONFIRMATION_REQUIRED_ACTIONS].sort()).toEqual(
      ['complete', 'confirm_applicable', 'mark_not_applicable', 'reopen'].sort(),
    );
  });

  it('USER_TASK_ACTIONS 就是契约冻结的那 7 个动作，不含 system_*', () => {
    expect([...USER_TASK_ACTIONS]).toEqual([
      'start',
      'complete',
      'mark_not_applicable',
      'reopen',
      'postpone',
      'confirm_applicable',
      'reactivate',
    ]);
    const userActions = new Set<string>(USER_TASK_ACTIONS);
    for (const action of ALL_TASK_ACTIONS) {
      expect(userActions.has(action)).toBe(!action.startsWith('system_'));
    }
  });

  it('allowedUserActions 永远是 7 个动作的子集，且顺序稳定', () => {
    for (const status of ALL_TASK_STATUSES) {
      const actions = allowedUserActions(status);
      const expected = allowedActions(status).filter((action) => isUserTaskAction(action));
      // 顺序按 USER_TASK_ACTIONS 定义，故按集合比较
      expect([...actions].sort()).toEqual([...expected].sort());
      for (const action of actions) {
        expect(USER_TASK_ACTIONS).toContain(action);
        expect(action.startsWith('system_')).toBe(false);
      }
      // 与 USER_TASK_ACTIONS 的定义顺序一致（同一状态两次调用结果相同）
      expect(actions).toEqual([...actions]);
      expect(allowedUserActions(status)).toEqual(actions);
    }
  });

  it('allowedUserActions 对状态给出正确的按钮集合', () => {
    // 顺序与 USER_TASK_ACTIONS 定义顺序一致（mark_not_applicable 在 confirm_applicable 之前）
    expect(allowedUserActions('needs_confirmation')).toEqual([
      'mark_not_applicable',
      'postpone',
      'confirm_applicable',
    ]);
    expect(allowedUserActions('to_do')).toEqual(['start', 'complete', 'mark_not_applicable', 'postpone']);
    expect(allowedUserActions('in_progress')).toEqual(['complete', 'mark_not_applicable', 'postpone']);
    expect(allowedUserActions('completed')).toEqual(['reopen']);
    expect(allowedUserActions('not_applicable')).toEqual(['reactivate']);
    expect(allowedUserActions(null)).toEqual([]);
  });

  it('isUserTaskAction / isKnownTaskAction 区分系统动作', () => {
    expect(isUserTaskAction('start')).toBe(true);
    expect(isUserTaskAction('system_recompute')).toBe(false);
    expect(isUserTaskAction('self_destruct')).toBe(false);
    expect(isKnownTaskAction('system_recompute')).toBe(true);
    expect(isKnownTaskAction('self_destruct')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { allPrerequisitesSatisfied, attachUserTaskIds, replan } from '../src/replan';
import type { Decision, ExistingTask, TaskStatus } from '../src/types';
import { makeDecision, makeExisting } from './helpers';

function decision(taskId: string, overrides: Partial<Decision> = {}): Decision {
  return makeDecision({ taskId, dueAt: '2027-08-01', dueSource: 'template_default', ...overrides });
}

describe('replan — 抵达日变更', () => {
  const existing: ExistingTask[] = [
    makeExisting({ userTaskId: 'ut_01', taskId: 'T01', status: 'completed', dueAt: '2027-07-26' }),
    makeExisting({ userTaskId: 'ut_03', taskId: 'T03', status: 'to_do', dueAt: '2027-07-23' }),
    makeExisting({
      userTaskId: 'ut_05',
      taskId: 'T05',
      status: 'to_do',
      dueAt: '2027-08-01',
      userPinnedDue: true,
    }),
  ];

  const nextDecisions: Decision[] = [
    decision('T01', { dueAt: '2027-08-10' }),
    decision('T03', { dueAt: '2027-08-12' }),
    decision('T05', { dueAt: '2027-08-20' }),
  ];

  it('completed 任务完全不被改写（保留用户终态）', () => {
    const patches = replan(existing, nextDecisions, 'arrival_date_changed');
    expect(patches.find((patch) => patch.taskId === 'T01')).toBeUndefined();
  });

  it('未完成的普通任务更新 due_at', () => {
    const patches = replan(existing, nextDecisions, 'arrival_date_changed');
    const patch = patches.find((item) => item.taskId === 'T03');
    expect(patch?.set.dueAt).toBe('2027-08-12');
    expect(patch?.set.dueSource).toBe('template_default');
  });

  it('用户锁定过截止日的任务不被覆盖', () => {
    const patches = replan(existing, nextDecisions, 'arrival_date_changed');
    const patch = patches.find((item) => item.taskId === 'T05');
    expect(patch?.set.dueAt).toBeUndefined();
  });

  it('抵达日变更不触碰适用性与状态（避免改个日期把任务改没了）', () => {
    const patches = replan(
      [makeExisting({ userTaskId: 'ut_03', taskId: 'T03', status: 'to_do' })],
      [decision('T03', { applicability: 'not_applies', inPlan: false })],
      'arrival_date_changed',
    );
    expect(patches[0]?.set.applicability).toBeUndefined();
    expect(patches[0]?.set.inPlan).toBeUndefined();
    expect(patches[0]?.events).toEqual([]);
  });

  it('没有变化的字段不产生空补丁', () => {
    const same = makeExisting({
      userTaskId: 'ut_09',
      taskId: 'T09',
      status: 'to_do',
      dueAt: '2027-08-01',
      dueSource: 'template_default',
      priorityScore: 0.5,
    });
    const patches = replan([same], [decision('T09', { priorityScore: 0.5 })], 'arrival_date_changed');
    expect(patches).toEqual([]);
  });
});

describe('replan — 前置任务状态变化', () => {
  it('前置标不适用：下游解除阻塞而不是被机械取消', () => {
    const existing = [
      makeExisting({
        userTaskId: 'ut_11',
        taskId: 'T11',
        status: 'to_do',
        blockedBy: ['T06', 'T04'],
        dueAt: '2027-08-01',
      }),
    ];
    const nextDecisions = [
      decision('T11', { blockedBy: ['T04'], dueAt: '2027-08-01', applicability: 'applies' }),
    ];

    const patches = replan(existing, nextDecisions, 'prerequisite_not_applicable');
    const patch = patches.find((item) => item.taskId === 'T11');

    expect(patch?.set.blockedBy).toEqual(['T04']);
    expect(patch?.set.inPlan).toBeUndefined();
    expect(patch?.set.status).toBeUndefined();
    expect(patch?.set.applicability).toBeUndefined();
  });

  it('前置完成：下游解除阻塞且仍保持 to_do', () => {
    const existing = [
      makeExisting({ userTaskId: 'ut_05', taskId: 'T05', status: 'to_do', blockedBy: ['T04'] }),
    ];
    const nextDecisions = [decision('T05', { blockedBy: [], dueAt: '2027-08-05' })];

    const patches = replan(existing, nextDecisions, 'prerequisite_completed');
    expect(patches[0]?.set.blockedBy).toEqual([]);
    expect(patches[0]?.set.status).toBeUndefined();
  });

  it('规则现已判定适用时，needs_confirmation 升级为 to_do 并记录事件', () => {
    const existing = [
      makeExisting({ userTaskId: 'ut_04', taskId: 'T04', status: 'needs_confirmation', applicability: 'needs_confirmation' }),
    ];
    const nextDecisions = [decision('T04', { applicability: 'applies', dueAt: '2027-08-05' })];

    const patches = replan(existing, nextDecisions, 'prerequisite_completed');
    expect(patches[0]?.set.status).toBe('to_do');
    expect(patches[0]?.set.applicability).toBe('applies');
    expect(patches[0]?.events[0]).toMatchObject({ from: 'needs_confirmation', to: 'to_do' });
  });

  it('in_progress 不被规则改写（用户已开始的事实优先）', () => {
    const existing = [
      makeExisting({ userTaskId: 'ut_03', taskId: 'T03', status: 'in_progress', dueAt: '2027-07-23' }),
    ];
    const patches = replan(
      existing,
      [decision('T03', { applicability: 'needs_confirmation', dueAt: '2027-07-23' })],
      'prerequisite_completed',
    );
    expect(patches[0]?.set.status).toBeUndefined();
  });

  it('规则判定不再适用时离开计划但状态不变', () => {
    const existing = [makeExisting({ userTaskId: 'ut_06', taskId: 'T06', status: 'to_do' })];
    const patches = replan(
      existing,
      [decision('T06', { applicability: 'not_applies', inPlan: false })],
      'profile_changed',
    );
    expect(patches[0]?.set.inPlan).toBe(false);
    expect(patches[0]?.set.status).toBeUndefined();
  });
});

describe('replan — 用户终态保护', () => {
  it('completed 在任何触发下都不被改写', () => {
    for (const trigger of ['arrival_date_changed', 'prerequisite_not_applicable', 'prerequisite_completed', 'profile_changed'] as const) {
      const patches = replan(
        [makeExisting({ userTaskId: 'ut_01', taskId: 'T01', status: 'completed' })],
        [decision('T01', { applicability: 'not_applies', inPlan: false, dueAt: '2027-09-01' })],
        trigger,
        { allowReactivateOnProfileChange: true },
      );
      expect(patches).toEqual([]);
    }
  });

  it('not_applicable 默认不被改写', () => {
    const patches = replan(
      [makeExisting({ userTaskId: 'ut_06', taskId: 'T06', status: 'not_applicable', applicability: 'not_applies' })],
      [decision('T06', { applicability: 'applies' })],
      'profile_changed',
    );
    expect(patches).toEqual([]);
  });

  it('档案变更 + 显式开启时才唤醒 not_applicable（转 needs_confirmation，等用户确认）', () => {
    const patches = replan(
      [makeExisting({ userTaskId: 'ut_06', taskId: 'T06', status: 'not_applicable', applicability: 'not_applies' })],
      [decision('T06', { applicability: 'applies', dueAt: '2027-08-02' })],
      'profile_changed',
      { allowReactivateOnProfileChange: true },
    );
    expect(patches[0]?.set.status).toBe('needs_confirmation');
    expect(patches[0]?.set.applicability).toBe('needs_confirmation');
    expect(patches[0]?.set.inPlan).toBe(true);
    expect(patches[0]?.events[0]).toMatchObject({ action: 'reactivate', from: 'not_applicable' });
  });

  it('档案变更但规则仍判定不适用时不唤醒', () => {
    const patches = replan(
      [makeExisting({ userTaskId: 'ut_06', taskId: 'T06', status: 'not_applicable', applicability: 'not_applies' })],
      [decision('T06', { applicability: 'needs_confirmation' })],
      'profile_changed',
      { allowReactivateOnProfileChange: true },
    );
    expect(patches).toEqual([]);
  });
});

describe('replan — 新建与模板下线', () => {
  it('新决策且进入计划 → 生成创建补丁', () => {
    const patches = replan([], [decision('T01')], 'initial');
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ create: true, taskId: 'T01', userTaskId: '' });
    expect(patches[0]?.set.status).toBe('to_do');
    expect(patches[0]?.events[0]).toMatchObject({ action: 'system_generate', from: null, to: 'to_do' });
  });

  it('不进入计划的决策不创建任务', () => {
    expect(replan([], [decision('T01', { inPlan: false })], 'initial')).toEqual([]);
  });

  it('待确认的决策创建为 needs_confirmation', () => {
    const patches = replan([], [decision('T03', { applicability: 'needs_confirmation' })], 'initial');
    expect(patches[0]?.set.status).toBe('needs_confirmation');
  });

  it('模板下线：非终态任务离开计划，终态任务不动', () => {
    const patches = replan(
      [
        makeExisting({ userTaskId: 'ut_01', taskId: 'T01', status: 'completed' }),
        makeExisting({ userTaskId: 'ut_02', taskId: 'T02', status: 'to_do' }),
      ],
      [],
      'profile_changed',
    );
    expect(patches).toHaveLength(1);
    expect(patches[0]?.taskId).toBe('T02');
    expect(patches[0]?.set.inPlan).toBe(false);
  });
});

describe('replan — 辅助函数', () => {
  it('allPrerequisitesSatisfied 把 not_applicable 当已满足', () => {
    const statuses: Record<string, TaskStatus> = { T01: 'completed', T02: 'not_applicable', T03: 'to_do' };
    expect(allPrerequisitesSatisfied(['T01', 'T02'], (id) => statuses[id])).toBe(true);
    expect(allPrerequisitesSatisfied(['T01', 'T03'], (id) => statuses[id])).toBe(false);
  });
});

describe('replan — attachUserTaskIds（契约 PlanTask.user_task_id）', () => {
  it('已有任务补上 userTaskId，新建任务保持字段缺失', () => {
    const decisions = [decision('T01'), decision('T02')];
    const attached = attachUserTaskIds(decisions, [
      makeExisting({ userTaskId: 'ut_01', taskId: 'T01' }),
    ]);
    expect(attached[0]?.userTaskId).toBe('ut_01');
    expect('userTaskId' in (attached[1] as object)).toBe(false);
  });

  it('不修改入参（纯函数）', () => {
    const decisions = [decision('T01')];
    attachUserTaskIds(decisions, [makeExisting({ userTaskId: 'ut_01', taskId: 'T01' })]);
    expect('userTaskId' in (decisions[0] as object)).toBe(false);
  });

  it('没有已有任务时原样返回', () => {
    const attached = attachUserTaskIds([decision('T01')], []);
    expect(attached).toHaveLength(1);
    expect('userTaskId' in (attached[0] as object)).toBe(false);
  });
});

/**
 * 契约回归测试：每个对外 schema 至少一条合法用例 + 一条非法用例。
 *
 * 目的不是覆盖率，而是**把契约冻结住**：任何字段改名/放宽/收紧都会在这里红灯，
 * 避免 apps/api 与 apps/web 各自漂移。
 */
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  ApiErrorSchema,
  ApplicabilityReasonSchema,
  ApplicabilitySchema,
  AssistantMessageSchema,
  AnswerModeSchema,
  CitationSchema,
  CultureArticleSchema,
  DueSourceSchema,
  ERROR_HTTP_STATUS,
  ErrorCode,
  IdSchema,
  ISODateSchema,
  KnowledgeSourceSchema,
  LocaleSchema,
  MessageRequestSchema,
  NotificationListQuerySchema,
  NotificationSchema,
  NotificationSettingsSchema,
  PaginationSchema,
  PlanGenerateRequestSchema,
  PlanResponseSchema,
  PlanTaskSchema,
  PostponeRequestSchema,
  ProfilePatchSchema,
  ProfileSchema,
  PushSubscriptionSchema,
  StatusPatchSchema,
  SuggestedActionSchema,
  TaskActionSchema,
  TaskDetailSchema,
  TaskListItemSchema,
  TaskListQuerySchema,
  TaskSourceSchema,
  TaskStatusSchema,
  VerificationStatusSchema,
  httpStatusForErrorCode,
} from '../src/index.js';

/** 断言解析成功，并返回解析结果。 */
function expectOk<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new Error(`expected success, got issues: ${JSON.stringify(result.error.issues)}`);
  }
  return result.data;
}

/** 断言解析失败。 */
function expectFail(schema: { safeParse: (input: unknown) => { success: boolean } }, input: unknown): void {
  const result = schema.safeParse(input);
  expect(result.success, `expected failure for input: ${JSON.stringify(input)}`).toBe(false);
}

describe('common', () => {
  it('LocaleSchema 只接受 en / zh', () => {
    expect(expectOk(LocaleSchema, 'en')).toBe('en');
    expect(expectOk(LocaleSchema, 'zh')).toBe('zh');
    expectFail(LocaleSchema, 'fr');
    expectFail(LocaleSchema, 'EN');
  });

  it('IdSchema 拒绝空串与危险字符', () => {
    expect(expectOk(IdSchema, 'T01')).toBe('T01');
    expect(expectOk(IdSchema, 'ut_01HX.abc-1')).toBe('ut_01HX.abc-1');
    expectFail(IdSchema, '');
    expectFail(IdSchema, 'task id with space');
    expectFail(IdSchema, 'a'.repeat(65));
  });

  it('ISODateSchema 校验 YYYY-MM-DD', () => {
    expect(expectOk(ISODateSchema, '2027-08-20')).toBe('2027-08-20');
    expectFail(ISODateSchema, '2027-13-01');
    expectFail(ISODateSchema, '2027-8-20');
    expectFail(ISODateSchema, '2027-08-20T00:00:00Z');
  });

  it('PaginationSchema 有默认 limit 且限制上限 100', () => {
    const parsed = expectOk(PaginationSchema, {});
    expect(parsed.limit).toBe(20);
    expect(parsed.cursor).toBeUndefined();
    expectFail(PaginationSchema, { limit: 0 });
    expectFail(PaginationSchema, { limit: 101 });
  });
});

describe('errors', () => {
  it('ErrorCode 覆盖契约冻结集合', () => {
    const required = [
      'VALIDATION_FAILED',
      'UNAUTHORIZED',
      'FORBIDDEN',
      'NOT_FOUND',
      'CONFLICT',
      'ILLEGAL_TRANSITION',
      'PRECONDITION_BLOCKED',
      'RATE_LIMITED',
      'INTERNAL',
    ];
    for (const code of required) {
      expect(expectOk(ErrorCode, code)).toBe(code);
    }
    expectFail(ErrorCode, 'VALIDATION_ERROR');
    expectFail(ErrorCode, 'whatever');
  });

  it('每个错误码都有 HTTP 状态码映射', () => {
    for (const code of ErrorCode.options) {
      expect(typeof ERROR_HTTP_STATUS[code]).toBe('number');
      expect(httpStatusForErrorCode(code)).toBe(ERROR_HTTP_STATUS[code]);
    }
    expect(ERROR_HTTP_STATUS.PRECONDITION_BLOCKED).toBe(422);
    expect(ERROR_HTTP_STATUS.CONFLICT).toBe(409);
  });

  it('ApiErrorSchema 要求 code/message/request_id', () => {
    const ok = expectOk(ApiErrorSchema, {
      code: 'PRECONDITION_BLOCKED',
      message: 'Prerequisite task T04 is not completed.',
      details: { blocked_by: ['T04'], can_override: true },
      request_id: 'req_01HX',
    });
    expect(ok.details?.can_override).toBe(true);

    // details 可省略
    expectOk(ApiErrorSchema, { code: 'NOT_FOUND', message: 'nope', request_id: 'req_1' });
    // 缺 request_id
    expectFail(ApiErrorSchema, { code: 'NOT_FOUND', message: 'nope' });
    // 未知错误码
    expectFail(ApiErrorSchema, { code: 'BOOM', message: 'nope', request_id: 'req_1' });
  });
});

describe('profile', () => {
  it('ProfileSchema 允许空档案并补默认语言', () => {
    const parsed = expectOk(ProfileSchema, {});
    expect(parsed.ui_locale).toBe('en');
    expect(parsed.ai_locale).toBe('en');
    expect(parsed.visa_status).toBe('unknown');
    expect(parsed.accommodation_status).toBe('unknown');
    expect(parsed.onboarding_stage).toBe(0);
  });

  it('ProfileSchema 接受完整档案（arrival_date 可为 null）', () => {
    const parsed = expectOk(ProfileSchema, {
      nationality: 'Nigerian',
      nationality_code: 'NG',
      current_location: 'Lagos',
      target_city_id: 'beijing',
      target_school_id: 'tsinghua',
      arrival_date: '2027-08-20',
      ui_locale: 'en',
      ai_locale: 'zh',
      visa_status: 'applied',
      accommodation_status: 'arranged',
      has_flight: false,
      study_level: 'master',
      timezone: 'Africa/Lagos',
      row_version: 17,
    });
    expect(parsed.arrival_date).toBe('2027-08-20');
    expect(parsed.has_flight).toBe(false);

    const noDate = expectOk(ProfileSchema, { arrival_date: null });
    expect(noDate.arrival_date).toBeNull();
  });

  it('ProfileSchema 拒绝非法枚举与非法日期', () => {
    expectFail(ProfileSchema, { ui_locale: 'fr' });
    expectFail(ProfileSchema, { visa_status: 'maybe' });
    expectFail(ProfileSchema, { accommodation_status: 'done' });
    expectFail(ProfileSchema, { arrival_date: '2027-08-20T00:00:00Z' });
    expectFail(ProfileSchema, { nationality_code: 'NGA' });
  });

  it('ProfilePatchSchema 是部分更新且不含 user_id', () => {
    const parsed = expectOk(ProfilePatchSchema, { target_school_id: 'tsinghua', expected_version: 17 });
    expect(parsed.target_school_id).toBe('tsinghua');
    expect(parsed.expected_version).toBe(17);
    // 空对象合法（等价于 no-op）
    expectOk(ProfilePatchSchema, {});
    // 未知键被丢弃而非报错
    const stripped = expectOk(ProfilePatchSchema, { user_id: 'u1', arrival_date: '2027-08-20' } as Record<string, unknown>);
    expect(stripped).not.toHaveProperty('user_id');
    expect(stripped.arrival_date).toBe('2027-08-20');
    // 非法值必须拦下
    expectFail(ProfilePatchSchema, { arrival_date: '20-08-2027' });
    expectFail(ProfilePatchSchema, { expected_version: -1 });
  });
});

describe('plans', () => {
  it('ApplicabilitySchema 三态', () => {
    expect(expectOk(ApplicabilitySchema, 'applies')).toBe('applies');
    expect(expectOk(ApplicabilitySchema, 'needs_confirmation')).toBe('needs_confirmation');
    expectFail(ApplicabilitySchema, 'unknown');
  });

  it('ApplicabilityReasonSchema 只要求 reason_key', () => {
    const parsed = expectOk(ApplicabilityReasonSchema, {
      reason_key: 'reason.missing_field.study_level',
      field: 'study_level',
      missing_fields: ['study_level'],
    });
    expect(parsed.reason_key).toContain('missing_field');
    expectFail(ApplicabilityReasonSchema, { field: 'study_level' });
    expectFail(ApplicabilityReasonSchema, { reason_key: '' });
  });

  it('DueSourceSchema 覆盖 6 个来源含字符串哨兵 null', () => {
    expect(expectOk(DueSourceSchema, 'official')).toBe('official');
    expect(expectOk(DueSourceSchema, 'dependency_derived')).toBe('dependency_derived');
    expect(expectOk(DueSourceSchema, 'null')).toBe('null');
    expectFail(DueSourceSchema, 'guessed');
  });

  it('PlanGenerateRequestSchema 有 force 默认值', () => {
    expect(expectOk(PlanGenerateRequestSchema, {}).force).toBe(false);
    expect(expectOk(PlanGenerateRequestSchema, { force: true }).force).toBe(true);
    expectFail(PlanGenerateRequestSchema, { force: 'yes' });
  });

  it('PlanTaskSchema 接受高风险 needs_confirmation 任务', () => {
    const parsed = expectOk(PlanTaskSchema, {
      task_id: 'T03',
      version: 2,
      title: 'Verify visa and entry requirements',
      category: 'admin',
      stage: 'pre_departure_near',
      priority: 5,
      priority_score: 0.94,
      due_at: null,
      due_source: null,
      applicability: 'needs_confirmation',
      applicability_reason: [
        { reason_key: 'reason.missing_field.study_level', missing_fields: ['study_level'] },
      ],
      blocked_by: [],
      risk_level: 'high',
    });
    expect(parsed.due_source).toBeNull();
    expect(parsed.applicability_reason).toHaveLength(1);

    expectFail(PlanTaskSchema, {
      task_id: 'T03',
      version: 0, // 版本必须 >= 1
      title: 'x',
      category: 'admin',
      stage: 'arrival',
      priority_score: 0.5,
      due_at: null,
      due_source: null,
      applicability: 'applies',
      blocked_by: [],
      risk_level: 'high',
    });
    expectFail(PlanTaskSchema, {
      task_id: 'T03',
      title: 'x',
      category: 'admin',
      stage: 'arrival',
      priority_score: 1.5, // 越界
      due_at: null,
      due_source: null,
      applicability: 'applies',
      blocked_by: [],
      risk_level: 'high',
      version: 1,
    });
  });

  it('PlanTaskSchema 的 user_task id 键名固定为 id（写成 user_task_id 会被静默剔除）', () => {
    const base = {
      task_id: 'T03',
      version: 2,
      title: 'Verify visa and entry requirements',
      category: 'admin',
      stage: 'pre_departure_far',
      priority_score: 0.94,
      due_at: null,
      due_source: null,
      applicability: 'applies',
      blocked_by: [],
      risk_level: 'high',
    } as const;

    const correct = expectOk(PlanTaskSchema, { ...base, id: 'ut_01HX' });
    expect(correct.id).toBe('ut_01HX');

    // 反面用例：写成 user_task_id 不会 400（zod strip），但 id 会丢失。
    // 断言这个"静默"行为本身，是为了让后来者一眼看到坑，而不是误以为契约会拦。
    const wrongKey = expectOk(PlanTaskSchema, { ...base, user_task_id: 'ut_01HX' } as Record<string, unknown>);
    expect(wrongKey.id).toBeUndefined();
    expect(PlanTaskSchema.safeParse({ ...base } as Record<string, unknown>).success).toBe(true);
  });

  it('PlanResponseSchema 支持字符串与结构化两种 warning', () => {
    const parsed = expectOk(PlanResponseSchema, {
      plan_id: 'plan_01HX',
      generated_at: '2027-07-01T10:22:35Z',
      arrival_date: '2027-08-20',
      window_days: 30,
      tasks: [],
      warnings: ['MISSING_SCHOOL', { code: 'HIGH_RISK_SOURCE_PENDING_REVIEW', level: 'warning', affected_task_ids: ['T03'] }],
    });
    expect(parsed.warnings).toHaveLength(2);
    expect(parsed.window_days).toBe(30);

    expectFail(PlanResponseSchema, {
      plan_id: 'plan_01HX',
      generated_at: '2027-07-01 10:22:35', // 非 ISO
      arrival_date: null,
      tasks: [],
    });
  });
});

describe('tasks', () => {
  it('TaskStatusSchema 五态', () => {
    for (const status of ['needs_confirmation', 'to_do', 'in_progress', 'completed', 'not_applicable']) {
      expect(expectOk(TaskStatusSchema, status)).toBe(status);
    }
    expectFail(TaskStatusSchema, 'done');
  });

  it('TaskActionSchema 覆盖状态机动作', () => {
    for (const action of ['start', 'complete', 'mark_not_applicable', 'reopen', 'postpone', 'confirm_applicable', 'reactivate']) {
      expect(expectOk(TaskActionSchema, action)).toBe(action);
    }
    expectFail(TaskActionSchema, 'delete');
  });

  it('TaskSourceSchema 要求可点击 url 与核验状态', () => {
    const parsed = expectOk(TaskSourceSchema, {
      source_id: 'SRC_CN_VISA_EMB_NG_2026_01',
      title: 'Visa application — Chinese Embassy in Nigeria',
      url: 'https://ng.china-embassy.gov.cn/visa',
      publisher: 'Embassy of the PRC in Nigeria',
      last_verified_at: '2026-11-18T00:00:00.000Z',
      verification_status: 'verified',
      verified_by: 'demo-seed',
    });
    expect(parsed.verification_status).toBe('verified');
    // "Demo data" 徽标依赖此字段，必须原样透出而不是被 zod 剥掉
    expect(parsed.verified_by).toBe('demo-seed');
    expectFail(TaskSourceSchema, {
      source_id: 'SRC-1',
      title: 'x',
      url: 'not-a-url',
      publisher: 'p',
      last_verified_at: null,
      verification_status: 'verified',
    });
  });

  it('TaskListItemSchema 要求 is_blocked / has_unverified_source', () => {
    const parsed = expectOk(TaskListItemSchema, {
      id: 'ut_01HY',
      task_id: 'T04',
      title: 'Prepare visa application documents',
      category: 'admin',
      stage: 'pre_departure_far',
      status: 'to_do',
      applicability: 'applies',
      priority_score: 0.91,
      due_at: '2027-07-25T00:00:00.000Z',
      due_source: 'dependency_derived',
      is_blocked: true,
      blocked_by: ['T03'],
      risk_level: 'high',
      has_unverified_source: false,
      row_version: 2,
    });
    expect(parsed.is_blocked).toBe(true);
    expectFail(TaskListItemSchema, {
      id: 'ut_01HY',
      task_id: 'T04',
      title: 'x',
      category: 'admin',
      stage: 'pre_departure_far',
      status: 'to_do',
      applicability: 'applies',
      priority_score: 2, // 越界
      due_at: null,
      due_source: null,
      risk_level: 'high',
    });
  });

  it('TaskDetailSchema 含 steps / sources / allowed_actions', () => {
    const parsed = expectOk(TaskDetailSchema, {
      id: 'ut_01HX',
      task_id: 'T03',
      task_version: 2,
      title: 'Verify visa and entry requirements',
      description: 'Requirements depend on your nationality.',
      status: 'needs_confirmation',
      applicability: 'needs_confirmation',
      applicability_explained: [
        { reason_key: 'reason.missing_field.study_level', kind: 'missing_info', missing_fields: ['study_level'], action: 'complete_profile' },
      ],
      steps: [{ order: 1, text: 'Confirm which visa category applies.', help_key: 'help.visa.category' }],
      materials: [{ item: 'Valid passport', required: true, note: null }],
      completion_criteria: [{ key: 'official_requirement_confirmed', text: 'You confirmed the requirement.' }],
      sources: [
        {
          source_id: 'SRC_CN_VISA_EMB_NG_2026_01',
          title: 'Visa application',
          url: 'https://ng.china-embassy.gov.cn/visa',
          publisher: 'Embassy of the PRC in Nigeria',
          last_verified_at: '2026-11-18T00:00:00.000Z',
          verification_status: 'verified',
          applies_to_you: true,
        },
      ],
      due_at: null,
      due_source: null,
      blocked_by: [],
      allowed_actions: ['confirm_applicable', 'mark_not_applicable', 'postpone', 'ask_assistant'],
      row_version: 3,
    });
    expect(parsed.sources[0]?.verification_status).toBe('verified');
    // 缺 allowed_actions 也有默认值，避免前端崩
    expect(expectOk(TaskDetailSchema, {
      id: 'ut_1',
      task_id: 'T01',
      task_version: 1,
      title: 'x',
      status: 'to_do',
      applicability: 'applies',
      due_at: null,
      due_source: null,
    }).sources).toEqual([]);
    expectFail(TaskDetailSchema, { id: 'ut_1', task_id: 'T01', task_version: 1, title: 'x', status: 'nope' });
  });

  it('StatusPatchSchema 兼容 confirmed / override / override_blocked', () => {
    const parsed = expectOk(StatusPatchSchema, { action: 'complete', confirmed: true, expected_version: 3 });
    expect(parsed.override).toBe(false);
    expectOk(StatusPatchSchema, { action: 'complete', override_blocked: true });
    expectFail(StatusPatchSchema, { action: 'delete' });
    expectFail(StatusPatchSchema, { confirmed: true });
  });

  it('PostponeRequestSchema days 限 1..30 或给 postpone_to', () => {
    expect(expectOk(PostponeRequestSchema, { days: 3 }).days).toBe(3);
    expect(expectOk(PostponeRequestSchema, { postpone_to: '2027-07-28', reason: 'waiting_for_school_document' }).postpone_to).toBe(
      '2027-07-28',
    );
    expectFail(PostponeRequestSchema, { days: 0 });
    expectFail(PostponeRequestSchema, { days: 31 });
    expectFail(PostponeRequestSchema, {});
  });

  it('TaskListQuerySchema 同时接受逗号串与数组', () => {
    expect(expectOk(TaskListQuerySchema, { status: 'to_do,needs_confirmation', stage: 'pre_departure_near' }).status).toBe(
      'to_do,needs_confirmation',
    );
    expect(expectOk(TaskListQuerySchema, { status: ['to_do'] }).status).toEqual(['to_do']);
    expectFail(TaskListQuerySchema, { status: ['to_do', 'bogus'] });
    expectFail(TaskListQuerySchema, { sort: 'random' });
  });
});

describe('assistant', () => {
  it('AnswerModeSchema 含 out_of_scope 与 refusal', () => {
    expect(expectOk(AnswerModeSchema, 'grounded')).toBe('grounded');
    expect(expectOk(AnswerModeSchema, 'insufficient_source')).toBe('insufficient_source');
    expect(expectOk(AnswerModeSchema, 'out_of_scope')).toBe('out_of_scope');
    expectFail(AnswerModeSchema, 'guess');
  });

  it('CitationSchema 要求 url 与核验状态', () => {
    const parsed = expectOk(CitationSchema, {
      source_id: 'SRC_CN_VISA_EMB_NG_2026_01',
      title: 'Visa application',
      url: 'https://ng.china-embassy.gov.cn/visa',
      publisher: 'Embassy of the PRC in Nigeria',
      last_verified_at: '2026-11-18T00:00:00.000Z',
      verification_status: 'stale',
      verified_by: 'demo-seed',
    });
    expect(parsed.verification_status).toBe('stale');
    expect(parsed.verified_by).toBe('demo-seed');
    expectFail(CitationSchema, {
      source_id: 'SRC-1',
      title: 'x',
      url: 'javascript:alert(1)',
      publisher: 'p',
      last_verified_at: null,
      verification_status: 'verified',
    });
  });

  it('SuggestedActionSchema 不包含任何"直接改状态"以外的执行语义', () => {
    expect(expectOk(SuggestedActionSchema, { type: 'add_task', task_id: 'T03' }).type).toBe('add_task');
    expect(expectOk(SuggestedActionSchema, { type: 'mark_in_progress', task_id: 'T03' }).type).toBe('mark_in_progress');
    expectFail(SuggestedActionSchema, { type: 'complete_task' });
  });

  it('AssistantMessageSchema 接受 grounded 与降级两种形态', () => {
    const grounded = expectOk(AssistantMessageSchema, {
      answer: 'JW202 is the Visa Application Form for Study in China.',
      answer_mode: 'grounded',
      citations: [
        {
          source_id: 'SRC-1',
          title: 'Visa application',
          url: 'https://example.com/a',
          publisher: 'Embassy',
          last_verified_at: '2026-11-18T00:00:00.000Z',
          verification_status: 'verified',
        },
      ],
      confidence: 0.7,
      needs_confirmation: true,
      suggested_actions: [{ type: 'update_task', task_id: 'T03' }],
    });
    expect(grounded.needs_confirmation).toBe(true);

    const degraded = expectOk(AssistantMessageSchema, {
      answer: "I don't have a verified official source for your situation.",
      answer_mode: 'insufficient_source',
      citations: [],
      confidence: 'low',
      needs_confirmation: true,
      suggested_actions: [],
      official_entry_points: [{ label: 'Embassy', url: 'https://example.com/b', verified_at: null }],
      guardrail: { risk: 'high', blocked: true, policy: 'no_verified_source' },
    });
    expect(degraded.citations).toHaveLength(0);

    expectFail(AssistantMessageSchema, {
      answer: 'x',
      answer_mode: 'grounded',
      citations: [],
      confidence: 1.4, // 越界且不是档位字符串
      needs_confirmation: false,
      suggested_actions: [],
    });
  });

  it('MessageRequestSchema 要求 text 与 mode', () => {
    expect(expectOk(MessageRequestSchema, { mode: 'task_assist', task_id: 'T03', text: 'What is JW202?' }).mode).toBe('task_assist');
    expectFail(MessageRequestSchema, { mode: 'task_assist', text: '' });
    expectFail(MessageRequestSchema, { text: 'hi' });
    expectFail(MessageRequestSchema, { mode: 'chat', text: 'hi' });
  });
});

describe('notifications', () => {
  it('NotificationSchema 诚实展示各通道结果', () => {
    const parsed = expectOk(NotificationSchema, {
      id: 'n_01HX',
      type: 'task_due_soon',
      category: 'task',
      priority: 'high',
      title: 'Visa documents due in 3 days',
      body: 'T04 · Prepare visa application documents',
      task_id: 'T04',
      deep_link: '/en/tasks/ut_01HY',
      scheduled_at: '2027-07-22T01:00:00.000Z',
      sent_at: '2027-07-22T01:00:12.000Z',
      read_at: null,
      status: 'sent',
      channels: [
        { channel: 'in_app', status: 'sent' },
        { channel: 'web_push', status: 'failed', last_error: '410 Gone' },
      ],
    });
    expect(parsed.channels).toHaveLength(2);
    expectFail(NotificationSchema, { id: 'n_1', type: 't', category: 'task', title: 'x', scheduled_at: 'yesterday', status: 'sent' });
    expectFail(NotificationSchema, { id: 'n_1', type: 't', category: 'spam', title: 'x', scheduled_at: '2027-07-22T01:00:00Z', status: 'sent' });
  });

  it('NotificationListQuerySchema 接受 status=sent,read', () => {
    expect(expectOk(NotificationListQuerySchema, { category: 'task', status: 'sent,read' }).status).toBe('sent,read');
    expectOk(NotificationListQuerySchema, { status: ['sent', 'read'] });
    expectFail(NotificationListQuerySchema, { status: ['sent', 'sleeping'] });
  });

  it('NotificationSettingsSchema 有安全默认值', () => {
    const parsed = expectOk(NotificationSettingsSchema, {});
    expect(parsed.max_per_day).toBe(3);
    expect(parsed.push_enabled).toBe(false);
    expect(parsed.digest_enabled).toBe(true);
    expectOk(NotificationSettingsSchema, {
      reminder_frequency: 'low',
      quiet_hours_start: '22:00',
      quiet_hours_end: '08:00',
      max_per_day: 1,
      paused_until: null,
    });
    expectFail(NotificationSettingsSchema, { quiet_hours_start: '25:00' });
    expectFail(NotificationSettingsSchema, { max_per_day: 0 });
  });

  it('PushSubscriptionSchema 校验 endpoint 与 keys', () => {
    expectOk(PushSubscriptionSchema, {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: 'BPublicKey', auth: 'secret' },
      browser: 'chrome',
    });
    expectFail(PushSubscriptionSchema, { endpoint: 'ftp://x', keys: { p256dh: 'a', auth: 'b' } });
    expectFail(PushSubscriptionSchema, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'a' } });
  });
});

describe('knowledge', () => {
  it('VerificationStatusSchema 五态，verified 之外不得当作确定事实', () => {
    for (const s of ['unverified', 'pending_review', 'verified', 'stale', 'deprecated']) {
      expect(expectOk(VerificationStatusSchema, s)).toBe(s);
    }
    expectFail(VerificationStatusSchema, 'trusted');
  });

  it('KnowledgeSourceSchema 要求可访问 url 与核验状态', () => {
    const parsed = expectOk(KnowledgeSourceSchema, {
      source_id: 'SRC_CN_VISA_EMB_NG_2026_01',
      title: 'Visa application',
      publisher: 'Embassy of the PRC in Nigeria',
      url: 'https://ng.china-embassy.gov.cn/visa',
      risk_level: 'high',
      applicable_scope: { nationality: ['NG'], current_country: ['*'] },
      verification_status: 'verified',
      last_verified_at: '2026-11-18T00:00:00.000Z',
      verified_by: 'demo-seed',
      scope_specificity: 3,
    });
    expect(parsed.applicable_scope.nationality).toEqual(['NG']);
    expect(parsed.verified_by).toBe('demo-seed');
    // 向后兼容：verified_by 是可选字段，历史数据（无该列值）仍必须能解析
    expect(expectOk(KnowledgeSourceSchema, {
      source_id: 'SRC-1',
      title: 'x',
      publisher: 'p',
      url: 'https://example.com',
      risk_level: 'low',
      last_verified_at: null,
    }).verified_by).toBeUndefined();
    expectFail(KnowledgeSourceSchema, {
      source_id: 'SRC-1',
      title: 'x',
      publisher: 'p',
      url: 'https://example.com',
      risk_level: 'urgent',
      last_verified_at: null,
    });
  });

  it('CultureArticleSchema 绑定 related_task_ids 且中英双语', () => {
    expectOk(CultureArticleSchema, {
      id: 'food-hotpot-basics',
      category: 'food',
      title_en: 'Hotpot basics',
      title_zh: '火锅入门',
      summary_en: 'How to order and eat hotpot without surprises.',
      summary_zh: '如何在火锅店点单与进食。',
      related_task_ids: ['T11'],
      tags: ['food'],
    });
    expectFail(CultureArticleSchema, {
      id: 'food-hotpot-basics',
      category: 'food',
      title_en: 'Hotpot basics',
      title_zh: '火锅入门',
      summary_en: 'x',
      summary_zh: 'y',
      related_task_ids: [],
      source_url: 'not-a-url',
    });
    expectFail(CultureArticleSchema, {
      id: 'x',
      category: 'opera',
      title_en: 'a',
      title_zh: 'b',
      summary_en: 'c',
      summary_zh: 'd',
    });
  });
});

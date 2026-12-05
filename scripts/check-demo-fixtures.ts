/**
 * 临时校验脚本（DEMO-ONLY，用完即删）：
 * 验证演示假数据能通过 @cm/contracts 的真实 zod schema。
 */
import {
  ConfigResponseSchema,
  ProfileResponseSchema,
  PlanResponseSchema,
  TaskListResponseSchema,
  TaskDetailSchema,
  NotificationListResponseSchema,
  NotificationSettingsSchema,
  CultureArticleSchema,
  AssistantMessageSchema,
  ConversationSchema,
  ConversationListResponseSchema,
  ConversationHistoryResponseSchema,
} from '@cm/contracts';
import {
  demoProfile,
  demoConfig,
  demoTasks,
  demoNotifications,
  demoArticles,
  demoNotificationSettings,
  demoAssistantReply,
  SOURCES,
  allowedActionsFor,
} from '../apps/web/src/demo/fixtures';

const pick = (v: { en: string; zh: string }) => v.en;

function taskListItem(item: (typeof demoTasks)[number]) {
  return {
    id: item.id, task_id: item.task_id, title: pick(item.title),
    category: item.category, stage: item.stage, status: item.status,
    applicability: item.applicability, priority_score: item.priority_score,
    due_at: item.due_at, due_source: item.due_source, is_blocked: item.is_blocked,
    blocked_by: item.blocked_by, risk_level: item.risk_level,
    has_unverified_source: item.has_unverified_source, row_version: item.row_version,
    updated_at: item.updated_at,
  };
}

function taskDetail(item: (typeof demoTasks)[number]) {
  const sourceList = item.risk_level === 'high' ? [SOURCES.mfa, SOURCES.embassy] : [SOURCES.iso, SOURCES.passport];
  return {
    id: item.id, task_id: item.task_id, task_version: 1,
    title: pick(item.title), description: pick(item.description),
    status: item.status, applicability: item.applicability,
    applicability_explained: item.applicability === 'needs_confirmation'
      ? [{ reason_key: 'reason.accommodation_unknown', kind: 'missing_info', missing_fields: ['accommodation_status'], action: 'complete_profile' }]
      : [],
    steps: [{ order: 1, text: 'Open the official channel.' }],
    materials: [{ item: 'Passport', required: true, note: null }],
    completion_criteria: [{ key: 'recorded', text: 'Requirement recorded.' }],
    sources: sourceList.map((s) => ({
      source_id: s.source_id, title: pick(s.title), url: s.url,
      publisher: pick(s.publisher), last_verified_at: s.last_verified_at,
      verification_status: s.verification_status, verified_by: s.verified_by,
    })),
    due_at: item.due_at, due_source: item.due_source, blocked_by: item.blocked_by,
    allowed_actions: allowedActionsFor(item.status),
    last_reviewed_at: SOURCES.iso.last_verified_at, risk_level: item.risk_level,
    user_pinned_due: false, postpone_count: 0, row_version: item.row_version,
  };
}

function notificationShape(n: (typeof demoNotifications)[number]) {
  return {
    id: n.id, type: n.type, category: n.category, priority: n.priority,
    title: pick(n.title), body: pick(n.body), task_id: n.task_id, deep_link: n.deep_link,
    scheduled_at: n.scheduled_at, sent_at: n.sent_at, read_at: n.read_at,
    status: n.status, channels: n.channels, is_digest: n.is_digest,
  };
}

function articleShape(a: (typeof demoArticles)[number], withBody: boolean) {
  const base = {
    id: a.id, category: a.category, scope: a.scope,
    title_en: a.title.en, title_zh: a.title.zh,
    summary_en: a.summary.en, summary_zh: a.summary.zh,
    tags: a.tags, related_task_ids: a.related_task_ids, source_url: a.source_url,
    status: a.status, published_at: a.published_at, updated_at: a.updated_at,
  };
  return withBody ? { ...base, body_md_en: a.body.en, body_md_zh: a.body.zh } : base;
}

const checks: { name: string; schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } } }; value: unknown }[] = [
  { name: 'profile', schema: ProfileResponseSchema, value: demoProfile },
  { name: 'config', schema: ConfigResponseSchema, value: demoConfig },
  { name: 'plan', schema: PlanResponseSchema, value: {
      plan_id: 'plan_demo001', generated_at: new Date().toISOString(), arrival_date: demoProfile.profile.arrival_date,
      window_days: 30, engine_version: 'v1-demo',
      tasks: demoTasks.map((i) => ({
        id: i.id, task_id: i.task_id, version: 1, title: pick(i.title), category: i.category,
        stage: i.stage, priority: 3, priority_score: i.priority_score, due_at: i.due_at,
        due_source: i.due_source, applicability: i.applicability, applicability_reason: [],
        blocked_by: i.blocked_by, risk_level: i.risk_level,
      })),
      warnings: [], counts: { total: 11, applies: 9, needs_confirmation: 1, not_applies: 1 },
    } },
  { name: 'taskList', schema: TaskListResponseSchema, value: { items: demoTasks.map(taskListItem), next_cursor: null, facets: {} } },
  { name: 'taskDetail(all)', schema: TaskDetailSchema, value: taskDetail(demoTasks[2]) },
  { name: 'notifications', schema: NotificationListResponseSchema, value: {
      items: demoNotifications.map(notificationShape), next_cursor: null, unread_count: 3,
    } },
  { name: 'settings', schema: NotificationSettingsSchema, value: demoNotificationSettings },
  { name: 'articleSummary', schema: CultureArticleSchema.omit({ body_md_en: true, body_md_zh: true }), value: articleShape(demoArticles[0], false) },
  { name: 'articleDetail', schema: CultureArticleSchema, value: articleShape(demoArticles[0], true) },
  { name: 'assistantGrounded', schema: AssistantMessageSchema, value: demoAssistantReply('free_qa', 'JW202 是什么', false) },
  { name: 'assistantGuardrail', schema: AssistantMessageSchema, value: demoAssistantReply('free_qa', 'visa requirement', false) },
  { name: 'conversation', schema: ConversationSchema, value: {
      id: 'conv_demo_1', task_id: null, mode: 'free_qa', ai_locale: 'en', title: null,
      created_at: new Date().toISOString(), last_message_at: new Date().toISOString(),
    } },
  { name: 'conversationList', schema: ConversationListResponseSchema, value: {
      items: [{
        id: 'conv_demo_1', task_id: null, mode: 'free_qa', ai_locale: 'en',
        title: 'What to prepare before departure',
        created_at: new Date().toISOString(), last_message_at: new Date().toISOString(),
      }],
    } },
  { name: 'conversationHistory', schema: ConversationHistoryResponseSchema, value: {
      conversation: {
        id: 'conv_demo_1', task_id: null, mode: 'free_qa', ai_locale: 'en',
        title: 'What to prepare before departure',
        created_at: new Date().toISOString(), last_message_at: new Date().toISOString(),
      },
      messages: [
        {
          id: 'msg_u1', role: 'user', content: 'What should I prepare?', structured: null,
          created_at: new Date().toISOString(),
        },
        {
          // 历史回放必须带结构化回答：引用与核验状态不能随来源更新而漂移
          id: 'msg_a1', role: 'assistant', content: 'Start with your passport.',
          structured: demoAssistantReply('free_qa', 'JW202 是什么', false),
          created_at: new Date().toISOString(),
        },
      ],
    } },
];

let failed = 0;
for (const check of checks) {
  const result = check.schema.safeParse(check.value);
  if (result.success) {
    console.log(`  OK   ${check.name}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${check.name}`);
    for (const issue of result.error?.issues ?? []) {
      console.log(`       ${issue.path.join('.') || '<root>'}: ${issue.message}`);
    }
  }
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed > 0) process.exitCode = 1;

/**
 * ============================================================================
 * ⚠️ DEMO-ONLY / 临时演示请求拦截 —— 后端接通后整个 `src/demo/` 目录删除
 * ============================================================================
 *
 * 这里模拟 `apps/api` 的路由行为：把 `fixtures.ts` 的双语假数据转换成
 * 符合 @cm/contracts 的单语响应对象，再由 `lib/api-client.ts` 的 zod schema
 * 正常校验。也就是说：**演示数据与真实数据走同一条校验链**。
 *
 * 写操作（PATCH /tasks、标记已读等）改的是本模块的内存副本，
 * 让队友点按钮时能看到状态真的变了；刷新页面后恢复初始演示态。
 *
 * 删除方式：删掉本目录，并移除 `lib/fetcher.ts` 顶部的 demo 分支即可。
 */

import type { RequestOptions } from '@/lib/fetcher';
import { TASK_CONTENT } from '@/zhihu/task-content';
import { ApiClientError } from '@/lib/fetcher';
import {
  allowedActionsFor,
  demoArticles,
  demoAssistantReply,
  demoConfig,
  demoNotificationSettings,
  demoNotifications,
  demoProfile,
  demoTasks,
  pick,
  SOURCES,
  type DemoNotification,
  type DemoTask,
} from './fixtures';

/** DEMO-ONLY：当前页面语言。 */
const isZh = (): boolean =>
  typeof window !== 'undefined' && window.location.pathname.startsWith('/zh');

/** DEMO-ONLY：内存状态（深拷贝初始值，避免污染 fixtures 常量）。 */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
type DemoProfileState = {
  profile: Record<string, unknown>;
  fields: unknown[];
  done: boolean;
  missing_recommended_fields: string[];
};
const state: {
  profile: DemoProfileState;
  tasks: DemoTask[];
  notifications: DemoNotification[];
  settings: Record<string, unknown>;
} = {
  profile: clone(demoProfile) as unknown as DemoProfileState,
  tasks: clone(demoTasks) as DemoTask[],
  notifications: clone(demoNotifications) as DemoNotification[],
  settings: clone(demoNotificationSettings) as unknown as Record<string, unknown>,
};

const nowIso = (): string => new Date().toISOString();

function sourceShape(source: (typeof SOURCES)[keyof typeof SOURCES]) {
  return {
    source_id: source.source_id,
    title: pick(source.title, isZh()),
    url: source.url,
    publisher: pick(source.publisher, isZh()),
    last_verified_at: source.last_verified_at,
    verification_status: source.verification_status,
    verified_by: source.verified_by,
  };
}

/** DEMO-ONLY：列表项 → TaskListItem 契约形状。 */
function taskListItem(item: DemoTask) {
  return {
    id: item.id,
    task_id: item.task_id,
    title: pick(item.title, isZh()),
    category: item.category,
    stage: item.stage,
    status: item.status,
    applicability: item.applicability,
    priority_score: item.priority_score,
    due_at: item.due_at,
    due_source: item.due_source,
    is_blocked: item.is_blocked,
    blocked_by: item.blocked_by,
    risk_level: item.risk_level,
    has_unverified_source: item.has_unverified_source,
    row_version: item.row_version,
    updated_at: item.updated_at,
  };
}

/** DEMO-ONLY：列表项 → TaskDetail 契约形状。 */
function taskDetail(item: DemoTask) {
  const highRisk = item.risk_level === 'high';
  const zh = isZh();
  // 每项任务的执行清单来自 `zhihu/task-content.ts`（按 PRD 口径重写，双语）。
  // 注意：DemoTask.task_id 是去掉 `ut_` 前缀的编号（'10'），内容表用 `ut_10` 作键。
  const content = TASK_CONTENT[item.id] ?? TASK_CONTENT[`ut_${item.task_id}`] ?? {
    steps: [{ zh: '打开这项任务对应的官方渠道。', en: 'Open the official channel for this task.' }],
    materials: [{ item: { zh: '护照资料页', en: 'Passport information page' }, required: true }],
    criteria: [{ zh: '已完成并记录。', en: 'Done and recorded.' }],
  };
  const sourceList = highRisk ? [SOURCES.mfa, SOURCES.embassy] : [SOURCES.iso, SOURCES.passport];
  return {
    id: item.id,
    task_id: item.task_id,
    task_version: 1,
    title: pick(item.title, isZh()),
    description: pick(item.description, isZh()),
    status: item.status,
    applicability: item.applicability,
    applicability_explained: item.applicability === 'needs_confirmation'
      ? [{ reason_key: 'reason.accommodation_unknown', kind: 'missing_info', missing_fields: ['accommodation_status'], action: 'complete_profile' }]
      : [],
    steps: content.steps.map((step, index) => ({ order: index + 1, text: pick(step, zh) })),
    materials: content.materials.map((material) => ({
      item: pick(material.item, zh),
      required: material.required,
      note: null,
    })),
    completion_criteria: content.criteria.map((criterion, index) => ({
      key: `${item.task_id.toLowerCase()}_criterion_${index + 1}`,
      text: pick(criterion, zh),
    })),
    sources: sourceList.map(sourceShape),
    due_at: item.due_at,
    due_source: item.due_source,
    blocked_by: item.blocked_by,
    allowed_actions: allowedActionsFor(item.status),
    last_reviewed_at: highRisk ? null : SOURCES.iso.last_verified_at,
    risk_level: item.risk_level,
    user_pinned_due: false,
    postpone_count: 0,
    row_version: item.row_version,
  };
}

function notificationShape(item: DemoNotification) {
  return {
    id: item.id,
    type: item.type,
    category: item.category,
    priority: item.priority,
    title: pick(item.title, isZh()),
    body: pick(item.body, isZh()),
    task_id: item.task_id,
    deep_link: item.deep_link,
    scheduled_at: item.scheduled_at,
    sent_at: item.sent_at,
    read_at: item.read_at,
    status: item.status,
    channels: item.channels,
    is_digest: item.is_digest,
  };
}

function articleShape(item: (typeof demoArticles)[number], withBody: boolean) {
  const base = {
    id: item.id,
    category: item.category,
    scope: item.scope,
    title_en: item.title.en,
    title_zh: item.title.zh,
    summary_en: item.summary.en,
    summary_zh: item.summary.zh,
    tags: item.tags,
    related_task_ids: item.related_task_ids,
    source_url: item.source_url,
    status: item.status,
    published_at: item.published_at,
    updated_at: item.updated_at,
  };
  if (!withBody) return base;
  return { ...base, body_md_en: item.body.en, body_md_zh: item.body.zh };
}

/** DEMO-ONLY：模拟 PATCH /tasks/{id} 的状态迁移（仅用于界面反馈）。 */
function applyTaskAction(item: DemoTask, action: string): void {
  switch (action) {
    case 'start':
    case 'reopen': item.status = 'in_progress'; break;
    case 'complete': item.status = 'completed'; break;
    case 'mark_not_applicable': item.status = 'not_applicable'; item.applicability = 'not_applies'; break;
    case 'reactivate':
    case 'confirm_applicable': item.status = 'to_do'; item.applicability = 'applies'; break;
    default: break;
  }
  item.row_version += 1;
  item.updated_at = nowIso();
}

const listParam = (url: URL, key: string): string | undefined => url.searchParams.get(key) ?? undefined;

/** DEMO-ONLY：唯一入口。返回 `undefined` 表示未命中，交由真实 fetch。 */
export function demoRequest(path: string, options: RequestOptions = {}): unknown {
  const url = new URL(path, 'http://demo.local');
  const pathname = url.pathname;
  const method = options.method ?? 'GET';
  const body = (options.body ?? {}) as Record<string, unknown>;

  // 会话
  if (pathname === '/session' && method === 'POST') {
    return { user_id: 'demo-user', session_id: 'demo-session', expires_at: new Date(Date.now() + 30 * 86400000).toISOString() };
  }

  // 档案
  if (pathname === '/profile') {
    // DEMO-ONLY：语言字段跟随当前 URL，切到 /zh 后设置页与助手回答也变中文。
    if (method === 'GET') {
      const locale = isZh() ? 'zh' : 'en';
      return { ...state.profile, profile: { ...state.profile.profile, ui_locale: locale, ai_locale: locale } };
    }
    if (method === 'PATCH') {
      const patch = body as Record<string, unknown>;
      for (const [key, value] of Object.entries(patch)) {
        if (key === 'expected_version') continue;
        (state.profile.profile as Record<string, unknown>)[key] = value;
      }
      const currentVersion = Number(state.profile.profile.row_version ?? 0);
      state.profile.profile.row_version = Number.isFinite(currentVersion) ? currentVersion + 1 : 1;
      return state.profile;
    }
    if (method === 'DELETE') {
      state.profile = { profile: { ui_locale: isZh() ? 'zh' : 'en', ai_locale: isZh() ? 'zh' : 'en' }, fields: [], done: false, missing_recommended_fields: [] };
      return null;
    }
  }

  // 配置
  if (pathname === '/config' && method === 'GET') return demoConfig;

  // 计划
  if (pathname === '/plans/current' && method === 'GET') {
    return {
      plan_id: 'plan_demo001',
      generated_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      arrival_date: state.profile.profile.arrival_date ?? null,
      window_days: 30,
      engine_version: 'v1-demo',
      tasks: state.tasks.map((item) => ({
        id: item.id,
        task_id: item.task_id,
        version: 1,
        title: pick(item.title, isZh()),
        category: item.category,
        stage: item.stage,
        priority: 3,
        priority_score: item.priority_score,
        due_at: item.due_at,
        due_source: item.due_source,
        applicability: item.applicability,
        applicability_reason: [],
        blocked_by: item.blocked_by,
        risk_level: item.risk_level,
      })),
      warnings: [],
      counts: { total: state.tasks.length, applies: 9, needs_confirmation: 1, not_applies: 1 },
    };
  }
  if (pathname === '/plans/generate' && method === 'POST') {
    return demoRequest('/plans/current', {});
  }

  // 任务列表
  if (pathname === '/tasks' && method === 'GET') {
    const statusFilter = listParam(url, 'status');
    const categoryFilter = listParam(url, 'category');
    const includeExcluded = url.searchParams.get('include_excluded') === 'true';
    const sort = listParam(url, 'sort') ?? 'priority';
    const limit = Number(url.searchParams.get('limit') ?? '50');
    let items = state.tasks.filter((item) => {
      if (!includeExcluded && item.applicability === 'not_applies') return false;
      if (statusFilter && !statusFilter.split(',').includes(item.status)) return false;
      if (categoryFilter && !categoryFilter.split(',').includes(item.category)) return false;
      return true;
    });
    items = [...items].sort((a, b) => {
      if (sort === 'due') return (a.due_at ?? '9999').localeCompare(b.due_at ?? '9999');
      if (sort === 'created') return (b.updated_at ?? '').localeCompare(a.updated_at ?? '');
      return b.priority_score - a.priority_score;
    });
    const facets = {
      needs_confirmation: state.tasks.filter((t) => t.status === 'needs_confirmation').length,
      to_do: state.tasks.filter((t) => t.status === 'to_do').length,
      in_progress: state.tasks.filter((t) => t.status === 'in_progress').length,
      completed: state.tasks.filter((t) => t.status === 'completed').length,
      not_applicable: state.tasks.filter((t) => t.status === 'not_applicable').length,
    };
    return { items: items.slice(0, limit).map(taskListItem), next_cursor: null, facets };
  }

  // 任务详情 / 状态变更 / 延期
  const taskMatch = pathname.match(/^\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const item = state.tasks.find((t) => t.id === taskMatch[1]);
    if (!item) throw new ApiClientError('not found', { status: 404, code: 'NOT_FOUND' });
    if (method === 'GET') return taskDetail(item);
    if (method === 'PATCH') {
      applyTaskAction(item, String(body.action ?? ''));
      return { task: taskDetail(item), replan: { trigger: 'demo', updated_task_ids: [], unlocked_task_ids: [] }, notifications: { cancelled: 0, rescheduled: 0 } };
    }
  }
  const postponeMatch = pathname.match(/^\/tasks\/([^/]+)\/postpone$/);
  if (postponeMatch && method === 'POST') {
    const item = state.tasks.find((t) => t.id === postponeMatch[1]);
    if (!item) throw new ApiClientError('not found', { status: 404, code: 'NOT_FOUND' });
    if (item.due_at) {
      const days = typeof body.days === 'number' ? body.days : 3;
      item.due_at = new Date(new Date(item.due_at).getTime() + days * 86400000).toISOString();
    }
    item.row_version += 1;
    return { task: taskDetail(item), recalculated_dependents: [], rescheduled_notifications: 0 };
  }

  // 通知
  if (pathname === '/notifications') {
    if (method === 'GET') {
      const category = listParam(url, 'category');
      const items = state.notifications
        .filter((n) => !category || category === 'all' || n.category === category)
        .map(notificationShape);
      return { items, next_cursor: null, unread_count: state.notifications.filter((n) => !n.read_at).length };
    }
  }
  if (pathname === '/notifications/settings' && method === 'POST') {
    state.settings = { ...state.settings, ...(body as object) };
    return state.settings;
  }
  const notificationMatch = pathname.match(/^\/notifications\/([^/]+)$/);
  if (notificationMatch && method === 'PATCH') {
    const item = state.notifications.find((n) => n.id === notificationMatch[1]);
    if (item) {
      const action = body.action;
      if (action === 'mark_read') { item.read_at = nowIso(); item.status = 'read'; }
      if (action === 'mark_unread') { item.read_at = null; item.status = 'sent'; }
      if (action === 'cancel') item.status = 'cancelled';
    }
    return null;
  }

  // 文化内容
  if (pathname === '/culture/articles' && method === 'GET') {
    const category = listParam(url, 'category');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    const items = demoArticles
      .filter((a) => !category || a.category === category)
      .slice(0, limit)
      .map((a) => articleShape(a, false));
    return { items, next_cursor: null };
  }
  const articleMatch = pathname.match(/^\/culture\/articles\/([^/]+)$/);
  if (articleMatch && method === 'GET') {
    const item = demoArticles.find((a) => a.id === articleMatch[1]);
    if (!item) throw new ApiClientError('not found', { status: 404, code: 'NOT_FOUND' });
    return articleShape(item, true);
  }

  // 助手
  if (pathname === '/assistant/conversations' && method === 'POST') {
    const ts = nowIso();
    return {
      id: `conv_demo_${Date.now()}`,
      task_id: (body.task_id as string) ?? null,
      mode: (body.mode as string) ?? 'free_qa',
      ai_locale: (body.ai_locale as string) ?? (isZh() ? 'zh' : 'en'),
      title: null,
      created_at: ts,
      last_message_at: ts,
    };
  }
  if (pathname === '/assistant/message' && method === 'POST') {
    return demoAssistantReply(String(body.mode ?? 'free_qa'), String(body.text ?? ''), isZh());
  }

  return undefined;
}

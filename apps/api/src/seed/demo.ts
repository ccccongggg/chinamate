/**
 * 演示数据：用户 Alex + 完整档案 + 已生成计划 + 3 条通知。
 *
 * 作用：让 `pnpm dev` 之后**立刻**有东西可看——首页有倒计时、任务列表有 11 条任务、
 * 通知中心有 3 条。没有这一步，"跑起来"只是个空壳。
 *
 * 实现细节：
 * - 只对内存仓储播种（PG 骨架写不进去，也不该往里塞演示数据）；
 * - 会话 id 打印到日志，方便 `curl -H "Cookie: cm_sid=<sid>"` 直接看；
 * - 演示数据全部走真实 service 生成计划（不是硬编码 11 条任务），
 *   所以「规则引擎改了 → 演示数据跟着变」，不会出现演示数据与引擎脱节。
 */
import type { Container } from '../container';
import type { NotificationInsert, ProfileFieldMetaRecord } from '../repos/types';

/** 演示用户的目标抵达日（固定值，便于文档与截图一致）。 */
export const DEMO_ARRIVAL_DATE = '2027-02-01';

/** 演示用户档案字段（会同时写主表与 meta）。 */
const DEMO_PROFILE_VALUES = {
  nationality_code: 'NG',
  current_country_code: 'NG',
  current_city: 'Lagos',
  target_city_id: 'beijing',
  target_school_id: 'tsinghua',
  arrival_date: DEMO_ARRIVAL_DATE,
  study_level: 'master',
  visa_status: 'applying',
  ui_locale: 'en' as const,
  ai_locale: 'en' as const,
  timezone: 'Africa/Lagos',
  onboarding_stage: 4,
};

/**
 * 播种演示数据。
 *
 * @returns 演示会话 id（可直接写进 cookie 调试）；非内存仓储返回 `null`
 */
export async function seedDemo(container: Container, now: Date = new Date()): Promise<string | null> {
  const { repo, services } = container;
  if (repo.kind !== 'memory') {
    console.info('[seed/demo] skipped: repository is not memory');
    return null;
  }

  // 1) 匿名用户
  const user = await repo.users.createAnonymous({ user_agent: 'seed/demo', at: now });
  await repo.profiles.ensure(user.id, now);

  // 2) 档案：主表 + 每个字段一行 meta（source=user_input / confidence=confirmed）
  await repo.profiles.update(user.id, DEMO_PROFILE_VALUES, { at: now });
  const metaEntries: ProfileFieldMetaRecord[] = Object.entries(DEMO_PROFILE_VALUES).map(([field, value]) => ({
    user_id: user.id,
    field_name: field,
    source: 'user_input',
    confidence: 'confirmed',
    updated_at: now,
    confirmed_at: now,
    raw_input: typeof value === 'string' ? value : JSON.stringify(value),
  }));
  await repo.profiles.upsertFieldMeta(metaEntries);

  // 3) 计划：走真实 service（含任务、事件、提醒同步）
  await services.plans.generate(user.id, { force: false, reason: 'initial' });

  // 4) 3 条演示通知（与提醒同步产生的通知并存，用不同 dedupe_key）
  const demoNotifications: NotificationInsert[] = [
    {
      user_id: user.id,
      user_task_id: null,
      type: 'welcome',
      category: 'system',
      priority: 'normal',
      title_en: 'Welcome to ChinaMate',
      title_zh: '欢迎使用华伴 ChinaMate',
      body_en: 'Your preparation plan is built from your arrival date. Everything you see can be changed later in Settings.',
      body_zh: '你的准备计划已按抵达日生成。之后可以在设置里修改任何信息。',
      payload: { deep_link: '/tasks' },
      scheduled_at: now,
      status: 'sent',
      sent_at: now,
      read_at: null,
      cancelled_reason: null,
      is_digest: false,
      dedupe_key: `${user.id}|system|welcome|v1`,
      created_at: now,
    },
    {
      user_id: user.id,
      user_task_id: null,
      type: 'source_review_notice',
      category: 'recommendation',
      priority: 'low',
      title_en: 'Some official pages are still being verified',
      title_zh: '部分官方页面仍在核验中',
      body_en: 'Tasks marked with an unverified source show a reminder. We never present those as confirmed facts.',
      body_zh: '标记为「待核验来源」的任务会显示提示，我们不会把它们当作确定事实。',
      payload: { deep_link: '/tasks?filter=needs_confirmation' },
      scheduled_at: new Date(now.getTime() - 60 * 60 * 1000),
      status: 'sent',
      sent_at: new Date(now.getTime() - 60 * 60 * 1000),
      read_at: null,
      cancelled_reason: null,
      is_digest: false,
      dedupe_key: `${user.id}|system|source_review_notice|v1`,
      created_at: now,
    },
    {
      user_id: user.id,
      user_task_id: null,
      type: 'profile_tip',
      category: 'recommendation',
      priority: 'normal',
      title_en: 'Add your accommodation status to refine the plan',
      title_zh: '补充住宿状态可以让计划更准',
      body_en: 'If your accommodation is already arranged, the moving-in task will be marked as not applicable instead of pending.',
      body_zh: '如果住宿已经安排好，入住相关任务会标记为「不适用」，而不是一直挂着。',
      payload: { deep_link: '/settings/profile' },
      scheduled_at: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      status: 'sent',
      sent_at: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      read_at: null,
      cancelled_reason: null,
      is_digest: false,
      dedupe_key: `${user.id}|system|profile_tip|v1`,
      created_at: now,
    },
  ];
  await repo.notifications.insertMany(demoNotifications);

  // 5) 演示会话（30 天），日志里打印 sid，方便 curl 直接复用
  const session = await repo.sessions.create({
    user_id: user.id,
    ttl_days: 30,
    user_agent: 'seed/demo',
    at: now,
  });

  console.info(
    `[seed/demo] Alex ready — user_id=${user.id} cm_sid=${session.id} arrival_date=${DEMO_ARRIVAL_DATE}`,
  );
  return session.id;
}

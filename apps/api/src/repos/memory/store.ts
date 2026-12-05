/**
 * 内存仓储的共享状态。
 *
 * 为什么需要内存实现（不是"临时凑合"）：
 * - PRD 要求「没有 Postgres 也必须能完整跑通演示链路」（docs/02 §3.5 惰性 client 同款约定）。
 * - 单测与 QA 的 E2E 不该依赖外部进程，否则"安装数据库失败"会变成"功能不可验证"。
 *
 * 一致性策略：所有写操作都是**同步修改内存**，因此天然满足事务语义
 * （`savePlanBundle` 与 `applyWrites` 中途不会让其他请求看到半成品）。
 * Postgres 实现用 `withTx` 达到同样效果。
 */
import type {
  ChatMessageRecord,
  CityRecord,
  ConversationRecord,
  CultureArticleRecord,
  IdempotencyRecord,
  KnowledgeSourceRecord,
  NotificationRecord,
  PlanRecord,
  ProfileFieldMetaRecord,
  ProfileRecord,
  SchoolRecord,
  SessionRecord,
  TaskStatusEventRecord,
  UserRecord,
  UserTaskRecord,
} from '../types';
import { CITY_SEEDS, SCHOOL_SEEDS } from '../../seed/config-data';
import { CULTURE_ARTICLE_SEEDS } from '../../seed/culture-articles';
import { KNOWLEDGE_SOURCE_SEEDS } from '../../seed/knowledge-sources';

/** 内存数据表集合（键设计见各注释）。 */
export interface MemoryStore {
  users: Map<string, UserRecord>;
  sessions: Map<string, SessionRecord>;
  /** `user_id` → 档案行（一人一行）。 */
  profiles: Map<string, ProfileRecord>;
  /** `${user_id}|${field_name}` → 字段元信息。 */
  fieldMeta: Map<string, ProfileFieldMetaRecord>;
  plans: Map<string, PlanRecord>;
  /** `user_id` → 当前 active 计划 id。 */
  activePlan: Map<string, string>;
  /** `${user_id}|${task_id}` → 用户任务（对齐 `UNIQUE(user_id, task_id)`）。 */
  tasks: Map<string, UserTaskRecord>;
  events: TaskStatusEventRecord[];
  eventSeq: { next: number };
  notifications: Map<string, NotificationRecord>;
  /** `${user_id}|${endpoint}|${key}` → 幂等记录。 */
  idempotency: Map<string, IdempotencyRecord>;
  cities: Map<string, CityRecord>;
  schools: Map<string, SchoolRecord>;
  knowledge: Map<string, KnowledgeSourceRecord>;
  culture: Map<string, CultureArticleRecord>;
  /** 助手会话：`id` → 会话行。 */
  conversations: Map<string, ConversationRecord>;
  /**
   * 助手消息：append-only 数组。
   *
   * 用数组而不是 Map：消息只追加不改写，且读取按 `conversation_id` 过滤，
   * 数组在演示数据量级下更省内存，也天然保留插入顺序。
   */
  messages: ChatMessageRecord[];
}

/** 复合键（`user_id` 与 `task_id` 都来自受控集合，用 `|` 拼接不会冲突）。 */
export function taskKey(userId: string, taskId: string): string {
  return `${userId}|${taskId}`;
}

/** 字段元信息复合键。 */
export function fieldMetaKey(userId: string, fieldName: string): string {
  return `${userId}|${fieldName}`;
}

/** 幂等键复合键（含 endpoint：同一 key 用于不同端点是两类请求）。 */
export function idempotencyKey(userId: string, endpoint: string, key: string): string {
  return `${userId}|${endpoint}|${key}`;
}

/** 构造空 store 并灌入只读种子（城市/学校/知识来源/文化内容）。 */
export function createMemoryStore(): MemoryStore {
  const store: MemoryStore = {
    users: new Map(),
    sessions: new Map(),
    profiles: new Map(),
    fieldMeta: new Map(),
    plans: new Map(),
    activePlan: new Map(),
    tasks: new Map(),
    events: [],
    eventSeq: { next: 1 },
    notifications: new Map(),
    idempotency: new Map(),
    cities: new Map(),
    schools: new Map(),
    knowledge: new Map(),
    culture: new Map(),
    conversations: new Map(),
    messages: [],
  };

  for (const city of CITY_SEEDS) {
    store.cities.set(city.id, { ...city });
  }
  for (const school of SCHOOL_SEEDS) {
    store.schools.set(school.id, { ...school });
  }
  // 演示用的 verified 来源只允许存在于非生产环境：它们的核验语义只到
  // 「该链接是官方渠道」，不是政策已核验。生产环境写入会让任务详情页
  // 把 demo 数据显示成确定要求，属于 PRD 10.4 的 P0 场景。
  const isProduction = process.env.NODE_ENV === 'production';
  let skippedDemoSources = 0;
  for (const source of KNOWLEDGE_SOURCE_SEEDS) {
    if (isProduction && source.verified_by === 'demo-seed') {
      skippedDemoSources += 1;
      continue;
    }
    store.knowledge.set(source.source_id, { ...source });
  }
  if (skippedDemoSources > 0) {
    console.warn(`[seed] demo knowledge sources skipped in production (${skippedDemoSources})`);
  }
  for (const article of CULTURE_ARTICLE_SEEDS) {
    store.culture.set(article.id, { ...article });
  }

  return store;
}

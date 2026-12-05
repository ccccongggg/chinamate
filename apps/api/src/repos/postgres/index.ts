/**
 * Postgres 仓储骨架（`DATABASE_URL` 存在时选用）。
 *
 * **本轮状态：骨架，未实现。** 原因与边界都写在下面，避免后来者误以为"漏做"：
 * - `packages/db` 的 drizzle schema 已完成（22 张表 + 迁移），但本轮验收目标是
 *   「没有 Postgres 也能跑通完整演示链路」，因此 priority 给了内存实现。
 * - 所有方法都抛 `NOT_IMPLEMENTED`，**不做假实现**——假实现（例如返回空数组）
 *   会让上层误以为写成功，比明确报错危险得多。
 * - 迁移路径很直接：每个方法对应一条 drizzle 语句，事务用 `withTx`
 *   （`savePlanBundle` / `applyWrites` 已经是「一次调用 = 一个事务」的形状）。
 *
 * `container.ts` 在启动日志里会明确打印「当前使用 Postgres 骨架」，
 * 因此不会出现「以为连了库其实没连」的情况。
 */
import { pingDatabase } from '@cm/db';
import type {
  ApplyWritesResult,
  ChatMessageRecord,
  CityRecord,
  ConfigRepository,
  ConversationCreateInput,
  ConversationListFilter,
  ConversationRecord,
  ConversationRepository,
  CultureArticleRecord,
  CultureListFilter,
  CultureRepository,
  IdempotencyRecord,
  IdempotencyRepository,
  KnowledgeRepository,
  KnowledgeSourceRecord,
  NotificationInsert,
  NotificationListFilter,
  NotificationListResult,
  NotificationRecord,
  NotificationRepository,
  PlanBundle,
  PlanRecord,
  PlanTaskRepository,
  ProfileFieldMetaRecord,
  ProfileRecord,
  ProfileRepository,
  ProfileWritableValues,
  Repository,
  SchoolRecord,
  SessionRecord,
  SessionRepository,
  TaskStatusEventRecord,
  TaskWrite,
  UserRecord,
  UserRepository,
  UserTaskRecord,
} from '../types';

/** 未实现错误（`name` 固定为 `NOT_IMPLEMENTED`，便于日志检索）。 */
export class NotImplementedError extends Error {
  readonly method: string;

  constructor(method: string) {
    super(`[cm/api] postgres repository method "${method}" is not implemented yet. Unset DATABASE_URL to use the in-memory repository.`);
    this.name = 'NOT_IMPLEMENTED';
    this.method = method;
  }
}

function todo(method: string): never {
  throw new NotImplementedError(method);
}

class PostgresUserRepository implements UserRepository {
  async createAnonymous(): Promise<UserRecord> {
    return todo('users.createAnonymous');
  }
  async findById(): Promise<UserRecord | null> {
    return todo('users.findById');
  }
  async touchLastSeen(): Promise<void> {
    return todo('users.touchLastSeen');
  }
}

class PostgresSessionRepository implements SessionRepository {
  async create(): Promise<SessionRecord> {
    return todo('sessions.create');
  }
  async findValid(): Promise<SessionRecord | null> {
    return todo('sessions.findValid');
  }
  async touch(): Promise<void> {
    return todo('sessions.touch');
  }
  async delete(): Promise<void> {
    return todo('sessions.delete');
  }
}

class PostgresProfileRepository implements ProfileRepository {
  async get(): Promise<ProfileRecord | null> {
    return todo('profiles.get');
  }
  async ensure(): Promise<ProfileRecord> {
    return todo('profiles.ensure');
  }
  async update(
    _userId: string,
    _values: ProfileWritableValues,
    _options: { expected_version?: number; at: Date },
  ): Promise<ProfileRecord> {
    return todo('profiles.update');
  }
  async listFieldMeta(): Promise<ProfileFieldMetaRecord[]> {
    return todo('profiles.listFieldMeta');
  }
  async upsertFieldMeta(): Promise<void> {
    return todo('profiles.upsertFieldMeta');
  }
}

class PostgresPlanTaskRepository implements PlanTaskRepository {
  async listTasks(): Promise<UserTaskRecord[]> {
    return todo('plans.listTasks');
  }
  async findTaskByTaskId(): Promise<UserTaskRecord | null> {
    return todo('plans.findTaskByTaskId');
  }
  async findByUserTaskId(): Promise<UserTaskRecord | null> {
    return todo('plans.findByUserTaskId');
  }
  async getPlan(): Promise<PlanRecord | null> {
    return todo('plans.getPlan');
  }
  async getActivePlan(): Promise<PlanRecord | null> {
    return todo('plans.getActivePlan');
  }
  async getLatestPlan(): Promise<PlanRecord | null> {
    return todo('plans.getLatestPlan');
  }
  async savePlanBundle(_bundle: PlanBundle): Promise<{ plan: PlanRecord; result: ApplyWritesResult }> {
    return todo('plans.savePlanBundle');
  }
  async applyWrites(
    _userId: string,
    _writes: TaskWrite[],
    _at: Date,
    _options?: { plan_id?: string | null },
  ): Promise<ApplyWritesResult> {
    return todo('plans.applyWrites');
  }
  async listEvents(): Promise<TaskStatusEventRecord[]> {
    return todo('plans.listEvents');
  }
}

class PostgresNotificationRepository implements NotificationRepository {
  async list(_userId: string, _filter: NotificationListFilter): Promise<NotificationListResult> {
    return todo('notifications.list');
  }
  async countUnread(): Promise<number> {
    return todo('notifications.countUnread');
  }
  async findById(): Promise<NotificationRecord | null> {
    return todo('notifications.findById');
  }
  async insertMany(_records: NotificationInsert[]): Promise<number> {
    return todo('notifications.insertMany');
  }
  async update(): Promise<NotificationRecord> {
    return todo('notifications.update');
  }
  async cancelScheduledForTask(): Promise<number> {
    return todo('notifications.cancelScheduledForTask');
  }
}

class PostgresIdempotencyRepository implements IdempotencyRepository {
  async get(): Promise<IdempotencyRecord | null> {
    return todo('idempotency.get');
  }
  async save(): Promise<void> {
    return todo('idempotency.save');
  }
}

class PostgresConfigRepository implements ConfigRepository {
  async listCities(): Promise<CityRecord[]> {
    return todo('config.listCities');
  }
  async listSchools(): Promise<SchoolRecord[]> {
    return todo('config.listSchools');
  }
}

class PostgresKnowledgeRepository implements KnowledgeRepository {
  async getSource(): Promise<KnowledgeSourceRecord | null> {
    return todo('knowledge.getSource');
  }
  async listSources(): Promise<KnowledgeSourceRecord[]> {
    return todo('knowledge.listSources');
  }
}

class PostgresCultureRepository implements CultureRepository {
  async listArticles(
    _filter: CultureListFilter,
  ): Promise<{ items: CultureArticleRecord[]; next_cursor: string | null }> {
    return todo('culture.listArticles');
  }
  async getArticle(): Promise<CultureArticleRecord | null> {
    return todo('culture.getArticle');
  }
}

class PostgresConversationRepository implements ConversationRepository {
  async create(_input: ConversationCreateInput): Promise<ConversationRecord> {
    return todo('conversations.create');
  }
  async findById(): Promise<ConversationRecord | null> {
    return todo('conversations.findById');
  }
  async list(_userId: string, _filter: ConversationListFilter): Promise<ConversationRecord[]> {
    return todo('conversations.list');
  }
  async appendMessages(_records: ChatMessageRecord[]): Promise<void> {
    return todo('conversations.appendMessages');
  }
  async listMessages(): Promise<ChatMessageRecord[]> {
    return todo('conversations.listMessages');
  }
}

/** Postgres 仓储骨架。 */
export class PostgresRepository implements Repository {  readonly kind = 'postgres' as const;
  readonly users = new PostgresUserRepository();
  readonly sessions = new PostgresSessionRepository();
  readonly profiles = new PostgresProfileRepository();
  readonly plans = new PostgresPlanTaskRepository();
  readonly notifications = new PostgresNotificationRepository();
  readonly idempotency = new PostgresIdempotencyRepository();
  readonly config = new PostgresConfigRepository();
  readonly knowledge = new PostgresKnowledgeRepository();
  readonly culture = new PostgresCultureRepository();
  readonly conversations = new PostgresConversationRepository();

  async ping(): Promise<boolean> {
    return pingDatabase();
  }
}

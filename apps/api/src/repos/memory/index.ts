/**
 * 内存仓储装配。
 *
 * 与 Postgres 实现的关系：二者实现同一份 `Repository` 接口，
 * `container.ts` 按 `DATABASE_URL` 是否存在二选一。service 层对两者无感知。
 */
import type { Repository } from '../types';
import {
  MemoryConfigRepository,
  MemoryCultureRepository,
  MemoryIdempotencyRepository,
  MemoryKnowledgeRepository,
} from './catalog.repo';
import { MemorySessionRepository, MemoryUserRepository } from './identity.repo';
import { MemoryConversationRepository } from './conversation.repo';
import { MemoryNotificationRepository } from './notification.repo';
import { MemoryPlanTaskRepository } from './plan-task.repo';
import { MemoryProfileRepository } from './profile.repo';
import { createMemoryStore, type MemoryStore } from './store';

export { createMemoryStore };
export type { MemoryStore };

/** 内存仓储（默认实现，无需 Postgres）。 */
export class MemoryRepository implements Repository {
  readonly kind = 'memory' as const;
  readonly users;
  readonly sessions;
  readonly profiles;
  readonly plans;
  readonly notifications;
  readonly idempotency;
  readonly config;
  readonly knowledge;
  readonly culture;
  readonly conversations;
  /** 暴露 store 给种子脚本（`seed/demo.ts`）与测试断言用。 */
  readonly store: MemoryStore;

  constructor(store: MemoryStore = createMemoryStore()) {
    this.store = store;
    this.users = new MemoryUserRepository(store);
    this.sessions = new MemorySessionRepository(store);
    this.profiles = new MemoryProfileRepository(store);
    this.plans = new MemoryPlanTaskRepository(store);
    this.notifications = new MemoryNotificationRepository(store);
    this.idempotency = new MemoryIdempotencyRepository(store);
    this.config = new MemoryConfigRepository(store);
    this.knowledge = new MemoryKnowledgeRepository(store);
    this.culture = new MemoryCultureRepository(store);
    this.conversations = new MemoryConversationRepository(store);
  }

  async ping(): Promise<boolean> {
    return true;
  }
}

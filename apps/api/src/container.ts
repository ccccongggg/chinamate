/**
 * 依赖装配（Express 版的「模块系统」）。
 *
 * ADR-003 修订后的约定：**不引入 DI 容器**，用显式工厂函数装配。
 * 好处是启动依赖一眼可读、循环依赖在编译期暴露（构造函数要求传入依赖）。
 *
 * 仓储二选一：
 * - `DATABASE_URL` 缺失 → 内存仓储（默认，演示链路完整可用）
 * - `DATABASE_URL` 存在 → Postgres 仓储骨架（未实现，启动日志会明确警告）
 */
import type { AppConfig } from './config';
import { config as defaultConfig } from './config';
import { AssistantService } from './modules/assistant/assistant.service';
import { OpenAICompatibleProvider } from './modules/assistant/providers/openai-compatible';
import type { AnswerProvider } from './modules/assistant/providers/types';
import { CultureService } from './modules/culture/culture.service';
import { KnowledgeService } from './modules/knowledge/knowledge.service';
import { NotificationsService } from './modules/notifications/notifications.service';
import { PlansService } from './modules/plans/plans.service';
import { ProfileService } from './modules/profile/profile.service';
import { SessionService } from './modules/session/session.service';
import { TasksService } from './modules/tasks/tasks.service';
import { MemoryRepository } from './repos/memory/index';
import { PostgresRepository } from './repos/postgres/index';
import type { Repository } from './repos/types';
import { RedisCache } from './infra/redis-cache';

/** 装配结果的类型（路由层只依赖这个）。 */
export interface Container {
  config: AppConfig;
  repo: Repository;
  /** Redis 缓存 / 会话 / 额度计数适配器（未配置或连接失败时回退内存）。 */
  cache: RedisCache;
  services: {
    session: SessionService;
    profile: ProfileService;
    plans: PlansService;
    tasks: TasksService;
    notifications: NotificationsService;
    assistant: AssistantService;
    knowledge: KnowledgeService;
    culture: CultureService;
  };
}

/**
 * 构造仓储（带启动日志）。
 *
 * 启动日志是刻意的：内存仓储意味着「重启即丢数据」，Postgres 骨架意味着「写操作会 500」，
 * 两种状态都必须让人一眼看到，而不是靠踩坑发现。
 */
export function buildRepository(cfg: AppConfig): Repository {
  if (cfg.databaseUrl === null) {
    console.info('[cm/api] repository: memory (DATABASE_URL not set — demo data lives in-process)');
    return new MemoryRepository();
  }
  console.info(
    '[cm/api] repository: postgres (DATABASE_URL set). Connection health is checked via /health ping; ' +
      'unset DATABASE_URL to fall back to the in-memory repository.',
  );
  return new PostgresRepository();
}

/**
 * 构造 AI 表达层（可选）。
 *
 * 设计：**判定永远在确定性代码里**，Provider 只负责把句子写自然。
 * 因此这里返回 `null` 是合法且默认的状态——stub 模式下产品行为完全一致。
 */
export function buildAnswerProvider(cfg: AppConfig): AnswerProvider | null {
  if (!cfg.aiEnabled || cfg.aiBaseUrl === null || cfg.aiApiKey === null || cfg.aiModel === null) {
    const hasPlaceholder = (process.env.AI_API_KEY ?? '').trim().length > 0 && /^(sk-)?replace[_-]?me$/i.test((process.env.AI_API_KEY ?? '').trim().replace(/^["']|["']$/g, ''));
    console.info(
      hasPlaceholder
        ? `[cm/api] assistant: deterministic — AI_API_KEY is still the placeholder. Edit .env and put your real key (base_url=${cfg.aiBaseUrl ?? 'unset'} model=${cfg.aiModel ?? 'unset'}).`
        : '[cm/api] assistant: deterministic (no LLM). Set AI_PROVIDER=openai-compatible + AI_BASE_URL/KEY/MODEL to enable rewriting.',
    );
    return null;
  }
  console.info(`[cm/api] assistant: LLM rewriting enabled — base_url=${cfg.aiBaseUrl} model=${cfg.aiModel} timeout=${cfg.aiTimeoutMs}ms max_tokens=${cfg.aiMaxTokens} thinking=${cfg.aiDisableThinking ? 'off' : 'default'}`);
  return new OpenAICompatibleProvider({
    baseUrl: cfg.aiBaseUrl,
    apiKey: cfg.aiApiKey,
    model: cfg.aiModel,
    timeoutMs: cfg.aiTimeoutMs,
    maxTokens: cfg.aiMaxTokens,
    disableThinking: cfg.aiDisableThinking,
    label: 'llm',
  });
}

/** 构造全部 service（顺序即依赖顺序）。 */
export function buildContainer(cfg: AppConfig = defaultConfig, repo?: Repository): Container {
  const repository = repo ?? buildRepository(cfg);
  const cache = new RedisCache(cfg);
  const answerProvider = buildAnswerProvider(cfg);

  const notifications = new NotificationsService(repository);
  const plans = new PlansService({ repo: repository, notifications, config: cfg });
  const profile = new ProfileService(repository, plans);
  const tasks = new TasksService(repository, plans);
  const session = new SessionService(repository, cfg, cache);
  const assistant = new AssistantService(repository, cfg, answerProvider);
  const knowledge = new KnowledgeService(repository);
  const culture = new CultureService(repository);

  return {
    config: cfg,
    repo: repository,
    cache,
    services: { session, profile, plans, tasks, notifications, assistant, knowledge, culture },
  };
}

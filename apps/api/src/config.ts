/**
 * 环境变量校验（启动即失败，不带病运行）。
 *
 * 设计要点（ADR-003 修订：Express 替代 Nest 后，配置校验的位置从 `ConfigModule`
 * 前移到本文件，但「缺必填项 fail fast」的行为不变）：
 * - 只有真正没有合理默认值的项才是必填；其余给默认值，保证「一条命令跑起来」。
 * - `DATABASE_URL` 缺失是**合法状态**：自动切内存仓储（`packages/db` 的惰性 client 同款约定）。
 * - 所有数值项都用 `z.coerce` 从字符串转，避免 `PORT="8788"` 这类最容易被踩的坑。
 */
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** 服务监听端口。 */
  PORT: z.coerce.number().int().min(1).max(65_535).default(8788),
  /** 监听地址；默认只绑本机，避免开发机意外对外暴露。 */
  HOST: z.string().min(1).default('127.0.0.1'),
  /** 前端来源（CORS 白名单 + credentials）。 */
  WEB_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  /** 会话 cookie 名（HttpOnly / SameSite=Lax / Path=/）。 */
  SESSION_COOKIE_NAME: z.string().min(1).default('cm_sid'),
  /** 会话有效期（天），滑动续期。 */
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** Postgres 连接串；缺失或留空则使用内存仓储。 */
  DATABASE_URL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim().length === 0 ? undefined : value),
    z.string().min(1).optional(),
  ),
  /** 连接池上限（透传给 @cm/db 的 pool 配置并不在此使用，仅用于日志展示）。 */
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /** 是否在启动时写入演示数据（用户 Alex + 档案 + 计划 + 3 条通知）。 */
  DEMO_SEED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  /** 幂等键有效期（小时）。 */
  IDEMPOTENCY_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  /** 规划窗口（天），与 rule-engine 的默认值保持一致。 */
  PLAN_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** 助手 provider 名称。`stub` = 纯确定性；`openai-compatible` = 接真模型做文案润色。 */
  ASSISTANT_PROVIDER: z.string().min(1).default('stub-deterministic'),
  ASSISTANT_MODEL: z.string().min(1).default('stub-deterministic-v1'),
  /**
   * 新版 AI 配置（覆盖 ASSISTANT_* 的旧写法，二者任一存在即可）。
   * 所有 OpenAI 兼容厂商共用一套变量，换厂商只改 BASE_URL / MODEL。
   */
  AI_PROVIDER: z.enum(['stub', 'openai-compatible']).default('stub'),
  AI_BASE_URL: z.string().optional(),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
  /** Redis 连接串（优先于 host/port/password）；留空则回退内存缓存。 */
  REDIS_URL: z.string().optional(),
  /** Redis 主机（内网域名或 IP）。 */
  REDIS_HOST: z.string().optional(),
  /** Redis 端口。 */
  REDIS_PORT: z.coerce.number().int().min(1).max(65_535).default(6379),
  /** Redis 密码（不入库、不进日志）。 */
  REDIS_PASSWORD: z.string().optional(),
  /** 缓存 / 会话有效期（天），滑动续期。 */
  REDIS_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** LLM 单次请求超时；超时自动回退确定性文案。 */
  AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(20_000),
  /**
   * 输出 token 上限（省钱关键项）。
   * 本产品只做"把已定结论说自然"，答案通常 80–150 token；
   * 上限设小可防止模型啰嗦导致费用翻倍。默认 220。
   */
  AI_MAX_TOKENS: z.coerce.number().int().min(32).max(4_000).default(220),
  /**
   * 关闭思考模式（百炼 qwen3.x 默认可能开思考）。
   * 思维链计入输出 token，会让成本翻 3–10 倍，而"改写句子"不需要推理。
   * 仅百炼/DashScope 兼容端点支持该参数；用 OpenAI 等厂商请保持 false。
   */
  AI_DISABLE_THINKING: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  /**
   * 向量召回（embedding）配置。OpenAI 兼容 `/embeddings` 端点；
   * 三项齐全才启用，缺任一项自动回退关键词召回，不报错。
   */
  AI_EMBEDDING_BASE_URL: z.string().optional(),
  AI_EMBEDDING_API_KEY: z.string().optional(),
  AI_EMBEDDING_MODEL: z.string().optional(),
});

export type AppConfig = {
  nodeEnv: z.infer<typeof EnvSchema>['NODE_ENV'];
  isProduction: boolean;
  port: number;
  host: string;
  webOrigin: string;
  sessionCookieName: string;
  sessionTtlDays: number;
  databaseUrl: string | null;
  databasePoolMax: number;
  /** 是否配置了 Redis（连接串或主机任一存在即视为启用；连接失败自动回退内存）。 */
  redisEnabled: boolean;
  redisUrl: string | null;
  redisHost: string | null;
  redisPort: number;
  redisPassword: string | null;
  redisTtlDays: number;
  demoSeed: boolean;
  idempotencyTtlHours: number;
  planWindowDays: number;
  assistantProvider: string;
  assistantModel: string;
  /** 是否启用真 LLM 表达层（已配置 key + base_url + model）。 */
  aiEnabled: boolean;
  aiBaseUrl: string | null;
  aiApiKey: string | null;
  aiModel: string | null;
  aiTimeoutMs: number;
  aiMaxTokens: number;
  aiDisableThinking: boolean;
  /** 是否启用向量 embedding 召回（端点 + key + 模型齐全才为 true）。 */
  embeddingEnabled: boolean;
  embeddingBaseUrl: string | null;
  embeddingApiKey: string | null;
  embeddingModel: string | null;
};

/**
 * 读取并校验环境变量。
 *
 * @param env 环境变量源（默认 `process.env`，测试可注入）
 * @throws Error 校验失败（消息里逐条列出缺失/非法项）
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`[cm/api] invalid environment configuration:\n${issues}`);
  }

  const value = parsed.data;
  // 空白串等价于「未配置」，与 @cm/db 的读取规则保持一致
  const databaseUrl = typeof value.DATABASE_URL === 'string' && value.DATABASE_URL.trim().length > 0
    ? value.DATABASE_URL.trim()
    : null;

  // 非空字符串工具
  const nonEmpty = (raw: string | undefined): string | null => {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  // Redis 配置：连接串优先；缺省回退内存缓存，不阻断主流程。
  const redisUrl = nonEmpty(value.REDIS_URL);
  const redisHost = nonEmpty(value.REDIS_HOST);
  const redisPassword = nonEmpty(value.REDIS_PASSWORD);
  const redisEnabled = redisUrl !== null || redisHost !== null;

  const aiBaseUrl = nonEmpty(value.AI_BASE_URL);
  const aiApiKeyRaw = nonEmpty(value.AI_API_KEY);
  const aiModel = nonEmpty(value.AI_MODEL);
  // 占位符视为"未配置"：否则会拿假 key 去打真实端点，日志刷 401 且难以定位
  const isPlaceholderKey =
    aiApiKeyRaw !== null && /^(sk-)?replace[_-]?me$/i.test(aiApiKeyRaw.replace(/^["']|["']$/g, ''));
  const aiApiKey = isPlaceholderKey ? null : aiApiKeyRaw;
  // 三项齐全且 provider 显式选择 openai-compatible 才算启用；
  // 缺任何一项都回退 stub，避免"以为接了真模型其实没接"。
  const aiEnabled = value.AI_PROVIDER === 'openai-compatible' && aiBaseUrl !== null && aiApiKey !== null && aiModel !== null;

  const embBaseUrl = nonEmpty(value.AI_EMBEDDING_BASE_URL);
  const embApiKeyRaw = nonEmpty(value.AI_EMBEDDING_API_KEY);
  const embModel = nonEmpty(value.AI_EMBEDDING_MODEL);
  const embPlaceholder =
    embApiKeyRaw !== null && /^(sk-)?replace[_-]?me$/i.test(embApiKeyRaw.replace(/^["']|["']$/g, ''));
  const embeddingApiKey = embPlaceholder ? null : embApiKeyRaw;
  const embeddingEnabled = embBaseUrl !== null && embeddingApiKey !== null && embModel !== null;

  return {
    nodeEnv: value.NODE_ENV,
    isProduction: value.NODE_ENV === 'production',
    port: value.PORT,
    host: value.HOST,
    webOrigin: value.WEB_ORIGIN,
    sessionCookieName: value.SESSION_COOKIE_NAME,
    sessionTtlDays: value.SESSION_TTL_DAYS,
    databaseUrl,
    databasePoolMax: value.DATABASE_POOL_MAX,
    redisEnabled,
    redisUrl,
    redisHost,
    redisPort: value.REDIS_PORT,
    redisPassword,
    redisTtlDays: value.REDIS_TTL_DAYS,
    demoSeed: value.DEMO_SEED,
    idempotencyTtlHours: value.IDEMPOTENCY_TTL_HOURS,
    planWindowDays: value.PLAN_WINDOW_DAYS,
    assistantProvider: aiEnabled ? 'openai-compatible' : value.ASSISTANT_PROVIDER,
    assistantModel: aiEnabled ? (aiModel as string) : value.ASSISTANT_MODEL,
    aiEnabled,
    aiBaseUrl,
    aiApiKey,
    aiModel,
    aiTimeoutMs: value.AI_TIMEOUT_MS,
    aiMaxTokens: value.AI_MAX_TOKENS,
    aiDisableThinking: value.AI_DISABLE_THINKING,
    embeddingEnabled,
    embeddingBaseUrl: embBaseUrl,
    embeddingApiKey,
    embeddingModel: embModel,
  };
}

/** 进程级单例配置（`main.ts` 与 `container.ts` 共用）。 */
export const config: AppConfig = loadConfig();

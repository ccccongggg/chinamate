/**
 * 知识库召回：关键词 + 可选向量（embedding）混合排序。
 *
 * 分层策略（见 ict-huawei/knowledge-base-strategy.md）：
 * - L1/L2/L3 可进入候选；**L4（社区聚合）永远不进可下结论的候选集**，
 *   只在 Web 侧作为「社区参考」分组单独展示，由本模块在 API 侧兜第二层。
 *
 * 召回链路（可插拔）：
 * 1. 关键词召回（默认 always-on）：极简分词 + 命中词数，作为离线兜底与向量的并列信号。
 * 2. 向量召回（可选）：配置 `AI_EMBEDDING_BASE_URL/API_KEY/MODEL` 三项后，
 *    走 OpenAI 兼容 `/embeddings` 端点做余弦相似度；缺任一项自动回退纯关键词，
 *    不报错、不打真实端点。
 * 3. DCS（Redis）缓存：后续把「问题 hash → 排序结果」缓存进华为云 DCS，
 *    减少重复 embedding 调用；当前为进程内缓存，不依赖 Redis。
 */
import type { AppConfig } from '../../config';
import type { KnowledgeSourceRecord } from '../../repos/types';

/** 候选条目（带分项分数，便于排查召回质量与参赛材料解读）。 */
export interface RankedSource {
  source: KnowledgeSourceRecord;
  /** 混合排序分（0..1，越大越相关）。 */
  score: number;
  /** 关键词命中词数。 */
  keyword: number;
  /** 向量相似度（未启用向量时为 null）。 */
  vector: number | null;
}

/** 关键词最低命中数（沿用既有保守阈值，避免 how/hello 类词误召回）。 */
const MIN_KEYWORD_HITS = 2;
/** 向量直接入榜阈值（语义很近、关键词弱命中时兜底）。 */
const VECTOR_PASS_THRESHOLD = 0.72;
/** 向量信号权重（其余分给关键词）。 */
const VECTOR_WEIGHT = 0.6;
/** 进程内 embedding 缓存上限，避免长会话无限增长。 */
const EMBED_CACHE_LIMIT = 500;

const STOP_WORDS = new Set([
  'how', 'what', 'when', 'where', 'why', 'the', 'and', 'for', 'are', 'can',
  'does', 'did', 'you', 'your', 'with', 'from', 'this', 'that', 'have',
  'need', 'want', 'about', 'there', 'they', 'will', 'should', 'would',
]);

/** 极简分词（中英混排；不参与答案生成，只用于召回）。 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fa5]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

/** 来源可检索文本（标题 + 摘要 + 发布方）。 */
function haystack(source: KnowledgeSourceRecord): string {
  return `${source.title} ${source.publisher} ${source.summary_en} ${source.summary_zh}`.toLowerCase();
}

/** 关键词命中数。 */
function keywordHits(source: KnowledgeSourceRecord, tokens: string[]): number {
  const text = haystack(source);
  return tokens.filter((token) => text.includes(token)).length;
}

/** L4 社区聚合不进可下结论候选集（纵深防御：登记错层级时在这里拦下）。 */
function isExcludedTier(source: KnowledgeSourceRecord): boolean {
  return source.source_tier === 'L4';
}

/* -------------------------------------------------------------------------- */
/* 向量 embedding（可选，OpenAI 兼容 /embeddings）                             */
/* -------------------------------------------------------------------------- */

const embedCache = new Map<string, number[]>();

/** 取 embedding 缓存；超出上限时清空最早一批（进程内轻量策略）。 */
function cachedEmbed(text: string, embed: () => Promise<number[] | null>): Promise<number[] | null> {
  const hit = embedCache.get(text);
  if (hit !== undefined) {
    return Promise.resolve(hit);
  }
  return embed().then((vector) => {
    if (vector === null) return null;
    if (embedCache.size >= EMBED_CACHE_LIMIT) {
      const oldest = embedCache.keys().next().value;
      if (oldest !== undefined) embedCache.delete(oldest);
    }
    embedCache.set(text, vector);
    return vector;
  });
}

/** 调 OpenAI 兼容 `/embeddings`；未配置 / 占位 key / 出错 → 返回 null（回退关键词）。 */
async function embedText(text: string, cfg: AppConfig): Promise<number[] | null> {
  if (!cfg.embeddingEnabled || cfg.embeddingBaseUrl === null || cfg.embeddingModel === null) {
    return null;
  }
  const endpoint = `${cfg.embeddingBaseUrl.replace(/\/+$/, '')}/embeddings`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cfg.embeddingApiKey !== null ? { authorization: `Bearer ${cfg.embeddingApiKey}` } : {}),
      },
      body: JSON.stringify({ model: cfg.embeddingModel, input: text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
    const vector = payload.data?.[0]?.embedding;
    return Array.isArray(vector) && vector.length > 0 ? vector : null;
  } catch {
    return null;
  }
}

function cosine(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/* -------------------------------------------------------------------------- */
/* 混合排序                                                                   */
/* -------------------------------------------------------------------------- */

/** 层级权重：同分时 L1 优先，其次 L2、L3。 */
const TIER_BOOST: Record<NonNullable<KnowledgeSourceRecord['source_tier']>, number> = {
  L1: 0.03,
  L2: 0.01,
  L3: 0,
  L4: -1,
};

/**
 * 对来源登记簿做混合召回排序。
 *
 * @param question 用户问题
 * @param sources  待排序来源（已按 scope 粗筛；这里只做相关性排序）
 * @param cfg      应用配置（决定向量召回是否启用）
 * @param limit    返回前 N 条
 */
export async function rankSources(
  question: string,
  sources: readonly KnowledgeSourceRecord[],
  cfg: AppConfig,
  limit = 3,
): Promise<RankedSource[]> {
  const eligible = sources.filter((source) => !isExcludedTier(source));
  const tokens = tokenize(question);

  const queryVector = cfg.embeddingEnabled
    ? await cachedEmbed(question, () => embedText(question, cfg))
    : null;

  const scored: RankedSource[] = [];
  for (const source of eligible) {
    const keyword = keywordHits(source, tokens);
    let vector: number | null = null;
    if (queryVector !== null) {
      const sourceVector = await cachedEmbed(haystack(source), () => embedText(haystack(source), cfg));
      vector = sourceVector === null ? null : cosine(queryVector, sourceVector);
    }

    const keywordNorm = Math.min(keyword / Math.max(tokens.length, 1), 1);
    const vectorScore = vector ?? 0;
    const base = queryVector !== null && vector !== null
      ? VECTOR_WEIGHT * vectorScore + (1 - VECTOR_WEIGHT) * keywordNorm
      : keywordNorm;
    const score = Math.min(Math.max(base + (TIER_BOOST[source.source_tier ?? 'L2'] ?? 0), 0), 1);

    const passes = keyword >= MIN_KEYWORD_HITS || (vector !== null && vector >= VECTOR_PASS_THRESHOLD);
    if (passes) scored.push({ source, score, keyword, vector });
  }

  return scored
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.source.source_id.localeCompare(right.source.source_id),
    )
    .slice(0, limit);
}

/**
 * 知识来源与文化内容契约（RAG 的输入侧 + Explore China）。
 *
 * 铁律（PRD 硬约束 #2）：签证/入境/居留类高风险信息必须带 source_url + last_verified_at，
 * 无核验记录一律降级为 requires confirmation。
 */
import { z } from 'zod';
import { HttpUrlSchema, IdSchema, ISODateTimeSchema } from './common.js';
import { RiskLevelSchema } from './plans.js';

/** 核验状态。只有 `verified` 允许作为"确定事实"展示。 */
export const VerificationStatusSchema = z.enum(['unverified', 'pending_review', 'verified', 'stale', 'deprecated']);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

/**
 * 来源层级（知识库分层策略，见 ict-huawei/knowledge-base-strategy.md）：
 * - L1 政府/官方机构（签证、入境、居留、海关、教育主管部门）
 * - L2 官方企业/院校（运营商、支付机构、铁路、网约车、高校国际办、机场）
 * - L3 权威公开资料（法规汇编、公开统计、可核验的指南）
 * - L4 社区聚合（论坛、问答、博客、社群经验）——永远不能直接充当事实依据
 */
export const SourceTierSchema = z.enum(['L1', 'L2', 'L3', 'L4']);
export type SourceTier = z.infer<typeof SourceTierSchema>;

/**
 * 适用范围：任一维度缺省表示不限，数组内 `'*'` 表示任意。
 * 检索时按 `scope_specificity` 降序优先（越具体越优先）。
 */
export const KnowledgeScopeSchema = z.object({
  nationality: z.array(z.string()).optional(),
  current_country: z.array(z.string()).optional(),
  city_id: z.array(z.string()).optional(),
  school_id: z.array(z.string()).optional(),
  visa_type: z.array(z.string()).optional(),
  study_level: z.array(z.string()).optional(),
});
export type KnowledgeScope = z.infer<typeof KnowledgeScopeSchema>;

/** 知识来源。 */
export const KnowledgeSourceSchema = z.object({
  source_id: z.string().min(1),
  title: z.string().min(1),
  publisher: z.string().min(1),
  url: HttpUrlSchema,
  jurisdiction: z.string().nullish(),
  risk_level: RiskLevelSchema,
  applicable_scope: KnowledgeScopeSchema.default({}),
  scope_specificity: z.number().int().min(0).default(0),
  verification_status: VerificationStatusSchema.default('unverified'),
  last_verified_at: ISODateTimeSchema.nullable(),
  verified_by: z.string().nullish(),
  review_due_at: ISODateTimeSchema.nullish(),
  lang: z.string().length(2).default('en'),
  ingest_status: z.enum(['pending', 'chunked', 'failed']).default('pending'),
  /**
   * 来源摘要（EN/ZH）。
   *
   * 说明：seed 与 knowledge_sources 记录里本来就带 summary，但契约原先没有承载字段，
   * 一旦 API 想把它透出（详情页「这个来源讲了什么」/ 引用脚注），只能丢掉或另开字段。
   * 这里补成可选，属向后兼容的加字段，不影响既有调用方。
   */
  summary_en: z.string().optional(),
  summary_zh: z.string().optional(),
  /** 来源层级（L1–L4）；缺省按 L2 处理。 */
  source_tier: SourceTierSchema.optional(),
  /** 来源类型标签，如 `government` / `university` / `operator` / `payment` / `community`。 */
  source_type: z.string().optional(),
  /** 相互印证的独立官方来源数量（0 表示孤证）。 */
  consensus_count: z.number().int().min(0).default(0),
  /** 复核周期（天）；高风险默认 90 天。 */
  review_cycle_days: z.number().int().min(0).optional(),
  /** 许可证 / 引用合规备注（三层许可证核查留痕）。 */
  license_note: z.string().optional(),
  updated_at: ISODateTimeSchema.optional(),
});
export type KnowledgeSource = z.infer<typeof KnowledgeSourceSchema>;

/** 知识切块（仅内部检索使用，不直接对外暴露正文时用摘要）。 */
export const KnowledgeChunkSchema = z.object({
  id: z.number().int().min(0),
  source_id: z.string().min(1),
  ordinal: z.number().int().min(0),
  heading_path: z.array(z.string()).default([]),
  lang: z.string().length(2),
  content: z.string().min(1),
  token_count: z.number().int().min(0).nullish(),
});
export type KnowledgeChunk = z.infer<typeof KnowledgeChunkSchema>;

/** 文化内容分类。 */
export const CultureCategorySchema = z.enum(['food', 'festivals', 'daily_culture', 'city_discovery', 'useful_chinese']);
export type CultureCategory = z.infer<typeof CultureCategorySchema>;

/** 文化文章（Explore China）。每篇必须绑定 related_task_ids，避免做成孤立百科。 */
export const CultureArticleSchema = z.object({
  id: IdSchema,
  category: CultureCategorySchema,
  scope: z.record(z.string(), z.array(z.string())).default({}),
  title_en: z.string().min(1),
  title_zh: z.string().min(1),
  summary_en: z.string().min(1),
  summary_zh: z.string().min(1),
  body_md_en: z.string().default(''),
  body_md_zh: z.string().default(''),
  tags: z.array(z.string()).default([]),
  related_task_ids: z.array(IdSchema).default([]),
  source_url: HttpUrlSchema.nullish(),
  status: z.enum(['draft', 'published']).default('draft'),
  published_at: ISODateTimeSchema.nullish(),
  updated_at: ISODateTimeSchema.optional(),
});
export type CultureArticle = z.infer<typeof CultureArticleSchema>;

/** 列表场景下的轻量文化条目（不返回正文）。 */
export const CultureArticleSummarySchema = CultureArticleSchema.omit({ body_md_en: true, body_md_zh: true });
export type CultureArticleSummary = z.infer<typeof CultureArticleSummarySchema>;

export const CultureListQuerySchema = z.object({
  category: CultureCategorySchema.optional(),
  related_task_id: IdSchema.optional(),
  city_id: IdSchema.optional(),
  limit: z.number().int().min(1).max(50).optional(),
  cursor: z.string().min(1).max(512).nullish(),
});
export type CultureListQuery = z.infer<typeof CultureListQuerySchema>;

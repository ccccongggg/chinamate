/**
 * 知识服务（来源登记簿的读取侧）。
 *
 * 本轮只做「读」：`/knowledge/sources/{id}` 给任务详情与 AI 引用提供权威链接。
 * 写入（录入 / 核验 / ingest）属于管理端 + worker，不在本轮范围。
 *
 * 硬约束（PRD #2）：`verification_status !== 'verified'` 或 `last_verified_at === null`
 * 的来源，前端必须显示「待核验」；高风险内容不得据此给确定结论。
 */
import {
  KnowledgeSourceSchema,
  type KnowledgeScope,
  type KnowledgeSource,
  type RiskLevel,
  type VerificationStatus,
} from '@cm/contracts';
import { notFound } from '../../errors';
import type { KnowledgeSourceRecord, Repository } from '../../repos/types';

/** 知识服务。 */
export class KnowledgeService {
  constructor(private readonly repo: Repository) {}

  async getSource(sourceId: string): Promise<KnowledgeSource> {
    const source = await this.repo.knowledge.getSource(sourceId);
    if (source === null) {
      throw notFound(`Knowledge source ${sourceId} does not exist.`);
    }
    return toContractSource(source);
  }

  async listSources(): Promise<KnowledgeSource[]> {
    const sources = await this.repo.knowledge.listSources();
    return sources.map(toContractSource);
  }

  /** 供规则引擎与呈现层共享的来源索引（避免重复查库）。 */
  async sourceIndex(): Promise<Map<string, KnowledgeSourceRecord>> {
    const sources = await this.repo.knowledge.listSources();
    return new Map(sources.map((source) => [source.source_id, source]));
  }

  /** 已核验来源 id 列表（只认 verified + 有核验时间）。 */
  async verifiedSourceIds(): Promise<string[]> {
    const sources = await this.repo.knowledge.listSources();
    return sources
      .filter((source) => source.verification_status === 'verified' && source.last_verified_at !== null)
      .map((source) => source.source_id);
  }
}

/** DB 记录 → 契约 `KnowledgeSource`。 */
export function toContractSource(source: KnowledgeSourceRecord): KnowledgeSource {
  const scope: KnowledgeScope = { ...source.applicable_scope };
  return KnowledgeSourceSchema.parse({
    source_id: source.source_id,
    title: source.title,
    publisher: source.publisher,
    url: source.url,
    jurisdiction: source.jurisdiction,
    risk_level: source.risk_level as RiskLevel,
    applicable_scope: scope,
    scope_specificity: source.scope_specificity,
    verification_status: source.verification_status as VerificationStatus,
    last_verified_at: source.last_verified_at === null ? null : source.last_verified_at.toISOString(),
    verified_by: source.verified_by,
    review_due_at: source.review_due_at === null ? null : source.review_due_at.toISOString(),
    lang: source.lang.slice(0, 2),
    ingest_status: source.ingest_status,
    summary_en: source.summary_en,
    summary_zh: source.summary_zh,
    source_tier: source.source_tier,
    source_type: source.source_type,
    consensus_count: source.consensus_count ?? 0,
    review_cycle_days: source.review_cycle_days,
    license_note: source.license_note,
    updated_at: source.updated_at.toISOString(),
  });
}

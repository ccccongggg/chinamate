/** 知乎知识层的数据契约（服务端与客户端共用的纯类型）。 */

/** 知识库中的一条知乎内容（回答 / 专栏文章）。 */
export interface ZhihuDoc {
  doc_id: string;
  content_id: string;
  topics: string[];
  task_ids: string[];
  title: string;
  url: string;
  author: string;
  author_headline: string;
  author_badge: string;
  content_type: string;
  voteup: number;
  comments: number;
  created_at: string | null;
  ranking_score: number;
  text: string;
  numeric_claims: string[];
  retrieved_at: string;
  source: string;
  relevance: number;
}

/** 证据库里展示用的轻量条目（无全文）。 */
export interface ZhihuDocIndex {
  doc_id: string;
  topics: string[];
  task_ids: string[];
  title: string;
  url: string;
  author: string;
  author_headline: string;
  content_type: string;
  voteup: number;
  comments: number;
  created_at: string | null;
  relevance: number;
  excerpt: string;
  /** 预生成的英文标题/摘要：英文界面用它替代中文原文，离线随包发布。 */
  title_en?: string;
  summary_en?: string;
}

/** 引用：一条可点开的知乎原文 + 命中片段。 */
export interface ZhihuCitation {
  doc_id: string;
  n: number;
  title: string;
  url: string;
  author: string;
  author_headline: string;
  content_type: string;
  voteup: number;
  snippet: string;
  matched_terms: string[];
}

/** 社区说法不一致提示（例如「30 天」vs「10 个工作日」）。 */
export interface Divergence {
  kind: 'timeline' | 'amount';
  values: string[];
  note: string;
}

/**
 * 回答形态：
 * - `community_grounded`：低/中风险，知乎证据可以支撑「怎么做」的经验性结论；
 * - `community_experience_only`：高风险事项（签证/居留/工作/医疗），只复述社区经验，
 *   不给规范性结论，必须配合官方入口；
 * - `insufficient_source`：知识库没覆盖，明确说不知道，不编。
 */
export type AnswerMode =
  | 'community_grounded'
  | 'community_experience_only'
  | 'insufficient_source';

export interface ZhihuAnswer {
  answer: string;
  answer_mode: AnswerMode;
  risk_level: 'high' | 'medium' | 'low';
  citations: ZhihuCitation[];
  official_entry_points: { label: string; url: string; note: string | null }[];
  divergence: Divergence | null;
  guardrail: { applied: boolean; reason: string | null };
  stats: {
    retrieved: number;
    corpus: number;
    scanned: number;
    latency_ms: number;
    llm: 'off' | 'used' | 'fallback';
    /** 本次回答的语料来源：快照 / 实时（CLI）/ 实时（HTTP）。 */
    transport: 'snapshot' | 'live-cli' | 'live-http';
  };
  suggested_task_ids: string[];
}

/** 任务在知识层里的标签与官方入口（与 apps/web 的 ut_xx 对齐）。 */
export interface TaskKnowledge {
  task_id: string;
  label_zh: string;
  label_en: string;
  doc_ids: string[];
  official: { label: string; url: string; note: string | null }[];
}

/**
 * AI Provider 抽象。
 *
 * **职责边界（本项目的硬约束）**：
 * Provider **只负责把已经确定的事实说自然**，不参与任何判定：
 * - `answer_mode` / `citations` / `guardrail` / `confidence` 全部由 `AssistantService`
 *   的确定性代码产出，Provider 无权修改，也拿不到这些字段。
 * - Provider 拿到的只是「已核验的事实清单 + 已生成的确定性答案」，任务是把句子写顺，
 *   不是补充事实。任何数字、材料、费用都不允许由模型新增。
 *
 * 这样做的好处：换模型不会改变产品的合规行为。模型再强也不会把
 * `insufficient_source` 变成 `grounded`，护栏不依赖模型自觉。
 */

/** 重写输入：只给"可以说"的事实。 */
export type RewriteInput = {
  /** 用户原始问题。 */
  question: string;
  /** 确定性代码已经生成的答案（保底文案，模型改写失败时原样返回）。 */
  draft: string;
  /** 目标语言。 */
  locale: 'en' | 'zh';
  /** 已核验事实：任务标题、步骤、来源摘要（**不含**未核验来源的细节）。 */
  facts: {
    task_title: string | null;
    steps: string[];
    sources: Array<{
      publisher: string;
      title: string;
      /** 已核验来源的摘要；未核验来源这里为空串。 */
      summary: string;
      verified: boolean;
    }>;
    /** 明确告知模型：不得推断政策细节。 */
    unverified_source_count: number;
  };
};

/** Provider 统一接口。 */
export interface AnswerProvider {
  /** 展示用名称（写入 `usage.model` 之外，也用于日志）。 */
  readonly name: string;
  /** 实际模型 id。 */
  readonly model: string;
  /**
   * 改写答案文本。
   *
   * @returns 改写后的文本；**任何失败都必须返回 `null`**，由调用方回退到 `draft`。
   * 绝不抛错——AI 挂了不能让用户看不到任务详情。
   */
  rewrite(input: RewriteInput): Promise<string | null>;
}

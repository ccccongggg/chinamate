/**
 * OpenAI 兼容协议的 Provider 实现。
 *
 * 一份实现覆盖多家（都提供 `/chat/completions`）：
 * - 阿里云百炼 DashScope：`https://dashscope.aliyuncs.com/compatible-mode/v1`
 * - DeepSeek：`https://api.deepseek.com/v1`
 * - Moonshot：`https://api.moonshot.cn/v1`
 * - OpenAI：`https://api.openai.com/v1`
 * 换厂商只改 `AI_BASE_URL` / `AI_MODEL`，不用改代码。
 *
 * 安全设计：
 * 1. **超时 + 失败静默回退**：AI 不可用不能拖垮接口，`rewrite()` 永远返回 `string | null`。
 * 2. **不把 API key 写日志**：只打印 provider/model/baseUrl。
 * 3. **Prompt 里禁止推断**：把"不得新增事实"写成硬约束，并要求模型在信息不足时
 *    直接复述 draft。这是双保险——即使模型不听话，draft 本身就是安全的。
 */
import type { AnswerProvider, RewriteInput } from './types';

export type OpenAICompatibleOptions = {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 单次请求超时（毫秒）。 */
  timeoutMs: number;
  /** 输出 token 上限（省钱项）。 */
  maxTokens?: number;
  /** 关闭思考模式（仅百炼/DashScope 支持）；其它厂商请勿开启。 */
  disableThinking?: boolean;
  /** 日志标签。 */
  label?: string;
};

/** 去掉末尾斜杠，避免拼出 `//chat/completions`。 */
function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

/**
 * 关闭思考模式的参数**各家方言不同**，传错不会报错，只会被静默忽略 ——
 * 结果是"以为关了，其实还在烧思维链 token"，成本悄悄翻几倍。
 *
 * | 厂商 | 参数 |
 * |---|---|
 * | DeepSeek | `{"thinking": {"type": "disabled"}}` |
 * | 百炼 / DashScope | `{"enable_thinking": false}` |
 *
 * 按 baseUrl 主机名自动选择，换厂商不用改代码。
 */
export function thinkingOffPayload(baseUrl: string): Record<string, unknown> {
  let host = '';
  try {
    host = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    host = baseUrl.toLowerCase();
  }
  if (host.includes('deepseek')) {
    return { thinking: { type: 'disabled' } };
  }
  // 百炼以及大多数 Qwen 兼容端点
  return { enable_thinking: false };
}

export class OpenAICompatibleProvider implements AnswerProvider {
  readonly name: string;
  readonly model: string;
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxTokens: number;
  private readonly disableThinking: boolean;
  private readonly thinkingOff: Record<string, unknown>;

  constructor(options: OpenAICompatibleOptions) {
    this.name = options.label ?? 'openai-compatible';
    this.model = options.model;
    this.endpoint = `${normalizeBaseUrl(options.baseUrl)}/chat/completions`;
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
    this.maxTokens = options.maxTokens ?? 220;
    this.disableThinking = options.disableThinking ?? false;
    this.thinkingOff = thinkingOffPayload(options.baseUrl);
  }

  async rewrite(input: RewriteInput): Promise<string | null> {
    const body: Record<string, unknown> = {
      model: this.model,
      temperature: 0.2,
      max_tokens: this.maxTokens,
      messages: [
        { role: 'system', content: systemPrompt(input.locale) },
        { role: 'user', content: userPrompt(input) },
      ],
    };
    // DeepSeek 默认开启思考且 effort=high，思维链计入输出 token；
    // 本产品只做改写，不需要推理，必须显式关掉。
    if (this.disableThinking) {
      Object.assign(body, this.thinkingOff);
    }

    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        // 只记录状态码，绝不把响应体（可能含请求回显）整段打出来
        console.warn(`[cm/ai] ${this.name} HTTP ${response.status}; falling back to deterministic answer`);
        return null;
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.trim().length === 0) {
        console.warn(`[cm/ai] ${this.name} returned empty content; falling back`);
        return null;
      }
      return content.trim();
    } catch (error) {
      // 超时 / 网络失败 / JSON 解析失败都在这里兜住
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      console.warn(`[cm/ai] ${this.name} request failed (${message}); falling back`);
      return null;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Prompt                                                             */
/* ------------------------------------------------------------------ */

function systemPrompt(locale: 'en' | 'zh'): string {
  const language = locale === 'zh' ? '简体中文' : 'English';
  return [
    'You are a writing assistant for ChinaMate, a pre-arrival guide for international students coming to China.',
    `Write ONLY in ${language}.`,
    '',
    'HARD RULES (violating any of them is a critical failure):',
    '1. You may ONLY rephrase the facts given to you. Do NOT add any new fact, number, deadline, fee, document name, or requirement.',
    '1b. Do NOT add any step, instruction, recommendation, or "next you should..." that is not already in the draft. Rephrasing only — not advising.',
    '2. Do NOT give legal, visa, or immigration advice beyond what the sources say.',
    '3. Do NOT claim anything is confirmed/verified unless the source is explicitly marked verified=true.',
    '4. If the given facts are insufficient, keep the draft\'s meaning exactly and do not fill gaps with guesses.',
    '5. Do not output markdown headers, bullet lists longer than 3 items, or any meta commentary.',
    '6. Keep it under 120 words. Return only the final answer text, no preamble, no quotes.',
  ].join('\n');
}

function userPrompt(input: RewriteInput): string {
  const { facts } = input;
  const lines: string[] = [];
  lines.push(`User question: ${input.question}`);
  lines.push('');
  lines.push('Deterministic draft (this is already correct and safe — rewrite it, do not contradict it):');
  lines.push(input.draft);
  lines.push('');
  lines.push('Facts you may use:');
  lines.push(`- task_title: ${facts.task_title ?? '(none)'}`);
  if (facts.steps.length > 0) {
    lines.push(`- steps: ${facts.steps.join(' | ')}`);
  }
  if (facts.sources.length > 0) {
    for (const [index, source] of facts.sources.entries()) {
      lines.push(
        `- source[${index + 1}] publisher=${source.publisher}; title=${source.title}; verified=${source.verified}; summary=${source.summary || '(none)'}`,
      );
    }
  }
  if (facts.unverified_source_count > 0) {
    lines.push(
      `- NOTE: ${facts.unverified_source_count} source(s) are unverified. You must say the details should be confirmed on the official page.`,
    );
  }
  lines.push('');
  lines.push('Rewrite the draft naturally. Do not add facts. Do not change the meaning.');
  return lines.join('\n');
}

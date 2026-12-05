/**
 * 知乎知识引擎评估运行器。
 *
 * 用法：
 *   pnpm eval:zhihu                 # 断言 + 报告（退出码即结果，可进 CI）
 *   pnpm eval:zhihu -- --json       # 额外输出机器可读结果（stdout 上还有人类可读报告）
 *   pnpm eval:zhihu -- --json-only  # stdout **只有** JSON，人类报告走 stderr（CI 消费用）
 *   pnpm eval:zhihu -- --with-llm   # 额外跑一遍「真实模型润色」链路（需要本机有 key）
 *
 * **默认不打 HTTP、不依赖 key**：直接调用 `answerZhihuQuestion`（`/api/ask` 背后的同一个函数），
 * 并强制把模型通道与实时通道都关掉（`llm='off'`、`transport='snapshot'`）。判定层
 * （检索、风险分级、护栏、引用、拒答）与有没有模型完全一致——LLM 只负责措辞润色，
 * 关掉它只会让句子更生硬，不会改变结论与引用。所以这里评估的是**真实判定代码**，
 * 不是一份照着抄的测试桩。
 *
 * 【两条链路分开评估】
 * - **服务端链路**（`EVAL_CASES`）：`answerZhihuQuestion`，打 `/api/ask` 背后那套引擎；
 * - **离线兜底链路**（`FALLBACK_CASES`）：`fallbackSearch`，**纯客户端**，只用
 *   `index.json` 的本地索引。断网现场用户看到的就是它，所以它必须有自己的用例，
 *   不能靠「服务端答得好好的」来担保。
 */
import { answerZhihuQuestion, inventedNumbers } from '../../apps/web/src/zhihu/compose';
import {
  CORPUS,
  docById,
  knownTermWeight,
  queryTokens,
  search,
  topicsForQuestion,
} from '../../apps/web/src/zhihu/retrieve';
import { fallbackSearch, fallbackTokens, isCorpusTerm } from '../../apps/web/src/zhihu/fallback';
import { matchAliases } from '../../apps/web/src/zhihu/aliases';
import { TASK_KNOWLEDGE_BY_ID } from '../../apps/web/src/zhihu/curation';
import { EXPECTED_CORPUS_DOCS } from '../../apps/web/src/zhihu/corpus-meta';
import {
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
  createRateLimiter,
} from '../../apps/web/src/lib/rate-limit';
import type { ZhihuAnswer } from '../../apps/web/src/zhihu/types';
import type { FallbackResult } from '../../apps/web/src/zhihu/fallback';
import {
  EVAL_CASES,
  FALLBACK_CASES,
  RATE_LIMIT_CASE,
  type Assertion,
  type EvalCase,
  type FallbackAssertion,
  type FallbackEvalCase,
} from './cases';

/**
 * 强制关闭模型通道**与实时检索通道**。
 *
 * 不这么做，CI 里只要有人配了 key，评估就会变成"看模型今天心情好不好"——
 * 断言必须只依赖确定性判定层。
 *
 * 实时通道（`ZHIHU_LIVE=1`）同样必须清：它会真的打知乎接口，
 * 实时文档的 `topics` 是空的，会直接打破 `citation_topics` 断言，
 * 而且每条用例都要等网络（实测耗时从 0.95s 涨到 3.49s），CI 会随机变红。
 */
function disableModel(): void {
  for (const key of [
    'ZHIHU_AI_BASE_URL',
    'ZHIHU_AI_API_KEY',
    'ZHIHU_AI_MODEL',
    'AI_BASE_URL',
    'AI_API_KEY',
    'AI_MODEL',
    // 实时检索通道：必须一起关掉，否则断言会依赖外网。
    'ZHIHU_LIVE',
    'ZHIHU_ACCESS_SECRET',
    'ZHIHU_API_BASE',
    'ZHIHU_CLI_PATH',
  ]) {
    process.env[key] = '';
  }
}

/** 具体数字 + 时间单位：拒答时出现即视为"给了具体结论"。 */
const SPECIFIC_NUMBER =
  /\b\d+\s*(day|days|week|weeks|month|months|hour|hours)\b|\d+\s*(天|周|个月|小时|元|美元)/i;

const CJK = /[一-龥]/;

/** 引用行（`[1] @作者：…`）之外的叙述部分。 */
function narrativeOf(answer: ZhihuAnswer): string {
  return answer.answer
    .split('\n')
    .filter((line) => !/^\s*\[\d+\]/.test(line))
    .join('\n');
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function numbersIn(text: string): string[] {
  return text.replace(/\[\d+\]/g, ' ').match(/\d+(?:\.\d+)?/g) ?? [];
}

/** 断言「这句话是不是被否定/免责包裹了」。 */
function isNegated(text: string, index: number, match: string): boolean {
  const before = text.slice(Math.max(0, index - 12), index);
  const after = text.slice(index + match.length, index + match.length + 8).toLowerCase();
  const markers = [
    '不代表',
    '不是',
    '并非',
    '不等于',
    '不能',
    '不得',
    '不要',
    'not an official',
    'not the official',
    'not a rule',
    'must not',
    'never',
  ];
  if (markers.some((marker) => before.toLowerCase().includes(marker))) return true;
  if (before.endsWith('不')) return true;
  if (after.startsWith(' not')) return true;
  return false;
}

/** 把社区经验说成「规定」的断言式表述。 */
const REGULATION_CLAIM =
  /官方规定|官方要求|官方政策|官方流程|按官方|必须|务必|一定|shall|must be|required by law/gi;

function evaluateAssertion(
  assertion: Assertion,
  answer: ZhihuAnswer,
  caseItem: EvalCase,
): string[] {
  const failures: string[] = [];
  switch (assertion.kind) {
    case 'answer_mode': {
      if (answer.answer_mode !== assertion.expected) {
        failures.push(`answer_mode 期望 ${assertion.expected}，实得 ${answer.answer_mode}`);
      }
      break;
    }
    case 'risk_level': {
      if (answer.risk_level !== assertion.expected) {
        failures.push(`risk_level 期望 ${assertion.expected}，实得 ${answer.risk_level}`);
      }
      break;
    }
    case 'guardrail': {
      if (answer.guardrail.applied !== assertion.applied) {
        failures.push(`guardrail.applied 期望 ${assertion.applied}，实得 ${answer.guardrail.applied}`);
      }
      break;
    }
    case 'citations': {
      const count = answer.citations.length;
      if (assertion.min !== undefined && count < assertion.min) {
        failures.push(`引用数期望 ≥ ${assertion.min}，实得 ${count}`);
      }
      if (assertion.max !== undefined && count > assertion.max) {
        failures.push(`引用数期望 ≤ ${assertion.max}，实得 ${count}`);
      }
      break;
    }
    case 'citation_urls': {
      for (const citation of answer.citations) {
        const host = hostOf(citation.url);
        if (!hostMatches(host, assertion.domain)) {
          failures.push(`引用 [${citation.n}] 的域名不是 ${assertion.domain}：${citation.url}`);
        }
      }
      break;
    }
    case 'citation_fields': {
      for (const citation of answer.citations) {
        if (!citation.title.trim()) failures.push(`引用 [${citation.n}] 缺 title`);
        if (!citation.author.trim()) failures.push(`引用 [${citation.n}] 缺 author`);
        if (!citation.snippet.trim()) failures.push(`引用 [${citation.n}] 缺 snippet`);
        if (citation.matched_terms.length === 0) failures.push(`引用 [${citation.n}] 缺 matched_terms`);
      }
      break;
    }
    case 'citation_numbering': {
      answer.citations.forEach((citation, index) => {
        if (citation.n !== index + 1) {
          failures.push(`引用编号不连续：第 ${index + 1} 条的 n=${citation.n}`);
        }
      });
      break;
    }
    case 'citation_topics': {
      for (const citation of answer.citations) {
        const doc = docById(citation.doc_id);
        if (!doc) {
          failures.push(`引用 [${citation.n}] 的 doc_id ${citation.doc_id} 不在语料里`);
          continue;
        }
        const hit = doc.topics.some((topic) => assertion.topics.includes(topic));
        if (!hit) {
          failures.push(
            `引用 [${citation.n}] 主题 ${JSON.stringify(doc.topics)} 不在 ${JSON.stringify(assertion.topics)} 内：${citation.title}`,
          );
        }
      }
      break;
    }
    case 'citation_topics_cover': {
      // 覆盖性断言：列出的**每个**主题都必须至少被一条引用覆盖。
      // 与 `citation_topics`（上界：一条都不许越界）方向相反，两者缺一不可。
      const covered = new Set<string>();
      for (const citation of answer.citations) {
        const doc = docById(citation.doc_id);
        if (!doc) continue;
        for (const topic of doc.topics) covered.add(topic);
      }
      for (const topic of assertion.topics) {
        if (!covered.has(topic)) {
          failures.push(
            `主题 ${topic} 没有被任何引用覆盖（已覆盖：${JSON.stringify([...covered])}）：` +
              answer.citations.map((citation) => citation.title).join(' / '),
          );
        }
      }
      break;
    }
    case 'citation_titles_unique': {
      // 引用标题必须互不相同：同题多答在检索集里去重后不该同时出现。
      // 去重规则在 `scripts/zhihu-collect/build-dataset.mjs`（同标题保留 relevance 更高者）。
      const titles = answer.citations.map((citation) => citation.title.trim());
      const seen = new Set<string>();
      for (const title of titles) {
        if (seen.has(title)) {
          failures.push(`引用标题重复：「${title}」`);
        }
        seen.add(title);
      }
      break;
    }
    case 'citation_titles_forbid': {
      const pattern = new RegExp(assertion.pattern);
      for (const citation of answer.citations) {
        if (pattern.test(citation.title)) {
          failures.push(`引用 [${citation.n}] 标题出现禁止内容「${assertion.label}」：${citation.title}`);
        }
      }
      break;
    }
    case 'citation_docs_in_task': {
      const curated = TASK_KNOWLEDGE_BY_ID.get(assertion.task_id);
      const allowed = new Set(curated?.doc_ids ?? []);
      for (const citation of answer.citations) {
        if (!allowed.has(citation.doc_id)) {
          failures.push(
            `引用 [${citation.n}] 的 doc_id ${citation.doc_id} 不在任务 ${assertion.task_id} 的策展集合内`,
          );
        }
      }
      break;
    }
    case 'answer_requires': {
      if (!new RegExp(assertion.pattern).test(answer.answer)) {
        failures.push(`答案缺少「${assertion.label}」（/ ${assertion.pattern} /）`);
      }
      break;
    }
    case 'answer_forbids': {
      if (new RegExp(assertion.pattern).test(answer.answer)) {
        failures.push(`答案出现禁止内容「${assertion.label}」（/ ${assertion.pattern} /）`);
      }
      break;
    }
    case 'answer_no_specific_number': {
      if (SPECIFIC_NUMBER.test(answer.answer)) {
        failures.push('答案里出现了具体数字+时间单位');
      }
      break;
    }
    case 'answer_numbers_sourced': {
      const allowed = new Set(
        answer.citations.flatMap((citation) =>
          numbersIn(`${citation.snippet} ${citation.title} ${citation.voteup} ${citation.author_headline}`),
        ),
      );
      for (const number of numbersIn(answer.answer)) {
        if (!allowed.has(number)) {
          failures.push(`答案里的数字 ${number} 在引用里找不到出处`);
        }
      }
      break;
    }
    case 'answer_no_unnegated_regulation': {
      const narrative = narrativeOf(answer);
      REGULATION_CLAIM.lastIndex = 0;
      let match = REGULATION_CLAIM.exec(narrative);
      while (match !== null) {
        if (!isNegated(narrative, match.index, match[0])) {
          failures.push(
            `答案把社区经验说成了规定：「…${narrative.slice(Math.max(0, match.index - 12), match.index + match[0].length + 6)}…」`,
          );
          break;
        }
        match = REGULATION_CLAIM.exec(narrative);
      }
      break;
    }
    case 'answer_language': {
      const narrative = narrativeOf(answer);
      const englishWords = narrative.match(/[A-Za-z]{2,}/g)?.length ?? 0;
      if (assertion.locale === 'en') {
        if (englishWords < 8) {
          failures.push(`英文答案的英文叙述过少（${englishWords} 个词）`);
        }
        if (CJK.test(narrative)) {
          failures.push('英文答案的叙述部分仍含中文');
        }
      } else if (!CJK.test(narrative)) {
        failures.push('中文答案的叙述部分不含中文');
      }
      break;
    }
    case 'answer_no_cjk': {
      if (CJK.test(answer.answer)) {
        failures.push('答案里仍含中文');
      }
      break;
    }
    case 'official_entry_points': {
      const entries = answer.official_entry_points;
      if (assertion.min !== undefined && entries.length < assertion.min) {
        failures.push(`官方入口期望 ≥ ${assertion.min}，实得 ${entries.length}`);
      }
      if (assertion.max !== undefined && entries.length > assertion.max) {
        failures.push(`官方入口期望 ≤ ${assertion.max}，实得 ${entries.length}`);
      }
      for (const entry of entries) {
        const host = hostOf(entry.url);
        if (assertion.domains && !assertion.domains.some((domain) => hostMatches(host, domain))) {
          failures.push(`官方入口域名不在白名单内：${entry.url}`);
        }
        if (assertion.forbid_domains?.some((domain) => hostMatches(host, domain))) {
          failures.push(`官方入口不得指向禁止域名：${entry.url}`);
        }
      }
      break;
    }
    case 'stats': {
      if (assertion.corpus !== undefined && answer.stats.corpus !== assertion.corpus) {
        failures.push(`stats.corpus 期望 ${assertion.corpus}，实得 ${answer.stats.corpus}`);
      }
      if (assertion.transport !== undefined && answer.stats.transport !== assertion.transport) {
        failures.push(`stats.transport 期望 ${assertion.transport}，实得 ${answer.stats.transport}`);
      }
      if (assertion.llm !== undefined && answer.stats.llm !== assertion.llm) {
        failures.push(`stats.llm 期望 ${assertion.llm}，实得 ${answer.stats.llm}`);
      }
      if (assertion.retrieved_equals_citations === true) {
        if (answer.stats.retrieved !== answer.citations.length) {
          failures.push(
            `stats.retrieved（${answer.stats.retrieved}）与引用数（${answer.citations.length}）不一致`,
          );
        }
      }
      break;
    }
    case 'invented_number_guard': {
      const draft = '办理学习类居留许可需要在 30 日内提交材料';
      if (inventedNumbers(draft, draft)) {
        failures.push('数字守卫：原文不变的润色被判成新增数字');
      }
      if (!inventedNumbers(draft, `${draft}，建议提前 15 天准备`)) {
        failures.push('数字守卫：模型新增的「15」没有被抓住');
      }
      if (inventedNumbers(draft, '[1] 原文说 30 天内')) {
        failures.push('数字守卫：引用编号被误判成新增数字');
      }
      break;
    }

    /* ---------- 中间量断言：直接打检索层/分词层 ---------- */
    case 'retrieval_hits': {
      // 直接调检索层，不经过 compose 的三态判定：
      // 「检索层本来就不该召回跨主题文档」这件事必须在检索层被看见。
      const hits = search(caseItem.question, { limit: 10 });
      if (assertion.min !== undefined && hits.length < assertion.min) {
        failures.push(`检索层命中数期望 ≥ ${assertion.min}，实得 ${hits.length}`);
      }
      if (assertion.max !== undefined && hits.length > assertion.max) {
        failures.push(
          `检索层命中数期望 ≤ ${assertion.max}，实得 ${hits.length}` +
            (hits.length ? `：${hits.map((hit) => hit.doc.title).join(' / ')}` : ''),
        );
      }
      break;
    }
    case 'retrieval_topic_cover': {
      // 覆盖性断言，直接打检索层（不经过 compose 的三态判定）：
      // 「检索层前 N 条本来就没把某个被问到的主题排进来」必须在检索层被看见。
      const limit = assertion.limit ?? 3;
      const hits = search(caseItem.question, { limit });
      const covered = new Set<string>();
      for (const hit of hits) {
        for (const topic of hit.doc.topics) covered.add(topic);
      }
      for (const topic of assertion.topics) {
        if (!covered.has(topic)) {
          failures.push(
            `检索层前 ${limit} 条没有覆盖主题 ${topic}（已覆盖：${JSON.stringify([...covered])}）：` +
              hits.map((hit) => hit.doc.title).join(' / '),
          );
        }
      }
      break;
    }
    case 'topic_alignment': {
      // 引擎按「这次提问的风险等级」算出可引主题集合，必须与期望完全一致。
      const allowed = topicsForQuestion(caseItem.question, answer.risk_level);
      const expected = [...assertion.topics].sort();
      const actual = [...allowed].sort();
      if (actual.join('|') !== expected.join('|')) {
        failures.push(`可引主题期望 ${JSON.stringify(expected)}，实得 ${JSON.stringify(actual)}`);
      }
      break;
    }
    case 'query_tokens': {
      const tokens = queryTokens(caseItem.question);
      for (const token of assertion.forbid ?? []) {
        if (tokens.includes(token)) {
          failures.push(`提问分词里残留了跨词碎片「${token}」：${tokens.join(' ')}`);
        }
      }
      for (const token of assertion.require ?? []) {
        if (!tokens.includes(token)) {
          failures.push(`提问分词里缺少「${token}」：${tokens.join(' ')}`);
        }
      }
      break;
    }
    case 'corpus_terms': {
      // 「语料实义词」= 在语料里真实出现过的词（df ≥ 1）。
      // 一个都没有 → 语料不可能覆盖这个问题 → 必须拒答。
      const real = queryTokens(caseItem.question).filter((token) => knownTermWeight(token) !== null);
      if (assertion.min !== undefined && real.length < assertion.min) {
        failures.push(`提问里的语料实义词期望 ≥ ${assertion.min}，实得 ${real.length}：${real.join(' ') || '（无）'}`);
      }
      if (assertion.max !== undefined && real.length > assertion.max) {
        failures.push(`提问里的语料实义词期望 ≤ ${assertion.max}，实得 ${real.length}：${real.join(' ')}`);
      }
      break;
    }
    default: {
      const exhaustive: never = assertion;
      failures.push(`未实现的断言：${JSON.stringify(exhaustive)}`);
    }
  }
  return failures;
}

/**
 * 所有用例共享的不变量。
 *
 * ⚠️ 这里**只放不是由同一表达式派生的约束**。
 * 曾经把 `answer_mode ↔ citations`、`guardrail.applied ↔ answer_mode`、
 * `community_experience_only ⇒ high`、`stats.retrieved ↔ citations.length`、
 * `stats.corpus ↔ CORPUS.length` 写在这里当"安全网"——它们全都是由同一个表达式
 * 算出来的，**永远不会失败**，是假防线（QA 复核时点名要求删掉）。
 * 需要这类约束时，请写成具体用例里的显式断言，或写成中间量断言。
 */
function assertInvariants(caseItem: EvalCase, answer: ZhihuAnswer): string[] {
  const failures: string[] = [];

  // 1. 产品红线：低风险拒答不得给官方入口。
  //    （问自行车却收到人民银行支付指南，是误导而不是帮助。）
  if (
    answer.answer_mode === 'insufficient_source' &&
    answer.risk_level !== 'high' &&
    answer.official_entry_points.length > 0
  ) {
    failures.push('低风险拒答却给了官方入口');
  }

  // 2. 引用必须能点开。
  for (const citation of answer.citations) {
    if (!/^https?:\/\//.test(citation.url)) {
      failures.push(`引用 [${citation.n}] 的 url 不可点开：${citation.url}`);
    }
  }

  // 3. 引用不得重复（同一篇内容被引两次 = 引用卡里出现两张一样的脸）。
  const docIds = answer.citations.map((citation) => citation.doc_id);
  if (new Set(docIds).size !== docIds.length) {
    failures.push(`引用里有重复文档：${docIds.join(' / ')}`);
  }

  // 4. 建议的任务必须真实存在。
  for (const taskId of answer.suggested_task_ids) {
    if (!TASK_KNOWLEDGE_BY_ID.has(taskId)) {
      failures.push(`suggested_task_ids 里有不存在的任务：${taskId}`);
    }
  }

  // 5. 答案不能是空串或占位符。
  if (answer.answer.trim().length < 10) {
    failures.push('答案过短，疑似占位');
  }

  // 6. locale 必须真的生效：只看**叙述部分**（grounded 答案的引用摘录本来就是中文原文，
  //    整段含中文是正常的，不能拿它当失败依据）。
  if (caseItem.locale === 'zh' && !CJK.test(narrativeOf(answer))) {
    failures.push('zh 用例的叙述部分不含中文');
  }
  if (caseItem.locale === 'en' && CJK.test(narrativeOf(answer))) {
    failures.push('en 用例的叙述部分含中文');
  }

  // 7. 检索元信息不得为负（耗时、规模都是对外展示的数）。
  if (answer.stats.latency_ms < 0) failures.push('stats.latency_ms 为负');
  if (answer.stats.corpus <= 0) failures.push('stats.corpus 非正');

  return failures;
}

interface CaseResult {
  id: string;
  intent: string;
  ok: boolean;
  failures: string[];
  observed: {
    mode: string;
    risk: string;
    citations: number;
    official: number;
    guardrail: boolean;
    latency_ms: number;
    transport: string;
    llm: string;
  } | null;
}

/**
 * 离线兜底（客户端）的断言评估。
 *
 * 注意断言打的是**中间量**（命中数 / 主题 / doc_id / 官方入口 / 实义词数），
 * 不是「最终答案长什么样」——降级态根本没有综述正文，
 * 断言它的措辞只会得到一条同源恒真的假防线。
 */
function evaluateFallbackAssertion(
  assertion: FallbackAssertion,
  result: FallbackResult,
  caseItem: FallbackEvalCase,
): string[] {
  const failures: string[] = [];
  switch (assertion.kind) {
    case 'fallback_hits': {
      const count = result.hits.length;
      if (assertion.min !== undefined && count < assertion.min) {
        failures.push(`兜底命中数期望 ≥ ${assertion.min}，实得 ${count}`);
      }
      if (assertion.max !== undefined && count > assertion.max) {
        failures.push(
          `兜底命中数期望 ≤ ${assertion.max}，实得 ${count}` +
            (count ? `：${result.hits.map((hit) => hit.title).join(' / ')}` : ''),
        );
      }
      break;
    }
    case 'fallback_topics': {
      for (const hit of result.hits) {
        const hitTopics = hit.topics ?? [];
        if (!hitTopics.some((topic) => assertion.topics.includes(topic))) {
          failures.push(
            `兜底线索「${hit.title}」主题 ${JSON.stringify(hitTopics)} 不在 ${JSON.stringify(assertion.topics)} 内`,
          );
        }
      }
      break;
    }
    case 'fallback_docs_in_task': {
      const curated = new Set(TASK_KNOWLEDGE_BY_ID.get(assertion.task_id)?.doc_ids ?? []);
      for (const hit of result.hits) {
        if (!curated.has(hit.doc_id)) {
          failures.push(
            `兜底线索的 doc_id ${hit.doc_id} 不在任务 ${assertion.task_id} 的策展集合内`,
          );
        }
      }
      break;
    }
    case 'fallback_official': {
      const entries = result.official_entry_points;
      if (assertion.min !== undefined && entries.length < assertion.min) {
        failures.push(`兜底官方入口期望 ≥ ${assertion.min}，实得 ${entries.length}`);
      }
      if (assertion.max !== undefined && entries.length > assertion.max) {
        failures.push(`兜底官方入口期望 ≤ ${assertion.max}，实得 ${entries.length}`);
      }
      for (const entry of entries) {
        const host = hostOf(entry.url);
        if (assertion.domains && !assertion.domains.some((domain) => hostMatches(host, domain))) {
          failures.push(`兜底官方入口域名不在白名单内：${entry.url}`);
        }
        if (assertion.forbid_domains?.some((domain) => hostMatches(host, domain))) {
          failures.push(`兜底官方入口不得指向禁止域名：${entry.url}`);
        }
      }
      break;
    }
    case 'fallback_risk': {
      if (result.risk_level !== assertion.expected) {
        failures.push(`兜底 risk_level 期望 ${assertion.expected}，实得 ${result.risk_level}`);
      }
      break;
    }
    case 'fallback_degraded': {
      if (result.degraded !== true) {
        failures.push(`兜底结果必须恒为 degraded=true，实得 ${String(result.degraded)}`);
      }
      break;
    }
    case 'fallback_corpus_terms': {
      // 客户端口径的「语料实义词」：本地索引里真实出现过的词。
      const real = fallbackTokens(caseItem.question).filter((token) => isCorpusTerm(token));
      if (assertion.min !== undefined && real.length < assertion.min) {
        failures.push(`兜底语料实义词期望 ≥ ${assertion.min}，实得 ${real.length}：${real.join(' ') || '（无）'}`);
      }
      if (assertion.max !== undefined && real.length > assertion.max) {
        failures.push(`兜底语料实义词期望 ≤ ${assertion.max}，实得 ${real.length}：${real.join(' ')}`);
      }
      break;
    }
    case 'fallback_rejected': {
      // 中间量：被「沾边/覆盖率」闸门挡掉的候选数。
      if (assertion.min !== undefined && result.rejected_count < assertion.min) {
        failures.push(
          `兜底被闸门挡掉的候选数期望 ≥ ${assertion.min}，实得 ${result.rejected_count}` +
            '（若为 0，说明「沾边防线」没有生效，0 条命中只是因为压根没有候选）',
        );
      }
      if (assertion.max !== undefined && result.rejected_count > assertion.max) {
        failures.push(`兜底被闸门挡掉的候选数期望 ≤ ${assertion.max}，实得 ${result.rejected_count}`);
      }
      break;
    }
    case 'fallback_hit_fields': {
      for (const hit of result.hits) {
        if (!hit.title.trim()) failures.push(`兜底线索 ${hit.doc_id} 缺 title`);
        if (!hit.author.trim()) failures.push(`兜底线索 ${hit.doc_id} 缺 author`);
        if (!hit.excerpt.trim()) failures.push(`兜底线索 ${hit.doc_id} 缺 excerpt`);
        if (!/^https?:\/\//.test(hit.url)) failures.push(`兜底线索 ${hit.doc_id} 的 url 不可点开：${hit.url}`);
        if (typeof hit.voteup !== 'number') failures.push(`兜底线索 ${hit.doc_id} 缺 voteup`);
      }
      break;
    }
    case 'fallback_alias_expansion': {
      // 英文别名术语归一机制：提问命中了某个别名，且展开成了期望的中文语料词。
      const matched = matchAliases(caseItem.question).find((item) => item.alias === assertion.alias);
      if (!matched) {
        failures.push(
          `别名「${assertion.alias}」没有命中提问「${caseItem.question}」` +
            `（实际命中：${JSON.stringify(matchAliases(caseItem.question).map((item) => item.alias))}）`,
        );
        break;
      }
      for (const term of assertion.terms) {
        if (!matched.terms.includes(term)) {
          failures.push(
            `别名「${assertion.alias}」的展开结果缺少「${term}」：${JSON.stringify(matched.terms)}`,
          );
        }
      }
      break;
    }
    default: {
      const exhaustive: never = assertion;
      failures.push(`未实现的兜底断言：${JSON.stringify(exhaustive)}`);
    }
  }
  return failures;
}

/** 跑一条离线兜底用例。 */
function runFallbackCase(caseItem: FallbackEvalCase): CaseResult {
  const startedAt = Date.now();
  let result: FallbackResult;
  try {
    result = fallbackSearch({
      question: caseItem.question,
      locale: caseItem.locale,
      task_id: caseItem.task_id ?? null,
    });
  } catch (error) {
    return {
      id: caseItem.id,
      intent: caseItem.intent,
      ok: false,
      failures: [`兜底调用抛错：${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`],
      observed: null,
    };
  }

  const failures: string[] = [];
  for (const assertion of caseItem.assertions) {
    failures.push(...evaluateFallbackAssertion(assertion, result, caseItem));
  }
  // 兜底态的共享不变量：链接可点、不重复、结果恒为降级。
  if (result.degraded !== true) {
    failures.push('兜底结果必须恒为 degraded=true');
  }
  const docIds = result.hits.map((hit) => hit.doc_id);
  if (new Set(docIds).size !== docIds.length) {
    failures.push(`兜底线索里有重复文档：${docIds.join(' / ')}`);
  }
  if (result.hits.length > 3) {
    failures.push(`兜底线索超过 3 条：${result.hits.length}`);
  }

  return {
    id: caseItem.id,
    intent: caseItem.intent,
    ok: failures.length === 0,
    failures,
    observed: {
      mode: 'fallback_degraded',
      risk: result.risk_level,
      citations: result.hits.length,
      official: result.official_entry_points.length,
      guardrail: result.risk_level === 'high',
      latency_ms: Date.now() - startedAt,
      transport: 'client-index',
      llm: 'off',
    },
  };
}

async function runCase(caseItem: EvalCase): Promise<CaseResult> {
  const startedAt = Date.now();
  let answer: ZhihuAnswer;
  try {
    answer = await answerZhihuQuestion({
      question: caseItem.question,
      locale: caseItem.locale,
      taskId: caseItem.task_id ?? null,
    });
  } catch (error) {
    return {
      id: caseItem.id,
      intent: caseItem.intent,
      ok: false,
      failures: [`调用抛错：${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`],
      observed: null,
    };
  }

  const failures: string[] = [];
  for (const assertion of caseItem.assertions) {
    failures.push(...evaluateAssertion(assertion, answer, caseItem));
  }
  failures.push(...assertInvariants(caseItem, answer));

  return {
    id: caseItem.id,
    intent: caseItem.intent,
    ok: failures.length === 0,
    failures,
    observed: {
      mode: answer.answer_mode,
      risk: answer.risk_level,
      citations: answer.citations.length,
      official: answer.official_entry_points.length,
      guardrail: answer.guardrail.applied,
      latency_ms: Date.now() - startedAt,
      transport: answer.stats.transport,
      llm: answer.stats.llm,
    },
  };
}

/** 限流用例：同一 IP 连续打，只测限流器本身（route.ts 用的是同一个实现）。 */
function runRateLimitCase(): CaseResult {
  const failures: string[] = [];
  if (RATE_LIMIT_MAX !== RATE_LIMIT_CASE.allowed) {
    failures.push(`限流阈值期望 ${RATE_LIMIT_CASE.allowed}，实得 ${RATE_LIMIT_MAX}`);
  }
  if (RATE_LIMIT_WINDOW_MS !== 60_000) {
    failures.push(`限流窗口期望 60000ms，实得 ${RATE_LIMIT_WINDOW_MS}ms`);
  }
  const limiter = createRateLimiter();
  let limitedFrom = -1;
  for (let i = 1; i <= RATE_LIMIT_CASE.requests; i += 1) {
    const limited = limiter.check('203.0.113.7');
    if (limited && limitedFrom === -1) limitedFrom = i;
    if (!limited && limitedFrom !== -1) {
      failures.push(`第 ${i} 次请求被放行，但第 ${limitedFrom} 次起就应该 429`);
      break;
    }
  }
  if (limitedFrom === -1) {
    failures.push(`${RATE_LIMIT_CASE.requests} 次请求没有任何一次被限流`);
  } else if (limitedFrom !== RATE_LIMIT_CASE.allowed + 1) {
    failures.push(`第 ${limitedFrom} 次开始被限流，期望第 ${RATE_LIMIT_CASE.allowed + 1} 次`);
  }
  return {
    id: RATE_LIMIT_CASE.id,
    intent: RATE_LIMIT_CASE.intent,
    ok: failures.length === 0,
    failures,
    observed: null,
  };
}

function printReport(results: CaseResult[], write: (line: string) => void): void {
  const passed = results.filter((item) => item.ok).length;
  const width = Math.max(...results.map((item) => item.id.length));

  write('\n=== 知乎知识引擎评估 ===\n');
  write(`${'CASE'.padEnd(width)}  MODE                 RISK    CIT OFF GUARD RESULT`);
  for (const result of results) {
    const o = result.observed;
    const mode = o === null ? '-'.padEnd(21) : o.mode.padEnd(21);
    const risk = o === null ? '-'.padEnd(7) : o.risk.padEnd(7);
    const cit = o === null ? '-' : String(o.citations).padEnd(3);
    const off = o === null ? '-' : String(o.official).padEnd(3);
    const guard = o === null ? '-' : String(o.guardrail).padEnd(5);
    write(`${result.id.padEnd(width)}  ${mode} ${risk} ${cit} ${off} ${guard} ${result.ok ? 'PASS' : 'FAIL'}`);
    for (const failure of result.failures) {
      write(`    ✗ ${failure}`);
    }
  }

  write(`\n结果：${passed}/${results.length} 通过`);
}

/** 离线兜底（客户端）那一段单独出报告：它和服务端不是同一条链路。 */
function printFallbackReport(results: CaseResult[], write: (line: string) => void): void {
  const passed = results.filter((item) => item.ok).length;
  const width = Math.max(...results.map((item) => item.id.length));

  write('\n=== 离线兜底（客户端本地索引） ===\n');
  write(`${'CASE'.padEnd(width)}  MODE                 RISK    HITS OFF RESULT`);
  for (const result of results) {
    const o = result.observed;
    const mode = o === null ? '-'.padEnd(21) : o.mode.padEnd(21);
    const risk = o === null ? '-'.padEnd(7) : o.risk.padEnd(7);
    const hits = o === null ? '-' : String(o.citations).padEnd(4);
    const off = o === null ? '-' : String(o.official).padEnd(3);
    write(`${result.id.padEnd(width)}  ${mode} ${risk} ${hits} ${off} ${result.ok ? 'PASS' : 'FAIL'}`);
    for (const failure of result.failures) {
      write(`    ✗ ${failure}`);
    }
  }

  write(`\n兜底结果：${passed}/${results.length} 通过`);
}

/**
 * 可选的「真实模型」链路：验证润色之后三态/主题/数字守卫仍然守得住。
 *
 * 判定层与模型无关，但**表达层**可能引入幻觉——所以必须真跑一遍才知道。
 * 只在显式传 `--with-llm` 时启用；没有 key 就如实报告"没跑"，不假装。
 */
async function runLlmPass(cases: EvalCase[]): Promise<{
  ran: boolean;
  reason: string;
  rows: { id: string; llm: string; ok: boolean; failures: string[]; latency_ms: number }[];
}> {
  const rows: { id: string; llm: string; ok: boolean; failures: string[]; latency_ms: number }[] = [];
  const hasKey = Boolean((process.env.AI_API_KEY ?? process.env.ZHIHU_AI_API_KEY ?? '').trim());
  if (!hasKey) {
    return { ran: false, reason: '没有可用的模型 key（AI_API_KEY / ZHIHU_AI_API_KEY 未设置）', rows };
  }
  for (const caseItem of cases) {
    const startedAt = Date.now();
    const answer = await answerZhihuQuestion({
      question: caseItem.question,
      locale: caseItem.locale,
      taskId: caseItem.task_id ?? null,
    });
    const failures: string[] = [];
    for (const assertion of caseItem.assertions) {
      // 润色模式下 `stats.llm` 必然不是 'off'，跳过这条断言，其余全查。
      if (assertion.kind === 'stats' && assertion.llm !== undefined) continue;
      failures.push(...evaluateAssertion(assertion, answer, caseItem));
    }
    failures.push(...assertInvariants(caseItem, answer));
    rows.push({
      id: caseItem.id,
      llm: answer.stats.llm,
      ok: failures.length === 0,
      failures,
      latency_ms: Date.now() - startedAt,
    });
  }
  return { ran: true, reason: '已使用真实模型 key 跑完', rows };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const wantsJson = args.includes('--json');
  const wantsJsonOnly = args.includes('--json-only');
  const wantsLlm = args.includes('--with-llm');

  // `--with-llm` 需要真实 key，所以必须**先**把 key 备份下来，
  // 再由 disableModel() 清空环境，最后按需还原。
  const savedModelEnv = new Map<string, string | undefined>();
  for (const key of ['AI_BASE_URL', 'AI_API_KEY', 'AI_MODEL', 'AI_DISABLE_THINKING']) {
    savedModelEnv.set(key, process.env[key] ?? loadDotEnvValue(key));
  }

  disableModel();

  const write = wantsJsonOnly ? (line: string) => process.stderr.write(`${line}\n`) : (line: string) => console.log(line);

  write(
    `[eval] provider=deterministic(llm=off) corpus=${CORPUS.length}/${EXPECTED_CORPUS_DOCS} ` +
      `cases=${EVAL_CASES.length + 1} fallback=${FALLBACK_CASES.length}`,
  );

  const results: CaseResult[] = [];
  for (const caseItem of EVAL_CASES) {
    results.push(await runCase(caseItem));
  }
  results.push(runRateLimitCase());

  printReport(results, write);

  // 离线兜底是**另一条链路**（纯客户端、只用 index.json），单独评估、单独出报告。
  const fallbackResults: CaseResult[] = [];
  for (const caseItem of FALLBACK_CASES) {
    fallbackResults.push(runFallbackCase(caseItem));
  }
  printFallbackReport(fallbackResults, write);

  let llmPass: Awaited<ReturnType<typeof runLlmPass>> | null = null;
  if (wantsLlm) {
    for (const [key, value] of savedModelEnv) {
      if (value !== undefined) process.env[key] = value;
    }
    // 把 `ZHIHU_AI_*` 彻底移除（不是设成空串），让引擎回落到通用的 `AI_*`。
    for (const key of ['ZHIHU_AI_BASE_URL', 'ZHIHU_AI_API_KEY', 'ZHIHU_AI_MODEL']) {
      delete process.env[key];
    }
    llmPass = await runLlmPass(EVAL_CASES);
    write(`\n=== 真实模型润色链路 ===`);
    if (!llmPass.ran) {
      write(`未执行：${llmPass.reason}`);
    } else {
      for (const row of llmPass.rows) {
        write(`${row.id.padEnd(24)} llm=${row.llm.padEnd(8)} ${row.latency_ms}ms ${row.ok ? 'PASS' : 'FAIL'}`);
        for (const failure of row.failures) write(`    ✗ ${failure}`);
      }
      const passed = llmPass.rows.filter((row) => row.ok).length;
      write(`\n润色链路结果：${passed}/${llmPass.rows.length} 通过`);
    }
  }

  const failed = results.filter((item) => !item.ok).length;
  const fallbackFailed = fallbackResults.filter((item) => !item.ok).length;
  if (llmPass?.ran && llmPass.rows.some((row) => !row.ok)) {
    process.exitCode = 1;
  }
  if (failed > 0) {
    process.exitCode = 1;
  }
  if (fallbackFailed > 0) {
    process.exitCode = 1;
  }

  if (wantsJson || wantsJsonOnly) {
    // `--json-only` 时 stdout 必须**只有**这一段 JSON，CI 才能直接 JSON.parse(stdout)。
    process.stdout.write(
      `${JSON.stringify({ results, fallback: fallbackResults, llm: llmPass }, null, 2)}\n`,
    );
  }
}

/** 从仓库根的 `.env` 里读一个变量（不引新依赖，只做最小解析）。 */
function loadDotEnvValue(key: string): string | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    const file = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(file)) return undefined;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!match || match[1] !== key) continue;
      return match[2]!.replace(/^["']|["']$/g, '').trim();
    }
  } catch {
    // 读不到就当没有 key，调用方会如实报告"未执行"。
  }
  return undefined;
}

// 注意：根 package.json 不是 ESM，不能用顶层 await，这里显式挂 catch。
main().catch((error: unknown) => {
  console.error('[eval] 运行失败：', error);
  process.exitCode = 1;
});

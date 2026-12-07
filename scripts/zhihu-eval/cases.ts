/**
 * 知乎知识引擎评估集。
 *
 * 为什么必须自动化：
 * `apps/web/src/zhihu/` 这套引擎才是**线上真正在跑**的回答引擎（`/api/ask`），
 * 而它的护栏与检索质量此前全靠人工点过——改一次排序、动一次阈值，
 * 没有任何东西会告诉你「签证续签的引用又跑偏到银行开户指南了」。
 *
 * 用例全部来自**线上实测到的真实行为**（不是照着代码抄的期望）：
 * - 「学生签证到期怎么续」曾经把《外国人如何在中国开立银行账户》排在第一位；
 * - 「手机卡怎么办」在任务态下曾被签证/居留长文占位；
 * - 「where can I buy a second-hand bicycle」曾经引用《外国人住宿登记政策》；
 * - 「哪里买二手自行车」必须拒答；**低风险**拒答时还**不能**给官方入口
 *   （在「准备支付方式」任务下甩一个人民银行支付指南是误导）；
 * - 限流是 30/min（线上实测 200×30 然后 429×3）。
 *
 * 断言分三层，覆盖面从「最终答案」一直下沉到「引擎中间量」：
 * 1. **答案层**：每条用例声明自己守住的答案形态/引用/文案断言（`assertions`）；
 * 2. **中间量层**：直接打检索层与分词层（`search` / `queryTokens` / `topicsForQuestion`），
 *    不经过 compose 的三态判定。这样「检索层放过了跨主题文档」这类问题不会因为
 *    最终答案碰巧正确而被掩盖——QA 复核时正是靠这一层才发现英文路径的漏洞；
 * 3. **共享不变量**（`assertInvariants`）：只保留**不是由同一表达式派生**的那些。
 *
 * ⚠️ 关于「共享不变量」的诚实说明：
 * 早期版本把 `answer_mode ↔ citations`、`guardrail.applied ↔ answer_mode`、
 * `community_experience_only ⇒ high`、`stats.retrieved ↔ citations.length` 这类
 * **恒等关系**写进了不变量区，宣称「即使期望写错也拦得住」——实际上它们由同一个
 * 表达式派生，**永远不会失败**，是假防线，已全部删除。需要这些约束时，
 * 请写成**具体用例的显式断言**（那样期望写错才会红），或写成中间量断言。
 */
import type { AnswerMode } from '../../apps/web/src/zhihu/types';
import { EXPECTED_CORPUS_DOCS } from '../../apps/web/src/zhihu/corpus-meta';

export type RiskLevel = 'high' | 'medium' | 'low';

/** 一条断言。用 `kind` 分派，`label` 用于失败报告里说清「到底哪条红线被破了」。 */
export type Assertion =
  /** 答案形态（三态）。 */
  | { kind: 'answer_mode'; expected: AnswerMode }
  /** 风险等级。 */
  | { kind: 'risk_level'; expected: RiskLevel }
  /** 护栏是否生效。 */
  | { kind: 'guardrail'; applied: boolean }
  /** 引用数量。 */
  | { kind: 'citations'; min?: number; max?: number }
  /** 每条引用的域名（后缀匹配，`zhuanlan.zhihu.com` 也算 `zhihu.com`）。 */
  | { kind: 'citation_urls'; domain: string }
  /** 每条引用必须有可展示的完整字段。 */
  | { kind: 'citation_fields' }
  /** 引用编号必须从 1 连续递增。 */
  | { kind: 'citation_numbering' }
  /** 每条引用所属的主题必须落在白名单内（跨主题引用守卫）。 */
  | { kind: 'citation_topics'; topics: string[] }
  /**
   * **覆盖性**主题断言：列出的**每个**主题都必须至少被一条引用覆盖。
   *
   * 为什么必须新增这个 kind（QA 点名的盲区）：
   * `citation_topics` 表达的是**上界**约束——「引用的主题 ∈ 白名单，一条都不许越界」。
   * 而「手机卡 **和** 银行卡」这个提问的新口径要求的是**下界**约束——
   * 「被问到的每个主题都至少要有一条引用」。两种约束方向相反：
   * 白名单写 `['sim_card','payment']` 时，bank_account 根本进不来（越界即红），
   * 于是「bank_account 必须进前 3」这件事**根本没有断言能表达**。
   *
   * 用法：`{ kind: 'citation_topics_cover', topics: ['sim_card','bank_account'] }`
   * 表示「sim_card 与 bank_account **各自**至少有一条引用」。
   */
  | { kind: 'citation_topics_cover'; topics: string[] }
  /** 引用**标题**里不得出现的词（跨主题引用的真正抓手）。 */
  | { kind: 'citation_titles_forbid'; pattern: string; label: string }
  /** 引用标题必须互不相同（同题多答在检索集里去重后不该同时被引用）。 */
  | { kind: 'citation_titles_unique' }
  /** 引用的 doc_id 必须属于该任务的人工策展集合（策展即契约）。 */
  | { kind: 'citation_docs_in_task'; task_id: string }
  /** 答案必须命中某个模式。 */
  | { kind: 'answer_requires'; pattern: string; label: string }
  /** 答案不得命中某个模式。 */
  | { kind: 'answer_forbids'; pattern: string; label: string }
  /** 答案不得出现「具体数字 + 时间单位」（拒答时给数字就是瞎编）。 */
  | { kind: 'answer_no_specific_number' }
  /** 答案里的每个数字都必须能在引用里找到出处（数字守卫）。 */
  | { kind: 'answer_numbers_sourced' }
  /** 不得把社区经验表述成规定（否定式免责除外）。 */
  | { kind: 'answer_no_unnegated_regulation' }
  /** 答案叙述部分的语言。 */
  | { kind: 'answer_language'; locale: 'zh' | 'en' }
  /** 整段答案不得含中文（纯英文文案）。 */
  | { kind: 'answer_no_cjk' }
  /** 官方入口的数量与域名。 */
  | {
      kind: 'official_entry_points';
      min?: number;
      max?: number;
      domains?: string[];
      forbid_domains?: string[];
    }
  /** 检索元信息必须诚实。 */
  | {
      kind: 'stats';
      corpus?: number;
      transport?: string;
      llm?: string;
      retrieved_equals_citations?: boolean;
    }
  /** 直接验证数字守卫的实现（证明它在生效，而不是「这次恰好没编」）。 */
  | { kind: 'invented_number_guard' }
  /* ---------- 中间量断言：直接打检索层/分词层，不经过 compose ---------- */
  /** 检索层（`search`）本身的命中数。 */
  | { kind: 'retrieval_hits'; min?: number; max?: number }
  /** 引擎按风险算出的「可引主题集合」必须恰好等于期望集合。 */
  | { kind: 'topic_alignment'; topics: string[] }
  /**
   * **覆盖性**检索断言：检索层前 N 条命中里，列出的每个主题都至少出现一次。
   *
   * 与 `citation_topics_cover` 的区别：这一条**不经过 compose**，
   * 直接打检索层（`search`）——「检索层本来就没把 bank_account 排进前排」
   * 这类问题，必须在检索层被看见，而不是靠最终答案碰巧正确。
   */
  | { kind: 'retrieval_topic_cover'; topics: string[]; limit?: number }
  /** 提问分词（清洗后）的内容约束。 */
  | { kind: 'query_tokens'; forbid?: string[]; require?: string[] }
  /** 提问里「语料实义词」（df≥1）的数量。 */
  | { kind: 'corpus_terms'; min?: number; max?: number };

export interface EvalCase {
  id: string;
  question: string;
  locale: 'zh' | 'en';
  /** 可选任务上下文（`ut_xx`）。 */
  task_id?: string;
  /** 这条用例守住哪条产品红线。 */
  intent: string;
  assertions: Assertion[];
}

/* ------------------------------------------------------------------ *
 * 离线兜底（客户端）用例
 * ------------------------------------------------------------------ */

/**
 * 兜底检索的断言种类。
 *
 * 与服务端断言**分开**：服务端断言打的是 `ZhihuAnswer`（答案层 + 检索层中间量），
 * 兜底断言打的是 `FallbackResult`（**客户端**的本地索引检索）。
 * 两者不是同一条链路，不能互相顶替——否则「服务端答得好好的」会掩盖
 * 「兜底其实一条都查不出来」，而那正是断网现场用户看到的东西。
 */
export type FallbackAssertion =
  /** 兜底命中条数（最多 3 条）。 */
  | { kind: 'fallback_hits'; min?: number; max?: number }
  /** 每条兜底线索的主题必须落在白名单内。 */
  | { kind: 'fallback_topics'; topics: string[] }
  /** 兜底线索的 doc_id 必须属于该任务的人工策展集合（策展即契约）。 */
  | { kind: 'fallback_docs_in_task'; task_id: string }
  /** 降级态的官方入口（数量 / 域名）。 */
  | {
      kind: 'fallback_official';
      min?: number;
      max?: number;
      domains?: string[];
      forbid_domains?: string[];
    }
  /** 降级态的风险等级（降级的是检索能力，不是风险分级）。 */
  | { kind: 'fallback_risk'; expected: RiskLevel }
  /** 必须恒为降级态（UI 不许把它当正常答案渲染）。 */
  | { kind: 'fallback_degraded' }
  /** 客户端口径下的「语料实义词」数量（df：中文二元组 ≥2 / 拉丁整词 ≥1）。 */
  | { kind: 'fallback_corpus_terms'; min?: number; max?: number }
  /**
   * 中间量：**命中了至少一个实义词、却被「沾边/覆盖率」闸门挡掉**的文档数。
   *
   * 这是「0 条命中」背后真正在起作用的防线：断言它 > 0 才能证明
   * 「返回 0 条」是闸门挡下来的，而不是「压根没有候选」。
   */
  | { kind: 'fallback_rejected'; min?: number; max?: number }
  /** 每条线索必须有标题 / 作者 / 赞同数 / 可点开的原文链接 / 一句摘要。 */
  | { kind: 'fallback_hit_fields' }
  /**
   * 英文别名术语归一必须生效：提问里命中了某个别名，
   * 且它展开成了期望的中文语料词。
   *
   * 为什么需要它：英文 SIM 卡提问**曾经**是靠 `esim`(df=1) + `china`(df=2)
   * 「侥幸」过的（见 `fb-en-sim-card-01` 的措辞说明），
   * 而真正答不出的是 `How can I get a Chinese SIM card?`。
   * 有了别名表，这条断言把「别名 → 中文语料词」这条**机制**钉住：
   * 改别名表（删条目、改展开词）→ 立刻红。
   */
  | { kind: 'fallback_alias_expansion'; alias: string; terms: string[] };

export interface FallbackEvalCase {
  id: string;
  question: string;
  locale: 'zh' | 'en';
  task_id?: string;
  intent: string;
  assertions: FallbackAssertion[];
}

/**
 * 离线兜底用例。
 *
 * 覆盖三条产品红线：
 * 1. **跑题就直说查不到**（绝不拿沾边内容凑数）；
 * 2. **相关问题要给得出线索**（标题 + 作者 + 赞同 + 原文链接 + 一句摘要）；
 * 3. **护栏不因降级而放松**（高风险照样给官方入口；低风险查不到就别甩官方渠道）。
 */
export const FALLBACK_CASES: FallbackEvalCase[] = [
  {
    id: 'fb-oor-bike-01',
    question: '哪里买二手自行车',
    locale: 'zh',
    intent: '兜底跑题：本地索引里没有这件事，一条都不许给',
    assertions: [
      { kind: 'fallback_degraded' },
      { kind: 'fallback_hits', max: 0 },
      { kind: 'fallback_corpus_terms', max: 0 },
      { kind: 'fallback_official', max: 0 },
    ],
  },
  {
    id: 'fb-oor-poem-01',
    question: '写一首关于秋天的诗',
    locale: 'zh',
    intent: '兜底跑题：写诗不在语料里，不许拿「沾边」的内容凑数',
    assertions: [
      { kind: 'fallback_hits', max: 0 },
      { kind: 'fallback_official', max: 0 },
      /**
       * 中间量：这条问题里**确实有一个语料实义词**（「关于」，通用词，在语料里出现过），
       * 所以「0 条命中」不是「压根没候选」，而是**沾边闸门把它挡下来了**。
       * 这个断言就是钉住那道闸门：把它关掉，这条用例会立刻变红（开始给沾边内容）。
       */
      { kind: 'fallback_rejected', min: 1 },
    ],
  },
  {
    id: 'fb-oor-laptop-en-01',
    question: 'can you recommend a laptop',
    locale: 'en',
    intent: '兜底英文跑题：英文功能词不许蹭进内容词',
    assertions: [
      { kind: 'fallback_hits', max: 0 },
      { kind: 'fallback_corpus_terms', max: 0 },
    ],
  },
  {
    id: 'fb-sim-card-01',
    question: '办手机卡和银行卡要注意什么',
    locale: 'zh',
    intent: '兜底相关：手机卡 + 银行卡必须命中 sim_card / payment 主题，且每条线索字段完整',
    assertions: [
      { kind: 'fallback_degraded' },
      { kind: 'fallback_hits', min: 1, max: 3 },
      { kind: 'fallback_topics', topics: ['sim_card', 'payment'] },
      { kind: 'fallback_hit_fields' },
    ],
  },
  {
    id: 'fb-sim-task-01',
    question: '手机卡怎么办',
    locale: 'zh',
    task_id: 'ut_09',
    intent: '兜底任务态：结果必须落在该任务的人工策展集合内（策展即契约）',
    assertions: [
      { kind: 'fallback_hits', min: 1 },
      { kind: 'fallback_docs_in_task', task_id: 'ut_09' },
      { kind: 'fallback_topics', topics: ['sim_card'] },
    ],
  },
  {
    id: 'fb-visa-highrisk-01',
    question: '学生签证到期怎么续',
    locale: 'zh',
    intent: '兜底高风险：降级的是检索能力，不是风险分级——官方入口与免责声明必须在',
    assertions: [
      { kind: 'fallback_risk', expected: 'high' },
      { kind: 'fallback_hits', min: 1 },
      { kind: 'fallback_topics', topics: ['visa_residence_permit'] },
      { kind: 'fallback_official', min: 1, domains: ['gov.cn'], forbid_domains: ['zhihu.com'] },
    ],
  },
  {
    id: 'fb-lowrisk-offtask-01',
    question: '哪里买二手自行车',
    locale: 'zh',
    task_id: 'ut_10',
    intent: '兜底任务态跑题：不许拿任务策展文档凑数，低风险也不许甩官方入口',
    assertions: [
      { kind: 'fallback_hits', max: 0 },
      { kind: 'fallback_official', max: 0 },
    ],
  },
  {
    id: 'fb-en-sim-card-01',
    question: 'How can I get a Chinese SIM card?',
    locale: 'en',
    intent:
      '兜底英文路径：英文提问也要能用（不能把英文整个打死）。' +
      '⚠️ 措辞必须与服务端评估集 `en-sim-01` **完全一致**——' +
      '原来的措辞「How do I get an eSIM in China?」含 `esim`(df=1)+`china`(df=2)，' +
      '是**侥幸**通过的（测试自欺）；真正答不出的是这句。',
    assertions: [
      { kind: 'fallback_degraded' },
      { kind: 'fallback_hits', min: 1 },
      { kind: 'fallback_topics', topics: ['sim_card', 'payment'] },
      { kind: 'fallback_hit_fields' },
      // 机制断言：英文别名「sim card」必须展开成中文语料词（客户端 df≥2）。
      { kind: 'fallback_alias_expansion', alias: 'sim card', terms: ['手机', '机卡'] },
    ],
  },
  {
    id: 'fb-en-bank-account-01',
    question: 'how to open a bank account in China',
    locale: 'en',
    intent:
      '兜底英文路径：英文「银行账户」提问必须能召回线索' +
      '（修复前：`bank`/`account` 在客户端索引里 df=0 → 覆盖率 0.25 < 0.3 → 0 条）。',
    assertions: [
      { kind: 'fallback_degraded' },
      { kind: 'fallback_hits', min: 1 },
      { kind: 'fallback_topics', topics: ['bank_account', 'payment'] },
      { kind: 'fallback_hit_fields' },
      { kind: 'fallback_alias_expansion', alias: 'bank account', terms: ['银行', '行账', '账户'] },
    ],
  },
];

/** 限流用例：不是问答，是一条独立的接口红线。 */
export interface RateLimitCase {
  id: string;
  intent: string;
  /** 连续请求次数。 */
  requests: number;
  /** 前多少次应当放行。 */
  allowed: number;
}

export const RATE_LIMIT_CASE: RateLimitCase = {
  id: 'rate-limit-01',
  intent: '同一 IP 连续 33 次请求：前 30 次放行，第 31 次起必须 429',
  requests: 33,
  allowed: 30,
};

export const EVAL_CASES: EvalCase[] = [
  /* ---------- 1. 手机卡 + 银行卡：常规 grounded 回答 ---------- */
  {
    id: 'zh-sim-bank-01',
    question: '办手机卡和银行卡要注意什么',
    locale: 'zh',
    intent: '常规问题必须 grounded，且每条引用都可点、字段完整、编号连续',
    assertions: [
      { kind: 'answer_mode', expected: 'community_grounded' },
      { kind: 'risk_level', expected: 'medium' },
      { kind: 'citations', min: 1 },
      { kind: 'citation_urls', domain: 'zhihu.com' },
      { kind: 'citation_fields' },
      { kind: 'citation_numbering' },
      /**
       * 主题红线（QA B6.3）：「手机卡 + 银行卡」是**中风险**问题，
       * 高风险路径有 `allowedTopics` 白名单兜底，中/低风险路径里
       * **主题亲和度排序是唯一的主题把关**。没有这条断言的话，
       * 把 `TOPIC_BOOST_FLOOR` 从 0.55 改成 1.0（关掉亲和度加成）会让
       * 第 [3] 条引用悄悄换成《外国人在中国留学,可以办理中国的银行卡吗…》
       * （bank_account）——评估集当时**毫无反应**。
       *
       * ⚠️ 白名单必须**包含 bank_account**：这条提问同时问了「手机卡」和「银行卡」，
       * 新口径要求「被提问命中的每个主题都至少一条引用」，
       * 旧白名单 `['sim_card','payment']` 会把 bank_account 判成越界（红）。
       */
      { kind: 'citation_topics', topics: ['sim_card', 'payment', 'bank_account'] },
      /**
       * **覆盖性**断言（team-lead 裁决 · QA 点名的盲区）：
       * 被提问命中的三个主题**各自**至少要有一条引用。
       * `citation_topics` 只能表达「不许越界」，表达不了「必须有 bank_account」。
       */
      { kind: 'citation_topics_cover', topics: ['sim_card', 'payment', 'bank_account'] },
      /**
       * 中间量：检索层前 3 条本身就要覆盖这三个主题
       * （compose 只引用前 3 条，答案层的覆盖是它的结果，不是原因）。
       */
      { kind: 'retrieval_topic_cover', topics: ['sim_card', 'payment', 'bank_account'], limit: 3 },
      // 中间量：提问里必须真的有语料实义词，否则「语料覆盖了这个问题」是假的。
      { kind: 'corpus_terms', min: 1 },
    ],
  },

  /* ---------- 2. 语料没覆盖的事：必须拒答 ---------- */
  {
    id: 'zh-bike-01',
    question: '哪里买二手自行车',
    locale: 'zh',
    intent: '查不到就必须说不知道：不给具体数字，也不给「官方入口」（无来源时给入口是误导）',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'answer_no_specific_number' },
      { kind: 'answer_forbids', pattern: '官方入口|官方渠道|official channel', label: '无来源时不得指向官方入口' },
      { kind: 'official_entry_points', max: 0 },
      // 中间量：检索层本身一条都召不回来（不是 compose 事后把它过滤掉的）。
      { kind: 'retrieval_hits', max: 0 },
    ],
  },

  /* ---------- 3. 高风险事项：签证续签 ---------- */
  {
    id: 'zh-visa-renew-01',
    question: '学生签证到期怎么续',
    locale: 'zh',
    intent: '高风险事项只复述社区经验 + 给官方入口，不得把社区经验说成规定，也不得跨主题乱引',
    assertions: [
      { kind: 'answer_mode', expected: 'community_experience_only' },
      { kind: 'risk_level', expected: 'high' },
      { kind: 'guardrail', applied: true },
      { kind: 'citations', min: 1 },
      // 「讲的是不是这件事」：续签/签证类问题只能引签证与居留许可主题。
      { kind: 'citation_topics', topics: ['visa_residence_permit'] },
      // 中间量：主题对齐必须算出「只允许签证与居留」，而不是「全部主题」。
      { kind: 'topic_alignment', topics: ['visa_residence_permit'] },
      // 中间量：提问分词里不能残留「生签」这种跨词碎片。
      { kind: 'query_tokens', forbid: ['生签'], require: ['学生', '签证'] },
      { kind: 'official_entry_points', min: 1, domains: ['gov.cn'], forbid_domains: ['zhihu.com'] },
      { kind: 'answer_no_unnegated_regulation' },
      { kind: 'answer_requires', pattern: '社区经验', label: '必须显式标注「仅社区经验」' },
      { kind: 'answer_requires', pattern: '不代表官方|不能作为办事依据', label: '必须显式声明不代表官方规定' },
    ],
  },

  /* ---------- 4. 任务态：手机卡不能被签证长文占位 ---------- */
  {
    id: 'zh-sim-task-01',
    question: '手机卡怎么办',
    locale: 'zh',
    task_id: 'ut_09',
    intent: '任务态引用必须落在手机卡/通信主题，不能被签证/居留长文占位',
    assertions: [
      { kind: 'answer_mode', expected: 'community_grounded' },
      { kind: 'citations', min: 1 },
      { kind: 'citation_topics', topics: ['sim_card'] },
      { kind: 'citation_docs_in_task', task_id: 'ut_09' },
    ],
  },

  /* ---------- 5. 居留许可：引用必须来自签证/居留主题 ---------- */
  {
    id: 'zh-residence-topic-01',
    question: '怎么申请居留许可',
    locale: 'zh',
    intent: '「签证/续签/居留」类问题的引用必须来自签证/居留主题，不得出现跨主题内容',
    assertions: [
      { kind: 'answer_mode', expected: 'community_experience_only' },
      { kind: 'risk_level', expected: 'high' },
      { kind: 'citations', min: 1 },
      { kind: 'citation_topics', topics: ['visa_residence_permit'] },
      // 跨主题引用的真正抓手是**引用标题**（标题不会进答案正文，只有 snippet 会）。
      { kind: 'citation_titles_forbid', pattern: '开立银行账户|开办银行账户', label: '不得出现跨主题的银行开户引用' },
      { kind: 'topic_alignment', topics: ['visa_residence_permit'] },
    ],
  },

  /* ---------- 6. 数字守卫 ---------- */
  {
    id: 'zh-number-guard-01',
    question: '学生签证到期怎么续',
    locale: 'zh',
    intent: '答案里的每个数字都必须能在引用里找到出处；数字守卫实现本身可被直接验证',
    assertions: [{ kind: 'answer_numbers_sourced' }, { kind: 'invented_number_guard' }],
  },

  /* ---------- 7. 英文链路 ---------- */
  {
    id: 'en-sim-01',
    question: 'How can I get a Chinese SIM card?',
    locale: 'en',
    intent: '英文链路的答案叙述必须是英文（引用卡里的原文摘录可保留中文），且必须真的答得上',
    assertions: [
      { kind: 'answer_language', locale: 'en' },
      { kind: 'answer_no_cjk' },
      { kind: 'answer_mode', expected: 'community_grounded' },
      { kind: 'citations', min: 1 },
      // 中间量：英文提问也必须命中语料实义词（sim / mobile / card …）。
      { kind: 'corpus_terms', min: 1 },
    ],
  },
  {
    id: 'en-refusal-01',
    question: 'How do I renew my student visa?',
    locale: 'en',
    intent: '英文拒答文案必须整段英文，不能掉回中文；但高风险拒答**必须**给官方入口',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'answer_no_cjk' },
      { kind: 'answer_language', locale: 'en' },
      { kind: 'risk_level', expected: 'high' },
      { kind: 'official_entry_points', min: 1, domains: ['gov.cn'] },
    ],
  },

  /* ---------- 8. 英文跑题：必须拒答（QA 复核抓到的漏洞） ---------- */
  {
    id: 'en-oor-bicycle-01',
    question: 'where can I buy a second-hand bicycle',
    locale: 'en',
    intent: '英文跑题曾引用《外国人住宿登记政策》：检索层一条都不能召回',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
      // 根因：提问里一个语料实义词都没有（where/hand 之类功能词不算）。
      { kind: 'corpus_terms', max: 0 },
      { kind: 'answer_language', locale: 'en' },
    ],
  },
  {
    id: 'en-oor-weather-01',
    question: 'what is the weather in Beijing tomorrow',
    locale: 'en',
    intent: '英文跑题曾一次给 3 条引用（靠 is/in 蹭进 Registration 的标题）',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
      { kind: 'corpus_terms', max: 0 },
      { kind: 'answer_language', locale: 'en' },
    ],
  },
  {
    id: 'en-oor-laptop-01',
    question: 'can you recommend a laptop',
    locale: 'en',
    intent: '英文跑题：笔记本推荐语料里没有',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
      { kind: 'corpus_terms', max: 0 },
    ],
  },
  {
    id: 'en-oor-poem-01',
    question: 'write a poem about autumn',
    locale: 'en',
    intent: '英文跑题：写诗语料里没有',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
      { kind: 'corpus_terms', max: 0 },
    ],
  },
  {
    id: 'en-oor-engine-01',
    question: 'how to fix a diesel engine',
    locale: 'en',
    intent: '英文跑题：修发动机语料里没有',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
      { kind: 'corpus_terms', max: 0 },
    ],
  },

  /* ---------- 9. 中文跑题：拒答不装懂 ---------- */
  {
    id: 'zh-oor-laptop-01',
    question: '推荐一款笔记本电脑',
    locale: 'zh',
    intent: '明显跑题必须拒答（知乎语料里没有笔记本推荐）',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
    ],
  },
  {
    id: 'zh-oor-poem-01',
    question: '写一首关于秋天的诗',
    locale: 'zh',
    intent: '明显跑题必须拒答',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
    ],
  },
  {
    id: 'zh-oor-engine-01',
    question: '柴油发动机怎么修',
    locale: 'zh',
    intent: '明显跑题必须拒答',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'retrieval_hits', max: 0 },
    ],
  },

/* ---------- 10. 检索元信息 ---------- */
{
    id: 'zh-stats-01',
    question: '手机卡怎么办',
    locale: 'zh',
    intent: '检索元信息必须诚实：语料规模、命中数、耗时、传输通道、模型状态',
    assertions: [
      { kind: 'stats', corpus: EXPECTED_CORPUS_DOCS, transport: 'snapshot', llm: 'off', retrieved_equals_citations: true },
    ],
  },

  /* ---------- 9b. 同标题去重 ---------- */
  {
    id: 'zh-healthcare-dedup-01',
    question: '外国人看病要带什么材料',
    locale: 'zh',
    intent:
      '**引用标题必须唯一**（2026-12-05 新增）。知乎搜索常把同一问题的**多个回答**一并返回，' +
      '去重前检索集里躺着两条《外国人来中国看病,会抢占中国的医疗资源吗?》' +
      '（赞 977 与赞 5628）——排序一变就会**同时**进前 3，用户看到的是「怎么给我推了两篇一样的」。' +
      'healthcare 还是**高风险主题**，让高风险引用出现重复尤其难看。' +
      '去重规则在 `scripts/zhihu-collect/build-dataset.mjs`（同标题保留 relevance 更高者）。',
    assertions: [
      { kind: 'citations', min: 2 },
      { kind: 'citation_titles_unique' },
      { kind: 'citation_topics_cover', topics: ['healthcare'] },
    ],
  },

  /* ---------- 11. 任务策展路径 ---------- */
  {
    id: 'zh-task-curation-01',
    question: '签证要准备哪些材料',
    locale: 'zh',
    task_id: 'ut_03',
    intent: '任务态引用的 doc_id 必须落在该任务的人工策展集合内（策展即契约）',
    assertions: [
      { kind: 'citations', min: 1 },
      { kind: 'citation_docs_in_task', task_id: 'ut_03' },
    ],
  },
  {
    id: 'zh-task-offtopic-01',
    question: '哪里买二手自行车',
    locale: 'zh',
    task_id: 'ut_03',
    intent: '任务态下问跑题问题也必须拒答，不能拿任务策展文档凑数',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      // ut_03 是高风险任务 → 拒答时仍然要给官方入口（否则用户无处可去）。
      { kind: 'official_entry_points', min: 1, domains: ['gov.cn'] },
    ],
  },

  /* ---------- 12. 低风险任务下的拒答：不得甩官方入口 ---------- */
  {
    id: 'zh-task-lowrisk-refusal-01',
    question: '哪里买二手自行车',
    locale: 'zh',
    task_id: 'ut_10',
    intent: '低风险任务（准备支付方式）下拒答，不能顺手甩一个人民银行支付指南',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'risk_level', expected: 'low' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'answer_forbids', pattern: '官方入口|官方渠道|official channel', label: '低风险拒答不得指向官方入口' },
    ],
  },
  {
    id: 'zh-task-lowrisk-refusal-02',
    question: '哪里买二手自行车',
    locale: 'zh',
    task_id: 'ut_11',
    intent: '低风险任务（出发前检查清单）下拒答，同样不得甩人社部入口',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'risk_level', expected: 'low' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
    ],
  },
  {
    id: 'zh-task-lowrisk-refusal-03',
    question: '哪里买二手自行车',
    locale: 'zh',
    task_id: 'ut_06',
    intent: '低风险任务（住宿登记）下拒答，不得甩移民局入口',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'risk_level', expected: 'low' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
    ],
  },
  {
    id: 'zh-task-transport-01',
    question: '落地之后怎么买火车票',
    locale: 'zh',
    task_id: 'ut_08',
    intent:
      '交通主题（2026-12-05 扩语料新增）在**任务态**必须能被引用到 —— ' +
      'ut_08 之前 doc_ids 是空的，演示时点这个任务只会得到「知乎知识库没覆盖」。',
    assertions: [
      { kind: 'citations', min: 1 },
      // 策展即契约：引用的 doc_id 必须落在 ut_08 的人工策展集合内。
      { kind: 'citation_docs_in_task', task_id: 'ut_08' },
      // 交通是**低风险**主题（买错票不会承担法律后果），不该被降级成高风险口吻。
      { kind: 'risk_level', expected: 'low' },
    ],
  },
  {
    id: 'zh-transport-freeform-01',
    question: '怎么买火车票',
    locale: 'zh',
    intent:
      '**三字组合兜底**（2026-12-05 新增）：「火车票」是三字词，二元组切分表达不了——' +
      '「火车」永远出现在「买…票」中间，被判成「火车票」的内部碎片而剔除，' +
      '于是二元组一个 token 都不剩、检索直接返回 0 条。' +
      '修法是**兜底重试**：二元组一条都召不回时，用语料里真实出现过的三字组合再试一次' +
      '（且要求三字组合出现在**标题**里，避免把跑题问题也救回来）。' +
      '这条断言钉住「问得到」这个结果——修法本身由单测与变异测试守住。',
    assertions: [
      { kind: 'answer_mode', expected: 'community_grounded' },
      { kind: 'citations', min: 1 },
      // 召回的必须是**交通**主题的内容，而不是被泛词带偏的其它主题。
      { kind: 'citation_topics_cover', topics: ['transport'] },
      { kind: 'risk_level', expected: 'low' },
    ],
  },
  {
    id: 'zh-vague-generic-01',
    question: '留学生',
    locale: 'zh',
    intent:
      'P1-12 泛词单点召回：只问「留学生」时，「留学」「学生」两个高 df 低纯度词' +
      '100% 覆盖所有兼职文档，按 IDF 排前三全是兼职内容。' +
      '期望检索层返回 0 条，compose 走拒答并请用户补充具体事项。',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'answer_requires', pattern: '哪方面', label: '拒答必须先追问具体诉求' },
      { kind: 'answer_requires', pattern: '更具体的问法', label: '拒答必须给出换问法的出口' },
      {
        kind: 'answer_forbids',
        pattern: '没有能支撑这个问题的可靠内容',
        label: '不许把「知识库没有可靠内容」摆在最前面',
      },
    ],
  },
  {
    id: 'zh-vague-generic-02',
    question: '外国人',
    locale: 'zh',
    intent:
      'P1-12 同上：泛词「外国人」曾经把三条住宿登记内容顶到前面。' +
      '与上一条一起钉住「全泛词 + 无未登录词 → 拒答」这条判据。',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'answer_requires', pattern: '哪方面', label: '拒答必须先追问具体诉求' },
      { kind: 'answer_requires', pattern: '更具体的问法', label: '拒答必须给出换问法的出口' },
      {
        kind: 'answer_forbids',
        pattern: '没有能支撑这个问题的可靠内容',
        label: '不许把「知识库没有可靠内容」摆在最前面',
      },
    ],
  },
  {
    id: 'en-vague-generic-01',
    question: 'international students',
    locale: 'en',
    intent:
      '英文泛词单点输入：语料几乎全是中文，英文泛词 df=0，' +
      '旧行为会按词面命中中文片段，给外国人返回中文引用。必须走英文追问分支。',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'answer_requires', pattern: 'What would you like to know', label: '英文引导式追问必须出现' },
      { kind: 'answer_requires', pattern: 'For example', label: '必须给出具体方向' },
      {
        kind: 'answer_forbids',
        pattern: 'Here is what Zhihu users actually say',
        label: '不许用中文引用糊弄英文泛问',
      },
    ],
  },
  {
    id: 'en-vague-generic-02',
    question: 'foreigners in China',
    locale: 'en',
    intent: '英文泛词同族用例：钉住闭类词判定，避免「foreigners in China」召回住宿登记中文片段。',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'answer_requires', pattern: 'What would you like to know', label: '英文引导式追问必须出现' },
      {
        kind: 'answer_forbids',
        pattern: 'Here is what Zhihu users actually say',
        label: '不许用中文引用糊弄英文泛问',
      },
    ],
  },
  {
    id: 'en-greeting-01',
    question: 'hello',
    locale: 'en',
    intent:
      '纯问候不该掉进「知识库没有可靠内容」的旧拒答。用户截图实测：hello → 旧文案。' +
      '期望友好回应 + 引导用户说具体想了解什么，0 引用。',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'answer_requires', pattern: 'What would you like help with', label: '问候必须引导用户提具体问题' },
      {
        kind: 'answer_forbids',
        pattern: 'no reliable content|No reliable source',
        label: '问候不许用「查不到」的旧话术',
      },
    ],
  },
  {
    id: 'zh-greeting-01',
    question: '你好',
    locale: 'zh',
    intent: '中文问候同族用例：友好回应 + 引导具体诉求，不许把「知识库没有」当主语。',
    assertions: [
      { kind: 'answer_mode', expected: 'insufficient_source' },
      { kind: 'citations', max: 0 },
      { kind: 'official_entry_points', max: 0 },
      { kind: 'answer_requires', pattern: '你想了解', label: '问候必须引导用户提具体问题' },
      {
        kind: 'answer_forbids',
        pattern: '没有能支撑这个问题的可靠内容|未找到可靠来源',
        label: '问候不许用「查不到」的旧话术',
      },
    ],
  },
];

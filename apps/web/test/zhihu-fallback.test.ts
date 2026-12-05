/**
 * 离线兜底检索（`fallback.ts`）单测。
 *
 * 这一层是「服务端正忙时的最后一道防线」，两条红线必须被钉住：
 *
 * 1. **不许拿沾边内容凑数**。跑题问题（哪里买二手自行车 / 写首关于秋天的诗）
 *    必须**一条都返回不了**——宁可说「离线也查不到」，也不能给一条弱相关的
 *    指南，那会让用户以为「知乎上真有人这么说过」。
 *
 * 2. **不许因为降级就放松护栏**。高风险问题（签证 / 居留 / 工作 / 医疗）
 *    在降级态**照样**必须给官方入口 + 免责声明。降级的是检索能力，不是风险分级。
 *
 * 另外还有一条**漂移守卫**（QA 点名要的）：兜底与服务端必须共用**同一份**
 * 停用词与词边界实现。曾经两边各写一份，改一边忘了另一边 → 静默漂移 →
 * 同一个问题服务端答得出、兜底答不出，用户看到自相矛盾的两次回答。
 */
import { describe, expect, it } from 'vitest';
import {
  fallbackSearch,
  fallbackTokens,
  isCorpusTerm,
  STOPWORDS as FALLBACK_STOPWORDS,
  containsToken as fallbackContainsToken,
} from '../src/zhihu/fallback';
import {
  STOPWORDS as RETRIEVE_STOPWORDS,
  containsToken as retrieveContainsToken,
  search,
  tokenize as retrieveTokenize,
} from '../src/zhihu/retrieve';
import { EN_ALIASES, chineseBigrams, expandAliasTerms } from '../src/zhihu/aliases';
import { TASK_KNOWLEDGE_BY_ID } from '../src/zhihu/curation';
import zhMessages from '../src/messages/zh.json';
import enMessages from '../src/messages/en.json';

/** 高风险问题（与评估集 `zh-visa-renew-01` 同一道题）。 */
const HIGH_RISK_QUESTION = '学生签证到期怎么续';

describe('fallbackSearch · 跑题就直说查不到', () => {
  it('中文跑题问题一条都返回不了', () => {
    for (const question of [
      '哪里买二手自行车',
      '今天天气怎么样',
      '推荐一款笔记本电脑',
      '帮我写一首诗',
      '怎么修摩托车发动机',
    ]) {
      const result = fallbackSearch({ question, locale: 'zh' });
      expect(result.hits.length, question).toBe(0);
      expect(result.matched_terms.length, question).toBe(0);
    }
  });

  it('英文跑题问题一条都返回不了', () => {
    for (const question of [
      'where can I buy a second-hand bicycle',
      'what is the weather in Beijing tomorrow',
      'can you recommend a laptop',
      'write a poem about autumn',
      'how to fix a diesel engine',
    ]) {
      const result = fallbackSearch({ question, locale: 'en' });
      expect(result.hits.length, question).toBe(0);
    }
  });

  it('低风险且没查到时不给官方入口（与服务端同口径，不误导）', () => {
    const result = fallbackSearch({ question: '哪里买二手自行车', locale: 'zh' });
    expect(result.official_entry_points.length).toBe(0);
    expect(result.risk_level).toBe('low');
  });

  it('「沾边」闸门在真的挡：跑题问题有候选，但被挡下后一条都不给', () => {
    // 「关于」在语料里出现过（df≥2），所以这条问题**确实有候选**；
    // 挡住它的是「没有标题命中时至少要命中 2 个实义词」那道闸门。
    const result = fallbackSearch({ question: '写一首关于秋天的诗', locale: 'zh' });
    expect(result.hits.length).toBe(0);
    expect(result.rejected_count).toBeGreaterThan(0);
  });

  it('「压根没有候选」与「有候选但被挡」是两种情况，必须分得清', () => {
    const noCandidate = fallbackSearch({ question: '哪里买二手自行车', locale: 'zh' });
    expect(noCandidate.hits.length).toBe(0);
    expect(noCandidate.rejected_count).toBe(0);
  });
});

describe('fallbackSearch · 相关问题能给出线索', () => {
  it('手机卡问题命中 sim_card 主题', () => {
    const result = fallbackSearch({ question: '办手机卡和银行卡要注意什么', locale: 'zh' });
    expect(result.hits.length).toBeGreaterThan(0);
    expect(result.hits.length).toBeLessThanOrEqual(3);
    for (const hit of result.hits) {
      expect(hit.topics.some((topic) => topic === 'sim_card' || topic === 'payment')).toBe(true);
      expect(hit.title.trim().length).toBeGreaterThan(0);
      expect(hit.author.trim().length).toBeGreaterThan(0);
      expect(hit.url).toMatch(/^https?:\/\//);
      expect(hit.excerpt.trim().length).toBeGreaterThan(0);
    }
  });

  it('英文提问同样可用（不能把英文路径整个打死）', () => {
    /**
     * ⚠️ 措辞必须与服务端评估集 `en-sim-01` **完全一致**：
     * `How can I get a Chinese SIM card?`
     *
     * 原来的措辞「How do I get an eSIM in China?」是**测试自欺**：
     * 它恰好含 `esim`(df=1) + `china`(df=2) 才「侥幸」通过，
     * 而真正答不出的正是这句（`sim`/`card`/`chinese` 在客户端索引里 df 全是 0）。
     */
    const result = fallbackSearch({ question: 'How can I get a Chinese SIM card?', locale: 'en' });
    expect(result.hits.length).toBeGreaterThan(0);
    expect(result.matched_terms.length).toBeGreaterThan(0);
    for (const hit of result.hits) {
      expect(hit.topics.some((topic) => topic === 'sim_card' || topic === 'payment')).toBe(true);
    }
  });

  it('英文「银行账户」提问也能召回线索（修复前 0 条）', () => {
    const result = fallbackSearch({ question: 'how to open a bank account in China', locale: 'en' });
    expect(result.hits.length).toBeGreaterThan(0);
    for (const hit of result.hits) {
      expect(hit.topics.some((topic) => topic === 'bank_account' || topic === 'payment')).toBe(true);
    }
  });

  it('结果永远是降级态（UI 不许把它当正常答案渲染）', () => {
    const hit = fallbackSearch({ question: '手机卡怎么办', locale: 'zh' });
    expect(hit.degraded).toBe(true);
    const miss = fallbackSearch({ question: '哪里买二手自行车', locale: 'zh' });
    expect(miss.degraded).toBe(true);
  });
});

describe('fallbackSearch · 任务态结果必须落在策展集合内', () => {
  it('ut_09（准备通信方式）只返回该任务策展的 doc_id', () => {
    const curated = new Set(TASK_KNOWLEDGE_BY_ID.get('ut_09')?.doc_ids ?? []);
    expect(curated.size).toBeGreaterThan(0);
    const result = fallbackSearch({ question: '手机卡怎么办', locale: 'zh', task_id: 'ut_09' });
    expect(result.hits.length).toBeGreaterThan(0);
    for (const hit of result.hits) {
      expect(curated.has(hit.doc_id), `${hit.doc_id} 不在 ut_09 的策展集合内`).toBe(true);
    }
  });

  it('ut_03（核实签证与入境要求）只返回该任务策展的 doc_id', () => {
    const curated = new Set(TASK_KNOWLEDGE_BY_ID.get('ut_03')?.doc_ids ?? []);
    const result = fallbackSearch({
      question: '签证要准备哪些材料',
      locale: 'zh',
      task_id: 'ut_03',
    });
    for (const hit of result.hits) {
      expect(curated.has(hit.doc_id), `${hit.doc_id} 不在 ut_03 的策展集合内`).toBe(true);
    }
  });

  it('任务态下跑题问题也不许拿策展文档凑数', () => {
    const result = fallbackSearch({
      question: '哪里买二手自行车',
      locale: 'zh',
      task_id: 'ut_10',
    });
    expect(result.hits.length).toBe(0);
  });
});

describe('fallbackSearch · 高风险不因降级而放松护栏', () => {
  it('高风险问题在降级态仍然给官方入口（gov.cn）', () => {
    const result = fallbackSearch({ question: HIGH_RISK_QUESTION, locale: 'zh' });
    expect(result.risk_level).toBe('high');
    expect(result.official_entry_points.length).toBeGreaterThan(0);
    for (const entry of result.official_entry_points) {
      expect(entry.url).toMatch(/gov\.cn/);
      expect(entry.url).not.toMatch(/zhihu\.com/);
    }
  });

  it('高风险任务态给该任务自己的官方入口', () => {
    const result = fallbackSearch({
      question: '签证要准备哪些材料',
      locale: 'zh',
      task_id: 'ut_03',
    });
    const urls = result.official_entry_points.map((entry) => entry.url);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.some((url) => url.includes('nia.gov.cn'))).toBe(true);
  });
});

describe('漂移守卫 · 兜底与服务端共用同一份停用词与词边界', () => {
  it('引用的是同一个 STOPWORDS 对象（不是两份看起来一样的表）', () => {
    expect(FALLBACK_STOPWORDS).toBe(RETRIEVE_STOPWORDS);
  });

  it('引用的是同一个 containsToken 函数', () => {
    expect(fallbackContainsToken).toBe(retrieveContainsToken);
  });

  it('对同一批中英问题，两边产出的 token 集合完全一致', () => {
    const questions = [
      '办手机卡和银行卡要注意什么',
      '学生签证到期怎么续',
      '哪里买二手自行车',
      '推荐一款笔记本电脑',
      'How can I get a Chinese SIM card?',
      'where can I buy a second-hand bicycle',
      'How do I renew my student visa?',
      'what is the weather in Beijing tomorrow',
    ];
    for (const question of questions) {
      const server = new Set(retrieveTokenize(question));
      const client = new Set(fallbackTokens(question));
      expect([...client].sort(), question).toEqual([...server].sort());
    }
  });

  it('英文功能词在两侧都被同一个停用词表挡掉', () => {
    for (const question of ['where can I buy a second-hand bicycle', 'what is the weather today']) {
      for (const stopword of ['where', 'is', 'in', 'the', 'can']) {
        expect(retrieveTokenize(question)).not.toContain(stopword);
        expect(fallbackTokens(question)).not.toContain(stopword);
      }
    }
  });

  it('拉丁词按词边界命中（两侧一致）', () => {
    expect(retrieveContainsToken('Foreigners Non-Hotel Registration Policy', 'is')).toBe(false);
    expect(fallbackContainsToken('Foreigners Non-Hotel Registration Policy', 'is')).toBe(false);
    expect(fallbackContainsToken('activate a local SIM', 'sim')).toBe(true);
  });
});

describe('语料实义词判定（只用 index.json，不碰 dataset.json）', () => {
  it('真实出现过的词才算实义词', () => {
    expect(isCorpusTerm('手机')).toBe(true);
    expect(isCorpusTerm('签证')).toBe(true);
  });

  it('索引里没有的词不算实义词', () => {
    expect(isCorpusTerm('自行车')).toBe(false);
    expect(isCorpusTerm('笔记本')).toBe(false);
    expect(isCorpusTerm('引擎')).toBe(false);
  });

  it('英文功能词不是实义词（它们被停用词表先挡掉了）', () => {
    expect(isCorpusTerm('where')).toBe(false);
    expect(isCorpusTerm('bicycle')).toBe(false);
  });

  it('df=0 的英文词仍然不是实义词（别名表不许把它们变成「证据」）', () => {
    /**
     * 这是别名表最重要的一条红线：
     * `sim` / `card` / `bank` / `account` / `chinese` 在客户端索引里 df **全是 0**，
     * 它们**不能**因为「有个别名指向手机卡/银行账户」就变成语料实义词——
     * 别名表做的是**术语归一**（展开成中文语料词再检索），
     * 不是给英文词发「证据」。
     */
    for (const token of ['sim', 'card', 'bank', 'account', 'chinese']) {
      expect(isCorpusTerm(token), token).toBe(false);
    }
  });
});

describe('英文别名表（术语归一，不是给答案塞结论）', () => {
  it('英文别名能展开成中文语料词', () => {
    expect(expandAliasTerms('How can I get a Chinese SIM card?')).toEqual(['手机', '机卡']);
    expect(expandAliasTerms('how to open a bank account in China')).toEqual(['银行', '行账', '账户']);
  });

  it('没命中别名的提问不会被展开（跑题闸门顶不开）', () => {
    expect(expandAliasTerms('where can I buy a second-hand bicycle')).toEqual([]);
    expect(expandAliasTerms('can you recommend a laptop')).toEqual([]);
    expect(expandAliasTerms('哪里买二手自行车')).toEqual([]);
  });

  it('别名匹配按词边界，不会蹭进长单词', () => {
    // `visa` 不许命中 `advisor`；`pay` 不许命中 `paypal`。
    expect(expandAliasTerms('my advisor said paypal is risky')).toEqual([]);
  });

  it('每条别名的展开词在客户端索引里都真实存在（可核对的依据）', () => {
    /**
     * 别名表是人工策展的，最怕的是「写了但语料里根本没有」——
     * 那会让英文提问**静默**地查不到东西（0 条，而不是报错）。
     * 这条断言把「每条别名都对应语料里的真实说法」钉住：
     * 语料换了、别名没跟着改 → 立刻红。
     */
    for (const entry of EN_ALIASES) {
      const bigrams = entry.terms.flatMap((term) => chineseBigrams(term));
      expect(bigrams.length, entry.alias).toBeGreaterThan(0);
      for (const bigram of bigrams) {
        expect(isCorpusTerm(bigram), `${entry.alias} → ${bigram} 不在客户端索引里`).toBe(true);
      }
    }
  });

  it('别名表不影响服务端（服务端不 import 它）', () => {
    // 服务端有 200KB 全文语料，英文词本来就能匹配；别名表是**客户端兜底专用**。
    // 这条断言靠「retrieve.ts 不依赖 aliases.ts」这件事成立：
    // 服务端检索的结果里，matched 仍然是英文原词。
    const hits = search('How can I get a Chinese SIM card?');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((hit) => hit.matched.includes('sim'))).toBe(true);
  });
});

describe('降级态 i18n 契约', () => {
  const zhKeys = Object.keys(zhMessages.zhihu).filter((key) => key.startsWith('degraded'));
  const enKeys = Object.keys(enMessages.zhihu).filter((key) => key.startsWith('degraded'));

  it('中英文都有降级态文案，且键集合一致', () => {
    expect(zhKeys.length).toBeGreaterThan(0);
    expect(enKeys.sort()).toEqual([...zhKeys].sort());
  });

  it('关键文案不许为空', () => {
    for (const key of ['degradedBadge', 'degradedTitle', 'degradedEmpty', 'degradedRetry']) {
      expect(zhMessages.zhihu[key as keyof typeof zhMessages.zhihu]).toBeTruthy();
      expect(enMessages.zhihu[key as keyof typeof enMessages.zhihu]).toBeTruthy();
    }
  });
});

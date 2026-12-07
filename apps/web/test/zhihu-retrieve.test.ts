/**
 * 知乎检索层单测。
 *
 * 这一层是「改一次阈值就悄悄跑偏」的重灾区：
 * - 中文二元组会切出跨词碎片（`生签`）；
 * - 英文功能词会偶然出现在英文段落里，`where`/`is`/`in` 一命中就高分；
 * - 拉丁词如果按子串匹配，`is` 会命中 `Registration`（还是标题里）。
 * 所以每条机制都要有独立断言，不能只靠端到端的评估集兜着。
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_TOPICS,
  CORPUS,
  HIGH_RISK_TOPICS,
  HIT_TOPIC_MIN_PURITY,
  HIT_TOPIC_MIN_RATIO,
  MIN_COVERAGE,
  SEARCH_MIN_SCORE,
  TOPIC_BOOST_FLOOR,
  boostRatio,
  containsToken,
  hitTopics,
  isVagueEnglishQuery,
  isVagueQuery,
  knownTermWeight,
  queryTokens,
  relevanceFor,
  search,
  tokenize,
  topicAffinity,
  topicsForQuestion,
} from '../src/zhihu/retrieve';
import { EXPECTED_CORPUS_DOCS } from '../src/zhihu/corpus-meta';

describe('tokenize', () => {
  it('中文按连续汉字段切二元组', () => {
    const tokens = tokenize('手机卡');
    expect(tokens).toContain('手机');
    expect(tokens).toContain('机卡');
  });

  it('英文按整词切分并丢掉功能词', () => {
    const tokens = tokenize('How can I get a SIM card?');
    expect(tokens).toContain('sim');
    expect(tokens).toContain('card');
    for (const stopword of ['how', 'can', 'get', 'the', 'and']) {
      expect(tokens).not.toContain(stopword);
    }
  });

  it('英文功能词表覆盖了曾经导致误引的那批词', () => {
    const tokens = tokenize('where is my second-hand bicycle in Beijing tomorrow');
    for (const stopword of ['where', 'is', 'my', 'in']) {
      expect(tokens).not.toContain(stopword);
    }
    // 内容词必须留下：停用词表只装语法功能词，绝不能装话题词。
    expect(tokens).toContain('bicycle');
    expect(tokens).toContain('beijing');
    // 连字符切开成两个词，两者都不是功能词。
    expect(tokens).toContain('second');
    expect(tokens).toContain('hand');
  });
});

describe('containsToken', () => {
  it('拉丁词必须按词边界命中，不能蹭进长单词', () => {
    expect(containsToken('Foreigners Non-Hotel Registration Policy', 'is')).toBe(false);
    expect(containsToken('the hotels shall register their accommodation', 'is')).toBe(false);
    expect(containsToken('for handling procedures', 'hand')).toBe(false);
    expect(containsToken('international bank cards (Visa/Mastercard)', 'card')).toBe(false);
  });

  it('独立成词的拉丁词能命中', () => {
    expect(containsToken('activate a local SIM', 'sim')).toBe(true);
    expect(containsToken('international bank cards', 'cards')).toBe(true);
  });

  it('中文二元组保持子串语义（二元组就是词）', () => {
    expect(containsToken('办理中国手机卡', '手机')).toBe(true);
    expect(containsToken('办理中国手机卡', '车卡')).toBe(false);
  });
});

describe('queryTokens', () => {
  it('剔掉跨词碎片「生签」', () => {
    const tokens = queryTokens('学生签证到期怎么续');
    expect(tokens).not.toContain('生签');
    expect(tokens).toContain('学生');
    expect(tokens).toContain('签证');
  });

  it('保留语料里没出现过的说法（那是「知乎上没人写过这件事」的信号）', () => {
    const tokens = queryTokens('哪里买二手自行车');
    expect(tokens).toContain('二手');
    // 分母里必须还有「语料里根本没这个词」的成分，否则覆盖率会把「查不到」误判成「查到了」。
    const unknown = tokens.filter((token) => knownTermWeight(token) === null);
    expect(unknown.length).toBeGreaterThan(0);
  });

  it('跨词碎片「自行」被剔掉（它是「自行车」的内部碎片）', () => {
    expect(queryTokens('哪里买二手自行车')).not.toContain('自行');
  });

  it('英文提问里不再残留功能词', () => {
    const tokens = queryTokens('where can I buy a second-hand bicycle');
    expect(tokens).not.toContain('where');
    expect(tokens).toContain('bicycle');
  });
});

describe('knownTermWeight', () => {
  it('语料里出现过的词有权重，没出现过的返回 null', () => {
    expect(knownTermWeight('签证')).not.toBeNull();
    expect(knownTermWeight('自行车')).toBeNull();
  });
});

describe('topicsForQuestion', () => {
  it('高风险术语对齐到它所属的主题', () => {
    expect(topicsForQuestion('学生签证到期怎么续', 'high')).toEqual(['visa_residence_permit']);
    expect(topicsForQuestion('怎么办居留许可', 'high')).toEqual(['visa_residence_permit']);
    expect(topicsForQuestion('想找实习打工', 'high')).toEqual(['part_time_work']);
  });

  it('英文术语同样对齐', () => {
    expect(topicsForQuestion('How do I renew my student visa?', 'high')).toEqual([
      'visa_residence_permit',
    ]);
  });

  it('高风险但没指名主题时，只允许高风险主题', () => {
    // `toEqual` 已经完整覆盖了「allowed 恰好是 HIGH_RISK_TOPICS」，
    // 再加一句 `for (const topic of allowed) expect(HIGH_RISK_TOPICS).toContain(topic)`
    // 没有任何额外判别力（同义反复），所以不加。
    expect(topicsForQuestion('这个手续怎么办', 'high')).toEqual(HIGH_RISK_TOPICS);
  });

  it('低风险不限制主题', () => {
    expect(topicsForQuestion('办手机卡和银行卡要注意什么', 'medium')).toEqual(ALL_TOPICS);
  });
});

describe('search', () => {
  it('英文跑题问题一条都召不回来', () => {
    for (const question of [
      'where can I buy a second-hand bicycle',
      'what is the weather in Beijing tomorrow',
      'can you recommend a laptop',
      'write a poem about autumn',
      'how to fix a diesel engine',
    ]) {
      expect(search(question), question).toHaveLength(0);
    }
  });

  it('中文跑题问题也一条都召不回来', () => {
    for (const question of ['推荐一款笔记本电脑', '写一首关于秋天的诗', '柴油发动机怎么修']) {
      expect(search(question), question).toHaveLength(0);
    }
  });

  it('相关问题能召回，并且主题对得上', () => {
    const hits = search('怎么申请居留许可');
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(hit.doc.topics).toContain('visa_residence_permit');
    }
  });

  it('英文正常提问仍然召得回（不能把英文路径整个打死）', () => {
    const hits = search('How can I get a Chinese SIM card?');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((hit) => hit.matched.includes('sim'))).toBe(true);
  });

  it('主题白名单生效：返回的命中都落在允许的主题内', () => {
    const hits = search('学生签证到期怎么续', { allowedTopics: ['visa_residence_permit'], limit: 10 });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(hit.doc.topics.some((topic) => topic === 'visa_residence_permit')).toBe(true);
    }
  });

  it('阈值常量没有被悄悄改松', () => {
    expect(SEARCH_MIN_SCORE).toBe(3.2);
    expect(MIN_COVERAGE).toBe(0.3);
    // 语料条数从**单一事实来源**读（`corpus-meta.ts`）：明天扩充语料只改那一处，
    // 忘了改这里 CI 会立刻红，而不是让「语料悄悄变了」溜过评估集。
    expect(CORPUS.length).toBe(EXPECTED_CORPUS_DOCS);
  });

  it('主题亲和度加成系数没有被悄悄关掉', () => {
    /**
     * `TOPIC_BOOST_FLOOR` 是**非命中主题**的打折下限（命中主题的 ratio 恒为 1，
     * 走的是「同等加成」那条路）。
     *
     * 它是**载荷型常量**：改它通常**不会**让任何一条行为断言变红
     * （打分只是软性重排，具体用例的命中集合多半不变），
     * 所以必须靠这条「常量断言」钉住，而不是指望行为断言兜住。
     * 变异测试会验证：把它改成 1.0（= 彻底关掉打折）时，
     * 行为断言全绿、只有这一条红 —— 这正是「载荷型常量」需要的钉法。
     */
    expect(TOPIC_BOOST_FLOOR).toBe(0.55);
  });

  it('中风险问题（手机卡+银行卡）：被提问命中的三个主题享受同等加成，bank_account 必须进前 3', () => {
    /**
     * 与 `scripts/zhihu-eval/cases.ts` 的 `zh-sim-bank-01` 同一件事，
     * 但在**检索层**直接断言（不经过 compose 的三态判定）：
     * 检索层一旦把跨主题文档排进前排，compose 只会照单全收。
     *
     * 【口径】亲和度加成按「**提问命中的主题集合**」计算，
     * 而不是按「单一主导主题」：文档只要属于被提问命中的**任一**主题，
     * 就享受**同等**加成（旧口径把 bank_account 当成「非主导主题」打 0.728 的折，
     * 硬生生把它挤出前 3 —— 那不是相关性判断，是「只能有一个主角」的假设）。
     */
    const question = '办手机卡和银行卡要注意什么';
    const tokens = queryTokens(question);
    const affinity = topicAffinity(tokens);
    const hit = hitTopics(tokens, affinity);

    // 命中集合必须正好是「被问到的三个主题」，不多不少。
    expect([...hit].sort()).toEqual(['bank_account', 'payment', 'sim_card']);

    const hits = search(question, { limit: 4 });
    expect(hits.length).toBeGreaterThanOrEqual(3);

    // 前 3 条必须落在命中集合内（不许跑题）。
    for (const hitItem of hits.slice(0, 3)) {
      expect(
        hitItem.doc.topics.some((topic) => hit.has(topic)),
        `被引用的前排召回了跨主题文档：${hitItem.doc.title} [${hitItem.doc.topics.join('/')}]`,
      ).toBe(true);
    }

    // 命中主题的 ratio 必须是 1（同等加成，不是打折）。
    for (const hitItem of hits.slice(0, 3)) {
      expect(boostRatio(hitItem.doc, affinity, hit)).toBe(1);
    }

    // bank_account 必须真的进了前 3（这正是这次要修的那条）。
    const bank = hits.slice(0, 3).find((hitItem) => hitItem.doc.topics.includes('bank_account'));
    expect(bank, 'bank_account 主题的文档没有进前 3').toBeDefined();
    // ratio=1 时 boosted 必须等于 raw（不再被 0.728 打折）。
    expect(bank!.boosted).toBeCloseTo(bank!.score, 6);
  });

  it('单主题问题不许回退：命中集合与引用集合都必须还是那一个主题', () => {
    /**
     * 词面重合会制造「假多主题」：「学生签证到期怎么续」里，
     * 「签证」这个词在打工实习类内容里也大量出现（实习签注、居留转工签…），
     * 语料纯度只有 0.27 vs 0.20 —— 只用相对阈值会把 part_time_work 也算成
     * 「被命中」，于是一个单主题问题的 ratio 指纹被悄悄改掉。
     * 词面归属阈值（纯度 ≥ 35%）就是为了把这种「沾边主题」挡在外面。
     */
    // 自由路径（无白名单）：「签证续签」的沾边主题必须被挡住。
    const visaTokens = queryTokens('学生签证到期怎么续');
    expect([...hitTopics(visaTokens, topicAffinity(visaTokens))]).toEqual(['visa_residence_permit']);

    // 高风险路径（compose 实际走的那条）：白名单就是主题宇宙，
    // 命中集合必须恰好是那一个主题，引用也不许跨主题。
    for (const question of ['学生签证到期怎么续', '怎么申请居留许可']) {
      const tokens = queryTokens(question);
      const allowed = topicsForQuestion(question, 'high');
      expect([...hitTopics(tokens, topicAffinity(tokens), allowed)], question).toEqual([
        'visa_residence_permit',
      ]);
      const hits = search(question, { allowedTopics: allowed, limit: 4 });
      expect(hits.length, question).toBeGreaterThan(0);
      for (const hitItem of hits) {
        expect(hitItem.doc.topics, `${question} → ${hitItem.doc.title}`).toContain(
          'visa_residence_permit',
        );
      }
    }

    const simTokens = queryTokens('手机卡怎么办');
    expect([...hitTopics(simTokens, topicAffinity(simTokens))]).toEqual(['sim_card']);
  });

  it('英文 SIM 卡问题不许放回跨主题（命中集合只含 sim_card / payment）', () => {
    const tokens = queryTokens('How can I get a Chinese SIM card?');
    const hit = hitTopics(tokens, topicAffinity(tokens));
    expect([...hit].sort()).toEqual(['payment', 'sim_card']);
    const hits = search('How can I get a Chinese SIM card?');
    expect(hits.length).toBeGreaterThan(0);
    for (const hitItem of hits) {
      expect(
        hitItem.doc.topics.some((topic) => topic === 'sim_card' || topic === 'payment'),
        `英文 SIM 卡问题召回了跨主题文档：${hitItem.doc.title} [${hitItem.doc.topics.join('/')}]`,
      ).toBe(true);
    }
  });

  it('命中阈值常量没有被悄悄改松', () => {
    /**
     * 这两个阈值是「提问命中的主题集合」的判据：
     * - `HIT_TOPIC_MIN_RATIO`：相对阈值（25%），剔掉「顺带沾一点」的主题；
     * - `HIT_TOPIC_MIN_PURITY`：词面归属阈值（35%），剔掉「词面重合」的假多主题。
     * 改松它们 → 「问签证」会被撑成多主题 → 单主题问题悄悄回退。
     */
    expect(HIT_TOPIC_MIN_RATIO).toBe(0.25);
    expect(HIT_TOPIC_MIN_PURITY).toBe(0.35);
  });
});

describe('泛词单点召回闸门（P1-12）', () => {
  it('只有一个泛词、没有未登录词时判为 vague', () => {
    for (const question of ['留学生', '外国人']) {
      const tokens = queryTokens(question);
      expect(tokens.length, question).toBeGreaterThan(0);
      expect(isVagueQuery(tokens), question).toBe(true);
    }
  });

  it('泛词问题一条都不召回（三字兜底也不许把它救回来）', () => {
    expect(search('留学生')).toEqual([]);
    expect(search('外国人')).toEqual([]);
  });

  it('有未登录词的具体提问不许被误杀', () => {
    for (const question of [
      '学生签证到期怎么续',
      '外国人看病要带什么材料',
      '办手机卡和银行卡要注意什么',
    ]) {
      expect(isVagueQuery(queryTokens(question)), question).toBe(false);
      expect(search(question).length, question).toBeGreaterThan(0);
    }
  });

  it('专属于某一主题的词（即使 df 不低）不是泛词', () => {
    // 住宿/宿登/登记 的 df 都在 25% 上下，但主题纯度 0.50~0.67。
    expect(isVagueQuery(queryTokens('住宿登记'))).toBe(false);
    expect(search('住宿登记').length).toBeGreaterThan(0);
    expect(isVagueQuery(queryTokens('兼职'))).toBe(false);
  });

  it('任务态打分与检索层同口径：泛词问题不给策展文档凑引用', () => {
    const doc = search('兼职')[0]?.doc;
    if (!doc) throw new Error('语料里应当有兼职主题文档');
    const result = relevanceFor('留学生', doc);
    expect(result.score).toBe(0);
    expect(result.matched).toEqual([]);
  });

  it('英文泛词闭类判定：泛指的人和地点算泛词，具体事务不算', () => {
    for (const question of ['international students', 'foreigners in China']) {
      expect(isVagueEnglishQuery(question), question).toBe(true);
      expect(search(question), question).toEqual([]);
    }
    for (const question of ['How can I get a Chinese SIM card?', 'where can I buy a second-hand bicycle']) {
      expect(isVagueEnglishQuery(question), question).toBe(false);
    }
  });
});

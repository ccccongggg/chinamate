/**
 * 英文别名 → 中文语料词的人工策展映射表（**术语归一**）。
 *
 * 【它解决什么问题】
 * 离线兜底（`fallback.ts`，纯客户端）只能读 `index.json`（标题+摘要），
 * 而语料里**只有少数条目含拉丁字母**。于是英文提问里的
 * `sim` / `card` / `bank` / `account` / `chinese` 在客户端索引里的 df **全是 0**
 * ——「语料实义词门」把它们全部判成「知乎上没人写过这件事」：
 *   - `How can I get a Chinese SIM card?` → 0 条线索；
 *   - `how to open a bank account in China` → 覆盖率 0.25 < 0.3 → 0 条线索。
 * 断网现场用户看到的就是「查不到」——而服务端其实答得上来。
 *
 * 【三条不可退让的原则（team-lead 裁决）】
 * 1. **只做术语归一**：把英文提问里的别名**展开成中文语料词**再检索。
 *    它不是给答案塞结论，也不是把英文词本身变成「实义词」。
 * 2. **必须仍然过跑题闸门**：没命中任何别名的英文词**仍然**按 df=0 处理，
 *    「哪里买二手自行车」「recommend a laptop」不许因此召回任何东西。
 * 3. **每条别名要有可核对的依据**：下面每条都写清楚它对应语料里的**哪几条内容**，
 *    并且单测会断言「展开出来的中文词在客户端索引里 df ≥ 2」
 *    （`apps/web/test/zhihu-fallback.test.ts`）——写错了会立刻红。
 *
 * 【为什么这张表是人工策展的，而不是自动翻译】
 * 自动翻译/同义词挖掘会引入「语义漂移」：`card` 可以是银行卡、信用卡、房卡，
 * `bank` 可以是银行、河岸、银行家。**宽泛的别名会把跑题闸门顶穿**。
 * 所以这张表只收「在本产品语境里只有一个意思」的术语，
 * 而且每个展开词都必须在语料里真实出现过。
 *
 * 【硬约束】本文件**不得** import `dataset.json` / `retrieve.ts`：
 * 它必须能进浏览器 bundle（离线兜底要用）。
 * 另外它**只给离线兜底用**——服务端有 200KB 全文语料，英文词本来就能匹配，
 * 不需要也不应该走这张表（服务端行为必须不受这张表影响）。
 */

export interface AliasEntry {
  /** 英文别名（小写短语）。匹配时按词边界，允许 `SIM-card` / `simcards` 这类写法。 */
  alias: string;
  /** 展开成的**中文语料词**（语料里真实出现过的说法，不是翻译腔）。 */
  terms: string[];
  /** 可核对依据：这个别名对应语料里的什么、落在哪几条内容上、展开词的 df。 */
  evidence: string;
}

/**
 * 别名表。
 *
 * `terms` 里写的是**中文词**（如「银行账户」），匹配时会被切成语料的二元组
 * （银行 / 行账 / 账户）——因为客户端索引就是按二元组建的。
 */
export const EN_ALIASES: AliasEntry[] = [
  {
    alias: 'sim card',
    terms: ['手机卡'],
    evidence:
      '语料《外国人入华攻略之办理中国手机卡》《外籍小朋友/未成年如何办理一张自己的中国手机卡呢?护照/电话号码》；' +
      '展开为 手机(df=9) / 机卡(df=2)。',
  },
  {
    alias: 'esim',
    terms: ['手机卡'],
    evidence:
      '语料里唯一一处 "eSIM" 出现在《连接与支付零障碍》（讲办卡与连网）；' +
      '中文语料里对应这件事的内容是「办理中国手机卡」；展开为 手机(df=9) / 机卡(df=2)。',
  },
  {
    alias: 'mobile phone',
    terms: ['手机'],
    evidence:
      '语料《外籍在华如何选择手机运营商》《外国人入华攻略之办理中国手机卡》；展开为 手机(df=9)。',
  },
  {
    alias: 'smartphone',
    terms: ['手机'],
    evidence: '同上（英文标题里出现的 smartphone）；展开为 手机(df=9)。',
  },
  {
    alias: 'bank account',
    terms: ['银行账户'],
    evidence:
      '语料《外国人如何在中国开办银行账户》《外籍人士应该如何在中国开设银行户口?》；' +
      '展开为 银行(df=11) / 行账(df=5) / 账户(df=5)。',
  },
  {
    alias: 'bank card',
    terms: ['银行卡'],
    evidence:
      '语料《外国人在中国留学,可以办理中国的银行卡吗。可以使用支付宝吗?》；' +
      '展开为 银行(df=11) / 行卡(df=7)。',
  },
  {
    alias: 'bank',
    terms: ['银行'],
    evidence: '语料《外国人如何在中国开立银行账户》《央行明确:进一步提升境外来华人士的支付便利化水平…》；展开为 银行(df=11)。',
  },
  {
    alias: 'visa',
    terms: ['签证'],
    evidence: '语料《学习签证常见Q&A问答(二)》《外国留学生学习类居留许可申请流程》；展开为 签证(df=9)。',
  },
  {
    alias: 'residence permit',
    terms: ['居留许可'],
    evidence:
      '语料《学习类居留许可怎么申请》《外国人居留证件申请须知》；' +
      '展开为 居留(df=15) / 留许(df=8) / 许可(df=8)。',
  },
  {
    alias: 'accommodation registration',
    terms: ['住宿登记'],
    evidence:
      '语料《Foreigners\' Non-Hotel Registration Policy 外国人住宿登记政策》' +
      '《公安出入境工作一:境外人员临时住宿登记(2)轻松学会识别证件信息》；' +
      '展开为 住宿(df=10) / 宿登(df=9) / 登记(df=10)。',
  },
  {
    alias: 'housing registration',
    terms: ['住宿登记'],
    evidence: '同上（housing registration 与 accommodation registration 指同一件事）。',
  },
  {
    alias: 'accommodation',
    terms: ['住宿'],
    evidence:
      '语料《Foreigners\' Non-Hotel Registration Policy 外国人住宿登记政策》' +
      '《涉外婚姻3:外籍配偶来华长期居留》；展开为 住宿(df=10)。',
  },
  {
    alias: 'hotel',
    terms: ['住宿'],
    evidence: '同上（语料里英文标题用 hotel / Non-Hotel，中文内容讲「住宿登记」）。',
  },
  {
    alias: 'medical',
    terms: ['医疗'],
    evidence:
      '语料《外国人来中国看病,会抢占中国的医疗资源吗?》《花钱最狠的老外,排队住进中国医院》；' +
      '展开为 医疗(df=6)。',
  },
  {
    alias: 'hospital',
    terms: ['医院'],
    evidence:
      '语料《花钱最狠的老外,排队住进中国医院》《外国人来中国看病,会抢占中国的医疗资源吗?》；' +
      '展开为 医院(df=6)。',
  },
  {
    alias: 'medical check',
    terms: ['体检'],
    evidence:
      '语料《外国人居留证件申请须知》《学习类居留许可怎么申请》里讲办证件要交体检材料；' +
      '展开为 体检(df=3)。',
  },
  {
    alias: 'insurance',
    /**
     * 归一到「医疗 / 医院」，**不是**字面的「保险」。
     *
     * 为什么（2026-12-05 语料去重后修订）：
     * 语料里出现「保险」的只有 1 篇（去重把同题的另一个回答合并掉了），
     * 「保险」的 df 从 2 掉到 **1** —— 达不到「展开词必须有 ≥2 篇语料支撑」的门槛
     * （单测 `zhihu-fallback.test.ts` 会直接红）。
     * 而在本产品的语料语境里，「保险」只出现在**看病/医疗**这一类内容中
     * （《外国人来中国看病…》《对象是"老外",在国内可以买什么医疗保险?》），
     * 所以归一到「医疗/医院」既满足门槛，语义也和语料真实覆盖一致。
     */
    terms: ['医疗', '医院'],
    evidence:
      '语料《外国人来中国看病,会抢占中国的医疗资源吗?》《对象是"老外",在国内可以买什么医疗保险?》；' +
      '归一为 医疗(df=5) / 医院(df=6)。字面的「保险」去重后 df=1，不足以作实义词，故不直接展开。',
  },
  {
    alias: 'work permit',
    terms: ['工作许可'],
    evidence:
      '语料《在广州给外籍员工办理外国人来华工作许可完整流程是什么?》' +
      '《外籍人士在华就业:揭秘8大关键细则,助您顺利融入职场!》；' +
      '展开为 工作(df=11) / 作许(df=3) / 许可(df=8)。',
  },
  {
    alias: 'part time work',
    terms: ['兼职'],
    evidence:
      '语料《外国留学生在中国兼职合法吗?》《一张表看懂:外国留学生在华,实习签注和勤工助学加注的5大核心区别》；' +
      '展开为 兼职(df=2)。',
  },
  {
    alias: 'internship',
    terms: ['实习'],
    evidence: '语料《公司可否聘请外籍实习生到司实习,在华留学生…如何合法合规就业?》；展开为 实习(df=5)。',
  },
  {
    alias: 'payment',
    terms: ['支付'],
    evidence:
      '语料《连接与支付零障碍》《老外在中国有钱难花?这是个大问题》' +
      '《外籍游客来华支付全指南…》；展开为 支付(df=13)。',
  },
  {
    alias: 'alipay',
    terms: ['支付宝'],
    evidence:
      '语料《外国人在中国留学,可以办理中国的银行卡吗。可以使用支付宝吗?》' +
      '《利好!微信、支付宝可以绑定海外银行卡啦! 海外华人更便捷》；' +
      '展开为 支付(df=13) / 付宝(df=5)。',
  },
  {
    alias: 'wechat pay',
    terms: ['微信', '支付'],
    evidence:
      '语料《利好!微信、支付宝可以绑定海外银行卡啦! 海外华人更便捷》' +
      '《收藏!外籍人士微信支付全攻略:绑卡、避坑、限额一文说清》；展开为 微信(df=6) / 支付(df=13)。',
  },
  {
    alias: 'passport',
    terms: ['护照'],
    evidence:
      '语料《外籍小朋友/未成年如何办理一张自己的中国手机卡呢?护照/电话号码》' +
      '《公安出入境工作一:境外人员临时住宿登记(2)轻松学会识别证件信息》；展开为 护照(df=13)。',
  },
  {
    alias: 'contract',
    terms: ['合同'],
    evidence:
      '语料《留学租房合同避坑:关键条款解读 + 押金退还 + 跨国维权证据留存》' +
      '《海外租房避坑指南:美英流程与合同注意事项》；展开为 合同(df=4)。',
  },
  // ⚠️ **交通类别名暂缺**：2026-12-05 补采的交通主题当前只有 1 篇可用文档，
  // 「火车 / 车票 / 高铁 / 闸机」在客户端索引里的 df **全是 1**，「购票」甚至是 0。
  // 按本表第 3 条原则（展开词必须有 ≥2 篇语料支撑），这些词**不能**作实义词，
  // 所以本轮**不收** `train ticket` / `high-speed rail` 之类别名——
  // 收了只会让英文提问「看起来有依据、实际命中不到」，是更坏的失败模式。
  // 等交通主题再扩充到 ≥2 篇后，再把这一组补上。
];

/** 一条别名命中：展开出的中文语料词（二元组级，可直接用于检索匹配）。 */
export interface AliasMatch {
  /** 命中的别名原文。 */
  alias: string;
  /** 展开出的中文语料词。 */
  terms: string[];
}

const patternCache = new Map<string, RegExp>();

/**
 * 别名的匹配正则。
 *
 * - 词边界：`visa` 不会命中 `advisor`，`pay` 不会命中 `paypal`；
 * - 分隔符容忍：`sim card` / `sim-card` / `simcard` 都算命中；
 * - 复数容忍：最后一个词允许带 `s`（`cards` / `accounts`）。
 */
function aliasPattern(alias: string): RegExp {
  const cached = patternCache.get(alias);
  if (cached) return cached;
  const words = alias.split(/\s+/).filter(Boolean);
  const body = words
    .map((word, index) => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return index === words.length - 1 ? `${escaped}(?:s)?` : escaped;
    })
    .join('[\\s._-]*');
  const pattern = new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`, 'i');
  patternCache.set(alias, pattern);
  return pattern;
}

/**
 * 把一个中文词切成语料的**二元组**（与 `text-utils` 的切词口径一致）。
 *
 * 客户端索引就是按二元组建的（「手机卡」在索引里是 `手机` + `机卡` 两个词），
 * 所以展开出来的必须是二元组级别，否则永远匹配不上任何内容。
 */
export function chineseBigrams(term: string): string[] {
  const chars = Array.from(term);
  const result: string[] = [];
  for (let i = 0; i < chars.length - 1; i += 1) {
    const bigram = `${chars[i]}${chars[i + 1]}`;
    if (!result.includes(bigram)) result.push(bigram);
  }
  return result;
}

/** 这次提问命中了哪些别名（以及各自展开成什么）。 */
export function matchAliases(question: string): AliasMatch[] {
  const text = question.toLowerCase();
  const matches: AliasMatch[] = [];
  for (const entry of EN_ALIASES) {
    if (!aliasPattern(entry.alias).test(text)) continue;
    const terms: string[] = [];
    for (const term of entry.terms) {
      for (const bigram of chineseBigrams(term)) {
        if (!terms.includes(bigram)) terms.push(bigram);
      }
    }
    matches.push({ alias: entry.alias, terms });
  }
  return matches;
}

/**
 * 把一次提问里的英文别名展开成中文语料词（去重）。
 *
 * ⚠️ 这**不是**「把英文词变成实义词」：展开出来的中文词仍然要过
 * `fallback.ts` 的「语料实义词门」（客户端索引 df ≥ 2）。
 * 没命中别名的英文词**仍然** df=0、**仍然**不算证据。
 */
export function expandAliasTerms(question: string): string[] {
  const terms: string[] = [];
  for (const match of matchAliases(question)) {
    for (const term of match.terms) {
      if (!terms.includes(term)) terms.push(term);
    }
  }
  return terms;
}

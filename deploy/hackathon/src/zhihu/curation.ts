import type { TaskKnowledge } from './types';

/**
 * 任务 ↔ 知乎知识的**人工策展映射**。
 *
 * 为什么不是纯算法召回：知乎搜索会带回「去意大利办居留」「加拿大手机卡」这类
 * 语义相近但国家不对的结果。比赛演示里一条错引用就毁掉可信度，所以每条任务
 * 由人工确认 2–5 条真正讲「在中国怎么办」的内容，算法召回只用于自由问答兜底。
 *
 * `doc_ids` 顺序即展示权重。留空表示**知乎知识库确实没覆盖**——此时产品会明确
 * 说「没有可靠来源」，而不是编一段。
 */
export const TASK_KNOWLEDGE: TaskKnowledge[] = [
  {
    task_id: 'ut_01',
    label_zh: '确认录取与入学要求',
    label_en: 'Admission & enrollment',
    doc_ids: [
      'zh_-7477408906933764767',
      'zh_7089763984065330911',
      'zh_-1142403829540427017',
    ],
    official: [
      { label: '教育部留学服务中心', url: 'https://www.cscse.edu.cn/', note: '学历学位认证与来华留学服务' },
    ],
  },
  {
    task_id: 'ut_02',
    label_zh: '检查护照有效期',
    label_en: 'Passport validity',
    doc_ids: ['zh_-7477408906933764767', 'zh_9093259059388159782'],
    official: [
      { label: '国家移民管理局', url: 'https://www.nia.gov.cn/', note: null },
    ],
  },
  {
    task_id: 'ut_03',
    label_zh: '核实签证与入境要求',
    label_en: 'Visa & entry requirements',
    doc_ids: [
      'zh_-7477408906933764767',
      'zh_313086995340965126',
      'zh_4849141550221788533',
    ],
    official: [
      { label: '国家移民管理局政务服务平台', url: 'https://s.nia.gov.cn/', note: '签证证件办理的官方入口' },
      { label: '外交部领事服务网', url: 'https://cs.mfa.gov.cn/', note: '境外申请中国签证' },
    ],
  },
  {
    task_id: 'ut_04',
    label_zh: '准备签证申请材料',
    label_en: 'Visa application documents',
    doc_ids: [
      'zh_4849141550221788533',
      'zh_4771443505515111732',
      'zh_7089763984065330911',
      'zh_9093259059388159782',
    ],
    official: [
      { label: '国家移民管理局政务服务平台', url: 'https://s.nia.gov.cn/', note: '材料清单以官方为准' },
    ],
  },
  {
    task_id: 'ut_05',
    label_zh: '递交申请并跟进进度',
    label_en: 'Submit & track',
    doc_ids: ['zh_4849141550221788533', 'zh_9093259059388159782', 'zh_-7477408906933764767'],
    official: [
      { label: '国家移民管理局政务服务平台', url: 'https://s.nia.gov.cn/', note: null },
    ],
  },
  {
    task_id: 'ut_06',
    label_zh: '确认住宿与临时住宿登记',
    label_en: 'Accommodation & registration',
    doc_ids: [
      'zh_5246347774870817941',
      'zh_-205122373753610908',
      'zh_-4621812327670354375',
      'zh_7515977305730873410',
    ],
    official: [
      { label: '国家移民管理局', url: 'https://www.nia.gov.cn/', note: '住宿登记规定' },
    ],
  },
  {
    task_id: 'ut_07',
    label_zh: '确认航班信息',
    label_en: 'Flight details',
    doc_ids: [],
    official: [],
  },
  {
    task_id: 'ut_08',
    label_zh: '规划抵达后交通',
    label_en: 'Airport transfer',
    doc_ids: [],
    official: [],
  },
  {
    task_id: 'ut_09',
    label_zh: '准备通信方式',
    label_en: 'Mobile connectivity',
    doc_ids: [
      'zh_-7841178081413552794',
      'zh_4422752763844399579',
      'zh_5993263529932712115',
    ],
    official: [],
  },
  {
    task_id: 'ut_10',
    label_zh: '准备支付方式',
    label_en: 'Payment setup',
    doc_ids: [
      'zh_1683060109239614999',
      'zh_-1096751548058791243',
      'zh_-6211894020176688867',
      'zh_2454646257173817142',
      'zh_1727164529976959850',
    ],
    official: [
      { label: '中国人民银行 · 外籍来华人员支付指南', url: 'https://www.pbc.gov.cn/', note: null },
    ],
  },
  {
    task_id: 'ut_11',
    label_zh: '出发前检查清单',
    label_en: 'Pre-departure checklist',
    doc_ids: [
      'zh_6801557066149205065',
      'zh_6015667376797527039',
      'zh_-7135040555161211800',
      'zh_-183334468415672691',
    ],
    official: [
      { label: '人力资源和社会保障部', url: 'https://www.mohrss.gov.cn/', note: '勤工助学与实习规定' },
    ],
  },
];

export const TASK_KNOWLEDGE_BY_ID = new Map(TASK_KNOWLEDGE.map((task) => [task.task_id, task]));

/** 高风险任务：答案只能复述社区经验，不得给出规范性结论。 */
export const HIGH_RISK_TASKS = new Set(['ut_03', 'ut_04', 'ut_05']);

/** 自由问答里出现这些词，同样按高风险处理。 */
export const HIGH_RISK_TERMS = [
  '签证',
  '居留',
  '护照',
  '入境',
  '出境',
  '遣返',
  '工作许可',
  '打工',
  '实习',
  '医保',
  '就医',
  '医院',
  '违法',
  '罚款',
  'visa',
  'residence permit',
  'deport',
  'work permit',
  'legal',
];

/**
 * 中文场景教学本地内容（冻结稿 §4.15）。
 * 第一批课程：点餐、结账、问路、出示目的地、校园求助。
 * 只提供中文 / 拼音 / 英文释义；音频、录音与跟读评分均按未来实现功能处理。
 */

export interface ChinesePhrase {
  zh: string;
  pinyin: string;
  en: string;
  scene: { en: string; zh: string };
}

export interface ChineseLesson {
  id: string;
  title: { en: string; zh: string };
  phrases: ChinesePhrase[];
}

export const CHINESE_LESSONS: ChineseLesson[] = [
  {
    id: 'ordering',
    title: { en: 'Ordering food', zh: '点餐' },
    phrases: [
      {
        zh: '我要一碗牛肉面。',
        pinyin: 'Wǒ yào yī wǎn niúròu miàn.',
        en: 'I would like one bowl of beef noodles.',
        scene: { en: 'At the counter', zh: '在柜台点餐' },
      },
      {
        zh: '不要辣。',
        pinyin: 'Bù yào là.',
        en: 'No chili, please.',
        scene: { en: 'Mild / no chili', zh: '不要辣' },
      },
      {
        zh: '大碗，谢谢。',
        pinyin: 'Dà wǎn, xièxie.',
        en: 'A large bowl, thank you.',
        scene: { en: 'Choose a portion', zh: '选择份量' },
      },
    ],
  },
  {
    id: 'checkout',
    title: { en: 'Asking the price', zh: '结账时询问价格' },
    phrases: [
      {
        zh: '这个多少钱？',
        pinyin: 'Zhège duōshao qián?',
        en: 'How much is this?',
        scene: { en: 'Asking the price', zh: '结账时询问价格' },
      },
      {
        zh: '可以扫码付款吗？',
        pinyin: 'Kěyǐ sǎomá fùkuǎn ma?',
        en: 'Can I pay by scanning a QR code?',
        scene: { en: 'Paying', zh: '付款' },
      },
    ],
  },
  {
    id: 'directions',
    title: { en: 'Asking for directions', zh: '问路' },
    phrases: [
      {
        zh: '请问，怎么去火车站？',
        pinyin: 'Qǐngwèn, zěnme qù huǒchē zhàn?',
        en: 'Excuse me, how do I get to the train station?',
        scene: { en: 'Asking for directions', zh: '问路' },
      },
      {
        zh: '坐地铁方便吗？',
        pinyin: 'Zuò dìtiě fāngbiàn ma?',
        en: 'Is the metro convenient?',
        scene: { en: 'Choosing transport', zh: '选择出行方式' },
      },
    ],
  },
  {
    id: 'destination',
    title: { en: 'Showing your destination', zh: '出示目的地' },
    phrases: [
      {
        zh: '这是我要去的地方。',
        pinyin: 'Zhè shì wǒ yào qù de dìfang.',
        en: 'This is where I am going.',
        scene: { en: 'Showing an address to a driver', zh: '给司机看目的地' },
      },
      {
        zh: '请帮我看一下这个地址。',
        pinyin: 'Qǐng bāng wǒ kàn yīxià zhège dìzhǐ.',
        en: 'Please check this address for me.',
        scene: { en: 'Confirming an address', zh: '确认地址' },
      },
    ],
  },
  {
    id: 'campus-help',
    title: { en: 'Asking for help on campus', zh: '校园求助' },
    phrases: [
      {
        zh: '请问，报到处在什么地方？',
        pinyin: 'Qǐngwèn, bàodàochù zài shénme dìfang?',
        en: 'Excuse me, where is the registration desk?',
        scene: { en: 'On campus', zh: '在校园里' },
      },
      {
        zh: '我可以帮助你吗？',
        pinyin: 'Wǒ kěyǐ bāngzhù nǐ ma?',
        en: 'Can I help you?',
        scene: { en: 'Responding politely', zh: '礼貌回应' },
      },
    ],
  },
];

export function getChineseLesson(id: string | undefined): ChineseLesson | undefined {
  return CHINESE_LESSONS.find((lesson) => lesson.id === id);
}

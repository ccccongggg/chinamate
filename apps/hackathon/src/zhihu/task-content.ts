/**
 * 11 项任务的执行清单（步骤 / 材料 / 完成标准）。
 *
 * 为什么放在参赛版里单独一份：主产品的这些内容在 `@cm/task-templates` 的 DSL 里，
 * 由真实后端经规则引擎吐出；参赛版没有后端，演示数据层原本只能给通用占位文案。
 * 那份占位文案会让「知乎知识 → 可执行清单」这个核心主张当场露馅，所以这里按
 * 同一份 PRD 口径重写了一份**面向演示**的内容，并保持双语。
 *
 * 注意：这里只写「怎么做」的程序性动作，不写任何时限、费用、材料法定要求——
 * 那些必须回到官方来源，产品里也统一由官方入口承担。
 */

export interface LocalizedText {
  zh: string;
  en: string;
}

export interface TaskContent {
  steps: LocalizedText[];
  materials: { item: LocalizedText; required: boolean }[];
  criteria: LocalizedText[];
}

export const TASK_CONTENT: Record<string, TaskContent> = {
  ut_01: {
    steps: [
      { zh: '打开录取通知或学校系统，核对专业、入学批次、学号是否一致。', en: 'Open the admission letter or portal and check programme, intake and student ID.' },
      { zh: '记下报到日期、地点、报到截止时间，以及是否需要提前预约。', en: 'Write down the registration date, venue, deadline and whether a booking is needed.' },
      { zh: '保存国际学生办公室的联系人邮箱与电话，出问题先找这个人。', en: 'Save the international office contact - that is who you ask when something goes wrong.' },
    ],
    materials: [
      { item: { zh: '录取通知书', en: 'Admission letter' }, required: true },
      { item: { zh: '护照资料页', en: 'Passport information page' }, required: true },
      { item: { zh: 'JW202 / JW201 表（如适用）', en: 'JW202 / JW201 form (if applicable)' }, required: false },
    ],
    criteria: [
      { zh: '报到时间与地点已记录在应用里。', en: 'Registration time and venue are recorded in the app.' },
      { zh: '已有一个能联系上的学校联系人。', en: 'You have a reachable contact at the school.' },
    ],
  },
  ut_02: {
    steps: [
      { zh: '翻到护照资料页，确认有效期和空白签证页数量。', en: 'Check the validity dates and remaining blank visa pages.' },
      { zh: '确认有效期能覆盖整个学习期，并留出换签/续签的余量。', en: 'Make sure validity covers your whole study period with room for renewals.' },
      { zh: '不足就先联系本国出入境或使领馆换发，别等到入境前。', en: 'If it is short, renew with your own passport authority before departure.' },
    ],
    materials: [
      { item: { zh: '护照原件', en: 'Passport' }, required: true },
      { item: { zh: '护照资料页复印件 2 份', en: 'Two copies of the passport page' }, required: true },
    ],
    criteria: [{ zh: '护照有效期已确认并记录。', en: 'Passport validity is confirmed and recorded.' }],
  },
  ut_03: {
    steps: [
      { zh: '确认自己的签证类型（X1 / X2）和入境口岸，这决定后续流程完全不同。', en: 'Confirm your visa type (X1 / X2) and port of entry - it changes everything downstream.' },
      { zh: '到国家移民管理局或中国驻当地使领馆官网，核对适用于你国籍的最新要求。', en: 'Check the National Immigration Administration or your local Chinese embassy for the rules that apply to your nationality.' },
      { zh: '把来源链接和核对日期记下来。政策会变，凭记忆办事最容易踩坑。', en: 'Record the source link and the date you checked. Rules change; memory is the worst source.' },
    ],
    materials: [
      { item: { zh: '护照与签证页', en: 'Passport and visa page' }, required: true },
      { item: { zh: '录取通知书', en: 'Admission letter' }, required: true },
      { item: { zh: 'JW202 表', en: 'JW202 form' }, required: true },
    ],
    criteria: [
      { zh: '已记录一条官方来源链接与核对日期。', en: 'One official source link and its check date are recorded.' },
      { zh: '已确认签证类型对应的下一步（换居留许可 / 直接入境）。', en: 'The next step for your visa type is confirmed.' },
    ],
  },
  ut_04: {
    steps: [
      { zh: '按官方清单逐项打勾，不要按「别人说」准备。', en: 'Tick items off the official list, not off what someone told you.' },
      { zh: '证件照按官方规格重拍，尺寸和底色不对是最常见的退件原因。', en: 'Get photos to the official spec - wrong size or background is the most common rejection.' },
      { zh: '所有材料扫描一份云端备份，原件和复印件分开放。', en: 'Scan everything to cloud storage and keep originals and copies in separate bags.' },
    ],
    materials: [
      { item: { zh: '护照原件 + 复印件', en: 'Passport + copies' }, required: true },
      { item: { zh: '签证申请表', en: 'Visa application form' }, required: true },
      { item: { zh: '证件照', en: 'ID photos' }, required: true },
      { item: { zh: '录取通知书 / JW202', en: 'Admission letter / JW202' }, required: true },
    ],
    criteria: [{ zh: '官方清单上的每一项都已备齐。', en: 'Every item on the official list is ready.' }],
  },
  ut_05: {
    steps: [
      { zh: '通过官方入口递交或预约，不要找「加急代办」。', en: 'Submit or book through the official channel - skip the "express agents".' },
      { zh: '保留回执编号和查询二维码，截图存本地。', en: 'Keep the receipt number and tracking code, saved offline.' },
      { zh: '按回执上的时间跟进；重复递交不会更快，只会更乱。', en: 'Follow up on the date on the receipt; resubmitting does not speed anything up.' },
    ],
    materials: [
      { item: { zh: '递交回执 / 预约码', en: 'Receipt / appointment code' }, required: true },
      { item: { zh: '材料清单复印件', en: 'Copy of the document checklist' }, required: false },
    ],
    criteria: [{ zh: '已拿到可查询的回执编号。', en: 'You hold a trackable receipt number.' }],
  },
  ut_06: {
    steps: [
      { zh: '先定「住校内还是校外」，这决定你要不要签租房合同。', en: 'Decide on-campus vs off-campus first - it decides whether you sign a lease.' },
      { zh: '校外租房：看房时拍视频，把押金、退租条件、水电费写进合同。', en: 'Off-campus: film the room, and put deposit, exit terms and utilities in the contract.' },
      { zh: '入住后按规定办理临时住宿登记，并把登记表拍照留存。', en: 'Complete the temporary residence registration after moving in and photograph the form.' },
    ],
    materials: [
      { item: { zh: '护照', en: 'Passport' }, required: true },
      { item: { zh: '租房合同 / 宿舍入住单', en: 'Lease or dorm check-in slip' }, required: true },
      { item: { zh: '房东联系方式与房产证明复印件', en: "Landlord contact and a copy of the property certificate" }, required: false },
    ],
    criteria: [
      { zh: '住址已确定，合同或入住单在手。', en: 'Your address is settled and you hold the lease or check-in slip.' },
      { zh: '临时住宿登记已办理。', en: 'Temporary residence registration is done.' },
    ],
  },
  ut_07: {
    steps: [
      { zh: '比价时把行李额度算进去，超额行李费常常比票价差更贵。', en: 'Compare baggage allowance too - excess baggage often costs more than the fare difference.' },
      { zh: '落地时间尽量落在学校接机时段内，或确认当晚能入住。', en: 'Land within the school pickup window, or confirm you can check in that night.' },
      { zh: '行程单存成离线文件，别只存在邮箱里。', en: 'Save the itinerary offline, not only in your inbox.' },
    ],
    materials: [
      { item: { zh: '护照', en: 'Passport' }, required: true },
      { item: { zh: '电子行程单', en: 'E-ticket itinerary' }, required: true },
    ],
    criteria: [{ zh: '航班已出票，落地时间与接机/入住安排对得上。', en: 'Ticket issued and landing time matches pickup or check-in.' }],
  },
  ut_08: {
    steps: [
      { zh: '查清机场到住处的三条路线：地铁、机场大巴、网约车，记下末班车时间。', en: 'Price out three routes - metro, airport bus, ride-hailing - and note the last service.' },
      { zh: '把住处地址截成中英双语图片，给司机看比念地址快。', en: 'Screenshot your address in Chinese and show it - faster than pronouncing it.' },
      { zh: '确认支付方式能用：少量现金 + 已绑卡的移动支付。', en: 'Make sure payment works: some cash plus a linked mobile wallet.' },
    ],
    materials: [
      { item: { zh: '中英双语地址截图', en: 'Bilingual address screenshot' }, required: true },
      { item: { zh: '交通卡 / 已绑卡的手机', en: 'Transit card or phone with a linked card' }, required: true },
    ],
    criteria: [{ zh: '已确定抵达当晚的交通方式。', en: 'Arrival-night transport is decided.' }],
  },
  ut_09: {
    steps: [
      { zh: '机场到达层或市区营业厅都能办卡，带护照做实名登记。', en: 'Airport arrival halls and city stores both sell SIMs; bring your passport for real-name registration.' },
      { zh: '先确认手机支持当地频段，再选套餐（流量为主还是通话为主）。', en: 'Check your phone supports local bands, then pick a data-first or voice-first plan.' },
      { zh: '开卡后当场测试上网和收短信，出问题当场解决。', en: 'Test data and SMS on the spot - fix it before you leave the counter.' },
    ],
    materials: [
      { item: { zh: '护照', en: 'Passport' }, required: true },
      { item: { zh: '手机（建议支持双卡）', en: 'Phone (dual-SIM recommended)' }, required: true },
    ],
    criteria: [{ zh: '手机能上网、能收验证码。', en: 'Data works and you can receive verification codes.' }],
  },
  ut_10: {
    steps: [
      { zh: '先办本地银行卡：多数网点需要护照 + 在读证明 + 本地手机号。', en: 'Open a local bank account first: usually passport, enrolment proof and a local number.' },
      { zh: '用护照完成支付宝 / 微信的实名认证，再绑定银行卡。', en: 'Verify Alipay / WeChat Pay with your passport, then link the bank card.' },
      { zh: '做一笔小额支付测试，确认能扫码也能被扫。', en: 'Run a small test payment both ways: scanning and being scanned.' },
    ],
    materials: [
      { item: { zh: '护照', en: 'Passport' }, required: true },
      { item: { zh: '在读证明 / 录取通知书', en: 'Enrolment proof or admission letter' }, required: true },
      { item: { zh: '住址证明', en: 'Proof of address' }, required: false },
    ],
    criteria: [
      { zh: '银行卡已开通并绑定到移动支付。', en: 'Bank account opened and linked to mobile payment.' },
      { zh: '完成过至少一笔真实支付。', en: 'At least one real payment has gone through.' },
    ],
  },
  ut_11: {
    steps: [
      { zh: '证件、复印件、照片分三个袋子放，别都塞在一个包里。', en: 'Split documents, copies and photos into three bags - never one.' },
      { zh: '确认医疗保险覆盖在华整个学习期，把保单号存进手机。', en: 'Confirm insurance covers your whole stay and save the policy number on your phone.' },
      { zh: '把学校地址、宿舍电话、紧急联系人写成中英双语卡片，随身带一张。', en: 'Put school address, dorm phone and emergency contact on a bilingual card in your pocket.' },
    ],
    materials: [
      { item: { zh: '证件复印件一套', en: 'One full set of document copies' }, required: true },
      { item: { zh: '保险单', en: 'Insurance policy' }, required: true },
      { item: { zh: '紧急联系人卡片', en: 'Emergency contact card' }, required: false },
    ],
    criteria: [{ zh: '出发前清单全部勾完。', en: 'The pre-departure list is fully ticked off.' }],
  },
};

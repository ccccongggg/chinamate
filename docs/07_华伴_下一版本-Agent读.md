# 华伴 ChinaMate · 下一版本需求规格（Agent 执行版）

| 字段 | 值 |
|---|---|
| 文档类型 | 需求规格（Spec for Agent），非人类营销文档 |
| 版本 | v1.0 |
| 基线日期 | 2026-12-08 |
| 上游输入 | `下一版本内容.txt`（用户口述，4 个诉求点） |
| 本文档地位 | 本文件是下一版本的**唯一需求来源**。与 `下一版本内容.txt` 冲突时，以本文件为准；与 `00_PRD_V1.0` 冲突时，以本文件为准（本文件更新） |
| 读者 | 编码 Agent、产品 Agent、文档 Agent |

---

## 0. 如何消费本文档（Agent 必读）

1. **先读第 1、2 节**。第 1 节是现状事实，第 2 节是不可违反的硬约束。跳过这两节直接动手，视为违规。
2. 需求以 `R{x}.{y}` 编号。每条需求都带**验收标准（AC）**。完成一条就勾一条，不允许批量声称"已完成"。
3. 遇到信息缺失，**不要猜、不要编**。查第 8 节「待裁定项」；仍无答案则停下并向人提问，同时在产出物中标记 `BLOCKED: {原因}`。
4. 第 7 节规定执行阶段与停点。**停点处必须等人确认后才能继续**。
5. 原始口述与需求的转译对照见第 9 节。若认为转译有偏差，改第 9 节并同步提 Issue，不要静默改需求。

---

## 1. 现状基线（事实，不是要求）

Agent 动手前必须承认以下事实，任何方案都要与之一致。

### 1.1 技术栈

| 层 | 现状 |
|---|---|
| 前端 | Next.js App Router + React + MUI（`apps/web`），PWA（有 `manifest.ts`） |
| 国际化 | `next-intl`，`locales = ['en','zh']`，`defaultLocale = 'en'`，`localePrefix: 'always'` |
| 后端 | NestJS 风格模块化（`apps/api/src/modules/*`），仓储层有 memory / postgres 两套实现 |
| 契约 | `packages/contracts`（zod schema 单一事实源） |
| 任务模板 | `packages/task-templates`（11 个模板） |
| 持久化 | 当前演示版数据存手机本地；Postgres 数据层作为第二步迭代 |
| 包管理 | pnpm monorepo（`@cm/web`、`@cm/api`、`@cm/contracts`…） |

### 1.2 已有能力（可直接复用，禁止重写）

| 能力 | 位置 | 说明 |
|---|---|---|
| 新人问答引导 | `apps/web/src/features/onboarding/OnboardingFlow.tsx` | 已有 3 步问答，可跳过，草稿本地留存，提交后 `generatePlan` |
| 任务详情页 | `apps/web/src/features/task-detail/TaskDetailScreen.tsx` | 已有固定渲染顺序：标题 → 为什么 → 适用性 → 步骤 → 材料 → 官方来源 → AI 协助 → 状态操作 |
| 任务状态机 | `packages/contracts/src/tasks.ts` | `needs_confirmation / to_do / in_progress / completed / not_applicable`，**已冻结** |
| 三态适用性 | `packages/contracts/src/plans.ts` | `applies / not_applies / needs_confirmation` |
| AI 助手 | `apps/web/src/app/[locale]/(app)/help/page.tsx` | 全屏对话页，三态回答 + `needs_confirmation` |
| 底栏 4 项 | `apps/web/src/ui/BottomNav.tsx` | 首页 / 任务 / 探索 / 我的 |

### 1.3 尚未存在的能力（本版本从零建设）

- 启动闪屏动画（Splash）：**无**
- 品牌 Welcome 页：**无**
- 支付 / 会员 / 配额：**无任何代码**
- 地图 / 地理定位 / 网点数据：**无**
- 任务步骤的可勾选粒度：**无**（当前 `steps` 只是纯文本列表）

### 1.4 视觉与语言基线（硬性）

- **界面默认语言必须是英文。** 中文是切换项。任何新增页面若中文为默认，即为缺陷。
- 视觉以《华伴 ChinaMate 页面视觉稿 V1》为唯一基线。禁止用"MUI 默认密集列表"交付。若视觉稿未提供某新页面，按既有页面的间距、圆角、色彩 token 推导，并在产出中说明推导规则。
- 复用 `apps/web/src/ui/theme.ts` 与 `colors.ts` 的 token，禁止硬编码色值。

---

## 2. 全局硬约束（违反即回滚）

### 2.1 数据真实性

| ID | 约束 |
|---|---|
| C-01 | **禁止幻觉官方数据。** 任何地址、电话、营业时间、费用、预约规则、证件清单，必须携带 `sourceUrl` 与 `verifiedAt`。二者任一为空时，该字段置 `null`，UI 显示"信息待核实 / Unverified"，**不得用推测值填充**。 |
| C-02 | 数据字段一律区分 `verified` 与 `estimated`。`estimated` 值必须在 UI 上可见标记，且不得用于"距离最近"的排序依据。 |
| C-03 | 新增的官方数据必须经人工复核后才可标记 `verified`。Agent 只能产出 `estimated` + `sourceUrl` 草案。 |

### 2.2 安全与合规

| ID | 约束 |
|---|---|
| C-04 | **会员权益必须服务端校验。** 禁止仅依赖 `localStorage` / 前端状态判断是否会员。前端只能做展示，`/api/*` 必须独立验权。 |
| C-05 | 支付私钥、`APPID`、支付宝公钥等凭据只能存在于服务端环境变量（`.env`，已被 gitignore）。**禁止写入前端代码、仓库、客户端 bundle**。 |
| C-06 | 支付回调必须验签 + 幂等。同一 `out_trade_no` 重复通知不得重复发货（重复开通会员 / 重复加额度）。 |
| C-07 | 上线真实收款前必须先通过沙箱全链路验证，并在文档中记录验证时间与单号。未完成沙箱验证不得切生产网关。 |
| C-08 | 不做「核心任务信息付费墙」。见 C-15。 |

### 2.3 架构与兼容

| ID | 约束 |
|---|---|
| C-09 | `TaskStatus` 枚举值不得增删改。允许新增**字段**，不允许改**状态机**。 |
| C-10 | 契约变更必须改 `packages/contracts`，并同步 `apps/api` 与 `apps/web`；禁止前端私自定义类型。 |
| C-11 | 不新增第三语言（本版只 en / zh）。 |
| C-12 | 不替换 MUI，不引入第二套 UI 框架或 CSS-in-JS 方案。 |
| C-13 | 所有新增文案必须同时写入 `en` 与 `zh` 两个 messages 文件，key 路径一致。禁止硬编码可见文案。 |
| C-14 | 所有动效必须支持 `prefers-reduced-motion: reduce` 降级为静态。 |
| C-15 | 免费用户必须能看到完整任务信息（地址、证件、话术、来源）。付费只买"更多次数 / 更多能力 / 更多城市"，**不买"能不能看到"**。 |
| C-16 | 演示版数据仍在手机本地时，会员到期时间、剩余额度必须可由服务端下发覆盖，防止改本地时间白嫖后又无法演示。 |

### 2.4 工程质量

| ID | 约束 |
|---|---|
| C-17 | 交付前必须过 `pnpm typecheck` 与 `pnpm check:demo`。 |
| C-18 | 新增文件路径遵循既有约定：页面在 `apps/web/src/app/[locale]/(app)/`，业务组件在 `apps/web/src/features/{feature}/`，通用组件在 `apps/web/src/ui/`。 |
| C-19 | 每个需求完成必须能独立演示（可点开、可走通），禁止"代码写了但入口没接"。 |

---

## 3. R1 · 启动动画与新人引导

### 3.1 用户价值

第一印象决定外国用户是否信任这个 App。需要在 6 秒内传递三件事：这是给来华外国人的、它懂我刚落地的手足无措、它现在就要帮我做事。

### 3.2 路径定义（已决策，不再讨论）

```
① 冷启动
   ↓
② Splash（图标动画 + 品牌字）      最短 900ms / 最长 1800ms，可点击跳过
   ↓
③ 判定分流（读本地标记 profile.onboardedAt）
   ├─ 已有 → 直接进 ⑦ 首页
   └─ 首次 → 进 ④
   ↓
④ Language Gate（语言闸门）        预选 English，一键确认即可继续
   ↓
⑤ Welcome 轮播（3 屏，可跳过）
   ↓
⑥ 建档问答（复用现有 OnboardingFlow 3 步）→ generatePlan
   ↓
⑦ 首页（带"首任务"高亮）
```

**关键决策（不要自行更改）**

| 决策点 | 结论 | 理由 |
|---|---|---|
| Splash 是否等待数据加载 | **否**。Splash 与数据请求并行，动画结束即走 | 避免网络慢时用户被动画困住 |
| 语言选择放第几步 | 在 Welcome **之前** | 后面所有文案都要用对语言，先定语言才不会返工 |
| Welcome 放 1 屏还是 3 屏 | **3 屏**，每屏一句话 + 一个动作 | 单屏信息过载，3 屏可讲完"你是谁/帮你做什么/现在开始" |
| 是否强制看完 | 否，右上角 Skip，第 3 屏才有主 CTA | 降低流失 |
| 老用户是否重看 | 否。`profile.onboardedAt` 存在即跳过 ④⑤⑥ | — |
| 是否可重看引导 | 是。`/settings` 加"Replay intro"入口 | 便于演示与录屏 |

### 3.3 逐屏规格

#### ③ Splash

| 项 | 规格 |
|---|---|
| 时长 | 最短 900ms，最长 1800ms；点击任意处立即跳过 |
| 动画 | 图标从 scale(0.86) + opacity 0 起，600ms ease-out 到 1.0；品牌字 200ms 后 fade+上移 8px |
| 背景 | 使用 theme 主色的渐变，禁止纯黑 |
| 文案 | 仅品牌名 `ChinaMate` + 一行 tagline，tagline 走 i18n（`splash.tagline`） |
| 技术 | 必须在 `apps/web/src/app/[locale]/(app)/layout.tsx` 之上，但**不得阻塞首屏可交互**；用 sessionStorage 标记 `splashShown`，同会话内返回不再播 |
| 降级 | `prefers-reduced-motion` → 纯静态品牌页 600ms 后自动过 |

#### ④ Language Gate

| 项 | 规格 |
|---|---|
| 呈现 | 全屏，标题英文（此刻语言未定，标题必须**双语并列**：`Choose your language / 选择语言`） |
| 选项 | English（默认高亮）/ 中文 / *更多语言 disabled 占位* |
| 交互 | 点选即生效并前进；切换后 URL locale 前缀同步（`/en` ↔ `/zh`） |
| 存储 | 写入 cookie（next-intl 已有机制）+ `profile.locale` |
| AC | 选 English 后，Welcome 与后续全部文案为英文；刷新后仍为英文 |

#### ⑤ Welcome 轮播（3 屏）

统一结构：大插画区（上 55%）+ 标题 + 一句说明 + 页码点 + 主 CTA。

| 屏 | 英文标题 | 中文标题 | 说明（英文，一句话） | CTA |
|---|---|---|---|---|
| 1 | Welcome to China | 欢迎来到中国 | You just landed. There are about 8 things to set up — we'll walk you through each one. | Continue |
| 2 | We tell you exactly what to do | 我们告诉你具体怎么做 | Which office, which documents, what to say at the counter — in Chinese, ready to show. | Continue |
| 3 | Start with the first step | 从第一步开始 | It takes about 15 minutes. Let's get your SIM card today. | Get started |

- 插画资源要求：SVG 或轻量 WebP，单张 ≤ 120KB；不使用视频。
- 页码可点击跳转；第 1 屏左滑/右侧留白，第 3 屏才有 Skip 消失。
- AC：3 屏内容全部走 i18n key（`welcome.s1.title` …），无硬编码。

#### ⑥ 建档问答

复用 `OnboardingFlow`，**不重写**。新增要求：

- 进入时顶部展示进度（3 步已有 `LinearProgress`，保留）。
- 第 3 步提交成功后，**不直接跳首页**，而是跳第 3.4 节的「首任务激活页」。
- 建档失败时保留输入可重试（已有行为，保留）。

### 3.4 首任务激活（新增，衔接 R2）

引导结束不等于开始使用。必须把用户"推"到第一个任务：

- 落地即显示一张「Your first step」卡：默认是 SIM 卡任务（若 `profile` 显示已办则降级为银行卡 / 住宿登记）。
- 卡片含：任务名、预计耗时、一句话为什么现在做、`Start` 按钮。
- AC：点击 `Start` 直达 `/tasks/{id}`，且该任务状态从 `to_do` 变更 `in_progress`。

### 3.5 埋点（用于参赛材料讲数据）

必须记录以下事件，仅本地 + 匿名，不上传个人身份信息：

| 事件 | 参数 |
|---|---|
| `splash_shown` / `splash_skipped` | `durationMs` |
| `language_selected` | `locale` |
| `welcome_viewed` | `screenIndex` |
| `welcome_completed` / `welcome_skipped` | — |
| `onboarding_submitted` | `stepsSkipped` |
| `first_task_started` | `taskId`, `elapsedMsSinceLaunch` |

### 3.6 验收标准（R1 全部 AC）

- [ ] AC-R1-1 首次冷启动完整走完 ②→⑦，全程无白屏、无英文中文混排错乱
- [ ] AC-R1-2 第二次冷启动直接进首页，无 Splash 以外的中间页
- [ ] AC-R1-3 Splash 在慢网（Chrome DevTools Slow 3G）下仍 ≤ 1800ms 退出
- [ ] AC-R1-4 `prefers-reduced-motion` 开启后无任何位移/缩放动画
- [ ] AC-R1-5 切换语言后刷新，方向与文案保持
- [ ] AC-R1-6 `/settings` 可重看引导，且不覆盖已有 profile
- [ ] AC-R1-7 全部新增文案在 `en`/`zh` 两份 messages 中 key 对齐（可写脚本校验）

### 3.7 不做（本版明确排除）

- 不做账号注册登录（本版仍为本地 profile）
- 不做多语言自动识别（浏览器语言仅作**预选**，需用户确认）
- 不做 Splash 期间的后台预加载进度条（增加复杂度，收益低）

---

## 4. R2 · 任务执行指引升级 + 完成庆祝

> 本节是本版本**最高价值、也最容易出错**的部分。原文诉求是"细致指引"与"庆祝动画"，但真正的工程难点是：**把一句话任务变成可执行的现场剧本，且不编造任何官方信息。**

### 4.1 需求拆分

原文第 2 点实际包含 5 个子能力，必须逐一实现：

| 子需求 | 原文表述 | 工程化定义 |
|---|---|---|
| R2.1 去哪儿办 | 按照指引和地图地址，去最近的地方办理 | `venue` 结构化对象 + 距离计算 + 地图跳转 |
| R2.2 地址多清晰 | 明确具体地址在哪里 | 中文地址（给司机看）+ 英文地址（自己看懂）+ 经纬度 |
| R2.3 是否预约 | 需不需要预约 | `appointment` 对象，含渠道、步骤、提前期 |
| R2.4 带什么证件 | 要带什么证件 | `documents[]`，含必需/可选、注意事项 |
| R2.5 说什么话 | 跟那里的人说些什么 | `dialogueScript[]`，中英对照 + 拼音，可放大给店员看 |
| R2.6 逐项勾选完成 | 我每完成一项点一下"完成" | 步骤从纯文本升级为可勾选 checklist，带本地进度 |
| R2.7 庆祝反馈 | 好的庆祝动画 + 激励文案 | 三级反馈：步骤级 / 任务级 / 里程碑级 |

### 4.2 数据契约变更（`packages/contracts`）

新增类型（示意，字段名以此为准）：

```ts
/** 可本地化文本：两种语言都必须有，缺一视为数据缺陷。 */
type LocalizedText = { en: string; zh: string };

interface TaskVenue {
  kind: 'store' | 'service_center' | 'campus_office' | 'online';
  name: LocalizedText;
  /** 中文地址，必填：给出租车司机 / 前台看。 */
  addressZh: string;
  /** 英文地址，可选：用户自己认路。 */
  addressEn?: string;
  geo?: { lat: number; lng: number };
  hours?: string;                    // 如 "Mon–Sat 09:00–18:00"
  nearestHint?: LocalizedText;        // "About 12 min by taxi from your campus east gate"
  appointmentUrl?: string;
  phone?: string;
  /** 数据可信度，见 C-01/C-02。 */
  verification: {
    status: 'verified' | 'estimated' | 'unverified';
    sourceUrl?: string;
    verifiedAt?: string;             // ISO date
  };
}

interface TaskAppointment {
  required: boolean;
  channel?: 'app' | 'phone' | 'wechat' | 'walk_in';
  howTo?: LocalizedText;
  leadTimeDays?: number;             // 建议提前几天
}

interface TaskDocument {
  item: LocalizedText;
  required: boolean;
  note?: LocalizedText;
  tip?: LocalizedText;               // "Passport must be valid for 6+ months"
}

interface DialogueLine {
  stage: 'greeting' | 'request' | 'handover' | 'question' | 'closing';
  zh: string;                        // 现场给店员看
  pinyin?: string;                   // 帮用户念出来
  en: string;                        // 用户理解含义
}

interface TaskGuide {
  venue?: TaskVenue;
  appointment?: TaskAppointment;
  documents: TaskDocument[];
  dialogueScript: DialogueLine[];
  durationMin?: { min: number; max: number };
  costEstimate?: { min: number; max: number; currency: 'CNY'; note?: LocalizedText };
  pitfalls?: LocalizedText[];        // 常见坑：如"拍照不合格要重排"
  /** 步骤升级为可勾选。原有 steps 字段保留用于兼容，guide.checklist 为准。 */
  checklist?: Array<{ id: string; order: number; text: LocalizedText; optional?: boolean }>;
}
```

变更约束：

- `TaskDetail` **新增可选字段** `guide?: TaskGuide`。不删除旧 `steps` / `materials`，旧模板无 `guide` 时按原样渲染（向后兼容，C-10）。
- 至少为 **SIM 卡（电话卡）** 与 **银行卡** 两个模板补齐完整 `guide`，作为样板。
- 模板数据存放于 `packages/task-templates/src/templates/`，与既有 11 模板结构一致。

### 4.3 任务详情页信息架构（新顺序）

在既有固定顺序中插入 `guide`，调整为：

```
标题与优先级
→ 为什么需要做
→ 适用性（三态）
→ 【新】Where to go（地点卡：名称/中英地址/营业时间/距离/导航按钮/可信度标记）
→ 【新】Do I need an appointment（预约卡：需要/不需要 + 怎么约）
→ 【新】What to bring（证件清单卡：必需标红点，含 tips）
→ 【新】What to say（话术卡：5 句，中英对照 + 拼音 + 单句"放大给店员看"）
→ 步骤 checklist（可勾选，替代原纯文本列表）
→ 材料
→ 官方来源
→ AI 协助（"问问助手"直达 /help 并带入此任务上下文）
→ 状态操作（完成 / 不适用 / 需确认）
```

UI 要求：

| 项 | 要求 |
|---|---|
| 地点卡 | 中文地址字号不小于正文、可长按复制；导航按钮至少给 **高德**（`https://uri.amap.com/marker?position={lng},{lat}&name={name}`）与 **Apple/Google Maps** 通用链接 |
| 可信度 | `verified` 显示"Verified {Month Year}"；`estimated` / `unverified` 显示黄色"Unverified — confirm on site"，且**不可用于距离排序** |
| 话术卡 | 每句一行：中文大字 + 拼音小字 + 英文释义；右侧"Show to staff"按钮 → 全屏纯中文大字号卡片 |
| checklist | 勾选状态本地持久化（key: `cm:task:{id}:checked`），刷新不丢；全部勾选后才高亮主"完成"按钮（不强制，允许直接完成） |
| 距离 | 有 `geo` + 用户授权定位 → 计算直线距离并显示"约 X km"；无定位 → 显示 `nearestHint` 文案，不显示虚假距离 |

### 4.4 三级庆祝反馈

| 级别 | 触发 | 表现 | 时长 |
|---|---|---|---|
| L1 步骤级 | 勾选一个 checklist 项 | 勾选框描边动效 + 进度环推进 + 轻微震动（`navigator.vibrate(30)`，支持则调用） | ≤ 300ms |
| L2 任务级 | 点击"完成"，状态 → `completed` | 卡片对折/盖章动效（Stamp），任务卡盖上 "DONE" 印章；顶部 toast | ≈ 900ms |
| L3 里程碑级 | 完成任务属于里程碑组 | 全屏庆祝：轻量 confetti（≤ 60 粒，CSS/Canvas，禁用大库）+ 主文案 + 副文案 + "下一步"CTA | ≈ 2500ms，可点跳过 |

**里程碑定义（本版 4 个）**

| ID | 条件 | 主文案（EN） | 副文案（ZH） |
|---|---|---|---|
| M1 | 完成第 1 个任务 | You've taken your first real step into China. | 你已经完成了来到中国的第一步。 |
| M2 | SIM 卡类任务全部完成 | You're connected. Now China can reach you. | 你有号码了，这座城市开始能找到你。 |
| M3 | 住宿 + 银行卡完成 | The paperwork is done. You actually live here now. | 手续都办完了，你在这里真的住下来了。 |
| M4 | 全部 to_do 清零 | Nothing left on the list. China doesn't feel foreign anymore. | 清单清空了。中国，已经不算陌生了。 |

- 文案必须走 i18n：`celebration.m1.title` / `celebration.m1.subtitle`。
- **禁止使用"太棒了！""你真厉害！"式空泛夸奖**，必须锚定具体进展（写进 code review checklist）。
- L3 必须可跳过，且同一里程碑只触发一次（记录 `milestone:{id}:seen`）。

### 4.5 距离与定位降级策略（必须实现，否则 Agent 会卡死）

```
用户已授权 geolocation
  → 计算与 venue.geo 的球面距离，按距离升序展示候选网点（仅 verified 的参与排序）

用户未授权 / 拒绝 / 超时（3s）
  → 不弹二次骚扰弹窗
  → 展示 venue.nearestHint（模板预置文案："from your campus, about 12 min by taxi"）
  → 导航按钮仍可用（传 venue 坐标，不传用户坐标）

venue.geo 缺失
  → 隐藏距离，仅展示地址；文案降级为"Ask your RA or check the map app"
```

### 4.6 验收标准（R2）

- [ ] AC-R2-1 SIM 卡任务详情页完整呈现 4 个新卡片（地点/预约/证件/话术），英文界面无中文泄漏（话术卡的中文是刻意设计，除外）
- [ ] AC-R2-2 话术卡"Show to staff"进入全屏中文大字，可一键退出
- [ ] AC-R2-3 checklist 勾选后刷新页面状态保持
- [ ] AC-R2-4 完成第 1 个任务触发 M1 全屏庆祝，文案为中英对应；再次进入不重复触发
- [ ] AC-R2-5 拒绝定位权限后，页面不报错、不显示距离、仍显示 `nearestHint`
- [ ] AC-R2-6 无 `guide` 的旧模板任务详情页渲染与原版一致（回归）
- [ ] AC-R2-7 任一 `verification.status !== 'verified'` 的地点卡显示 Unverified 标记且不参与距离排序
- [ ] AC-R2-8 `prefers-reduced-motion` 下 L3 直接用静态卡片替代 confetti

### 4.7 不做

- 不做实时公交/步行导航（只做跳转外部地图）
- 不做网点库存/排队实时状态
- 不做用户 UGC 点评

---

## 5. R3 · 支付宝支付 + 会员体系

> 前置说明：本节涉及真实资金，**必须先沙箱、后生产**。赛事提交要求需以官方文档核对（见 8.2），本文档不预设赛制细节。

### 5.1 支付技术链路（Web / PWA）

| 环节 | 方案 | 约束 |
|---|---|---|
| 接入产品 | 手机网站支付 `alipay.trade.wap.pay`；桌面浏览器走 `alipay.trade.page.pay` | 若赛事要求支付宝小程序壳，另建壳页调 `my.tradePay`，接口层复用同一订单服务 |
| 签名 | RSA2（SHA256WithRSA），**服务端**签名 | 私钥仅服务端 env（C-05） |
| 下单 | `POST /api/billing/orders` → 返回 `orderId` + 支付跳转表单/URL | 前端不接触签名串 |
| 同步返回 | `return_url` → 前端轮询订单状态 | **同步返回不作为支付成功凭证** |
| 异步通知 | `notify_url` → 验签 + 校验 `app_id`/`seller_id`/`total_amount` + 幂等 | 必须返回纯文本 `success`，否则支付宝重推 |
| 状态机 | `created → paying → paid → (refunded / closed)` | 与 `TaskStatus` 无关，独立枚举 |
| 幂等 | `out_trade_no` 唯一索引；同一单重复通知只发货一次 | C-06 |
| 超时关单 | 未支付 15 分钟自动 `closed`，释放优惠 | — |

**新增后端资产（示意）**

```
apps/api/src/modules/billing/
  orders.service.ts        # 下单/查单/关单/退款
  alipay.gateway.ts        # 签名、验签、网关调用（沙箱/生产可切）
  entitlements.service.ts  # 会员权益计算与下发
  quota.service.ts         # 配额原子扣减
packages/contracts/src/billing.ts
```

**订单表最小字段**：`id / userId / planId / outTradeNo / amount / currency / status / alipayTradeNo / paidAt / rawNotify(加密存储) / createdAt`

### 5.2 会员与普通用户的差异（8 类，按"能力 / 效率 / 内容 / 身份"分层）

原文只提"无限次 AI 问答"，单点不足以支撑定价。以下为完整差异矩阵，**建议全部落地，至少落地前 6 项**：

| # | 维度 | 免费用户 | 会员（ChinaMate Plus） | 类型 |
|---|---|---|---|---|
| 1 | AI 问答次数 | 30 次 / 月，重置于每月 1 日 | 无限（fair-use 每日 200 次防滥用） | 能力 |
| 2 | 多模态识别 | 5 次 / 月（拍证件、拍菜单、拍路牌） | 无限 | 能力 |
| 3 | 对话上下文 | 保留 5 轮 | 保留 30 轮 + 跨会话记忆 | 能力 |
| 4 | 语音陪说 | 不可用 | 可用（听店员说什么 / 念话术给店员听） | 能力 |
| 5 | 响应优先级 | 标准队列 | 优先队列 | 效率 |
| 6 | 导出 | 不可导出 | 导出 PDF 清单 + 订阅日历（.ics） | 效率 |
| 7 | 城市与场景 | 就读城市 + 11 个基础模板 | 全部城市包 + 全部场景模板（租房、就医、报税、续签…） | 内容 |
| 8 | 人工兜底 | 无 | 每月 1 次「学长学姐 / 顾问」1v1 咨询券 | 内容 |
| 9 | 身份与服务 | 标准 | 会员标识 + 专属客服通道 + 线下活动优先报名 | 身份 |

**定价建议（待裁定，见 8.1）**：¥19 / 月、¥99 / 半年、¥168 / 年。学生身份首月 ¥9.9。

**必须遵守的产品原则**

- C-15：地址、证件、话术、官方来源**永远免费可见**。会员卖的是"更多次数、更深能力、更多城市"，不是"关键信息解锁"。
- **纠正原始表述**：原文"非会员需要自己去接 API"在产品上不成立（普通用户不会配置 API Key）。正确机制是：免费额度用尽 → 友好提示 + 升级引导 + 次日/次月恢复，绝不出现"请自行接入 API"。

### 5.3 配额执行规则

| 规则 | 定义 |
|---|---|
| 计数单位 | 按「用户消息轮次」计 1 次（同一次 AI 回答内的追问不重复计） |
| 扣减时机 | 成功返回答案后扣减；失败/超时**不扣** |
| 原子性 | 服务端 Redis/DB 原子自减，禁止"先读后写" |
| 超额响应 | HTTP `402` + `{ code: 'QUOTA_EXCEEDED', resetAt, upgradeUrl }` |
| 前端提示 | 剩余 ≤ 3 次时顶部提示条；用尽时弹层（不阻断浏览任务信息） |
| 会员校验 | 每次请求服务端校验 `entitlements`，不信任前端（C-04） |

### 5.4 验收标准（R3）

- [ ] AC-R3-1 沙箱环境完成一笔支付 → 订单变 `paid` → 会员权益生效 → 刷新页面仍为会员
- [ ] AC-R3-2 同一 `out_trade_no` 连续推送 3 次通知，权益只加一次
- [ ] AC-R3-3 前端篡改 localStorage 为"会员"，直接调 `/api/assistant/ask` 仍被按免费额度限制
- [ ] AC-R3-4 免费用户用尽 30 次后，第 31 次返回 402 且 UI 出现升级引导，任务详情页仍可正常浏览
- [ ] AC-R3-5 私钥不出现在任何前端 bundle（构建产物 grep 校验）
- [ ] AC-R3-6 未支付订单 15 分钟后状态为 `closed`
- [ ] AC-R3-7 会员过期后，权益降级为免费，历史数据不丢

### 5.5 必须在文档中留痕的信息

| 项 | 值 | 状态 |
|---|---|---|
| 支付宝 APPID | — | 待提供 |
| 应用私钥 | — | 待提供（仅 env） |
| 支付宝公钥 | — | 待提供 |
| 沙箱验证时间 / 单号 | — | 待填写 |
| 生产上线审批人 | — | 待填写 |

---

## 6. R4 · 参赛材料矩阵（一次做全，多赛复用）

### 6.1 核心机制：单一事实源（SSOT）

> 五份材料最大的风险不是写得不好，而是**互相矛盾**（PPT 说 11 个模板，方案书写 10 个；一页纸说 30 次配额，路演讲无限）。

强制规则：

1. 建立 `docs/facts/product-facts.yaml` 作为**唯一事实源**，包含：产品一句话、目标用户画像、核心数字（模板数、任务数、语言数、配额、定价）、竞品对照、里程碑、团队。
2. 所有材料中的数字与表述必须从 `facts.yaml` 取值。**禁止在材料里手写数字。**
3. 修改任何事实 → 先改 `yaml` → 再重新生成/校对全部材料。
4. 每份材料文末附「事实版本：vX.Y · 生成于 YYYY-MM-DD」。

### 6.2 材料清单与规格

| # | 材料 | 文件名 | 读者 | 规格 | 依赖 |
|---|---|---|---|---|---|
| 1 | 产品方案（PRD 精简版） | `01_产品方案.docx` / `.pdf` | 评委、投资人、校内评审 | 20–28 页；含问题、用户、方案、架构、路线图、风险 | facts + PRD V1 |
| 2 | 路演 PPT | `02_路演.pptx` | 现场 5–8 分钟路演 | 12–15 页；每页一个论点；含 3 张产品实拍/截图 | 材料 1 |
| 3 | 技术方案 | `03_技术方案.docx` | 技术评委 | 12–18 页；架构图、数据契约、状态机、AI 链路、支付链路 | 代码仓库 |
| 4 | 一页纸简介 | `04_一页纸.pdf` | 快速筛选、赞助方 | 单页 A4，双栏；一句话 + 3 个数字 + 二维码 | facts |
| 5 | 用户手册（英文） | `05_User_Guide_EN.pdf` | 真实外国学生 | 8–12 页；图文步骤，覆盖 R1/R2 全路径 | 产品实际界面 |
| 6 | 演示脚本 | `06_Demo_Script.md` | 演示者本人 | 3 分钟逐句台词 + 点击路径 + 兜底话术（断网/失败） | 产品实际界面 |
| 7 | 提交材料包 | `submit/` | 各赛事平台 | 按平台要求裁剪命名与页数 | 上列全部 |

### 6.3 各材料的关键内容要求

**材料 1 · 产品方案**必须回答的 7 个问题（缺一不合格）：
1. 谁的什么痛？（给出具体人物 + 具体一天）
2. 现有解法为什么不行？（不是"没人做"，而是"做了但不到位"）
3. 你的解法凭什么更好？（可验证的差异，不是形容词）
4. 为什么是你做？（团队/资源/时机）
5. 怎么运转？（AI + 数据 + 人的分工）
6. 怎么赚钱？（免费/付费边界，见 C-15）
7. 风险是什么？（官方数据准确性、政策、竞争）

**材料 2 · 路演 PPT** 页面结构（15 页）：
封面 → 一句话 → 痛点场景（真实叙事）→ 现有方案缺陷 → 产品演示（3 屏截图）→ 核心创新（细致指引 + 可信度标记）→ 技术架构（一页）→ AI 能力 → 商业模式 → 增长路径 → 竞品矩阵 → 里程碑 → 团队 → 愿景 → 尾页 CTA

**材料 6 · 演示脚本** 必须包含：
- 3 分钟主路径：Splash → Welcome → 建档 → 首任务 → 地点/证件/话术卡 → 勾选 → 完成庆祝（M1）
- 断网兜底话术
- 若支付环节出问题，如何用"沙箱已跑通，此处为生产环境审批中"平稳过渡

### 6.4 验收标准（R4）

- [ ] AC-R4-1 `product-facts.yaml` 存在，且材料中每个数字都能在 yaml 中找到对应键
- [ ] AC-R4-2 五份材料中的模板数、任务数、配额、定价完全一致（脚本可校验）
- [ ] AC-R4-3 每份材料有目录与页码（PDF）
- [ ] AC-R4-4 路演 PPT 在 16:9 且无溢出、无默认模板感（不出现未改的占位符）
- [ ] AC-R4-5 英文用户手册无中式英语，术语与 App 内一致（如 `checklist`、`Verified`）
- [ ] AC-R4-6 演示脚本可在 3 分钟内念完（实测计时）

---

## 7. Agent 执行协议

### 7.1 阶段与顺序

| 阶段 | 内容 | 依赖 | 产出 DoD |
|---|---|---|---|
| P0 | 盘点基线 | 无 | 输出一份现状核对表：确认第 1 节事实是否仍成立；不成立则先更新第 1 节 |
| P1 | 契约与数据 | P0 | `contracts` 新增 `guide` / `billing` 类型；SIM 卡 + 银行卡模板补全；`pnpm typecheck` 通过 |
| P2 | R2 指引 UI | P1 | 任务详情 4 卡 + checklist 上线；AC-R2-1~8 全绿 |
| P3 | R1 启动引导 | P0（可与 P2 并行） | Splash → Language → Welcome → 首任务激活；AC-R1-1~7 全绿 |
| P4 | R2 庆祝反馈 | P2 | 三级反馈 + 4 个里程碑；AC-R2-4 通过 |
| P5 | R3 支付会员 | P1 + 外部凭据 | 沙箱跑通；AC-R3-1~7 全绿；**无凭据时停在 5.5 并标记 BLOCKED** |
| P6 | R4 材料 | P0–P5 | 五份材料 + facts 校验通过；AC-R4-1~6 全绿 |

**并行建议**：P2 与 P3 互不依赖，可并行；P5 因等待外部凭据，可与 P6 的材料搭骨架并行（先写不含支付截图的版本）。

### 7.2 必须停下来问人的停点

| 停点 | 触发条件 |
|---|---|
| S1 | 需要支付宝 APPID / 私钥 / 公钥（P5 之前） |
| S2 | 需要真实网点地址与预约规则（P1 填 `verified` 之前） |
| S3 | 需要视觉稿确认新页面（Splash / Welcome / 庆祝页） |
| S4 | 需要删除或重命名既有路由 / 字段 / 契约 |
| S5 | 定价方案未确认（影响文案与材料） |
| S6 | 赛事官方提交要求未核对（页数、格式、命名） |

停点处理方式：产出 `BLOCKED` 说明 + 已完成部分 + 需要人提供的**具体**信息清单（不要写"请提供相关信息"这种废话，要写"需要 3 个字段：APPID、应用私钥 PEM、支付宝公钥 PEM"）。

### 7.3 交付物自检清单（每次交付前执行）

- [ ] `pnpm typecheck` 通过
- [ ] `pnpm check:demo` 通过
- [ ] 无新增硬编码文案（全部走 i18n）
- [ ] 无硬编码颜色（走 theme token）
- [ ] 英文界面下无中文泄漏（除刻意设计的话术卡）
- [ ] 所有动效有 reduced-motion 降级
- [ ] 新页面在 375px 宽度下无横向滚动
- [ ] 新增官方数据均有 `sourceUrl` + `verification.status`
- [ ] 隐私相关：定位、震动、埋点均有降级或关闭路径

---

## 8. 待裁定项（Open Questions）

> Agent 遇到以下问题时**不得自行决定**，按第 7.2 节停在对应停点。

### 8.1 产品与商业

| ID | 问题 | 默认假设（人未答复时按此执行，但需标注） | 影响 |
|---|---|---|---|
| Q-01 | 会员定价 | ¥19/月、¥99/半年、¥168/年 | 支付页、材料 1/2 |
| Q-02 | 免费额度 30 次/月是否合适 | 先按 30 次，上线后按数据调整 | 配额逻辑、材料 |
| Q-03 | 是否需要"学生认证"折扣 | 本版不做，仅预留字段 | 支付页 |
| Q-04 | 会员是否分档（Plus / Pro） | 本版单档 | 全链路 |
| Q-05 | 是否支持退款 | 本版不做自助退款，走人工 | 订单状态机 |

### 8.2 外部依赖

| ID | 问题 | 说明 |
|---|---|---|
| Q-06 | 支付宝 AI 赛事的具体提交要求 | 必须以官方文档核对：是否要求小程序形态、是否要求开源、页数/时长限制。**不得凭印象编写** |
| Q-07 | 是否具备支付宝企业/个体资质 | 无资质只能用沙箱演示，材料中须如实说明 |
| Q-08 | 网点数据的合法来源 | 运营商官网 / 官方地图 API；需确认抓取与展示的合规性 |

### 8.3 设计与内容

| ID | 问题 | 默认假设 |
|---|---|---|
| Q-09 | Splash 图标资源是否已有 | 无则用 SVG 几何 logo + 品牌字，先占位 |
| Q-10 | Welcome 3 屏插画来源 | 先用手绘风格 SVG 占位，标注 `TODO: art` |
| Q-11 | 里程碑文案是否需本地化润色 | 本文件 4.4 表格中的文案为初稿，可润色但保留"锚定具体进展"原则 |

---

## 9. 原始诉求 → 需求映射（核对用）

| 原文（摘要） | 转译为 | 处理说明 |
|---|---|---|
| 开机动画 + 初次进入新人引导，举例 "Welcome To China" | R1 全部 | 原文留白"你需要思考路径与 UI"，本文档已给出 7 步路径与逐屏规格；"Welcome to China"采纳为 Welcome 第 1 屏标题 |
| 完成任务后提供细致指引（最近地点/地址/预约/证件/说什么） | R2.1–R2.5 | 拆为 5 个结构化数据对象，并加可信度机制防幻觉 |
| "我每完成一项，点击一下完成" | R2.6 + R2 数据契约 | 步骤从纯文本升级为可勾选 checklist，本地持久化 |
| 办好手机卡后要庆祝动画 + "迈出第一步"文案 | R2.7 + 4.4 | 升级为三级反馈（步骤/任务/里程碑），文案采纳原意并扩写为 4 个里程碑 |
| 必须接支付宝支付接口 | R3.1 | 明确 Web 端接入产品、签名、回调、幂等、沙箱先行 |
| 会员无限 AI 问答，非会员自己接 API | R3.2 | **已修正**：免费用户给 30 次/月额度，"自己接 API"不可行；差异点从 1 个扩展到 9 个（四类） |
| "还需要想更多点子区分会员" | 5.2 差异矩阵 | 已给出 9 项，分能力/效率/内容/身份四类，并附产品原则 C-15 |
| 材料全部一步到位：PPT/Word/PDF/方案/路演 | R4 | 转为 7 项材料清单 + SSOT 机制 + 逐项 AC |
| "复用率高一点，随时能报比赛" | R4.1 + 6.2 材料 7 | 通过 facts.yaml + 可裁剪的提交包实现复用 |

---

## 10. 术语表

| 术语 | 定义 |
|---|---|
| `guide` | 任务的现场执行指引集合（地点/预约/证件/话术/清单） |
| `checklist` | 可勾选的任务步骤，区别于原 `steps` 纯文本 |
| 可信度（verification） | `verified` / `estimated` / `unverified` 三态，决定 UI 展示与是否参与排序 |
| 里程碑（milestone） | 触发 L3 全屏庆祝的任务组合条件，共 4 个 |
| L1/L2/L3 | 步骤级 / 任务级 / 里程碑级反馈强度 |
| SSOT | 单一事实源，本版本为 `docs/facts/product-facts.yaml` |
| `entitlements` | 服务端下发的会员权益对象，前端仅消费不裁决 |
| 配额（quota） | 按用户消息轮次计数的 AI 使用额度 |
| 停点（S1–S6） | 必须等人确认才能继续的节点 |

---

**文档结束。**

> 变更本文件时：同步更新第 9 节映射表；若新增需求，按 `R{x}.{y}` 续编号，不得复用旧号。

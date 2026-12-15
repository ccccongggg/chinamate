# CodeArts 码道智能体 · 真实使用留证（2026-12-15）

> 账号：`cong_huawei_account`（已实名）｜区域：cn-north-4（北京四）｜入口：CodeArts 代码智能体（码道 CodeArts Beta）
> 说明：智能体在其云端 `/workspace` 沙箱内完成任务；以下为对话任务、产出源码、测试结果与产物清单的文本备份，截图见同目录 `20261215-codearts-*.png`。

## 1. 下达的编码任务（对话原文）

> 请用 TypeScript 编写一个纯函数工具模块：纯函数、无副作用、显式入参与类型标注，风格贴近规则引擎（常量阈值、不可变、缺信息返回 null 不抛错）。实现 classifyArrivalStatus：入参 arrivalDate（YYYY-MM-DD 可空）与 today（YYYY-MM-DD）；返回 near_departure（0~7 天内临近出发）/ after_arrival（已到达）/ pending（尚未到达），日期为空或不可解析返回 null。附最简单元测试，至少 3 例：临近出发、已到达、日期缺失。在工程内完成并运行测试，确认通过后展示模块代码与测试结果。

## 2. 智能体产出源码（`src/classifyArrivalStatus.ts`，2.9 KB）

```ts
/**
 * 到达状态分类器 —— 纯函数工具模块
 *
 * 规则引擎风格：常量阈值、不可变、缺信息返回 null 不抛错。
 */

/** 临近出发的阈值天数（0~7 天内视为临近出发） */
const NEAR_DEPARTURE_THRESHOLD_DAYS = 7;

/** 到达状态枚举 */
export type ArrivalStatus = "near_departure" | "after_arrival" | "pending";

/**
 * 解析 YYYY-MM-DD 格式的日期字符串，返回时间戳（毫秒）。
 * 严格校验格式与合法性，不可解析时返回 null。
 */
function parseDate(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;

  return Date.UTC(year, month - 1, day, 12, 0, 0);
}

function diffDays(from: number, to: number): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.floor((to - from) / MS_PER_DAY);
}

/**
 * 根据到达日期与当前日期，分类到达状态。
 *
 * @param arrivalDate - 到达日期 YYYY-MM-DD，可为 null/undefined/空字符串
 * @param today       - 当前日期 YYYY-MM-DD
 * @returns near_departure / after_arrival / pending / null
 */
export function classifyArrivalStatus(
  arrivalDate: string | null | undefined,
  today: string
): ArrivalStatus | null {
  const todayTs = parseDate(today);
  if (todayTs === null) return null;

  if (arrivalDate === null || arrivalDate === undefined || arrivalDate === "") return null;

  const arrivalTs = parseDate(arrivalDate);
  if (arrivalTs === null) return null;

  const daysUntilArrival = diffDays(todayTs, arrivalTs);

  if (daysUntilArrival < 0) return "after_arrival";
  if (daysUntilArrival <= NEAR_DEPARTURE_THRESHOLD_DAYS) return "near_departure";
  return "pending";
}
```

## 3. 测试运行结果（`npx vitest run`，Vitest v2.1.9）

```
 RUN  v2.1.9 /workspace

 ✓ tests/classifyArrivalStatus.test.ts (13 tests) 6ms

 Test Files  1 passed (1)
      Tests  13 passed (13)
   Duration  416ms
```

覆盖场景（智能体小结）：

| 场景 | 测试例 |
|---|---|
| 临近出发（near_departure） | 当天(0天)、3 天后、恰好在第 7 天 |
| 已到达（after_arrival） | 昨天、很久以前 |
| 尚未到达（pending） | 8 天后、一年后 |
| 日期缺失/不可解析 → null | null、空字符串、undefined、格式错误、非法日期（如 2026-02-30） |

## 4. 任务产物（5 个，JSON / TS）

| 文件 | 类型 | 大小 |
|---|---|---|
| package.json | JSON | 274 B |
| tsconfig.json | JSON | 296 B |
| classifyArrivalStatus.ts | TS | 2.9 KB |
| classifyArrivalStatus.test.ts | TS | 2.1 KB |
| package-lock.json | JSON | 47.4 KB |

## 5. 过程备注（如实记录）

- 默认「智速模式」模型权益已耗尽，控制台返回“多模态功能或当前所选模型的使用权益已耗尽”；按页面提示切换到 **GLM-5.2-ArkTS-SPARK** 后可正常完成编码与测试。
- 智能体先在 `/workspace` 初始化 TypeScript 工程（`package.json`、`tsconfig.json`），再写源码与测试，最后 `npm install` + `npx vitest run` 跑通 13 个用例；耗时约 4 分 16 秒。
- 本任务产物位于 CodeArts 云端沙箱，未回写本仓库，未执行 git 提交。
- 截图清单：`20261215-codearts-agent-center.png`（智能体中心首页）、`20261215-codearts-conversation.png`（对话任务提交）、`20261215-codearts-summary.png`（测试场景与设计要点）、`20261215-codearts-test.png`（测试通过结果）、`20261215-codearts-artifacts.png`（产物文件清单）。

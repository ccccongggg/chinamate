# 华伴 ChinaMate

面向来华国际学生的 AI 主动式生活事务助手：渐进式档案 → 规则引擎生成 11 个任务的准备计划 → 任务状态 → 带引用的 AI 助手 → 站内通知。

## 一键启动

### 只看前端（队友熟悉用户路径 / 阶段性验收）

```bash
pnpm demo                     # 无需后端，一条命令看完整前端 → http://127.0.0.1:3000/en/home
```

前端默认开启**演示模式**：数据写死在 `apps/web/src/demo/`（全部 `DEMO-ONLY` 标注），
中英双语、可点击走完整用户路径。详见 `docs/03_项目进度与交接.md` 顶部「早上验收」。

**公网版（不用装环境）**：https://chinamate.app.workbuddy.host/en?sharecode=NKRVFSCT6H
（必须带 `sharecode`；用 `/en?...` 这种直达路径，避免根路径 307 重定向时丢参数。默认英文界面，顶栏可切换中文。发布目录 `deploy/web/` 为部署镜像，不随仓库提交。）

### 全链路开发（前后端）

```bash
pnpm i                        # 安装全部 workspace 依赖
pnpm --filter @cm/api dev     # API 服务，默认 http://localhost:8788
pnpm --filter @cm/web dev     # Web 前端，默认 http://localhost:3000
pnpm -r --if-present typecheck && pnpm -r --if-present test   # 质量门禁
```

## 目录

| 路径 | 说明 |
|---|---|
| `packages/contracts` | 契约单一来源：zod schema + 类型 + 错误码 |
| `packages/db` | Drizzle schema（22 张表）、迁移 SQL、配置种子 |
| `packages/rule-engine` / `packages/task-templates` | 决策内核（适用性/依赖/日期/优先级/状态机/重算）与 11 个版本化模板 |
| `apps/api` / `apps/web` | 业务服务与 Web 前端 |
| `apps/hackathon` | **知乎黑客松 S3 参赛版**（独立应用，知识来源为知乎站内内容，无数据库） |

### 知乎黑客松参赛版（`apps/hackathon`）

主产品的独立分叉：同样的任务计划与助手形态，知识来源换成知乎真实内容，每条建议可点回原文。
知乎依赖被收在 `apps/hackathon/src/zhihu/`，删掉即退回普通演示应用，主产品不受影响。

```bash
pnpm --filter @cm/hackathon build && pnpm --filter @cm/hackathon start   # http://127.0.0.1:3100/zh/home
```

产品说明见 `docs/04_知乎参赛版-产品说明.md`，工程细节见 `apps/hackathon/README.md`。

> ⚠️ **发布冲突提醒**：主产品演示链接（`chinamate-demo`）归主产品独占。
> 工作区只有一个应用位，**发布 `deploy/hackathon` 会把那条链接整站覆盖成知乎版**（2026-12-04 13:00 发生过一次）。
> 知乎版要独立上线，请另开工作区。详见 `docs/03_项目进度与交接.md` 的「公网分享链接」一节。

## AI 助手：判定与表达分离

**判定永远在确定性代码里，LLM 只负责把结论说自然。**

- `AI_PROVIDER=stub`（默认）：零依赖、零成本，结构与护栏完整。
- `AI_PROVIDER=openai-compatible`：接真模型润色文案。一份实现覆盖 DeepSeek / DashScope / Moonshot / OpenAI，换厂商只改 `AI_BASE_URL` + `AI_MODEL`。

⚠️ 两家都默认可能开「思考模式」，思维链计入输出 token 会翻倍计费。设 `AI_DISABLE_THINKING=true`，代码会按 baseUrl 自动选择正确方言（DeepSeek 用 `thinking:{type:"disabled"}`，百炼用 `enable_thinking:false`）——传错不会报错，只会静默多花钱。

两种模式下 `answer_mode`、`citations`、`guardrail`、高风险拦截行为**完全一致**——模型改不了判定。LLM 超时或报错会自动回退到确定性文案，接口仍返回 200。

```bash
cp .env.example .env
# 按 .env.example 中"方案 A/B/C/D"取消注释即可，无需改代码
# .env 由 apps/api/src/env.ts 自动加载；启动日志会明确告知是否生效
```

推荐先看 `docs/03_项目进度与交接.md`（Agent 接管入口）。

## 文档

| 文档 | 用途 |
|---|---|
| `docs/00_PRD_V1.0_正文提取.txt` | 需求基线 |
| `docs/01_团队协作规范与交付流程.md` | 流程与门禁 |
| `docs/02_架构设计与任务分工.md` | 架构、ADR、任务分解 |
| `docs/03_项目进度与交接.md` | **当前进度、未完成任务、接管清单** |
| `docs/engineering-conventions.md` | 工程约定与坑位 |
| `docs/qa/2026-12-03_验收报告.md` | 验收矩阵与实测结果 |

## 默认内存仓储：不装 Postgres 也能跑

`DATABASE_URL` 为空时 API 走内存仓储，演示流程完整可用。`@cm/db` 是**惰性**的：仅当 `DATABASE_URL` 存在才创建连接池，否则导出 `null`。

```bash
docker compose up -d   # 可选：postgres:16 + pgvector，宿主端口 5433
# .env: DATABASE_URL=postgres://chinamate:chinamate@localhost:5433/chinamate
pnpm db:generate       # 生成增量迁移（基线 migrations/0001_init.sql）
pnpm db:seed           # 写入城市/学校/运营参数种子
```

## 演示数据

- 城市：北京 / 上海 / 成都（`is_active=false`，未核验不激活）
- 学校：清华大学 / 复旦大学（`verification_status='unverified'`，官方链接待核验后填入）
- 知识来源一律 `unverified`：高风险签证类内容无核验记录时 AI 必须降级为 `insufficient_source`


## 目录结构

| 路径 | 说明 |
|---|---|
| `apps/web` | Next.js 14 前端：4 个一级页 + 8 个二级页，默认英文、可切中文 |
| `apps/api` | 可选后端（演示模式不依赖） |
| `packages/contracts` | 前后端共用的 Zod 契约与类型 |
| `docs/` | 产品说明、架构、交接与验收文档 |
| `deploy/web` | 公网发布镜像（自包含，不入库） |

## 评估要点

- 检索与判定内核完全确定性、可测试：`apps/web/test` 下 68 个单测（检索 32 + 兜底 30 + 限流 6）。
- 知乎语料 53 条随仓库快照提交，演示不消耗接口额度、不受网络影响。
- 每条建议可追溯到知乎原文；高风险问题只复述社区经验并强制附官方入口。

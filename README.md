# 华伴 ChinaMate

> 面向来华国际学生的 **AI 主动式生活事务助手**：渐进式档案 → 规则引擎生成准备计划 → 任务执行与状态推进 → 带引用、可追溯的 AI 助手 → 站内通知。

**默认英文界面**，顶栏可一键切换中文；移动优先（H5 / Web）设计与实现。

| 分支 | 内容 |
|---|---|
| `main` | 主线 **v1.1**：完整视觉改版（4 个一级页 + 8 个二级页、全屏 AI 助手对话页、腾讯地图真实底图、默认英文） |
| `ict/2026-huawei-submit` | **华为 ICT 大赛参赛留档**：PostgreSQL / Redis 持久层实现、华为云真实部署与缺陷修复、初赛全套材料（`ict-huawei/`） |

## 在线体验

| 入口 | 地址 | 说明 |
|---|---|---|
| 华为云部署（ICT 参赛版） | http://121.36.99.226:3000/zh | ECS + RDS PostgreSQL 16 + DCS Redis 7 + MaaS `openpangu-2.1-pro`，备赛期保留，可能下线 |
| WorkBuddy 托管版（主线） | https://chinamate.app.workbuddy.host/en?sharecode=NKRVFSCT6H | 必须保留 `sharecode` 参数；沙箱空闲会休眠，演示前先访问预热 |
| 本地一键看前端 | `pnpm demo` → http://127.0.0.1:3000/en/home | 演示模式，数据写死在 `apps/web/src/demo/`，无需后端与数据库 |

## 功能亮点

- **任务计划内核**：规则引擎根据档案生成 11 个版本化任务模板，内置任务依赖（T01/T02 → T03 → …）、5 态状态机 + `needs_confirmation`、日期与优先级重算。
- **可追溯的知识与三态回答**：知识来源为知乎语料快照（53 篇 / 44 位作者 / 10 个主题）；每条建议附引用可点回原文；高风险签证类问题强制降级并附官方入口。
- **AI 助手：判定与表达分离**：`answer_mode`、`citations`、`guardrail`、高风险拦截全部由确定性代码产出，LLM 只负责把结论说自然；模型超时或异常自动回退确定性文案，接口仍返回 200。
- **多端可用的产品形态**：底栏 4 项（首页 / 任务 / 探索 / 我的），独立全屏 AI 助手对话页（携带来源上下文返回），学习中文、文章详情、个人档案、通知、设置、帮助、知识证据等二级页。
- **渐进式档案 + 本地优先**：首次进入为新人引导问答；未接后端时前端演示模式可走通完整用户路径。
- **可插拔数据层**：不配置数据库时自动走内存仓储；配置后启用 PostgreSQL 22 张表（Drizzle），`ict` 分支另提供 Redis 缓存 / 会话 / 额度计数；连接失败自动回退，不阻断主流程。

## 技术架构

```
apps/web (Next.js 14 App Router + MUI v5 + next-intl)
   └─ /api/proxy/*  同源 BFF（注入 request-id、透传 sid Cookie）
        └─ apps/api (Express 4 + zod + tsx)  /api/v1
             ├─ packages/rule-engine     适用性 / 依赖 / 日期 / 优先级 / 状态机 / 重算
             ├─ packages/task-templates  11 个版本化任务模板
             ├─ packages/contracts       zod schema + 类型 + 错误码（单一契约来源）
             ├─ packages/db              Drizzle schema（22 表）+ 迁移 SQL + 种子
             └─ 仓储：memory（默认） | postgres + redis（可选）
AI 表达层：OpenAI 兼容协议，一份实现覆盖 DeepSeek / 百炼 / Moonshot / OpenAI / 华为云 MaaS
```

## 快速开始

环境要求：Node.js ≥ 20、pnpm（`packageManager` 固定为 `pnpm@12.8.1`）。

```bash
pnpm i                              # 安装全部 workspace 依赖

# 只看前端（演示模式，无需后端）
pnpm demo                           # → http://127.0.0.1:3000/en/home

# 全链路开发
cp .env.example .env                # 按注释选择 AI 方案，密钥一律不入库
pnpm --filter @cm/api dev           # API，默认 http://localhost:8788
pnpm --filter @cm/web dev           # Web，默认 http://localhost:3000

# 可选：PostgreSQL（+ Redis，Redis 与 db:seed:knowledge 由 ict 分支提供）
docker compose up -d                # postgres:16 + pgvector，宿主端口 5433
# .env：DATABASE_URL=postgres://chinamate:chinamate@localhost:5433/chinamate
#       REDIS_URL=redis://localhost:6379（ict 分支可选，留空回退内存缓存）
pnpm db:generate                    # 生成增量迁移（基线 migrations/0001_init.sql）
pnpm db:seed                        # 写入城市 / 学校 / 运营参数种子
pnpm db:seed:knowledge              # 写入知识来源 / 文化内容种子（ict 分支）
```

### 质量门禁

```bash
pnpm -r --if-present typecheck
pnpm -r --if-present test
pnpm check:demo                     # 演示数据自检
pnpm check:fields                   # 字段引用一致性
pnpm check:refs                     # 知识来源引用一致性
pnpm demo:freshness                 # 演示数据新鲜度校验
```

## AI 助手：判定与表达分离

**判定永远在确定性代码里，LLM 只负责把结论说自然。**

- `AI_PROVIDER=stub`（默认）：零依赖、零成本，结构与护栏完整。
- `AI_PROVIDER=openai-compatible`：接真模型润色文案。换厂商只改 `AI_BASE_URL` + `AI_MODEL`。
  - 华为云 MaaS 示例：`AI_BASE_URL=https://api.modelarts-maas.com/openai/v1`、`AI_MODEL=openpangu-2.1-pro`
  - DeepSeek / 百炼 / Moonshot / OpenAI 配置见 `.env.example` 的方案 A–D。

⚠️ 多家厂商默认可能开启「思考模式」，思维链计入输出 token 会成倍计费。设 `AI_DISABLE_THINKING=true`，代码会按 baseUrl 自动选择正确方言（DeepSeek 用 `thinking:{type:"disabled"}`，百炼用 `enable_thinking:false`）——传错不会报错，只会静默多花钱。

两种模式下 `answer_mode`、`citations`、`guardrail`、高风险拦截行为**完全一致**——模型改不了判定。

## 华为 ICT 大赛参赛线（`ict/2026-huawei-submit`）

> 第十一届华为 ICT 大赛中国赛 · 创新赛 · 赛题一「基于华为云产品打造 AI 创新应用」
> 队伍：齐鲁理工学院 · 保二争一 ｜ 队长：印贤聪 ｜ 指导老师：刘娈琦

该分支补齐了云上真实部署所需的持久层（PostgreSQL 仓储 + Redis 适配器）、修复了三个云上才暴露的缺陷，并归档全部初赛材料：

```
浏览器 → http://121.36.99.226:3000   (ECS t6.medium.2，Ubuntu 22.04，systemd: chinamate-web)
        → /api/proxy/* 同源 BFF
        → http://127.0.0.1:8788/api/v1 (systemd: chinamate-api)
        → RDS PostgreSQL 16（22 张表，内网 10.0.0.226:5432）
        → DCS Redis 7（会话读穿缓存 / JSON 缓存 / 额度计数，内网 10.0.0.160:6379）
        → MaaS openpangu-2.1-pro（OpenAI 兼容端点）
        → OBS 桶 chinamate-ict-2026（知识库快照与参赛包归档）
```

- 云上暴露的三个真实缺陷已修复：RDS 自签 CA 导致 `SELF_SIGNED_CERT_IN_CHAIN`（改为逐字段连接 + TLS 开关）、Redis 适配器未发送 `AUTH` 导致全员 `NOAUTH`、空闲 5 秒连接被误判死亡后永久降级内存。
- 数据库 / Redis 端口不对公网开放；安全组仅放行 22 / 3000 / 8788；全部密钥只存于本地 gitignored 的 `.env.huawei`，仓库、截图与文档中均无密钥。
- 参赛文档与证据入口：
  - [`ict-huawei/README.md`](https://github.com/ccccongggg/chinamate/blob/ict/2026-huawei-submit/ict-huawei/README.md) — 参赛线总览与隔离边界
  - [`ict-huawei/deploy-runbook.md`](https://github.com/ccccongggg/chinamate/blob/ict/2026-huawei-submit/ict-huawei/deploy-runbook.md) — 云上复现 / 部署 SOP / 退订红线
  - [`ict-huawei/requirements-checklist.md`](https://github.com/ccccongggg/chinamate/blob/ict/2026-huawei-submit/ict-huawei/requirements-checklist.md) — 赛题硬性要求逐条对照
  - [`ict-huawei/materials/evidence/20261215-cloud-deploy-report.md`](https://github.com/ccccongggg/chinamate/blob/ict/2026-huawei-submit/ict-huawei/materials/evidence/20261215-cloud-deploy-report.md) — 真实部署与端到端验证报告
  - [`ict-huawei/knowledge-base-strategy.md`](https://github.com/ccccongggg/chinamate/blob/ict/2026-huawei-submit/ict-huawei/knowledge-base-strategy.md) — 知识库分层来源与核验闭环

## 目录结构

| 路径 | 说明 |
|---|---|
| `apps/web` | Next.js 14 前端：4 个一级页 + 8 个二级页，默认英文、可切中文，MUI v5 + next-intl |
| `apps/api` | 业务服务（Express 4 + zod）：档案 / 计划任务 / 助手 / 通知 / 会话 / 知识库 |
| `apps/hackathon` | 知乎黑客松 S3 参赛存档分叉（独立应用，知识来源为知乎站内内容，主产品不依赖） |
| `packages/contracts` | 契约单一来源：zod schema + 类型 + 错误码 |
| `packages/db` | Drizzle schema（22 张表）、迁移 SQL、配置种子 |
| `packages/rule-engine` / `packages/task-templates` | 决策内核与 11 个版本化任务模板 |
| `ict-huawei/` | 华为 ICT 参赛线（仅 `ict/2026-huawei-submit` 分支）：环境说明、部署 SOP、初赛材料与证据 |
| `docs/` | 需求、架构、交接与验收文档 |
| `deploy/web` | WorkBuddy 托管发布镜像（自包含，`ict/2026-huawei-submit` 分支收录） |
| `scripts/` | 演示数据校验、引用校验、评估集与发布指纹脚本 |

## 文档索引

| 文档 | 用途 |
|---|---|
| `docs/00_PRD_V1.0_正文提取.txt` | 需求基线 |
| `docs/01_团队协作规范与交付流程.md` | 流程与门禁 |
| `docs/02_架构设计与任务分工.md` | 架构、ADR、任务分解 |
| `docs/03_项目进度与交接.md` | 进度、未完成任务、接管清单 |
| `docs/04_知乎参赛版-产品说明.md` | 知乎黑客松参赛版说明 |
| `docs/06_作品提交-产品说明书.md` | 作品提交用产品说明书（`ict` 分支） |
| `docs/07_华伴_下一版本-Agent读.md` | 下一版本需求规格：开机动画 / 任务细致指引 / 支付会员 / 材料全套（`ict` 分支） |
| `docs/08_前端设计规则.md` / `docs/09_前端交付SOP.md` | 华伴专属前端视觉与交付规范（`ict` 分支；通用 playbook 未随仓库提交） |
| `docs/engineering-conventions.md` | 工程约定与坑位 |
| `docs/qa/2026-12-03_验收报告.md` | 验收矩阵与实测结果 |

## 演示数据与合规说明

- 城市：北京 / 上海 / 成都（`is_active=false`，未核验不激活）；学校：清华大学 / 复旦大学（`verification_status='unverified'`）。
- 知识来源一律 `unverified`：高风险签证类内容无核验记录时 AI 必须降级为 `insufficient_source`，只复述社区经验并强制附官方入口。
- 知乎语料 53 条随仓库快照提交，演示不消耗接口额度、不受网络影响。
- 仓库为私有；`.env`、`.env.huawei`、`_submit/` 等含凭证或个人信息的文件均已在 `.gitignore` 中排除。

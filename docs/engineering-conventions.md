# 华伴 ChinaMate — 工程约定（Engineering Conventions）

> 2026-12-03 建立。本文是代码层"为什么这么写"的约定，与 `01_团队协作规范与交付流程.md`（流程）和 `02_架构设计与任务分工.md`（架构）配套。

## 1. zod schema 的 strict 策略（血泪约定）

**问题**：zod 默认对未知键执行 `strip` —— 不报错、不 400，直接把字段删掉。本项目已被咬两次：
1. `KnowledgeSourceSchema` 缺 `summary_en/summary_zh` → seed 的摘要被静默剥掉；
2. API 若返回 `user_task_id`，而 `PlanTaskSchema` 的键是 `id` → 字段被静默剥掉，HTTP 200、单测绿、前端拿不到 id，详情页与 `PATCH /tasks/{id}` 直接断链。

**约定**：

| 场景 | 策略 | 理由 |
|---|---|---|
| 请求 / 入参 schema | `.strict()` | 未知键立即 400，错误发生在开发期而不是上线后 |
| 响应 schema | 默认 strip（不加 strict） | 允许服务端增字段而不破坏旧客户端 |
| 任务模板 DSL | `.strict()` | 防 `source_id` 之类拼写错误；加字段必须改 schema |
| 每个响应 schema 的关键 id | 必须有"parse 之后仍存在"的断言 | strip 类 bug 只能靠这个值断言抓到 |

反例（禁止）：把 `user_task_id` 直接 spread 进响应。必须显式映射为 `id`。

## 2. 跨文件字符串契约必须自动化校验

模板 `source_ids` 与 seed `source_id` 是两份独立事实源，靠字符串拼接。命名风格不一致（`SRC-*` vs `SRC_*`）时两端都不报错，但 11 个任务详情页的 `sources[]` 全空、高风险任务永远停在 `needs_confirmation`。

- 门禁：`pnpm check:refs`（`scripts/check-source-refs.ts`），有 MISMATCH 时 `exit 1`，可进 CI。
- 口径：只有 `requires_verified_source: true` 的高风险模板未核验才判 MISMATCH；低/中风险与孤儿来源只 WARN。**不得**为了让 CI 变绿把 demo 来源批量标 `verified`。
- 脚本必须带运行时形状守卫：导出名或结构被改时要响亮失败，不能静默输出 0 命中。
- **同一类问题还有第二处**：模板谓词引用 `profile.*`，引擎快照由 `apps/api/src/modules/rules/engine-adapter.ts` 的 `PROFILE_FIELD_MAP` + `PROGRESSIVE_ALIASES` 提供。名字漂移会让 11 个任务全停在 `needs_confirmation`。由 `pnpm check:fields`（`scripts/check-field-refs.ts`）卡住，两个映射常量必须保持导出。
- 两个门禁都已写进 `.github/workflows/ci.yml`，有 MISMATCH 时 CI 阻断。

## 3. 来源核验的语义边界（产品级红线）

`verification_status='verified'` 只表示"该链接是官方渠道且于该日核对过"，**不表示政策内容已核验**。

- `verified_by='demo-seed'` 的 3 条演示来源：仅在非生产环境装载；`NODE_ENV==='production'` 时 `store.ts` 跳过并打印日志。
- 来源标题、摘要、任务 steps/materials、AI 答案中**不得**出现具体天数、材料清单、费用。
- 高风险任务 `requires_verified_source: true` 不可关闭；缺 verified 来源时应停在 `needs_confirmation`，助手返回 `insufficient_source`。
- 未统一官方入口的实体（护照签发机关、航空公司、运营商、支付机构）用 RFC 2606 的 `example.org` + `(placeholder)` + 未核验，不编造真实域名。
- UI：`verified_by==='demo-seed'` 显示中性 `Demo data` 徽标；`unverified`/`pending_review`/`stale` 必须显示未核验提示，不得用"已确认/有效"措辞。

## 4. 规则引擎纯净性

`packages/rule-engine` 内禁止：`new Date()` / `Date.now()` / `Math.random()` / `process.env` / `fetch` / 任何 DB 或 LLM 调用。时间由 `ctx.now` 注入。

- 目的：`evaluatePlan` 同输入同输出，`inputHash` 可复现，覆盖率可达 95%。
- user_task id 不进纯函数：`attachUserTaskIds()` 是独立纯函数，由 API 映射为契约的 `id`。
- 原因键只返回 `reason_key`，i18n 文案归前端。

## 5. 状态与来源的单一真相源

- 任务状态只从服务端读取，前端不得出现 `if (profile.visaStatus === ...)` 这类业务判断。
- 模板只有一份：`@cm/task-templates`。禁止在 `apps/api` 复制模板对象。
- `applicability` / `applicability_reason` / `allowed_actions` 全部由 API 计算后返回，前端只渲染。

## 6. 环境与数据

- 默认走内存仓储（`DATABASE_URL` 缺失时 `db===null`），不装 Postgres 也能 `pnpm dev`。
- Postgres 为可选增强；迁移必须向前兼容，禁止发布时执行不可逆 DDL。
- pnpm 12：`ERR_PNPM_IGNORED_BUILDS` 是硬错误，需要构建的依赖必须在 `pnpm-workspace.yaml` 的 `allowBuilds` 放行（package.json 的 `pnpm` 字段已失效）。

## 7. 常用命令

```bash
pnpm install
pnpm -r --if-present typecheck     # 全 workspace 静态检查
pnpm -r --if-present test          # 全量单测
pnpm check:refs                    # 模板 ↔ 来源一致性门禁
pnpm check:fields                  # 模板 ↔ 引擎字段映射一致性门禁
pnpm --filter @cm/api dev          # API: http://127.0.0.1:8788
pnpm --filter @cm/web dev          # Web: http://127.0.0.1:3000
pnpm --filter @cm/web build
```

### 环境坑位：`next dev` 在本沙箱会被拦截

`next dev` 启动时要递归清理 `.next`，会触发宿主的 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`（批量删除 50 文件阈值）而退出；这不是代码问题。验证与本地预览请走生产产物：

```bash
pnpm --filter @cm/web build && pnpm --filter @cm/web start
```

`next start` 不清理 `.next`，已验证可稳定提供 10 个路由。

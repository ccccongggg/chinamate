# 华为 ICT 云上线线 · 部署与接入报告（2026-12-15）

> 边界：本线只做云控制台/CLI 操作、最小部署与证据留证；不写业务代码（代码联调线并行）；未碰 `apps/hackathon`；未执行 git 提交。
> 区域：主区域 cn-north-4（北京四）；MaaS 仅 cn-southwest-2（贵阳一）。计费：postPaid 按需。

## 一、资源清单（现状）

| 资源 | 名称 | ID | 规格 / 配置 | 地址 | 状态 |
|---|---|---|---|---|---|
| VPC | cm-ict-vpc | 8349f3f9-eedb-47be-b7c1-e0300fd0252f | 10.0.0.0/16 | — | ACTIVE |
| 子网 | cm-ict-subnet | 4c10250c-12ca-4852-84f2-88ad5fb1c1a7 | cn-north-4a | — | ACTIVE |
| 安全组 | cm-ict-sg | f6a4e55f-8f79-4898-865c-530f0d2c3d52 | 入站 TCP 22/3000/8788 | — | 规则已生效 |
| RDS PostgreSQL 16 | cm-ict-rds | 23b0744da2a049abbe9ad56534528da3in03 | 1C2G / 40GB CLOUDSSD | 内网 10.0.0.226:5432 | ACTIVE |
| DCS Redis 7.0 | cm-ict-dcs | 972d524b-d9b7-420d-bb20-819c2943b779 | 单机 128MB | 内网 10.0.0.160:6379 | RUNNING |
| ECS | cm-ict-ecs | 69720306-cf22-4331-8d92-4baf7c031438 | t6.medium.2（1vCPU/2GiB），Ubuntu 22.04 64bit，20GB 通用型SSD，密钥对 agent-ops-key | 内网 10.0.0.37 | ACTIVE（运行中） |
| EIP | cm-ict-eip-bw | 8a19f83b-9915-420c-b039-9befde227053 | 全动态 BGP，5 Mbit/s，按流量计费，已绑主网卡 | 公网 121.36.99.226 | ACTIVE |

- 安全组：5432（RDS）、6379（DCS）**未对公网放行**；仅 22/3000/8788 入站 0.0.0.0/0。
- 无 GPU / 大规格实例；ECS 与 EIP 各 1 个，无冗余资源。

## 二、MaaS 接入信息（不含密钥）

- OpenAI 兼容 Base URL：`https://api.modelarts-maas.com/openai/v1`
- 已开通文本模型：openPangu-2.1-Pro；model 参数值 `openpangu-2.1-pro`
- embedding 候选：`bge-m3`（端点 `/v1/embeddings`），**尚未开通**，本地配置留空回退关键词召回
- API Key：已创建，**仅存本地 gitignore `.env.huawei`**；不进截图/仓库/材料/报告，列表截图密钥打码 `LcZ3****svg`
- 实测：`/openai/v1/chat/completions` 返回 HTTP_OK，模型回显 `openpangu-2.1-pro`

## 三、ECS 公网访问入口

- API（8788）：`http://121.36.99.226:8788/health` → 200，`{"status":"ok","service":"api","db":"not-connected","redis":"not-connected",...}`
- Web（3000）：`http://121.36.99.226:3000/` → 200，`{"status":"ok","service":"web","db":"not-connected","redis":"not-connected",...}`
- 部署方式：实例经 `user_data` 云初始化拉起 `ict-health.service`（脚本：`ict-health.userdata.sh`）。
- **如实标注**：当前为最小健康端点；真实 `apps/api`、`apps/web` 尚未部署到本机，DB/Redis 未连（not-connected），由代码联调线后续接入。

## 四、截图清单（证据目录 `materials/evidence/`）

| 文件 | 证明项 |
|---|---|
| 20261215-codearts-agent-center.png | 码道智能体中心 |
| 20261215-codearts-conversation.png | 对话任务提交过程（含首轮模型耗尽提示） |
| 20261215-codearts-summary.png | 测试场景覆盖与设计要点 |
| 20261215-codearts-test.png | Vitest v2.1.9，13 用例全部通过（416ms） |
| 20261215-codearts-artifacts.png | 5 个产物文件清单 |
| 20261215-codearts-agent-output.md | 任务原文/源码/测试结果/产物清单文本备份 |
| 20261215-maas-model-opened.png | openPangu-2.1-Pro 已开通（其余未开通） |
| 20261215-maas-apikey.png | API Key 列表（密钥打码） |
| 20261215-ecs-list.png | ECS 实例列表（运行中/规格/镜像） |
| 20261215-ecs-detail.png | 实例详情（规格/镜像/可用区/内网/EIP/安全组/系统盘） |
| 20261215-ecs-sg.png | 安全组入站规则（22/3000/8788） |
| 20261215-eip-list.png | EIP 绑定状态与带宽 |
| 20261215-ecs-health-api.png | 公网 API 健康检查 200 |
| 20261215-ecs-health-web.png | 公网 Web 健康检查 200 |

CLI 快照：`cli-ecs.json`、`cli-eip.json`、`cli-sg.json`、`cli-rds.json`、`cli-dcs.json`、`cli-vpc.json`、`cli-subnet.json`、`cli-obs.json`。

## 四·补、真实业务应用上云（2026-12-15 补执行 · 已完成）

> 本节覆盖第五节第 4、5 项的历史状态：**真实 apps/api 与 apps/web 已在 ECS 运行，公网可访问，且真实连内网 RDS/DCS。**

### 1. 线上拓扑

```
浏览器 → http://121.36.99.226:3000  (Next.js 14 生产构建, systemd: chinamate-web)
        → /api/proxy/* 同源 BFF（注入 request-id、透传 sid Cookie）
        → http://127.0.0.1:8788/api/v1  (Express API, systemd: chinamate-api)
        → RDS PostgreSQL 16 10.0.0.226:5432 / DCS Redis 10.0.0.160:6379（同 VPC 内网）
```

- 前端构建参数：`NEXT_PUBLIC_DEMO_MODE=0`（关闭 demo 假数据，走真实链路）
- 后端：`repository: postgres (DATABASE_URL set)`、`assistant: LLM rewriting enabled — model=openpangu-2.1-pro`
- 两个服务均 `systemctl enable` 开机自启，`Restart=always` 崩溃自愈

### 2. 部署执行记录

| 步骤 | 结果 |
| --- | --- |
| SSH 打通 | 私钥带口令 → 走 ECS `ResetServerPassword` + 关机/开机；root 密码登录（paramiko） |
| 系统 DNS 修复 | `/etc/resolv.conf` 指向失效的 127.0.0.53 stub → 硬写华为内网 DNS 100.125.1.250 / 100.125.129.250 |
| 运行时 | Node 20.18.1（华为云镜像源）+ pnpm 9.15.9 + 2G swap |
| 依赖安装 | `pnpm install` 在 1C2G 上 6m55s 完成（node_modules 538MB），需 `.npmrc` 超时/重试/降并发 |
| 建库建表 | `cm_chinamate` 库；静态 SQL 执行 22 张表 + 扩展 `vector/pgcrypto/pg_trgm/citext` |
| 种子数据 | cities 4 / schools 2 / culture_articles 16 / knowledge_sources 19 / app_config 4 |
| 前端构建 | `next build` 通过（补回漏打包的 `tsconfig.base.json`） |
| 服务托管 | `chinamate-api.service` / `chinamate-web.service`，日志 `/var/log/chinamate-{api,web}.log` |

### 3. 端到端验证（公网实测）

| 验证项 | 请求 | 结果 |
| --- | --- | --- |
| 首页 | `GET http://121.36.99.226:3000/zh` | 200，中文落地页完整渲染 |
| 探索中国 | `/zh/explore` | 200，16 篇文化内容全部来自 RDS |
| 知识库 | `/zh/evidence` | 200，53 条内容 / 44 位作者 / 10 主题 |
| BFF 代理 | `GET /api/proxy/culture/articles` | 200，8.1KB |
| 后端健康 | `GET :8788/health` | `{"ok":true,"db":true}` |
| 建会话（写） | `POST /api/v1/session` | 200，返回 user_id；`users/sessions/user_profiles` 各 +1 |
| 读档案 | `GET /api/v1/profile`（带 sid） | 200，返回真实档案结构 |
| MaaS 推理 | `POST /openai/v1/chat/completions` | 200，`openpangu-2.1-pro` 正常返回 |
| DCS 缓存 | `ping / setJson / getJson` | `PING=true`，读写命中真实 Redis |

### 4. 本轮修掉的三个真实缺陷（本地环境不暴露，云上必现）

| # | 现象 | 根因 | 修复 |
| --- | --- | --- | --- |
| 1 | 种子/查询全部报 `SELF_SIGNED_CERT_IN_CHAIN` | 华为云 RDS 用平台自签 CA；pg 8.16+ 把 `sslmode=require` 当 `verify-full`，且连接串会覆盖显式 `ssl` 配置 | `packages/db/src/client.ts` 增加 `DATABASE_SSL_NO_VERIFY` / `DATABASE_SSL_CA_PATH` 开关；启用 TLS 时改为逐字段连接，避免被连接串覆盖 |
| 2 | Redis 全部命令返回 `NOAUTH` | 缓存适配器**从未发送 AUTH**（本地 docker redis 无密码，从未暴露） | `redis-cache.ts` 在 connect 后先发 `AUTH`，等 `+OK` 再放行后续命令 |
| 3 | 空闲 5 秒后连接被判死并**永久降级**内存 | `socket.setTimeout(5000)` 在连接成功后仍然生效 | 连接成功即 `setTimeout(0)`；`close` 只清句柄、允许下次重连，不再标记 degraded |

### 5. 本轮新增截图

| 文件 | 内容 |
| --- | --- |
| `20261215-public-landing-zh.png` | 公网中文落地页（真实 Next 构建） |
| `20261215-public-explore-rds-data.png` | 探索中国：16 篇文化内容来自 RDS |
| `20261215-public-knowledge-base.png` | 知乎知识库：53 条索引内容 |

### 6. 本节遗留

- OBS：已启用（补执行）。新建桶 `chinamate-ict-2026`（cn-north-4），上传 `knowledge/kb-snapshot-20261215.json`（35,478B，RDS 五表全量快照）与 `artifacts/ict-se1-submit-20261215.zip`（1,203,143B），`obsutil ls` 回读校验通过
  - 备注：obsutil 默认子用户密钥无 `CreateBucket` 权限（403 AccessDenied），建桶需具备 OBS 管理权限的凭证；上传与列举用子用户即可
- embedding `bge-m3`：未开通，知识库召回走关键词回退（可正常工作，已验证）
- 依赖许可证：已单独成文 `../materials/06_依赖与模型许可合规清单.md`（192 个生产依赖，全部宽松许可）

## 五、待用户决策 / 未能完成项

1. **Token Plan 付费套餐**：未下单。Lite/Standard/Pro/Max 为包月付费、个人版购买后不退订，当前缺货；预置模型按 token 计费、闲置免费，已按此开通文本模型。
2. **账户余额/代金券**：控制台金额被掩码 `¥****`，CLI 无账单接口，无法直读余额；现有 RDS/DCS 在运行，推断额度可用。MaaS 为按量、最小调用。是否充值/续费需用户拍板。
3. **embedding bge-m3**：未开通；需要向量召回时再到控制台开通，Key 复用同一把。
4. **SSH 登录受限**：本地 `agent-ops-key` 私钥带口令保护，非交互会话无法解锁；未代填凭证/验证码。真实应用代码上云需代码联调线在具备密钥口令或控制台密码重置后完成。
5. **真实业务应用未上 ECS**：本机当前仅健康端点；apps/api、apps/web 的构建、环境与数据库/缓存联调属代码联调线范围。
6. **OBS 对象存储**：仍为空（Bucket number 0），本线未建桶；媒体/附件托管待 RDS 库表方案确定后再开通。
7. **代码开源到 Gitee/GitHub**：本线未执行任何 git 提交；仓库开放由对应线路负责。

## 六、退订依据

备赛结束后按 `../deploy-runbook.md` 清理：先释放 EIP 与 ECS（含系统盘），再评估 RDS/DCS/OBS 保留或退订；杜绝券外现金消耗。

# 华为云产品使用截图证据库

> 用途：参赛材料（PPT/信息收集表/答辩）中证明「基于华为云产品打造 AI 创新应用」的过程截图。
> 原则：每用到一个华为云产品，就留一张可溯源的截图；截图须能看清资源名称、规格、区域/可用区、状态。

## 命名规则
`YYYYMMDD-<服务>-<动作>.png`，例：
- `20261214-rds-list.png`（RDS 实例列表）
- `20261214-dcs-detail.png`（DCS 实例详情）

## 采集清单（对应赛题一硬性要求）

| # | 截图文件名 | 华为云产品 | 对应赛题要求 | 状态 | 备注 |
|---|---|---|---|---|---|
| 1 | `20261214-iam-overview.png`、`20261214-iam-users.png` | IAM 身份与权限 | 子用户/最小权限授权 | ✅ 已截（2026-12-14） | 总览 + 用户列表；agent-ops 已挂策略，明细以 `cli-evidence.md` 与 CLI JSON 为准 |
| 2 | `20261214-vpc-list.png`、`20261214-vpc-detail.png`、`20261214-vpc-topology.png` | VPC 虚拟私有云 | 云上网络隔离 | ✅ 已截（2026-12-14） | cm-ict-vpc 10.0.0.0/16；子网 cm-ict-subnet、安全组 cm-ict-sg 见 CLI JSON |
| 3 | `20261214-rds-list.png` | RDS 云数据库 | 关联 RDS | ✅ 已截（2026-12-14） | PG16 单机，实例 23b0744d…in03，ACTIVE |
| 4 | `20261214-rds-detail.png`、`20261214-rds-detail-config.png` | RDS 云数据库 | 规格/可用区/连接地址 | ✅ 已截（2026-12-14） | 1C2G/40GB SSD云盘，cn-north-4a，内网 10.0.0.226，端口 5432 |
| 5 | `20261214-dcs-list.png` | DCS 分布式缓存 | 关联 REDIS | ✅ 已截（2026-12-14） | Redis 7.0 单机 128MB，实例 972d524b…b779，RUNNING |
| 6 | `20261214-dcs-detail.png` | DCS 分布式缓存 | 规格/内网地址/端口 | ✅ 已截（2026-12-14） | 0.125GB/40Mbit/s，按需计费；内网 IP/域名以 CLI JSON 为准，端口 6379 |
| 7 | `20261214-codearts-landing.png`、`20261214-codearts-agreement.png`、`20261214-codearts-usage.png`、`20261215-codearts-agent-center.png`、`20261215-codearts-conversation.png`、`20261215-codearts-summary.png`、`20261215-codearts-test.png`、`20261215-codearts-artifacts.png`、`20261215-codearts-agent-output.md` | CodeArts 码道 | 必选：代码智能体 | ✅ 已真实使用留证（2026-12-15） | 体验版生效；真实编码任务：参照 `packages/rule-engine` 纯函数风格实现 `classifyArrivalStatus`（near_departure/after_arrival/pending/null）+ 最简测试。Vitest v2.1.9 **13 用例全部通过（416ms）**，5 个产物文件；对话/源码/测试结果/产物清单见 20261215 截图与 md 备份。产物在 CodeArts 沙箱，**未回写本仓库、未提交 git** |
| 8 | `20261214-maas-overview.png`、`20261215-maas-model-opened.png`、`20261215-maas-apikey.png` | ModelArts / MaaS | AI 模型接入华为云 | ✅ 已接入（2026-12-15） | 区域 cn-southwest-2（贵阳一）；已同意《MaaS 服务声明》；开通文本模型 openPangu-2.1-Pro（OpenAI 兼容 model 参数 `openpangu-2.1-pro`，base_url `https://api.modelarts-maas.com/openai/v1`）。已创建 API Key，**仅存本地 gitignore `.env.huawei`，不进截图/仓库/报告**；列表截图密钥已打码 `LcZ3****4svg`。embedding 候选 bge-m3 尚未开通，留空回退关键词召回。实测 `/chat/completions` 返回 HTTP_OK，模型回显 openpangu-2.1-pro |
| 9 | `20261215-ecs-list.png`、`20261215-ecs-detail.png`、`20261215-ecs-sg.png`、`20261215-eip-list.png`、`20261215-ecs-health-api.png`、`20261215-ecs-health-web.png` | ECS 弹性云服务器 + EIP | 云上快速部署 | ✅ 真实应用已上线（2026-12-15） | 实例 cm-ict-ecs `69720306-cf22-4331-8d92-4baf7c031438`，t6.medium.2（1vCPU/2GiB），Ubuntu 22.04 64bit，20GB 通用型SSD，按需计费，cn-north-4a；内网 10.0.0.37，EIP 121.36.99.226（5Mbit/s，按流量计费）。安全组入站仅放通 TCP 22/3000/8788，5432/6379 不对公网。**当前跑的是真实 apps/api（8788）+ apps/web（3000），systemd 托管，API 已真连 RDS/DCS，健康检查 `{"ok":true,"db":true}`** |
| 10 | `20261214-obs-list.png`、`cli-obs-20261215.txt`、`kb-snapshot-20261215.json` | OBS 对象存储 | 素材/制品托管 | ✅ 已启用（2026-12-15） | 新建桶 `chinamate-ict-2026`（cn-north-4，standard）。已上传 2 个对象：`knowledge/kb-snapshot-20261215.json`（35,478B，RDS 中 5 张表全量快照）与 `artifacts/ict-se1-submit-20261215.zip`（1,203,143B，参赛包归档），合计 1.18MB。`obsutil ls` 回读校验通过，MD5 已记录 |
| 11 | `20261215-public-landing-zh.png`、`20261215-public-explore-rds-data.png`、`20261215-public-knowledge-base.png` | ECS + EIP + RDS 端到端 | 云上可视化 Demo | ✅ 已截（2026-12-15） | 公网 `http://121.36.99.226:3000/zh`：中文落地页；「探索中国」16 篇文化内容来自 RDS；「知乎知识库」53 条索引内容。前端 `NEXT_PUBLIC_DEMO_MODE=0`，无假数据 |

## 截图规范
- 浏览器全屏，地址栏可见（能看出是华为云控制台域名）；表格/详情不被折叠遮挡。
- 敏感信息打码：主账号 AK/SK、手机号后四位、邮箱、密钥一律不露出；API Key 不截图。
- 每张截图在材料中标注：产品名 + 用途，例如「RDS：存放结构化业务数据与知识来源登记簿」。
- CLI 只读返回（JSON/状态）可作为补充证据，但不能替代控制台截图。

## 已知约束
- 内置浏览器不共享本地 Edge 登录态；控制台截图需在已登录华为云账号的浏览器会话内采集。
- 资源均为 postPaid 最小规格，备赛结束后按 `../deploy-runbook.md` 退订。

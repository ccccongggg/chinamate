# 华为 ICT 大赛 · 参赛线（ict-huawei）

> 第十一届华为 ICT 大赛中国赛 · 创新赛 · **赛题一：基于华为云产品打造 AI 创新应用**
> 队伍：保二争一 ｜ 学校：齐鲁理工学院 ｜ 赛区：山东 ｜ 指导老师：刘娈琦
> 本目录是三条开发线之一，**只放华为 ICT 参赛相关的环境、部署与材料**，不回写主线与知乎线。

---

## 0. 三条线隔离边界（铁律）

| 开发线 | 内容落点 | 不得混入 |
|---|---|---|
| 主线（按 PRD） | `apps/api`、`apps/web`、`packages/*`、`deploy/web` | 不夹带华为/比赛专用分支逻辑 |
| 知乎 Hackathon | `apps/hackathon`、`deploy/hackathon`、`知乎黑客松提交/` | 华为线复用其代码前先确认许可 |
| **华为 ICT（本目录）** | `ict-huawei/`（环境说明、部署 SOP、参赛材料） | 不改动 `apps/hackathon` 与主线业务代码 |

> 隔离要求：任何华为云上的改造、环境变量、部署产物都先落在本目录；需要动业务代码时，单独开 `feat/ict-*` 分支，合入前给 Reviewer。

## 1. 账号与本地工具现状（2026-12-13 复核）

### 1.1 云账号

- 登录账号：`cong_huawei_account`（中国站，已实名）
- 默认区域：`cn-north-4`（北京四）
- 账户额度：代金券 **3 张合计 ¥35**（¥5 / ¥10 / ¥20，有效期至 2027-01-12）；现金余额 **¥0**
- 在跑资源：**0**（ECS / RDS / DCS Redis / VPC / OBS 桶均为空）
- 代金券排除项集中在通信、短信、域名、证书、媒体处理类；计算、存储、数据库、AI 类以订购页实际抵扣为准

### 1.2 本地命令行（已安装并实测可用）

| 工具 | 版本 | 位置 | 用途 |
|---|---|---|---|
| KooCLI `hcloud` | 7.3.12 | `C:\Users\Cccong\hcloud\hcloud.exe` | 华为云 OpenAPI 调用，profile=`agent`（AKSK，cn-north-4） |
| `obsutil` | 5.8.9 | `C:\Users\Cccong\obsutil\obsutil.exe` | OBS 桶/对象上传下载，凭证独立配置 |
| SSH 密钥对 | ed25519 | 私钥 `C:\Users\Cccong\.ssh\huawei_agent_ops` | 云上实例登录；公钥已上传，云上名 `agent-ops-key` |
| 华为云 Skills | 9 个 | `C:\Users\Cccong\Doubao\skills\` | 计算/存储/OBS/CLI 指引/Terraform 等 |
| Node / pnpm | Node v22.23.2 ／ pnpm 12.8.1 | corepack 激活 | 本地构建与运行；`pnpm --filter @cm/api` 已实测可用 |

### 1.3 子用户（编程访问）

- 用户名：`agent-ops`（仅 AK/SK，**未开控制台登录**，无网页密码）
- 已附加策略：ECS、OBS 基础操作、CES 只读、VPC、EIP、EVS、IMS、ModelArts 全量
- 策略缺口待实测/补齐：RDS、DCS（Redis）创建与管理权限
- 安全：主账号明文 AK/SK 仍存于 `Downloads\credentials.csv`，是否删除待队长拍板；子用户密钥已收敛到有效范围

## 2. 赛题一硬性要求对照

逐条对照见 [`requirements-checklist.md`](./requirements-checklist.md)。要点：

1. **必选**：使用华为云码道 CodeArts 代码智能体参与开发
2. 基于智能体 / Skills 开通 **RDS、Redis（DCS）** 等云服务
3. 完成**云上快速部署**，产出可访问的 Demo 环境
4. 入围中国总决赛需将代码开源到 Gitee / GitHub，并附复现与部署说明

## 3. 部署 SOP 与环境变量

- 云上部署步骤、规格建议、下线退订与费用红线：[`deploy-runbook.md`](./deploy-runbook.md)
- 华为云环境变量样例（不含密钥）：[`env.example.huawei`](./env.example.huawei)
- 知识库分层来源、核验闭环与落地阶段：[`knowledge-base-strategy.md`](./knowledge-base-strategy.md)

## 4. 关键时间节点

| 节点 | 时间 |
|---|---|
| 初赛作品上传截止 | **2026-12-15 18:00** |
| 晋级名单公布 | 2027 年 1 月中旬 |
| 作品发布任务下线 | 2026-12-25 |
| 开发者成长积分过期 | 2026-12-31 |
| 中国总决赛 | 2027 年 3 月 |
| 全球总决赛 | 2027 年 5 月 |

## 5. 当前缺口（待办）

- [ ] 模板1 作品信息收集表（Word）尚未下载填写
- [ ] PPT / 设计文件 / 演示视频（初赛可选）未制作
- [ ] RDS、DCS 实例尚未创建（按需开通，不开机不扣费）
- [ ] CodeArts 码道智能体需在控制台开通并留存使用截图
- [ ] AI 表达层接入华为云 MaaS / ModelArts（现抽象为 OpenAI 兼容协议，换端点即可）
- [ ] 初赛阶段不要求 Demo 链接；总决赛才需公网 Demo 地址 + 完整代码 + 数据集 + readme
- [ ] 主账号明文凭证的去留待确认
- [ ] 本机 git CLI 未在 PATH（仓库 `.git` 存在，远端为 GitHub，直连不通，需走镜像/代理）；需要补装 Git for Windows 或用已有 Git 客户端
- [ ] Docker 未安装；容器化部署可改在云上 CCE/SWR 侧构建，本机不强依赖 Docker

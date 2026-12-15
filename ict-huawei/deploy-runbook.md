# 华为云部署 SOP（ict-huawei 线）

> 目标：把华伴 ChinaMate 以最小可用规模部署到华为云，满足赛题一「关联 RDS / Redis、云上部署」要求。
> 区域：`cn-north-4`（北京四）｜ 预算：代金券 ¥35、现金 ¥0，**按需开机、用完下线**。
> 原则：先在控制台/CLI 预检参数，再创建资源；不开机不扣费，开机只选最小规格。

## 1. 资源拓扑（最小可用）

```
                        公网入口（EIP / ELB 或 APIG）
                                  │
                          ┌───────▼────────┐
                          │  计算载体 ECS   │  apps/api (8788) + apps/web (3000)
                          │  或 CCE / FG    │
                          └───┬────────┬───┘
                  内网 VPC / 子网 │        │
              ┌──────────────────▼─┐  ┌──▼─────────────┐
              │ RDS（MySQL/PG）    │  │ DCS Redis 单节点 │
              └─────────────────────┘  └─────────────────┘
                                  │
                          ┌───────▼────────┐
                          │ OBS 桶（素材/备份）│
                          └────────────────┘
                                  │
                     AI 层：MaaS / ModelArts / 盘古兼容端点
```

## 2. 预检（只读，不扣费）

```bash
# CLI 版本与配置项
hcloud version
hcloud configure list

# 现有资源盘点（应为 0 或列出已有资源）
hcloud ECS ListServersDetails --cli-region=cn-north-4 --cli-output=json
hcloud RDS ListInstances --cli-region=cn-north-4 --cli-output=json
hcloud DCS ListInstances --cli-region=cn-north-4 --cli-output=json
hcloud VPC ListVpcs --cli-region=cn-north-4 --cli-output=json
obsutil ls
```

- 子用户 `agent-ops` 已具备 ECS / VPC / EIP / EVS / IMS / OBS / ModelArts 权限。
- RDS、DCS 的**创建/管理**权限待补：实测 `rds:instance:create` 被拒（DBS.01280003），需在 IAM 控制台给 `agent-ops` 挂 RDS、DCS 全量策略后再开通。

**已创建网络（cn-north-4，项目 01a23a30c8a4744e84acf71dca8285e7）**
- VPC `cm-ict-vpc`：`8349f3f9-eedb-47be-b7c1-e0300fd0252f`（10.0.0.0/16）
- 子网 `cm-ict-subnet`：`4c10250c-12ca-4852-84f2-88ad5fb1c1a7`（10.0.0.0/24，可用区 cn-north-4a）
- 安全组 `cm-ict-sg`：`f6a4e55f-8f79-4898-865c-530f0d2c3d52`（内网互通，数据库/缓存不对公网开放）

**已补挂策略（子用户 agent-ops）**：`RDSFullAccessPolicy`、`DCSFullAccessPolicy`。

**已创建实例（postPaid，用完退订）**
- RDS PostgreSQL 16 单机 `rds.pg.n1.medium.2`（1C2G / 40GB CLOUDSSD，备份保留 7 天）：`23b0744da2a049abbe9ad56534528da3in03`，端口 5432。
- DCS Redis 单机 `redis.single.xu1.tiny.128`（128MB）：`972d524b-d9b7-420d-bb20-819c2943b779`，端口 6379。
- 说明：该 RDS 档不接受 `keep_days=0` 关闭自动备份，已用默认保留 7 天；备赛期备份存储成本可忽略，实例删除后不再计费。

## 3. 分步开通

### Step 1 网络（VPC / 子网 / 安全组 / EIP）

1. 在 VPC 服务创建专有网络与子网（内网网段，如 `192.168.0.0/16` / 子网 `192.168.0.0/24`）。
2. 安全组放行：Web 入站 80/443（或演示端口）；API 仅内网可达；**不对公网开放数据库与 Redis 端口**。
3. 申请 EIP 绑定到计算载体入口。
4. 回填到 `env.example.huawei` 的 `VPC_ID / SUBNET_ID / SECURITY_GROUP_ID / EIP_ADDRESS`。

> 命令参数先核对：`hcloud VPC --help`、`hcloud EIP --help`；安全组属于 VPC 网络 API。

### Step 2 RDS 云数据库

1. 开通最小规格实例（MySQL 或 PostgreSQL，与 `packages/db` 方言一致），可用区选内网。
2. 设置数据库账号、密码，创建业务库；把连接串填入 `DATABASE_URL`。
3. 执行 Drizzle 迁移与种子数据：
   ```bash
   pnpm --filter @cm/db db:generate
   pnpm --filter @cm/db seed:config
   ```
4. 验收：API 启动不回退内存仓储，档案/任务/通知读写走 RDS。

### Step 3 DCS Redis

1. 开通最小规格单节点（Redis 兼容），与 RDS 同一 VPC 内网。
2. 配置访问 ACL/白名单，把连接地址、密码填入 `REDIS_URL / REDIS_HOST / REDIS_PORT / REDIS_PASSWORD`。
3. API 层加 Redis 适配器：会话、缓存、额度计数优先走 Redis；未连接时保留本地回退。

### Step 4 计算载体与应用部署

可选载体（按赛题展示需要选其一）：

| 载体 | 适用 | CLI 服务 |
|---|---|---|
| ECS 弹性云服务器 | 最直观，单机跑 api+web | `ECS`、`EVS`、`IMS` |
| CCE 容器引擎 | 容器化演示，对接 SWR 镜像仓库 | `CCE`、`SWR` |
| FunctionGraph 函数 | 后端 API 按需触发 | `FunctionGraph` |

部署要点：
- 镜像/包先构建：`pnpm install` → `pnpm build`；产物参考 `deploy/web`。
- 环境变量从 `env.example.huawei` 注入，**密钥不进镜像、不进仓库**。
- 安全组只暴露入口端口；数据库/缓存不挂公网。
- 预留健康检查接口，便于验收与排障。

### Step 5 OBS 对象存储

1. 创建桶（私有读写），用于素材、备份、静态资源。
2. 回填 `OBS_BUCKET / OBS_ENDPOINT`；上传走 `obsutil` 或应用内委托。
3. 不在桶内放任何明文凭证、密钥文件。

### Step 6 AI 层接入华为云

1. 在 MaaS / ModelArts Studio / 盘古大模型控制台开通模型，复制 OpenAI 兼容端点与 API Key。
2. 填入 `AI_BASE_URL / AI_API_KEY / AI_MODEL`，`AI_PROVIDER=openai-compatible`。
3. 保留 `stub` 回退：模型不可用时接口不挂，文案由确定性规则产出。
4. 记录使用的模型名称、版本与调用量，参赛材料里说明 AI 场景与创新点。

### Step 7 验收清单

- [ ] 公网入口可打开 Web 首页（中英双语）
- [ ] 走完「档案 → 任务计划 → 任务状态 → AI 助手 → 通知」主路径
- [ ] 数据库读写落在 RDS，会话/缓存可查 Redis
- [ ] 素材/备份可存取 OBS
- [ ] AI 回答走华为云模型（或明确记录 stub 回退原因）
- [ ] 导出资源清单与费用截图，供参赛材料使用

## 4. 费用红线

- 代金券合计 **¥35**，有效期至 **2027-01-12**；现金余额 ¥0，不要产生券外现金消耗。
- 只选**最小规格**；不开 GPU、不开大内存/高并发规格。
- 演示结束即**关机/退订**，避免空转计费。
- 下单前在控制台看预估小时费；优先包年包月里的最小档位，按需时长计费要随用随停。

## 5. 下线 / 退订步骤（用完即清）

1. 先停计算载体（ECS 关机 / CCE 实例缩容 / FG 触发器停用）。
2. 备份需要留存的数据与截图，再依次释放：DCS Redis → RDS → EIP → 安全组/子网/VPC。
3. 清空 OBS 桶对象后删除桶；删除前确认参赛材料已另存。
4. 检查快照、备份、镜像是否残留并清理。
5. 回费用中心核对：无待续费、无残留按需扣费。

## 6. 权限与凭证注意

- `agent-ops` 仅编程访问；控制台操作仍需主账号登录。
- 开通 RDS / DCS 若报 access denied，先补齐对应系统策略，不要临时把主账号密钥写进命令行或脚本。
- 主账号明文凭证（`Downloads\credentials.csv`）在参赛结束后评估删除；子用户密钥定期轮换。

## 7. 合规核查（参赛前逐项过）

1. **代码许可**：`pnpm-lock.yaml` 依赖逐个确认可商用；禁止引入 copyleft 污染参赛包。
2. **权重许可**：接入的模型/权重确认商用与再分发范围。
3. **数据许可**：知识库、种子数据确认来源授权，标注客户端 / 服务端 / 离线使用位置。
4. 个人数据最小化：演示环境不存真实身份证、手机号等敏感信息。

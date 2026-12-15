# 兜底证据（CLI 只读快照）

> 控制台截图待登录后采集；以下为 KooCLI 只读返回，可在材料中作为补充佐证。原始 JSON 见同目录 `cli-*.json`。
> 区域：cn-north-4（北京四）｜项目：01a23a30c8a4744e84acf71dca8285e7｜计费：postPaid 按需

## 1. VPC 网络
- VPC `cm-ict-vpc`：`8349f3f9-eedb-47be-b7c1-e0300fd0252f`，网段 `10.0.0.0/16`，状态 ACTIVE。
- 子网 `cm-ict-subnet`：`4c10250c-12ca-4852-84f2-88ad5fb1c1a7`，可用区 cn-north-4a。
- 安全组 `cm-ict-sg`：`f6a4e55f-8f79-4898-865c-530f0d2c3d52`（内网互通，库/缓存不挂公网）。

## 2. RDS 云数据库（PostgreSQL 16）
- 实例：`23b0744da2a049abbe9ad56534528da3in03`，名称 `cm-ict-rds`，状态 **ACTIVE**。
- 规格：`rds.pg.n1.medium.2`（1 vCPU / 2GB），存储 40GB CLOUDSSD。
- 版本：PostgreSQL 16.16（16.16.261201），单机 Single，可用区 cn-north-4a。
- 内网地址：`10.0.0.226`；内网 DNS：`23b0744da2a049abbe9ad56534528da3in03.internal.cn-north-4.postgresql.rds.myhuaweicloud.com`，端口 5432，开启 SSL。
- 备份：保留 7 天，时段 02:00-03:00（UTC）；维护窗 18:00-22:00。
- 无公网 IP / 公网域名。

## 3. DCS 分布式缓存（Redis 7.0）
- 实例：`972d524b-d9b7-420d-bb20-819c2943b779`，名称 `cm-ict-dcs`，状态 **RUNNING**。
- 规格：`redis.single.xu1.tiny.128`（单机 128MB），可用区 cn-north-4a，Redis 7.0。
- 内网地址：`10.0.0.160`；内网域名：`redis-972d524b-d9b7-420d-bb20-819c2943b779.cn-north-4.dcs.myhuaweicloud.com`，端口 6379。
- 无公网访问、未开公网 IP；创建者 IAM 用户 `agent-ops`。

## 4. IAM 授权（待控制台截图复核）
- 子用户 `agent-ops`（user_id 01a23d2cedbf71c989fd92e19fdc289f）已附加：`RDSFullAccessPolicy`、`DCSFullAccessPolicy`，另含 ECS/OBS/CES/VPC/EIP/EVS/IMS/ModelArts 策略。

## 5. ECS 弹性云服务器 + EIP（2026-12-15，按需计费 postPaid）
- 实例 `cm-ict-ecs`：`69720306-cf22-4331-8d92-4baf7c031438`，状态 **ACTIVE（运行中）**。
- 规格：`t6.medium.2`（通用入门型，1 vCPU / 2 GiB）；镜像 Ubuntu 22.04 server 64bit（公共镜像）；系统盘 20GB 通用型SSD（GPSSD），按需计费。
- 网络：VPC `cm-ict-vpc`，子网 `cm-ict-subnet`，安全组 `cm-ict-sg`，密钥对 `agent-ops-key`，可用区 cn-north-4a。
- 内网地址：`10.0.0.37`；弹性公网IP：`121.36.99.226`，EIP ID `8a19f83b-9915-420c-b039-9befde227053`，全动态 BGP，带宽 `cm-ict-eip-bw` 5 Mbit/s，按流量计费，已绑定主网卡。
- 安全组入站仅放通 TCP 22 / 3000 / 8788（0.0.0.0/0）；RDS 5432、DCS 6379 **未对公网放行**。
- 服务现状：8788(api)、3000(web) 公网健康检查返回 200；当前为最小健康端点，**DB/Redis 未连（not-connected）**，真实 `apps/api`、`apps/web` 由代码联调线后续部署。
- 部署方式：实例经 `user_data` 云初始化拉起 `ict-health.service`（脚本见 `ict-health.userdata.sh`）。

## 6. MaaS 模型接入（2026-12-15，cn-southwest-2 贵阳一）
- OpenAI 兼容 base_url：`https://api.modelarts-maas.com/openai/v1`（来自官方文档）。
- 已开通文本模型：openPangu-2.1-Pro；model 参数值 `openpangu-2.1-pro`。
- embedding 候选：bge-m3（端点 `/v1/embeddings`），**尚未开通**，本地配置留空回退关键词召回。
- API Key 已创建，**仅存本地 gitignore `.env.huawei`**；不进截图/仓库/材料/报告，列表截图密钥打码 `LcZ3****svg`。
- 实测：`/openai/v1/chat/completions` 返回 HTTP_OK，模型回显 `openpangu-2.1-pro`。

## 待补：控制台截图
登录华为云控制台后，按 `README.md` 清单逐页截取：IAM 授权页、VPC 拓扑、RDS 列表/详情、DCS 列表/详情。截图须露出地址栏与资源名/规格/可用区/状态，密钥与个人信息打码。

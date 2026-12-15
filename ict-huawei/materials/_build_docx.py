# -*- coding: utf-8 -*-
"""生成初赛正式交付件：赛题1-齐鲁理工学院-保二争一-印贤聪-18620990303.docx
口径依据 materials/01 草稿与已核实事实；无依据字段保留醒目占位。
"""
from docx import Document
from docx.shared import Pt, Cm
from docx.oxml.ns import qn

OUT = r"E:\AI软件项目_华伴AI\ict-huawei\materials\赛题1-齐鲁理工学院-保二争一-印贤聪-18620990303.docx"

doc = Document()

# 页面边距
for section in doc.sections:
    section.left_margin = Cm(2.5)
    section.right_margin = Cm(2.5)
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)

# Normal 字体
normal = doc.styles["Normal"]
normal.font.name = "Times New Roman"
normal.font.size = Pt(10.5)
normal.element.rPr.rFonts.set(qn("w:eastAsia"), "宋体")


def set_run(run, bold=False, size=10.5):
    run.bold = bold
    run.font.size = Pt(size)
    run.font.name = "Times New Roman"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "宋体")


def add_para(text="", bold=False, size=10.5, align=None, space_after=6):
    p = doc.add_paragraph()
    if align is not None:
        p.alignment = align
    p.paragraph_format.space_after = Pt(space_after)
    if text:
        r = p.add_run(text)
        set_run(r, bold=bold, size=size)
    return p


def add_heading(text, size=12):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    r = p.add_run(text)
    set_run(r, bold=True, size=size)
    return p


def fill_cell(cell, segments):
    """segments: list of (text, bold)；单元格内多段文本。"""
    cell.text = ""
    p = cell.paragraphs[0]
    for i, (text, bold) in enumerate(segments):
        r = p.add_run(text)
        set_run(r, bold=bold)


def add_table(rows):
    t = doc.add_table(rows=len(rows), cols=2)
    t.style = "Table Grid"
    t.autofit = False
    for i, (label, content) in enumerate(rows):
        c0, c1 = t.rows[i].cells
        c0.width = Cm(4.2)
        c1.width = Cm(12.0)
        fill_cell(c0, [(label, True)])
        fill_cell(c1, content)
    return t


# ============ 封面信息 ============
add_para("第十一届华为ICT大赛中国赛 · 创新赛 · 赛题一", bold=True, size=14, align=1, space_after=4)
add_para("作品信息收集表（初赛阶段）", bold=True, size=13, align=1, space_after=8)
add_para("作品名称：华伴 ChinaMate · 面向来华留学生的 AI 主动式事务助手", size=11, align=1, space_after=4)
add_para("队伍：齐鲁理工学院 · 保二争一 ｜ 队长：印贤聪 ｜ 指导老师：刘娈琦", size=11, align=1, space_after=8)
note = add_para("", space_after=8)
r = note.add_run("说明：本表依据《01_作品信息收集表-草稿.md》结构重建；官方模板需在已登录华为人才在线的会话内重新下载核对（见《模板获取失败说明.md》）。标注【待…确认】的字段暂无仓库/官方依据，提交前须由队长或指导老师补齐。")
set_run(r, bold=False, size=9)

# ============ 一、参赛队伍信息 ============
add_heading("一、参赛队伍信息")
add_table([
    ("参赛赛道 / 赛题", [("创新赛 · 赛题一：基于华为云产品打造 AI 创新应用。", False)]),
    ("学校名称", [("齐鲁理工学院", False)]),
    ("队伍名称", [("保二争一", False)]),
    ("队长姓名", [("印贤聪", False)]),
    ("指导老师", [("刘娈琦", False)]),
    ("联系邮箱", [("935008166@qq.com", False), ("（提交前由队长复核是否可正常收发）", False)]),
    ("联系手机", [("18620990303", False)]),
    ("赛区", [("【待队长确认】", True), ("以官方报名信息为准（草稿记录为山东）。", False)]),
    ("队员名单（姓名/学号/分工）", [("【待队长 / 指导老师确认】", True), ("除队长外其余成员仓库无记录；建议分工：产品/前端、后端与规则引擎、知识库与数据、测试与材料。", False)]),
])

# ============ 二、作品基本信息 ============
add_heading("二、作品基本信息")
add_table([
    ("作品名称（中文）", [("华伴 ChinaMate · 面向来华留学生的 AI 主动式事务助手", False), ("（最终定名待指导老师确认）", False)]),
    ("作品名称（英文）", [("【待队长确认】", True), ("ChinaMate — an AI proactive assistant for international students in China（由产品定位直译，未定名）。", False)]),
    ("一句话介绍", [("把散落在官方渠道与社区经验里的来华事务信息，编译成留学生落地前就能逐项执行的任务清单与可溯源答疑。", False)]),
    ("产品形态", [("移动端 Web 应用（PWA）；默认英文界面，可切换中文。", False)]),
    ("目标用户", [("MVP：首次来华、签证与居留手续复杂、语言尚未完全适应的国际学生；后续可扩展到在华游客、在华外国工作者。", False)]),
    ("解决的核心问题", [("留学生不知道自己该先办什么；信息分散、互相矛盾、存在语言障碍；通用大模型回答流畅，但时限、材料清单等细节易出错且不可核验。", False)]),
    ("核心功能", [("① 三步建档生成个性化任务计划（11 个版本化任务模板 + 依赖基线）；② 任务步骤清单、材料、官方入口与进度跟踪；③ AI 答疑（分层来源召回 + 确定性护栏 + 可选 LLM 润色）；④ 场景化中文沟通卡与文化内容；⑤ 通知与提醒规则。", False)]),
])

# ============ 三、技术与华为云产品 ============
add_heading("三、技术与华为云产品（赛题一硬要求对照）")
add_table([
    ("使用的华为云产品", [
        ("已开通 / 已实测：", True),
        ("VPC 虚拟私有云、子网、安全组；RDS PostgreSQL 16.16 单机；DCS Redis 7.0 单机；ECS + EIP 最小规格实例；华为云 MaaS 文本模型 openpangu-2.1-pro（cn-southwest-2 贵阳一，OpenAI 兼容端点，最小请求实测通过）；CodeArts 码道智能体已真实使用留证（classifyArrivalStatus 纯函数 + 最简测试，Vitest v2.1.9 13 用例通过）。", False),
        ("进行中 / 待验证：", True),
        ("真实 apps/api、apps/web 尚未上云；ECS 内网连库连缓存待验证；embedding bge-m3 未开通；OBS 未建桶（预留）。", False),
    ]),
    ("区域 / 可用区", [("主区域 cn-north-4（北京四），可用区 cn-north-4a；MaaS 区域 cn-southwest-2（贵阳一）。", False)]),
    ("RDS 实例", [
        ("PostgreSQL 16.16 单机，1C2G / 40GB SSD 云盘，按需计费（postPaid），内网 10.0.0.226:5432，状态 ACTIVE；实例 ID 23b0744da2a049abbe9ad56534528da3in03。Postgres 仓储（身份/会话/档案/计划任务/通知/幂等/配置/知识/文化/消息）代码已实现；本机不在 VPC 内网，TCP 不可达，PG 连通、迁移应用与种子入库待 ECS 内网环境验证。", False),
    ]),
    ("DCS 实例", [
        ("Redis 7.0 单机 128MB，按需计费，内网 10.0.0.160:6379，状态 RUNNING；实例 ID 972d524b-d9b7-420d-bb20-819c2943b779。Redis 适配器（会话读穿缓存 + JSON 缓存 + 额度计数，连接失败回退进程内内存）代码已实现；DCS 读写待 ECS 内网环境验证。", False),
    ]),
    ("ECS + EIP", [
        ("ECS cm-ict-ecs（ID 69720306-cf22-4331-8d92-4baf7c031438，t6.medium.2，1vCPU/2GiB，Ubuntu 22.04 64bit，20GB 通用型SSD，cn-north-4a，内网 10.0.0.37）；EIP cm-ict-eip-bw（ID 8a19f83b-9915-420c-b039-9befde227053，公网 121.36.99.226，5Mbit/s 按流量计费，已绑定）；安全组入站仅 TCP 22/3000/8788，5432/6379 不对公网。", False),
    ]),
    ("后端技术栈", [("Node.js / TypeScript，pnpm monorepo；规则引擎为纯函数包；Drizzle 数据层。", False)]),
    ("前端技术栈", [("Next.js（PWA），中英双语（i18n），本地状态优先。", False)]),
    ("AI 接入方式", [
        ("OpenAI 兼容抽象层（openai-compatible）；已配置华为云 MaaS openpangu-2.1-pro 兼容端点并通过最小请求实测（/chat/completions 返回 HTTP_OK，模型回显 openpangu-2.1-pro；区域 cn-southwest-2）；embedding 候选 bge-m3 未开通，留空回退关键词召回；模型异常 / 缺配置仍回退 stub 确定性文案；表达层为通用 openai-compatible 抽象，未内置专门 MaaS 适配器。Key 仅存本地 gitignored 配置，不进材料 / 截图。", False),
    ]),
    ("代码仓库链接", [("初赛可不填；现阶段私有仓库；本阶段未做任何 git 提交，开源到 Gitee / GitHub 为中国总决赛阶段事项。", False)]),
    ("Demo 公网地址", [("初赛不要求 Demo 链接。ECS 公网健康检查 http://121.36.99.226:8788/health 与 http://121.36.99.226:3000/ 均返回 200；当前仅为最小健康端点（ict-health.service），真实 apps/api、apps/web 尚未上云，健康检查 db/redis = not-connected，不得写成业务应用已部署上云。", False)]),
])

# ============ 四、创新点与应用价值 ============
add_heading("四、创新点与应用价值（对应评审权重）")
add_table([
    ("创新性要点（60%）", [
        ("① 主动式规划：不等用户提问，按身份 / 阶段 / 状态识别待办事项并排好依赖与优先级；② 判定与表达分离：风险分级、引用、置信度、拒答由确定性规则产出，LLM 只做措辞润色且无权新增事实；③ 分层来源 + 核验闭环：L1 官方机构 / L2 官方企业院校 / L3 权威公开 / L4 社区聚合，L4 不进事实结论；④ 三态适用性建模：信息不足降级为「待确认」并列出缺失字段，任务不静默消失。", False),
    ]),
    ("应用价值要点（40%）", [
        ("① 把「读完攻略仍不知道先做什么」变成一条可勾选的行动队列；② 高风险事务（签证 / 居留 / 工作 / 医疗）强制导向官方渠道，降低照着错误信息办事的失败成本；③ 覆盖出发前 30 天准备周期，可复用到游客、在华工作者场景；④ 双语界面 + 沟通卡降低语言门槛。", False),
    ]),
    ("可量化效果指标", [
        ("工程质量与离线评估结果见第五节；业务效果指标（完成率、采纳率、响应时长、覆盖率等）初赛阶段为口径定义，目标值", False),
        ("【待队长 / 指导老师确认】", True),
        ("，不在本表填写虚构数值。", False),
    ]),
])

# ============ 五、离线实测与种子数据 ============
add_heading("五、离线实测与种子数据（本地离线运行 / 评估集口径）")
add_table([
    ("单测合计", [("451 通过，无失败：rule-engine 298、task-templates 53、contracts 38、web 62。", False)]),
    ("规则引擎覆盖率", [("行 97.27% ｜ 函数 97.77% ｜ 分支 93.61%。", False)]),
    ("AI 助手合规评估", [("34/34 通过（insufficient_source 21、grounded 8、out_of_scope 4、error 1）；内存仓储直装，不走 HTTP。", False)]),
    ("知识引擎评估", [("主评估 26/26、离线兜底 9/9、限流用例 1 通过。", False)]),
    ("种子数据", [
        ("知识来源 19 条（L1 9 / L2 10）；文化内容 16 篇；任务模板 11 套；演示画像为尼日利亚（NG）合成用户。规划生源国：泰国、巴基斯坦、越南、俄罗斯、印尼；规划城市：北京、上海、广州、杭州、成都——尚未入库，为后续扩量计划。", False),
    ]),
    ("口径备注", [("以上为 2026-12-14 本地离线运行 / 评估集结果，不等同线上真实用户满意度；打包材料前建议重跑一次，以最新输出为准。", False)]),
])

# ============ 六、合规与材料边界 ============
add_heading("六、合规与材料边界")
add_table([
    ("数据来源说明", [("知识库首批为官方入口登记簿（19 条种子：L1 9 / L2 10）；社区 / 聚合来源不进入事实结论；文化文案 16 篇为团队撰写种子内容。正文抓取入库、向量召回属后续阶段。", False)]),
    ("许可证合规", [
        ("代码许可 / 模型权重许可 / 训练数据许可三层核查进行中：部分项仓库尚无授权文件记录，标「待确认」；上线 / 决赛前须逐项补齐依赖许可清单、模型与权重许可、数据版权与隐私政策文档。", False),
    ]),
    ("隐私与敏感信息", [("演示用户为合成画像；演示环境不存真实身份证、手机号等敏感信息；API Key、主账号凭证不进材料与截图。隐私政策成文待补。", False)]),
])

# ============ 七、参赛声明 / 版权承诺 / 签字盖章 ============
add_heading("七、参赛声明 / 版权承诺 / 签字盖章（官方栏目占位）")
add_para("以下栏目按常见官方模板预留；取得官方原件后以原件措辞为准。", size=9)
add_para("参赛声明：本队声明所提交作品为参赛队伍独立完成，未侵犯第三方著作权、商标权或其他权利；材料内容真实，未编造实测数据。", space_after=6)
add_para("版权承诺：参赛作品知识产权归参赛者所有，参赛者同意无偿向大赛组委会提供并授予复制、发行、展览、教学培训、放映、信息传播等权利，组委会无需另行支付费用。", space_after=6)
add_para("队长签字：______________________　　指导老师签字：______________________　　日期：________年______月______日", space_after=6)
add_para("（学校 / 学院盖章栏：预留）", space_after=6)

# ============ 八、待确认清单 ============
add_heading("八、待队长 / 指导老师确认项清单")
confirm_items = [
    "赛区（以官方报名信息为准）；",
    "队员姓名、学号、角色分工；",
    "作品英文定名；作品中文最终定名；",
    "各项业务指标目标值（完成率、采纳率、响应时长、来源覆盖率、引用可溯源率等）；",
    "对外联系方式是否使用上述邮箱 / 手机；",
    "取得官方模板原件后，核对本表栏目并回填官方特有声明 / 承诺 / 签署页。",
]
for i, item in enumerate(confirm_items, 1):
    add_para(f"{i}. {item}", space_after=4)

# 收尾
add_para("", space_after=4)
tail = add_para("", space_after=2)
r = tail.add_run("参赛包命名（已核实口径）：赛题1-齐鲁理工学院-保二争一-印贤聪-18620990303.zip")
set_run(r, bold=True, size=10.5)

doc.save(OUT)
print("saved:", OUT)

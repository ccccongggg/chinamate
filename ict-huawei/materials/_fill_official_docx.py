# -*- coding: utf-8 -*-
"""用官方《模板1 作品信息收集表》原件填充华伴 ChinaMate 参赛信息。

来源模板：C:/Users/Cccong/Downloads/【赛题1-模板1】...docx（官方原件，25,211 字节）
输出：同目录下按提交规范命名的 docx。
纪律：所有无依据字段保留【待确认：…】占位，不编造。
"""
import os
import shutil
from docx import Document
from docx.shared import Pt
from docx.oxml.ns import qn

SRC = os.path.join(os.environ['TEMP'], 'se1_official.docx')
OUT_DIR = r'E:\AI软件项目_华伴AI\ict-huawei\materials'
OUT = os.path.join(OUT_DIR, '赛题1-齐鲁理工学院-保二争一-印贤聪-18620990303.docx')


def set_cell(cell, texts, size=10.5, bold=False, indent=False):
    """把单元格内容替换为多段文本，统一宋体、五号、1.25 倍行距。"""
    # 删除多余段落，只留第一个
    for p in cell.paragraphs[1:]:
        p._element.getparent().remove(p._element)
    first = cell.paragraphs[0]
    for r in list(first.runs):
        r._element.getparent().remove(r._element)

    for i, text in enumerate(texts):
        p = first if i == 0 else cell.add_paragraph()
        run = p.add_run(text)
        run.font.size = Pt(size)
        run.font.name = '宋体'
        run.font.bold = bold
        rpr = run._element.get_or_add_rPr()
        rfonts = rpr.find(qn('w:rFonts'))
        if rfonts is None:
            rfonts = rpr.makeelement(qn('w:rFonts'), {})
            rpr.append(rfonts)
        rfonts.set(qn('w:eastAsia'), '宋体')
        pf = p.paragraph_format
        pf.space_before = Pt(0)
        pf.space_after = Pt(2)
        pf.line_spacing = 1.25
        if indent:
            pf.first_line_indent = Pt(size * 2)


# ---------------------------------------------------------------- 文案
INTRO_BG = (
    '来华留学生落地中国的前 30 天，需要连续办理签证核实、临时住宿登记、体检、居留许可、'
    '手机卡、银行卡、校园报到等十余项事务。这些事务有先后依赖、有截止时间，信息却分散在学校、'
    '使领馆、口岸与社交平台，口径不一、语言不通。通用搜索给出的是信息洪流，读完仍不知道'
    '「现在该做什么」；通用大模型表达流畅，但时限与材料细节容易出错，且答案不可核验，'
    '而签证、居留一类高风险事项一旦照错办理，失败成本极高。'
)
INTRO_BG2 = (
    '华伴 ChinaMate 把这些事务「编译」成可执行、可追溯的行动计划：用户填写身份与到校日期后，'
    '规则引擎生成带前置依赖与优先级的有序任务清单，首页只呈现一件「下一步」并解释为什么现在做；'
    '每条要求标注发布机构与核验日期，高风险事项自动降级为经验参考并导向官方入口；'
    'AI 只负责措辞润色，判定、引用与拒答由确定性代码产出，来源不足时明确拒答而不是猜测。'
    '产品定位不是又一个搜索框，而是留学生落地期的事务陪跑。'
)

HUAWEI_VALUE = [
    '本作品从需求拆解到公网上线全程使用华为云产品完成，形成「想法 → 应用」的闭环：',
    '（1）代码生成：使用华为云码道 CodeArts 代码智能体承接真实编码任务——参照仓库既有规则引擎的'
    '纯函数风格，生成 classifyArrivalStatus 判定函数并配套测试，13 条 Vitest 用例全部通过，'
    '产物与测试结果在 CodeArts 中留痕。',
    '（2）云资源快速开通：基于华为云 CLI 与 Skills，以最小规格在 cn-north-4 创建 VPC、子网、安全组、'
    'RDS PostgreSQL 16、DCS Redis 7.0、ECS 与 EIP，全部按需计费；安全组只放通必要端口，'
    '数据库与缓存不对公网暴露。',
    '（3）模型能力接入：通过 ModelArts MaaS 调用 openpangu-2.1-pro（OpenAI 兼容端点）承担助手'
    '表达层润色。模型无权新增事实，风险判定、引用组装与拒答全部由确定性代码产出；模型超时或异常时'
    '自动回退模板文案，保证答案始终可核验。',
    '（4）项目构建与部署：在一台 1vCPU/2GiB 的 ECS 上完成 Node 运行时、依赖安装、22 张表的迁移与'
    '种子数据入库，用 systemd 托管 API（8788）与 Web（3000），前端经同源 BFF 反向代理到内网 API，'
    '公网可直接访问演示。',
    '（5）问题修复：部署过程中定位并修复了三处只在云上暴露的缺陷——RDS 平台自签证书导致 TLS 握手'
    '失败、缓存适配器未发送 AUTH 指令导致 NOAUTH、连接空闲被误判为故障后永久降级到内存。'
    '这些修复同时反哺了主线代码，使「云上可运行」成为可复现能力而非一次性演示。',
    '（6）数据合规：知识库按 L1 官方机构 / L2 官方企业院校 / L3 权威公开 / L4 社区聚合分层，'
    'L4 社区内容不进入事实结论；192 个生产依赖经核查全部为宽松许可，无 copyleft 传染风险。',
]

TECH = [
    '一、整体技术方案',
    '三层架构：Next.js 14 前端（App Router + 同源 BFF 代理，浏览器只与 /api/proxy/* 通信，'
    'sid 用 HttpOnly Cookie 保管）→ Express + TypeScript API（领域服务、规则引擎、确定性护栏）→ '
    'PostgreSQL 16（业务数据，预留 pgvector 向量检索）与 Redis 7（会话读穿缓存、JSON 缓存、额度计数）。',
    '部署拓扑（华为云 cn-north-4）：VPC 10.0.0.0/16 内，ECS 承载应用，RDS 与 DCS 仅内网可达，'
    'EIP 提供唯一公网入口且只放通 22/3000/8788；模型能力由 cn-southwest-2 的 MaaS 提供。'
    '仓储层做了双实现：DATABASE_URL 缺失时自动切换内存仓储，Redis 不可用时回退进程内 Map，'
    '保证演示链路任何单点故障都不白屏。',
    '二、关键技术模块',
    '模块1 规则引擎（判定内核）：11 套版本化任务模板（T01–T11），每个模板带触发条件、'
    '三态适用性（适用/待确认/不适用）、前置依赖、截止规则与优先级；输入用户画像，输出有序计划与'
    'PlanResult.counts。规则引擎单测 298 例通过，行覆盖率 97.27%、分支 93.61%。',
    '模块2 知识召回与回答护栏：分层来源登记簿 + 关键词/向量混合召回（embedding 未配置时自动回退'
    '关键词），回答分三态——有据作答（grounded）、仅经验参考（experience_only）、来源不足拒答'
    '（insufficient_source）。高风险问题一律走护栏并附官方入口，L4 社区内容只作经验补充、不进事实结论。',
    '模块3 会话与持久化：匿名会话 + HttpOnly Cookie，Postgres 仓储覆盖 22 张表（用户/会话/档案/'
    '计划/任务/通知/知识/文化等），Redis 承接会话读穿缓存与额度计数；连接池支持云数据库自签 CA 的'
    'TLS 配置，缓存适配器在握手阶段完成 AUTH 并对空闲回收自动重连。',
    '三、方案最终达到的效果（可量化指标）',
    '（1）工程质量：451 条单测通过（规则引擎 298 / 任务模板 53 / 契约 38 / Web 62），'
    '规则引擎行覆盖率 97.27%。',
    '（2）AI 合规性：离线评估集 34/34 通过，其中来源不足拒答 21 例、有据作答 8 例、超范围 4 例、'
    '异常兜底 1 例——高风险问题 100% 走护栏（设计目标，非线上实测）。',
    '（3）知识引擎：主评估 26/26、离线兜底 9/9 通过。',
    '（4）线上可用性：公网首屏返回 200，API 健康检查 {"ok":true,"db":true}，RDS 已入库'
    '文化内容 16 篇、知识来源 19 条、城市 4 个、院校 2 所，DCS 读写命中真实实例。',
    '（5）业务指标：任务完成率、AI 回答采纳率、平均响应时长等口径已定义（见材料 05），'
    '初赛阶段无线上流量，目标值待队长与指导老师确认。',
]

SHOWCASE = [
    '1. 在线 Demo（备赛期保留，可直接访问）：http://121.36.99.226:3000/zh',
    '2. 截图：中文落地页、探索中国（16 篇文化内容来自 RDS）、知乎知识库（53 条索引内容），'
    '见 materials/evidence/20261215-public-*.png。',
    '3. 演示视频：待补（可单独作为附件打包上传）。',
    '4. 团队合照：待补（1 张，2M 以内，粘贴至上方「团队合照」单元格）。',
]

# ---------------------------------------------------------------- 填充
doc = Document(SRC)
tbl = doc.tables[0]
rows = tbl.rows

set_cell(rows[1].cells[1], ['齐鲁理工学院'])
set_cell(rows[2].cells[1], ['保二争一'])
set_cell(rows[4].cells[1], ['刘娈琦'])
set_cell(rows[4].cells[2], ['印贤聪（队长）'])
set_cell(rows[4].cells[3], ['【待确认：队员2】'])
set_cell(rows[4].cells[4], ['【待确认：队员3】'])
set_cell(rows[5].cells[1], ['18620990303'])
set_cell(rows[6].cells[1], ['195311697@qq.com'])
set_cell(rows[7].cells[1], ['提交前粘贴 1 张团队合照（约 2M）到本单元格'])
set_cell(rows[10].cells[1], ['华伴 ChinaMate'])
set_cell(rows[11].cells[1], ['生活应用 / 教育服务——来华留学生落地期事务助手'])
set_cell(rows[12].cells[1], [
    '华为云码道 CodeArts 代码智能体（代码生成）；ModelArts MaaS 盘古大模型 openpangu-2.1-pro'
    '（表达层润色）；RDS PostgreSQL 16（业务数据）；DCS Redis 7.0（缓存与会话）；'
    'ECS + EIP（应用部署与公网访问）；VPC / 子网 / 安全组（网络隔离）'
])
set_cell(rows[13].cells[1], [
    '1、方案的背景和价值',
    INTRO_BG,
    INTRO_BG2,
    '2、华为云产品在开发全流程中的使用价值',
] + HUAWEI_VALUE)
set_cell(rows[14].cells[1], TECH)
set_cell(rows[15].cells[1], SHOWCASE)

# 表格内首行缩进只给说明段落，避免表格过挤；整体再压一点段后距
for row in rows:
    for cell in row.cells:
        for p in cell.paragraphs:
            p.paragraph_format.space_after = Pt(2)

os.makedirs(OUT_DIR, exist_ok=True)
doc.save(OUT)
print('SAVED', OUT, os.path.getsize(OUT))
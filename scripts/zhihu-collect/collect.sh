#!/usr/bin/env bash
# 采集脚本：把知乎站内搜索的真实结果落到本地 JSON 缓存。
#
# ⚠️ 额度极紧（知乎免费档 10 次/天），只在**建库/扩库**时跑，运行时不调用。
#    跑之前先确认今天还有额度；跑完把 raw/ 提交进仓库（产物即语料快照）。
#
# 与队友的 `apps/hackathon/src/zhihu/data/collect.sh` 的差别只有两处：
#   1. 原始结果落在**本目录**的 `raw/`（不污染队友的目录）；
#   2. 归一化走 `scripts/zhihu-collect/build-dataset.mjs`，它**合并**进
#      `apps/web/src/zhihu/dataset.json`（不覆盖），并自动刷新 `index.json`
#      与 `corpus-meta.ts` 的条数常量。
set -u

CLI="${ZHIHU_CLI:-C:/Users/Cccong/AppData/Local/ZhihuCLI/current/zhihu-cli.exe}"
OUT="$(cd "$(dirname "$0")" && pwd)/raw"
mkdir -p "$OUT"

collect () {
  local name="$1"; shift
  local query="$1"; shift
  local count="${1:-8}"
  echo "==> $name : $query"
  "$CLI" search zhihu --query "$query" --count "$count" --pretty > "$OUT/$name.json" 2>"$OUT/$name.err"
  if grep -q '"Code": 0' "$OUT/$name.json"; then
    echo "    ok $(wc -c < "$OUT/$name.json") bytes"
  else
    echo "    FAILED"; head -5 "$OUT/$name.err"
  fi
  sleep 1
}

collect accommodation_registration "外国人 临时住宿登记 派出所 24小时内 办理"
collect sim_card "留学生 中国 手机卡 办理 实名 运营商 推荐"
collect bank_account "外国人 中国 银行开户 需要什么材料 留学生"
collect renting "留学生 租房 避坑 中介 押金 合同"
collect healthcare "外国人在中国 看病 医院 挂号 费用 医保"
collect part_time_work "留学生 勤工助学 校外实习 工作许可 规定"
collect payment "外国人 支付宝 微信支付 绑定 银行卡 实名"
collect enrollment "留学生 报到 入学 体检 校园卡 材料"
collect visa_residence_permit "外国留学生 学习类居留许可 办理流程 材料 30天"
# 出行/交通（2026-12-05 新增）：原 9 个主题之外，留学生问得最多的一类是
# 「怎么买火车票 / 能不能用护照坐高铁」——原查询集里完全没有这一类，
# 导致这类提问落到"语料没覆盖"里。选词刻意带上「实名 + 闸机 + 外籍」。
collect transport "留学生 中国 火车票 高铁 购票 实名 闸机 外籍"
echo "done"
echo
echo "下一步： node scripts/zhihu-collect/build-dataset.mjs   # 归一化 + 合并进 dataset/index"

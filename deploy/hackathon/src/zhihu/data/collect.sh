#!/usr/bin/env bash
# 一次性采集脚本：把知乎站内搜索的真实结果落到本地 JSON 缓存。
# 额度极紧（10 次/天），只在建库时跑一次，产物提交进仓库，运行时不调用。
set -u
CLI="C:/Users/Cccong/AppData/Local/ZhihuCLI/current/zhihu-cli.exe"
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
echo "done"

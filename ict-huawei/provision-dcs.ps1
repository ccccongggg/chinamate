# 华为ICT参赛线：开通最小规格 DCS Redis 单机（按需 postPaid，用完退订）
# 用 --cli-jsonInput 传 body，避开 CLI 与系统 --password 的参数同名冲突。
# 密码只写本机临时文件，不落仓库、不回显对话。
$ErrorActionPreference = 'Stop'
$hcloud = 'C:\Users\Cccong\hcloud\hcloud.exe'

$upper = -join ((65..90) | Get-Random -Count 2 | ForEach-Object {[char]$_})
$lower = -join ((97..122) | Get-Random -Count 6 | ForEach-Object {[char]$_})
$digit = -join ((48..57) | Get-Random -Count 2 | ForEach-Object {[char]$_})
$spec  = -join ((33,64,37,94,45,95,61,43) | Get-Random -Count 2 | ForEach-Object {[char]$_})
$pass = "$upper$lower$digit$spec"

$body = [ordered]@{
  header = @{ 'X-Language' = 'zh-cn' }
  path   = @{ project_id = '01a23a30c8a4744e84acf71dca8285e7' }
  body   = [ordered]@{
    name              = 'cm-ict-dcs'
    engine            = 'Redis'
    engine_version    = '7.0'
    spec_code         = 'redis.single.xu1.tiny.128'
    capacity          = 0.125
    az_codes          = @('cn-north-4a')
    vpc_id            = '8349f3f9-eedb-47be-b7c1-e0300fd0252f'
    subnet_id         = '4c10250c-12ca-4852-84f2-88ad5fb1c1a7'
    password          = $pass
    bss_param         = @{ charging_mode = 'postPaid'; is_auto_pay = 'false' }
  }
}

$bodyFile = Join-Path $env:TEMP 'dcs_body.json'
$body | ConvertTo-Json -Depth 6 | Out-File -FilePath $bodyFile -Encoding utf8

$passFile = 'E:\AI软件项目_华伴AI\.env.huawei.dcs-pass.tmp'
$pass | Out-File -FilePath $passFile -Encoding utf8 -NoNewline

& $hcloud DCS CreateInstance --cli-region=cn-north-4 --cli-output=json --cli-jsonInput=$bodyFile 2>&1 |
  Out-File -FilePath "$env:TEMP\dcs_create_final.txt" -Encoding utf8
Get-Content "$env:TEMP\dcs_create_final.txt" -Encoding utf8

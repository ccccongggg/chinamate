# 华为ICT参赛线：开通最小规格 RDS（按需 postPaid，用完退订）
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
  header = @{ 'X-Client-Token' = ''; 'X-Language' = '' }
  path   = @{ project_id = '01a23a30c8a4744e84acf71dca8285e7' }
  body   = [ordered]@{
    name              = 'cm-ict-rds'
    availability_zone = 'cn-north-4a'
    datastore         = @{ type = 'PostgreSQL'; version = '16' }
    flavor_ref        = 'rds.pg.n1.medium.2'
    vpc_id            = '8349f3f9-eedb-47be-b7c1-e0300fd0252f'
    subnet_id         = '4c10250c-12ca-4852-84f2-88ad5fb1c1a7'
    security_group_id = 'f6a4e55f-8f79-4898-865c-530f0d2c3d52'
    volume            = @{ size = 40; type = 'CLOUDSSD' }
    region            = 'cn-north-4'
    backup_strategy   = @{ keep_days = 7; start_time = '02:00-03:00' }
    charge_info       = @{ charge_mode = 'postPaid'; is_auto_pay = $false; is_auto_renew = $false }
    password          = $pass
  }
}

$bodyFile = Join-Path $env:TEMP 'rds_body.json'
$body | ConvertTo-Json -Depth 6 | Out-File -FilePath $bodyFile -Encoding utf8

$passFile = 'E:\AI软件项目_华伴AI\.env.huawei.rds-pass.tmp'
$pass | Out-File -FilePath $passFile -Encoding utf8 -NoNewline

& $hcloud RDS CreateInstance --cli-region=cn-north-4 --cli-output=json --cli-jsonInput=$bodyFile 2>&1 |
  Out-File -FilePath "$env:TEMP\rds_create_final.txt" -Encoding utf8
Get-Content "$env:TEMP\rds_create_final.txt" -Encoding utf8

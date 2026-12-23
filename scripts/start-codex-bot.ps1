$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $root 'runtime'
$entry = Join-Path $PSScriptRoot 'run-codex-bot.mjs'
$config = Join-Path $runtime 'config.json'
if (-not (Test-Path -LiteralPath $config)) { throw '先运行 configure-codex-bot.ps1，配置新应用。旧机器人未修改。' }
$pidFile = Join-Path $runtime 'supervisor.json'
if (Test-Path -LiteralPath $pidFile) {
  $info = Get-Content -Raw -LiteralPath $pidFile | ConvertFrom-Json
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($info.pid)"
  if ($proc) {
    if ($proc.CommandLine -and ($proc.CommandLine.IndexOf($entry, [StringComparison]::OrdinalIgnoreCase) -ge 0)) { Write-Output '新机器人后台入口已经运行，连接状态请查看它自己的日志。'; exit 0 }
    throw '登记 PID 已被其他进程使用；未启动重复实例，也不会终止那个进程。'
  }
}
$node = (Get-Command node -ErrorAction Stop).Source
Start-Process -FilePath $node -ArgumentList @('"' + $entry + '"') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'launcher.stdout.log') -RedirectStandardError (Join-Path $runtime 'launcher.stderr.log')
Write-Output '新机器人后台入口已启动。此消息不代表飞书已连接成功；请检查 runtime 下的独立日志。'

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $root 'runtime'
$pidFile = Join-Path $runtime 'supervisor.json'
$entry = Join-Path $PSScriptRoot 'run-codex-bot.mjs'
if (-not (Test-Path -LiteralPath $pidFile)) { Write-Output '没有登记的新机器人后台进程。'; exit 0 }
$info = Get-Content -Raw -LiteralPath $pidFile | ConvertFrom-Json
$proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($info.pid)"
if (-not $proc) { Write-Output '新机器人后台进程已经退出。'; exit 0 }
if (-not $proc.CommandLine -or -not ($proc.CommandLine.IndexOf($entry, [StringComparison]::OrdinalIgnoreCase) -ge 0)) { throw 'PID 身份不匹配，未终止任何进程。' }
# PowerShell 7 ConvertFrom-Json may already parse this field as DateTime.
$started = if ($info.startedAt -is [DateTime]) { $info.startedAt.ToUniversalTime() } else { [DateTimeOffset]::Parse([string]$info.startedAt, [Globalization.CultureInfo]::InvariantCulture).UtcDateTime }
if ([Math]::Abs(($proc.CreationDate.ToUniversalTime() - $started).TotalSeconds) -gt 10) { throw 'PID 创建时间不匹配，未终止任何进程。' }
Set-Content -LiteralPath (Join-Path $runtime 'stop-request') -Value 'stop' -Encoding utf8
Write-Output '已向新机器人自己的后台入口发送停止请求；没有按进程名全局终止。'

param([Parameter(Mandatory=$true)][int]$OwnedPid, [Parameter(Mandatory=$true)][string]$Entry, [Parameter(Mandatory=$true)][string]$StartedAt)
$ErrorActionPreference = 'Stop'
$proc = Get-CimInstance Win32_Process -Filter "ProcessId=$OwnedPid"
if (-not $proc) { exit 0 }
if ($proc.Name -ne 'node.exe' -or -not $proc.CommandLine -or $proc.CommandLine.IndexOf($Entry, [StringComparison]::OrdinalIgnoreCase) -lt 0) { throw 'Worker identity mismatch; no process terminated.' }
$started = [DateTimeOffset]::Parse($StartedAt, [Globalization.CultureInfo]::InvariantCulture).UtcDateTime
if ([Math]::Abs(($proc.CreationDate.ToUniversalTime() - $started).TotalSeconds) -gt 5) { throw 'Worker creation time mismatch; no process terminated.' }
& (Join-Path $env:SystemRoot 'System32\taskkill.exe') /PID $OwnedPid /T /F | Out-Null
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

param([Parameter(Mandatory=$true)][int]$RootPid,[Parameter(Mandatory=$true)][string]$StartedAt,[Parameter(Mandatory=$true)][string]$Executable)
$ErrorActionPreference = 'Stop'
$root = Get-CimInstance Win32_Process -Filter "ProcessId=$RootPid"
if (-not $root) { exit 0 }
$expected = [DateTimeOffset]::Parse($StartedAt,[Globalization.CultureInfo]::InvariantCulture).UtcDateTime
if ([Math]::Abs(($root.CreationDate.ToUniversalTime()-$expected).TotalSeconds) -gt 5) { throw 'Agent PID was reused; refusing process-tree stop.' }
if (-not $root.ExecutablePath -or -not [string]::Equals($root.ExecutablePath,$Executable,[StringComparison]::OrdinalIgnoreCase)) { throw 'Agent executable identity mismatch.' }
$all = @(Get-CimInstance Win32_Process)
$owned = New-Object System.Collections.Generic.List[object]
$owned.Add($root)
for ($index=0;$index -lt $owned.Count;$index++) { foreach ($p in $all) { if ($p.ParentProcessId -eq $owned[$index].ProcessId -and $p.CreationDate -ge $owned[$index].CreationDate -and -not ($owned.ProcessId -contains $p.ProcessId)) { $owned.Add($p) } } }
# Descendants are captured before root termination. Revalidate every PID and creation time.
for ($index=$owned.Count-1;$index -ge 0;$index--) {
  $saved=$owned[$index];$current=Get-CimInstance Win32_Process -Filter "ProcessId=$($saved.ProcessId)"
  if ($current -and $current.CreationDate -eq $saved.CreationDate -and $current.ParentProcessId -eq $saved.ParentProcessId) { Stop-Process -Id $current.ProcessId -Force -ErrorAction SilentlyContinue }
}

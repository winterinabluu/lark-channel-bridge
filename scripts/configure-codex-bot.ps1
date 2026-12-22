param(
  [Parameter(Mandatory=$true)][string]$AppId,
  [string]$DefaultModel = 'gpt-6.1-sol',
  [string]$ModelProvider = 'custom',
  [string]$Workspace = ''
)
$ErrorActionPreference = 'Stop'
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$root = Split-Path -Parent $PSScriptRoot
$runtime = Join-Path $root 'runtime'
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
# Restrict only this new private runtime before writing any credential.
$security = New-Object System.Security.AccessControl.DirectorySecurity
$security.SetAccessRuleProtection($true, $false)
$inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
$propagate = [System.Security.AccessControl.PropagationFlags]::None
foreach ($identity in @([System.Security.Principal.WindowsIdentity]::GetCurrent().Name, 'NT AUTHORITY\SYSTEM', 'BUILTIN\Administrators')) {
  $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', $inherit, $propagate, 'Allow')
  $security.AddAccessRule($rule)
}
Set-Acl -LiteralPath $runtime -AclObject $security
$secure = Read-Host '输入新应用的 App Secret（不会显示，也不会放入命令参数）' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $payload = @{appId=$AppId;appSecret=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer);defaultModel=$DefaultModel;modelProvider=$ModelProvider;workspace=$Workspace} | ConvertTo-Json -Compress
  $payload | & node (Join-Path $PSScriptRoot 'configure-codex-bot.mjs')
  if ($LASTEXITCODE -ne 0) { throw '配置未完成。旧机器人未修改。' }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  Remove-Variable payload -ErrorAction SilentlyContinue
}

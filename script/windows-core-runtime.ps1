# Load the .NET Framework dependencies before Core starts its bounded ACL operations.
# Keep this probe in memory. Each test process still protects its own directory and key.
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop') { throw 'Core needs Windows PowerShell' }
$current = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$directory = [System.Security.AccessControl.DirectorySecurity]::new()
$directory.SetOwner($current)
if (-not $directory.GetOwner([System.Security.Principal.SecurityIdentifier]).Equals($current)) {
  throw 'Windows ACL owner round trip failed'
}
[void][System.Reflection.Assembly]::Load('System.Web.Extensions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')
$serializer = [System.Web.Script.Serialization.JavaScriptSerializer]::new()
if ($serializer.Serialize(@{ready=$true}) -ne '{"ready":true}') { throw 'Windows ACL serializer unavailable' }
Write-Output 'Windows PowerShell ACL runtime ready'

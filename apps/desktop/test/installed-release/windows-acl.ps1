param([Parameter(Mandatory)][string]$Directory)

$ErrorActionPreference = 'Stop'
$current = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$roles = @{
    'S-1-5-18' = 'LocalSystem'
    'S-1-5-32-544' = 'Administrators'
}
if ($roles.ContainsKey($current)) { throw 'The observation requires a normal runner account' }
$roles[$current] = 'ProfileUser'

function Read-ProtectedDacl([string]$Path, [string]$Name, [bool]$IsDirectory) {
    $item = Get-Item -LiteralPath $Path -Force
    if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -or $item.PSIsContainer -ne $IsDirectory) {
        throw "Unexpected object type for $Name"
    }
    $acl = Get-Acl -LiteralPath $item.FullName
    $owner = $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value
    $descriptor = [System.Security.AccessControl.RawSecurityDescriptor]::new($acl.GetSecurityDescriptorBinaryForm(), 0)
    if ($owner -ne $current -or -not $acl.AreAccessRulesProtected -or $null -eq $descriptor.DiscretionaryAcl) {
        throw "Expected a current-user-owned, protected DACL for $Name"
    }
    $inheritance = if ($IsDirectory) {
        [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    } else {
        [System.Security.AccessControl.InheritanceFlags]::None
    }
    $grants = @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]))
    $qualified = @(
        foreach ($rule in $grants) {
            $sid = $rule.IdentityReference.Value
            if (-not $roles.ContainsKey($sid) -or $rule.IsInherited -or
                $rule.AccessControlType -ne [System.Security.AccessControl.AccessControlType]::Allow -or
                $rule.FileSystemRights -ne [System.Security.AccessControl.FileSystemRights]::FullControl -or
                $rule.InheritanceFlags -ne $inheritance -or
                $rule.PropagationFlags -ne [System.Security.AccessControl.PropagationFlags]::None) {
                throw "Unexpected access rule for $Name"
            }
            [ordered]@{ role = $roles[$sid]; rights = $rule.FileSystemRights.ToString() }
        }
    )
    if ($descriptor.DiscretionaryAcl.Count -ne 3 -or $qualified.Count -ne 3 -or @($qualified.role | Select-Object -Unique).Count -ne 3) {
        throw "Expected three distinct access grants for $Name"
    }
    [ordered]@{ object = $Name; owner = 'ProfileUser'; protected = $true; childInheritance = $IsDirectory; grants = $qualified }
}

@(
    Read-ProtectedDacl $Directory 'FallbackDirectory' $true
    Read-ProtectedDacl (Join-Path $Directory '.credential-key-locks') 'LockDirectory' $true
    Read-ProtectedDacl (Join-Path $Directory 'credential.key') 'FallbackFile' $false
) | ConvertTo-Json -Depth 4 -Compress

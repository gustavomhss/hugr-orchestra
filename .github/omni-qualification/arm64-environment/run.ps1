param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[0-9a-f]{40}$')]
    [string]$ExpectedHead
)

$ErrorActionPreference = 'Stop'
$productionSource = 'ef927b0d4455219a1495f7df6720a9c0c1f4ea5f'
$productionTree = 'c9280e7fb68ca3a364f8f52dcbb95497ec79df4f'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:RUNNER_ARCH -ne 'ARM64' -or
        [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'Arm64') {
    throw 'This diagnostic requires GitHub Actions on Windows ARM64.'
}
$repository = $env:GITHUB_WORKSPACE
$head = git -C $repository rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $head -cne $ExpectedHead) { throw 'Unexpected diagnostic checkout.' }
$tree = git -C $repository rev-parse HEAD:native/omni
if ($LASTEXITCODE -ne 0 -or $tree -cne $productionTree) { throw 'Unexpected production Omni tree.' }
git -C $repository diff-index --quiet HEAD --
if ($LASTEXITCODE -ne 0) { throw 'Tracked diagnostic or production files differ from the checkout.' }

function Read-PeMachine([string]$File) {
    $bytes = [IO.File]::ReadAllBytes($File)
    if ($bytes.Length -lt 64 -or [BitConverter]::ToUInt16($bytes, 0) -ne 0x5a4d) { throw 'Missing DOS image header.' }
    $offset = [BitConverter]::ToInt32($bytes, 0x3c)
    if ($offset -lt 64 -or $offset -gt ($bytes.Length - 6) -or
            [BitConverter]::ToUInt32($bytes, $offset) -ne 0x4550) { throw 'Missing PE header.' }
    [BitConverter]::ToUInt16($bytes, $offset + 4)
}

$vswhere = (Get-Command vswhere.exe -ErrorAction SilentlyContinue).Source
if (!$vswhere) {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
}
$visualStudio = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.ARM64 -property installationPath
if ($LASTEXITCODE -ne 0 -or !$visualStudio) { throw 'Visual Studio ARM64 tools were not found.' }
$vc = Get-ChildItem -LiteralPath (Join-Path $visualStudio 'VC/Tools/MSVC') -Directory |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin/HostARM64/ARM64/cl.exe') -PathType Leaf } |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (!$vc) { throw 'Native ARM64 cl.exe was not found.' }
$toolBin = Join-Path $vc.FullName 'bin/HostARM64/ARM64'
$cl = Join-Path $toolBin 'cl.exe'
$dumpbin = Join-Path $toolBin 'dumpbin.exe'

$kits = (Get-ItemProperty -LiteralPath 'HKLM:/SOFTWARE/Microsoft/Windows Kits/Installed Roots').KitsRoot10
$sdk = Get-ChildItem -LiteralPath (Join-Path $kits 'Include') -Directory | Where-Object {
    $_.Name -match '^\d+\.\d+\.\d+\.\d+$' -and
    (Test-Path -LiteralPath (Join-Path $kits "Lib/$($_.Name)/um/arm64/kernel32.lib") -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $kits "Lib/$($_.Name)/ucrt/arm64/libucrt.lib") -PathType Leaf)
} | Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (!$sdk) { throw 'An ARM64 Windows SDK was not found.' }

$env:INCLUDE = @((Join-Path $vc.FullName 'include'), (Join-Path $sdk.FullName 'ucrt'),
    (Join-Path $sdk.FullName 'shared'), (Join-Path $sdk.FullName 'um')) -join ';'
$env:LIB = @((Join-Path $vc.FullName 'lib/arm64'), (Join-Path $kits "Lib/$($sdk.Name)/ucrt/arm64"),
    (Join-Path $kits "Lib/$($sdk.Name)/um/arm64")) -join ';'
$env:PATH = "$toolBin;$env:PATH"
Remove-Item Env:CL,Env:_CL_,Env:LINK,Env:_LINK_ -ErrorAction SilentlyContinue
$work = Join-Path $env:RUNNER_TEMP 'omni-arm64-raw-environment'
New-Item -ItemType Directory -Path $work | Out-Null
$sourceFile = Join-Path $PSScriptRoot 'probe.c'
Push-Location $work
try {
    & $cl /nologo /W4 /WX /std:c17 /O1 /DRAW_CHILD /GS- /Zl $sourceFile /Fe:raw-child.exe /link /NODEFAULTLIB /ENTRY:raw_entry /SUBSYSTEM:CONSOLE /MACHINE:ARM64 /MANIFEST:NO kernel32.lib
    if ($LASTEXITCODE -ne 0) { throw 'The no-CRT ARM64 child did not compile.' }
    & $cl /nologo /W4 /WX /std:c17 /O1 /MT $sourceFile /Fe:launcher.exe /link /SUBSYSTEM:CONSOLE /MACHINE:ARM64 /MANIFEST:NO
    if ($LASTEXITCODE -ne 0) { throw 'The native ARM64 Win32 launcher did not compile.' }
    $child = Join-Path $work 'raw-child.exe'
    $launcher = Join-Path $work 'launcher.exe'
    if ((Read-PeMachine $child) -ne 0xaa64 -or (Read-PeMachine $launcher) -ne 0xaa64) {
        throw 'The no-CRT child and direct launcher must be native ARM64 PE images.'
    }
    $dependencies = @(& $dumpbin /nologo /dependents $child)
    if ($LASTEXITCODE -ne 0) { throw 'Could not validate the raw child import list.' }
    $libraries = @($dependencies | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '\.dll$' })
    if ($libraries.Count -ne 1 -or $libraries[0] -ine 'KERNEL32.dll') { throw 'The raw child must import only Kernel32.' }
    $dependencies | Set-Content -LiteralPath (Join-Path $work 'raw-child-imports.txt') -Encoding utf8NoBOM

    $lines = @(& $launcher $child)
    if ($LASTEXITCODE -ne 0 -or $lines.Count -ne 1 -or $lines[0].Length -gt 512) {
        throw 'The direct launcher did not return one bounded observation.'
    }
    $observation = $lines[0] | ConvertFrom-Json
    $receipt = [ordered]@{
        schema = 'hugr-omni-win32-arm64-raw-environment-v1'
        qualifying = $false
        productionSource = $productionSource
        productionOmniTree = $productionTree
        controlSource = $head
        repository = $env:GITHUB_REPOSITORY
        run = $env:GITHUB_RUN_ID
        attempt = $env:GITHUB_RUN_ATTEMPT
        job = $env:GITHUB_JOB
        imageOs = $env:ImageOS
        imageVersion = $env:ImageVersion
        windowsVersion = [System.Environment]::OSVersion.Version.ToString()
        toolchain = $vc.Name
        windowsSdk = $sdk.Name
        childInvocations = 1
        createProcessFlags = @('CREATE_UNICODE_ENVIRONMENT')
        sourceSha256 = (Get-FileHash -LiteralPath $sourceFile).Hash.ToLowerInvariant()
        scriptSha256 = (Get-FileHash -LiteralPath $PSCommandPath).Hash.ToLowerInvariant()
        launcherSha256 = (Get-FileHash -LiteralPath $launcher).Hash.ToLowerInvariant()
        rawChildSha256 = (Get-FileHash -LiteralPath $child).Hash.ToLowerInvariant()
        imports = $libraries
        observation = $observation
    }
    $json = $receipt | ConvertTo-Json -Depth 4
    $json | Set-Content -LiteralPath (Join-Path $work 'receipt.json') -Encoding utf8NoBOM
    Write-Output $json
} finally {
    Pop-Location
}

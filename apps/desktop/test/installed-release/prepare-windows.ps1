param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$InstallRoot,
    [Parameter(Mandatory)][string]$ExpectedVersion,
    [Parameter(Mandatory)][ValidateSet('x64', 'arm64')][string]$ExpectedArch
)

$ErrorActionPreference = 'Stop'
$product = 'HuGR Orchestra'

function Get-OrchestraRegistration {
    $uninstallKeys = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    Get-ItemProperty -Path $uninstallKeys -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -like "$product*" -and $_.InstallLocation } |
        Select-Object DisplayName, DisplayVersion, InstallLocation
}

function Get-PeMachine([string]$File) {
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead($File))
    try {
        if ($reader.ReadUInt16() -ne 0x5A4D) { throw "Missing DOS signature in $File" }
        $reader.BaseStream.Position = 0x3C
        $reader.BaseStream.Position = $reader.ReadUInt32()
        if ($reader.ReadUInt32() -ne 0x4550) { throw "Missing PE signature in $File" }
        $reader.ReadUInt16()
    } finally {
        $reader.Dispose()
    }
}

$hostArch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($hostArch -ne $ExpectedArch) { throw "Windows host architecture is $hostArch, expected $ExpectedArch" }
$defaultRoot = Join-Path $env:LOCALAPPDATA "Programs/$product"
if ((Get-OrchestraRegistration) -or (Test-Path -LiteralPath $InstallRoot) -or (Test-Path -LiteralPath $defaultRoot)) {
    throw 'The release installer proof requires a fresh Windows runner'
}

$installerSignature = (Get-AuthenticodeSignature -LiteralPath $Installer).Status.ToString()
if ($installerSignature -notin @('NotSigned', 'Valid')) { throw "Unexpected Windows installer Authenticode status $installerSignature" }

# NSIS takes /D as the final argument with the path unquoted, including any spaces.
$install = Start-Process -FilePath $Installer -ArgumentList "/S /D=$InstallRoot" -Wait -PassThru
if ($install.ExitCode -ne 0) { throw "NSIS exited $($install.ExitCode)" }

$registration = @(Get-OrchestraRegistration)
$roots = @($InstallRoot, $defaultRoot) | Select-Object -Unique
$installedRoots = @($roots | Where-Object {
    (Test-Path -LiteralPath (Join-Path $_ "$product.exe") -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $_ 'resources/app.asar') -PathType Leaf)
})
if ($installedRoots.Count -ne 1) { throw 'NSIS did not produce exactly one complete per-user installation' }
$root = $installedRoots[0]
$registered = @($registration | Where-Object {
    $_.DisplayName -eq $product -and $_.InstallLocation.TrimEnd('\', '/') -eq $root.TrimEnd('\', '/')
})
if ($registered.Count -ne 1 -or $registered[0].DisplayVersion -ne $ExpectedVersion) {
    throw "NSIS uninstall registration did not identify $product $ExpectedVersion at $root"
}

$executable = Join-Path $root "$product.exe"
$running = @(Get-CimInstance Win32_Process | Where-Object {
    $_.ExecutablePath -and $_.ExecutablePath.StartsWith("$root\", [StringComparison]::OrdinalIgnoreCase)
})
if ($running.Count -ne 0) { throw 'The installer left Orchestra running before the isolated GUI journey' }

$expectedMachine = if ($ExpectedArch -eq 'x64') { 0x8664 } else { 0xAA64 }
$peMachines = [ordered]@{}
foreach ($file in @("$product.exe", 'ffmpeg.dll')) {
    $peMachines[$file] = Get-PeMachine (Join-Path $root $file)
    if ($peMachines[$file] -ne $expectedMachine) { throw "Installed file architecture differs from the release target: $file" }
}

[ordered]@{
    exitCode = $install.ExitCode
    requestedLocation = $InstallRoot
    installedRoot = $root
    registration = $registered[0]
    hostArchitecture = $hostArch
    peMachines = $peMachines
    productVersion = (Get-Item -LiteralPath $executable).VersionInfo.ProductVersion
    runningProcessesAfterInstall = $running.Count
    installerSignature = $installerSignature
    executableSignature = (Get-AuthenticodeSignature -LiteralPath $executable).Status.ToString()
} | ConvertTo-Json -Depth 4 -Compress

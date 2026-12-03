# Diagnostic only. Use a windows-2022 GitHub runner with native x64 pwsh and the in-box .NET SDK.
param(
  [ValidateSet('driver', 'inbox', 'vendor')][string]$Mode = 'driver',
  [string]$VendorDirectory,
  [string]$ReceiptPath = (Join-Path $env:RUNNER_TEMP 'omni-conpty-handle-control.json')
)

$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or
    [System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -ne 'X64' -or
    [System.Environment]::OSVersion.Version.Build -ne 20348) {
  throw 'This diagnostic requires native x64 GitHub Actions on Windows build 20348.'
}

$PackageVersion = '1.25.261109001'
$PackageHash = '3d77f535df848e44225c2a8912ac844fecb23f3057732b639f3034b587496f09'
$VendorSigner = 'D33927E4DDA9B91DEF9F8ED282549A49217ED8CACF54577A690963CBC5EFF3ED'
$VendorFiles = [ordered]@{
  'conpty.dll' = @{
    entry = 'runtimes/win-x64/native/conpty.dll'
    sha256 = 'e971856f89748dc3b458125e9afdd79b5e9574a7c937676116d3cbbd3b71f492'
  }
  'OpenConsole.exe' = @{
    entry = 'build/native/runtimes/x64/OpenConsole.exe'
    sha256 = 'b17e48b07ef153b420f0a6e178bacd31fb4c3390e21ae746586213fc0719a775'
  }
}

function Assert-Hash([string]$File, [string]$Expected) {
  if ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -ne $Expected) {
    throw "SHA-256 mismatch for $([IO.Path]::GetFileName($File))."
  }
}

function Get-VerifiedVendor([string]$Directory) {
  $proof = [ordered]@{}
  foreach ($name in $VendorFiles.Keys) {
    $file = Join-Path $Directory $name
    $expected = $VendorFiles[$name].sha256
    Assert-Hash $file $expected
    $bytes = [IO.File]::ReadAllBytes($file)
    $offset = [BitConverter]::ToInt32($bytes, 0x3c)
    if ([BitConverter]::ToUInt32($bytes, $offset) -ne 0x4550 -or
        [BitConverter]::ToUInt16($bytes, $offset + 4) -ne 0x8664) {
      throw "Vendor file is not x64 PE: $name."
    }
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    if ($signature.Status -ne 'Valid' -or -not $signature.SignerCertificate) {
      throw "Authenticode validation failed for $name ($($signature.Status))."
    }
    $fingerprint = $signature.SignerCertificate.GetCertHashString(
      [Security.Cryptography.HashAlgorithmName]::SHA256)
    if ($fingerprint -ne $VendorSigner) { throw "Unexpected Authenticode signer for $name." }
    $proof[$name] = @{ sha256 = $expected; machine = '0x8664'; signerSha256 = $fingerprint }
  }
  return $proof
}

if ($Mode -ne 'driver') {
  if ($Mode -eq 'vendor') {
    $directory = (Resolve-Path -LiteralPath $VendorDirectory).Path
    $null = Get-VerifiedVendor $directory
    $dll = Join-Path $directory 'conpty.dll'
    $hostImage = Join-Path $directory 'OpenConsole.exe'
  } else {
    $dll = Join-Path $env:SystemRoot 'System32\kernel32.dll'
    $hostImage = Join-Path $env:SystemRoot 'System32\conhost.exe'
  }
  Add-Type -LiteralPath (Join-Path $PSScriptRoot 'conpty-handle-control.cs')
  [ConptyHandleControl]::Run($dll, $hostImage, $Mode -eq 'vendor') | ConvertTo-Json -Compress
  exit
}

function Read-Arm([string]$Arm, [string]$Directory) {
  $start = [Diagnostics.ProcessStartInfo]::new((Join-Path $PSHOME 'pwsh.exe'))
  $start.UseShellExecute = $false
  $start.RedirectStandardOutput = $true
  $start.RedirectStandardError = $true
  foreach ($arg in @('-NoLogo', '-NoProfile', '-NonInteractive', '-File', $PSCommandPath,
      '-Mode', $Arm, '-VendorDirectory', $Directory)) {
    $start.ArgumentList.Add($arg)
  }
  $child = [Diagnostics.Process]::Start($start)
  try {
    $stdout = $child.StandardOutput.ReadToEndAsync()
    $stderr = $child.StandardError.ReadToEndAsync()
    if (-not $child.WaitForExit(120000)) {
      try { $child.Kill($true) } catch [InvalidOperationException] {
        if (-not $child.HasExited) { throw }
      }
      $null = $child.WaitForExit(5000)
      return @{ mode = $Arm; status = 'timeout' }
    }
    if ($child.ExitCode -ne 0) {
      return @{ mode = $Arm; status = 'failed'; exitCode = $child.ExitCode; error = $stderr.GetAwaiter().GetResult().Trim() }
    }
    return @{ mode = $Arm; status = 'completed'; result = ($stdout.GetAwaiter().GetResult() | ConvertFrom-Json) }
  } finally {
    $child.Dispose()
  }
}

$directory = Join-Path $env:RUNNER_TEMP ('omni-conpty-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $directory | Out-Null
$receipt = [ordered]@{
  schema = 'hugr-omni-win20348-conpty-handle-control-v1'
  qualifying = $false
  windowsVersion = [System.Environment]::OSVersion.Version.ToString()
  imageVersion = $env:ImageVersion
  repository = $env:GITHUB_REPOSITORY
  sha = $env:GITHUB_SHA
  job = $env:GITHUB_JOB
  run = $env:GITHUB_RUN_ID
  attempt = $env:GITHUB_RUN_ATTEMPT
  powershellVersion = $PSVersionTable.PSVersion.ToString()
  packageVersion = $PackageVersion
  packageSha256 = $PackageHash
  attachedClientProcesses = 0
  arms = @()
}
try {
  $name = 'microsoft.windows.console.conpty'
  $archive = Join-Path $directory "$name.$PackageVersion.nupkg"
  $uri = "https://api.nuget.org/v3-flatcontainer/$name/$PackageVersion/$name.$PackageVersion.nupkg"
  $receipt.packageUri = $uri
  Invoke-WebRequest -Uri $uri -TimeoutSec 60 -OutFile $archive
  Assert-Hash $archive $PackageHash
  & dotnet nuget verify --all $archive
  if ($LASTEXITCODE -ne 0) { throw 'NuGet package signature verification failed.' }
  $zip = [IO.Compression.ZipFile]::OpenRead($archive)
  try {
    foreach ($file in $VendorFiles.Keys) {
      $entry = $zip.GetEntry($VendorFiles[$file].entry)
      if (-not $entry) { throw "Missing package entry: $file." }
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $directory $file))
    }
  } finally {
    $zip.Dispose()
  }
  $receipt.vendor = Get-VerifiedVendor $directory
  $receipt.arms += Read-Arm 'inbox' $directory
  $receipt.arms += Read-Arm 'vendor' $directory
} catch {
  $receipt.error = $_.Exception.Message
} finally {
  $json = $receipt | ConvertTo-Json -Depth 8
  $json | Set-Content -LiteralPath $ReceiptPath -Encoding utf8NoBOM
  Write-Output $json
  Remove-Item -LiteralPath $directory -Recurse -Force
}
if ($receipt.error -or @($receipt.arms | Where-Object { $_.status -ne 'completed' }).Count -ne 0) {
  exit 1
}

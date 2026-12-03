# Verified ingest for the disposable native ConPTY qualification job.
param(
  [Parameter(Mandatory)][ValidateSet('x64', 'arm64')][string]$Cpu,
  [Parameter(Mandatory)][string]$Destination
)

$ErrorActionPreference = 'Stop'
if (-not $IsWindows -or $env:HUGR_CI_CONPTY -cne '1' -or $env:GITHUB_ACTIONS -cne 'true' -or
    $env:GITHUB_REPOSITORY -cne 'gustavomhss/hugr-orchestra' -or $env:GITHUB_REF -cne 'refs/heads/omni-conpty-k6' -or
    $env:RUNNER_ARCH -cne $Cpu.ToUpperInvariant() -or
    ([System.Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture).ToString().ToLowerInvariant() -cne $Cpu) {
  throw 'ConPTY ingest requires the authorized GitHub Actions branch and native Windows CPU.'
}

$pin = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'vendor-conpty.json') | ConvertFrom-Json -AsHashtable
$architecture = $pin.architectures[$Cpu]
$scratch = Join-Path $env:RUNNER_TEMP ('omni-conpty-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch | Out-Null

function Assert-Hash([string]$File, [string]$Expected) {
  if ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() -cne $Expected) {
    throw "SHA-256 mismatch for $([IO.Path]::GetFileName($File))."
  }
}

try {
  $archive = Join-Path $scratch "$($pin.package).$($pin.version).nupkg"
  Invoke-WebRequest -Uri $pin.packageUri -TimeoutSec 60 -OutFile $archive
  Assert-Hash $archive $pin.packageSha256
  & dotnet nuget verify --all $archive | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'NuGet package signature verification failed.' }

  $files = [ordered]@{}
  $zip = [IO.Compression.ZipFile]::OpenRead($archive)
  try {
    foreach ($name in $architecture.files.Keys) {
      $expected = $architecture.files[$name]
      $entry = $zip.GetEntry($expected.entry)
      if (-not $entry) { throw "Missing package entry $($expected.entry)." }
      $path = Join-Path $scratch $name
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path)
      Assert-Hash $path $expected.sha256

      $bytes = [IO.File]::ReadAllBytes($path)
      $offset = [BitConverter]::ToInt32($bytes, 0x3c)
      $machine = '0x{0:x4}' -f ([BitConverter]::ToUInt16($bytes, $offset + 4))
      if ([BitConverter]::ToUInt32($bytes, $offset) -ne 0x4550 -or $machine -cne $architecture.machine) {
        throw "Wrong PE machine for $name."
      }
      $signature = Get-AuthenticodeSignature -LiteralPath $path
      if ($signature.Status -ne 'Valid' -or -not $signature.SignerCertificate) {
        throw "Authenticode validation failed for $name ($($signature.Status))."
      }
      $signer = $signature.SignerCertificate.GetCertHashString(
        [Security.Cryptography.HashAlgorithmName]::SHA256).ToLowerInvariant()
      if ($signer -cne $pin.signerSha256) { throw "Unexpected Authenticode signer for $name." }
      $files[$name] = [ordered]@{
        entry = $expected.entry; sha256 = $expected.sha256; machine = $machine
        signature = 'Valid'; signerSha256 = $signer; subject = $signature.SignerCertificate.Subject
      }
    }
  } finally {
    $zip.Dispose()
  }

  # This signed package declares MIT in the nuspec. The matching Microsoft release supplies the license text.
  $license = Join-Path $scratch $pin.license.name
  Invoke-WebRequest -Uri $pin.license.uri -TimeoutSec 60 -OutFile $license
  Assert-Hash $license $pin.license.sha256
  foreach ($name in (@($architecture.files.Keys) + @($pin.license.name))) {
    Copy-Item -LiteralPath (Join-Path $scratch $name) -Destination (Join-Path $Destination $name)
  }

  [ordered]@{
    scope = 'ci-only'; package = $pin.package; version = $pin.version; packageUri = $pin.packageUri
    packageSha256 = $pin.packageSha256; nugetSignature = 'Valid'; cpu = $Cpu
    license = $pin.license; files = $files
  } | ConvertTo-Json -Compress -Depth 6
} finally {
  Remove-Item -LiteralPath $scratch -Recurse -Force
}

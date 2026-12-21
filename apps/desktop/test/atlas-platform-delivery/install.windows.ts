import assert from "node:assert/strict"
import { access, mkdir } from "node:fs/promises"
import path from "node:path"
import type { NativeCandidate } from "./package.manifest"
import { recordedCommand } from "./install.command"
import type { Installation } from "./install.command"
import { required } from "./platforms"

export async function installWindows(candidate: NativeCandidate, packagePath: string, evidence: string): Promise<Installation> {
  assert.equal(process.platform, "win32")
  assert.equal(candidate.target.format, "nsis")
  const destination = path.join(required("LOCALAPPDATA"), "Programs", `AtlasNative-${candidate.candidate.runId}-${candidate.cellId}`)
  assert.equal(await access(destination).then(() => true, () => false), false, "Refuse to replace an existing installation")
  await mkdir(path.dirname(destination), { recursive: true })
  // NSIS /D is the last argument and contains no literal quote characters. /S alone does not set isForceRun.
  await recordedCommand(evidence, "nsis-install", [packagePath, "/S", `/D=${destination}`])
  const executable = path.join(destination, candidate.expectedMain.relativePath)
  await access(executable)
  const literal = destination.replaceAll("'", "''")
  const observed = await recordedCommand(evidence, "nsis-observations", ["pwsh", "-NoLogo", "-NoProfile", "-Command", `$ErrorActionPreference='Stop'; $root='${literal}'; $running=@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root,[StringComparison]::OrdinalIgnoreCase) } | Select-Object ProcessId,ParentProcessId,ExecutablePath); $links=@(Get-ChildItem -LiteralPath ([Environment]::GetFolderPath('Desktop')),([Environment]::GetFolderPath('StartMenu')) -Recurse -Filter '*Orchestra*.lnk' -ErrorAction SilentlyContinue | Select-Object FullName,Length); $uninstall=@(Get-ChildItem 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall' -ErrorAction SilentlyContinue | Get-ItemProperty | Where-Object { $_.InstallLocation -eq $root -or $_.DisplayName -like '*Orchestra Beta*' } | Select-Object DisplayName,DisplayVersion,InstallLocation); @{processes=$running;shortcuts=$links;uninstall=$uninstall} | ConvertTo-Json -Depth 6 -Compress`])
  const details: { processes: unknown[]; shortcuts: unknown[]; uninstall: unknown[] } = JSON.parse(observed.stdout)
  assert.equal(details.processes.length, 0, "Installer unexpectedly launched the app before profile isolation")
  return { kind: "native-nsis-silent-per-user", root: destination, executable, packagePath,
    details: { ...details, autoLaunchObserved: false, arguments: ["/S", "/D=<isolated per-user directory>"], forceRun: false, freshInstallation: true, windowsMarkRemoved: false } }
}

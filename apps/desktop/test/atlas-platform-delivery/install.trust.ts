import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { lstat, mkdir, open, readdir, writeFile } from "node:fs/promises"
import { arch, release } from "node:os"
import path from "node:path"

type Input = {
  platform: "darwin" | "win32" | "linux"; mode: "signed" | "functional"; packagePath: string;
  installedRoot: string | null; executable: string | null; evidence: string
}
type Check = {
  id: string; executable: string; args: string[]; exitCode: number | null; signal: string | null;
  error: string | null; stdout: string; stderr: string
}
type Mark = { path: string; kind: string; state: "present" | "absent" | "unknown"; details?: unknown }
type WindowsResult = {
  signatures: { path: string; status: string; subject: string | null; thumbprint: string | null;
    issuer: string | null; signatureType: string; timestampSubject: string | null; statusMessage: string }[];
  marks: Mark[]
}
type WindowsBinary = {
  path: string; relativePath: string; format: "PE" | "ELF"; architecture: "ia32" | "x64" | "arm64";
  bytes: number; sha256: string; signatureRequired: boolean; basis: string
}

/** Read-only assessment of the final consumed bytes. No sign, staple, quarantine removal or policy override. */
export async function assessTrust(input: Input): Promise<{
  mode: string; qualification: "verified" | "unsigned" | "failed" | "not-applicable";
  receiptFile: string; receiptSha256: string
}> {
  const directory = path.join(input.evidence, "platform-trust")
  if (!path.isAbsolute(input.evidence)) throw new Error("TRUST_EVIDENCE_PATH_NOT_ABSOLUTE")
  if (input.installedRoot) {
    const relative = path.relative(input.installedRoot, directory)
    if (!relative || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative)))
      throw new Error("TRUST_EVIDENCE_INSIDE_INSTALLED_PAYLOAD")
  }
  await mkdir(directory, { recursive: true })
  const checks: Check[] = []
  const marks: Mark[] = []
  const errors: string[] = []
  const details: Record<string, unknown> = {}
  const hashes: { path: string; bytes: number; sha256: string }[] = []
  const assess = (id: string, executable: string, args: string[], stdin?: string) => {
    const result = spawnSync(executable, args, { env: environment(), encoding: "utf8", input: stdin,
      timeout: 120_000, maxBuffer: 8_000_000, windowsHide: true })
    const check: Check = { id, executable, args, exitCode: result.status, signal: result.signal,
      error: result.error?.message ?? null, stdout: result.stdout ?? "", stderr: result.stderr ?? "" }
    checks.push(check)
    return check
  }
  try {
    if (process.platform !== input.platform) throw new Error("TRUST_HOST_PLATFORM_MISMATCH")
    for (const file of [input.packagePath, input.executable].filter((file): file is string => file !== null)) {
      if (!path.isAbsolute(file)) throw new Error("TRUST_PATH_NOT_ABSOLUTE")
      const stat = await lstat(file)
      if (!stat.isFile()) throw new Error("TRUST_INPUT_NOT_REGULAR_FILE")
      hashes.push({ path: file, bytes: stat.size, sha256: await digest(file) })
    }
    if (input.platform !== "linux" && (!input.installedRoot || !input.executable))
      throw new Error("TRUST_INSTALLED_PAYLOAD_MISSING")
    if (input.platform === "darwin") {
      const bundle = input.installedRoot!
      for (const file of [input.packagePath, bundle, input.executable!]) {
        const list = assess(`quarantine-list-${marks.length}`, "/usr/bin/xattr", [file])
        if (!passed(list)) { marks.push({ path: file, kind: "com.apple.quarantine", state: "unknown" }); continue }
        if (!list.stdout.split(/\r?\n/).includes("com.apple.quarantine")) {
          marks.push({ path: file, kind: "com.apple.quarantine", state: "absent" }); continue
        }
        const value = assess(`quarantine-value-${marks.length}`, "/usr/bin/xattr", ["-px", "com.apple.quarantine", file])
        marks.push({ path: file, kind: "com.apple.quarantine", state: passed(value) ? "present" : "unknown",
          details: passed(value) ? { originalHex: value.stdout.replace(/\s+/g, "") } : undefined })
      }
      const signature = assess("app-signature", "/usr/bin/codesign", ["--verify", "--deep", "--strict", "--verbose=2", bundle])
      const identity = assess("app-signing-identity", "/usr/bin/codesign", ["--display", "--verbose=4", bundle])
      const gatekeeper = assess("app-gatekeeper-policy", "/usr/sbin/spctl", ["--assess", "--type", "execute", "--verbose=4", bundle])
      const staple = assess("app-notarization-ticket", "/usr/bin/xcrun", ["stapler", "validate", bundle])
      const display = `${identity.stdout}\n${identity.stderr}`
      const authorities = [...display.matchAll(/^Authority=(.+)$/gm)].map((match) => match[1])
      const team = /^TeamIdentifier=(.+)$/m.exec(display)?.[1] ?? null
      const developerID = authorities.some((authority) => authority.startsWith("Developer ID Application:")) &&
        team !== null && team !== "not set" && !/^Signature=adhoc$/m.test(display)
      details.signer = { authorities, teamIdentifier: team, developerID }
      const required = [signature, identity, gatekeeper, staple]
      if (path.extname(input.packagePath).toLowerCase() === ".dmg") {
        required.push(assess("dmg-signature", "/usr/bin/codesign", ["--verify", "--strict", "--verbose=2", input.packagePath]))
        required.push(assess("dmg-gatekeeper-policy", "/usr/sbin/spctl",
          ["--assess", "--type", "open", "--context", "context:primary-signature", "--verbose=4", input.packagePath]))
        required.push(assess("dmg-notarization-ticket", "/usr/bin/xcrun", ["stapler", "validate", input.packagePath]))
      }
      details.requiredChecksPassed = required.every(passed) && developerID
      details.admission = { status: "not-exercised-as-user-prompt", assessment: "explicit-native-Gatekeeper-policy",
        limitation: "Direct CI launch and these policy checks do not reproduce a browser download or every user's admission prompt." }
    }
    if (input.platform === "win32") {
      const script = path.join(directory, "authenticode-observer.ps1")
      await writeFile(script, WINDOWS_OBSERVER, { flag: "wx" })
      const payload = await windowsBinaries(input.installedRoot!)
      const packageHeader = await binaryHeader(input.packagePath)
      if (packageHeader.format !== "PE") throw new Error("TRUST_WINDOWS_INSTALLER_NOT_PE")
      const original = hashes.find((file) => file.path === input.packagePath)!
      const inspected: WindowsBinary[] = [{
        ...original, relativePath: path.basename(input.packagePath), ...packageHeader,
        signatureRequired: true, basis: "canonical NSIS distribution signature",
      }, ...payload]
      const pe = inspected.filter((file) => file.format === "PE")
      const binaries = pe.map((file) => file.path)
      if (!binaries.some((file) => file.toLowerCase() === input.executable!.toLowerCase()))
        throw new Error("TRUST_MAIN_NOT_IN_PAYLOAD_INVENTORY")
      const observed = assess("authenticode-and-motw", "pwsh", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", script],
        JSON.stringify({ binaries, markPaths: [input.packagePath, input.executable!] }))
      if (!passed(observed)) throw new Error("TRUST_WINDOWS_OBSERVER_FAILED")
      const result = JSON.parse(observed.stdout) as WindowsResult
      if (!Array.isArray(result.signatures) || !Array.isArray(result.marks) || result.signatures.length !== binaries.length ||
          result.marks.length !== 2 || result.signatures.some((row, index) => row.path !== binaries[index]))
        throw new Error("TRUST_WINDOWS_OBSERVER_INCOMPLETE")
      details.signatures = result.signatures
      details.binaryInventory = inspected
      marks.push(...result.marks)
      const valid = (row: WindowsResult["signatures"][number]) => row.status === "Valid" && !!row.subject && !!row.thumbprint
      details.requiredChecksPassed = result.signatures.every((row, index) => pe[index]!.signatureRequired
        ? valid(row) : valid(row) || row.status === "NotSigned")
      details.signatureScope = {
        requiredPaths: pe.filter((file) => file.signatureRequired).map((file) => file.relativePath),
        observedNativeCompanions: pe.filter((file) => !file.signatureRequired).map((file) => file.relativePath),
        allObservedPeSigned: result.signatures.every(valid),
        unsignedNativeCompanions: result.signatures.flatMap((row, index) => !pe[index]!.signatureRequired && row.status === "NotSigned"
          ? [pe[index]!.relativePath] : []),
        limitation: "The canonical Windows staging signs CLI and ripgrep, but preserves its Omni/tree-sitter companions. Their actual Authenticode state and hashes remain explicit; verified does not assert that every PE is signed.",
      }
      details.admission = { status: "SmartScreen-reputation-not-exercised", assessment: "native-Authenticode",
        limitation: "A valid certificate does not establish file-hash reputation or promise a warning-free first download." }
      details.exportCustody = { zoneIdentifier: "Original bytes hashed; only ZoneId and URL-field presence exported. URLs are excluded because they can contain download credentials." }
    }
    if (marks.some((mark) => mark.state === "unknown")) errors.push("QUARANTINE_OR_MOTW_OBSERVATION_UNKNOWN")
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error))
  }
  const qualification = errors.length ? "failed" : input.platform === "linux" ? "not-applicable" :
    input.mode === "functional" ? "unsigned" : details.requiredChecksPassed === true ? "verified" : "failed"
  for (const check of checks) {
    await writeFile(path.join(directory, `${check.id}.stdout.log`), check.stdout, { flag: "wx" })
    await writeFile(path.join(directory, `${check.id}.stderr.log`), check.stderr, { flag: "wx" })
  }
  const receiptFile = path.join(directory, "TRUST-RECEIPT.json")
  await writeFile(receiptFile, JSON.stringify({ schemaVersion: 1, observedAt: new Date().toISOString(),
    host: { platform: process.platform, arch: arch(), kernel: release() }, mode: input.mode, qualification,
    scope: "Final artifact and installed-payload signature/policy assessment; no user-prompt or reputation qualification",
    inputs: { package: input.packagePath, installedRoot: input.installedRoot, executable: input.executable },
    hashes, marks, details, checks, errors, mutations: [], automaticRetries: 0,
    references: [
      "https://developer.apple.com/documentation/security/customizing-the-notarization-workflow/",
      "https://developer.apple.com/library/archive/technotes/tn2206/_index.html",
      "https://learn.microsoft.com/powershell/module/microsoft.powershell.security/get-authenticodesignature",
      "https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation",
    ],
  }, null, 2) + "\n", { flag: "wx" })
  return { mode: input.mode, qualification, receiptFile, receiptSha256: await digest(receiptFile) }
}

function passed(check: Check) { return check.exitCode === 0 && !check.signal && !check.error }

function environment() {
  const keys = ["PATH", "Path", "SystemRoot", "WINDIR", "COMSPEC", "PATHEXT", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "TMPDIR"]
  const env = Object.fromEntries(keys.flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]!]]))
  if (process.platform === "win32") { env.PATH = process.env.PATH ?? process.env.Path ?? ""; delete env.Path }
  return { ...env, LANG: "C", LC_ALL: "C" }
}

async function digest(file: string) {
  const hash = createHash("sha256")
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest("hex")
}

async function windowsBinaries(root: string, directory = root): Promise<WindowsBinary[]> {
  const rows = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(rows.sort((a, b) => a.name.localeCompare(b.name)).map(async (entry) => {
    const file = path.join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error("TRUST_WINDOWS_PAYLOAD_SYMLINK")
    if (entry.isDirectory()) return windowsBinaries(root, file)
    if (!entry.isFile() || !/\.(exe|node)$/i.test(entry.name)) return []
    const relativePath = path.relative(root, file).replaceAll("\\", "/")
    const header = await binaryHeader(file)
    const guest = /^resources\/cli\/(?:omni|tree-sitter)-linux-(arm64|x64-baseline)\//.exec(relativePath)
    if (header.format === "ELF" && (!guest || !file.endsWith(".node") ||
        header.architecture !== (guest[1] === "arm64" ? "arm64" : "x64")))
      throw new Error("TRUST_UNEXPECTED_FOREIGN_BINARY: " + relativePath)
    if (header.format === "PE" && guest) throw new Error("TRUST_GUEST_BINARY_IS_PE: " + relativePath)
    const target = process.arch === "arm64" ? "windows-arm64" : "windows-x64-baseline"
    const companion = relativePath.startsWith("resources/cli/omni-" + target + "/") ||
      relativePath.startsWith("resources/cli/tree-sitter-" + target + "/")
    if (companion && header.architecture !== process.arch)
      throw new Error("TRUST_NATIVE_COMPANION_ARCHITECTURE: " + relativePath)
    return [{
      path: file, relativePath, ...header, bytes: (await lstat(file)).size, sha256: await digest(file),
      signatureRequired: header.format === "PE" && !companion,
      basis: guest ? "Linux WSL guest bytes: canonical inventory/hash, Authenticode inapplicable"
        : companion ? "Windows CLI companion preserved by canonical staging: observe signature and retain hash"
        : "Canonical Windows signing or preserved upstream signature",
    }]
  }))
  return nested.flat()
}

async function binaryHeader(file: string): Promise<Pick<WindowsBinary, "format" | "architecture">> {
  const handle = await open(file, "r")
  try {
    const header = Buffer.alloc(64)
    if ((await handle.read(header, 0, header.length, 0)).bytesRead !== header.length)
      throw new Error("TRUST_BINARY_HEADER_TRUNCATED")
    if (header.readUInt32BE(0) === 0x7f454c46 && header[4] === 2 && header[5] === 1) {
      const machine = header.readUInt16LE(18)
      if (machine !== 62 && machine !== 183) throw new Error("TRUST_GUEST_ELF_ARCHITECTURE_UNKNOWN")
      return { format: "ELF", architecture: machine === 62 ? "x64" : "arm64" }
    }
    if (header.readUInt16LE(0) !== 0x5a4d) throw new Error("TRUST_BINARY_FORMAT_UNKNOWN")
    const offset = header.readUInt32LE(0x3c)
    const signature = Buffer.alloc(6)
    if (offset < 64 || (await handle.read(signature, 0, signature.length, offset)).bytesRead !== signature.length ||
        signature.readUInt32LE(0) !== 0x4550) throw new Error("TRUST_PE_HEADER_INVALID")
    const machine = signature.readUInt16LE(4)
    if (![0x14c, 0x8664, 0xaa64].includes(machine)) throw new Error("TRUST_PE_ARCHITECTURE_UNKNOWN")
    return { format: "PE", architecture: machine === 0x14c ? "ia32" : machine === 0x8664 ? "x64" : "arm64" }
  } finally { await handle.close() }
}

const WINDOWS_OBSERVER = String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$trustRequest = ConvertFrom-Json ([Console]::In.ReadToEnd())
$signatures = @($trustRequest.binaries | ForEach-Object {
  $trustPath = [string]$_
  $signature = Get-AuthenticodeSignature -LiteralPath $trustPath -ErrorAction Stop
  $certificate = $signature.SignerCertificate
  $timestamp = $signature.TimeStamperCertificate
  @{path=$trustPath;status=[string]$signature.Status;statusMessage=[string]$signature.StatusMessage;
    signatureType=[string]$signature.SignatureType;subject=if($certificate){$certificate.Subject}else{$null};
    issuer=if($certificate){$certificate.Issuer}else{$null};thumbprint=if($certificate){$certificate.Thumbprint}else{$null};
    timestampSubject=if($timestamp){$timestamp.Subject}else{$null}}
})
$marks = @($trustRequest.markPaths | ForEach-Object {
  $trustPath = [string]$_
  $streams = @(Get-Item -LiteralPath $trustPath -Stream * -ErrorAction Stop)
  $zone = @($streams | Where-Object {$_.Stream -ceq 'Zone.Identifier'})
  if ($zone.Count -eq 0) { @{path=$trustPath;kind='Zone.Identifier';state='absent'} }
  else {
    $raw = [IO.File]::ReadAllBytes($trustPath+':Zone.Identifier')
    $text = [Text.Encoding]::UTF8.GetString($raw)
    $match = [regex]::Match($text,'(?m)^ZoneId=(\d+)\r?$')
    @{path=$trustPath;kind='Zone.Identifier';state='present';details=@{
      bytes=$raw.Length;sha256=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($raw)).ToLowerInvariant();
      zoneId=if($match.Success){[int]$match.Groups[1].Value}else{$null};
      hostUrlPresent=[regex]::IsMatch($text,'(?m)^HostUrl=');referrerUrlPresent=[regex]::IsMatch($text,'(?m)^ReferrerUrl=');
      exportedRaw=$false;redaction='URL values excluded; original stream unchanged'}}
  }
})
ConvertTo-Json -Depth 8 -Compress -InputObject @{signatures=$signatures;marks=$marks}
`

export * as CredentialWindowsAcl from "./windows-acl"

import { existsSync } from "node:fs"
import path from "node:path"

export type Kind = "file" | "directory"
export type Mode = "inspect" | "protect"

export interface Rule {
  readonly sid: string
  readonly type: "Allow" | "Deny"
  readonly rights: string
  readonly inherited: boolean
  readonly inheritOnly: boolean
}

export interface Snapshot {
  readonly kind: Kind
  readonly owner: string
  readonly current: string
  readonly protected: boolean
  readonly daclPresent: boolean
  readonly sddl: string
  readonly rules: ReadonlyArray<Rule>
}

const SID = /^S-\d+(?:-\d+)+$/
const LOCAL_SYSTEM = "S-1-5-18"
const ADMINISTRATORS = "S-1-5-32-544"
const OWNER_RIGHTS = "S-1-3-4"

// Static script: the target path and operation travel only through the child environment, never through PowerShell
// source or shell interpolation. It uses language constructs and .NET Framework types only: no profiles, modules,
// cmdlet auto-loading or external commands are part of the security decision.
const script = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$target = [Environment]::GetEnvironmentVariable('ORCHESTRA_CREDENTIAL_ACL_PATH', 'Process')
$kind = [Environment]::GetEnvironmentVariable('ORCHESTRA_CREDENTIAL_ACL_KIND', 'Process')
$mode = [Environment]::GetEnvironmentVariable('ORCHESTRA_CREDENTIAL_ACL_MODE', 'Process')
if ([string]::IsNullOrWhiteSpace($target) -or @('file', 'directory') -notcontains $kind -or @('inspect', 'protect') -notcontains $mode) {
  throw 'invalid ACL request'
}
$current = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$system = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$administrators = [System.Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$allow = [System.Security.AccessControl.AccessControlType]::Allow
$full = [System.Security.AccessControl.FileSystemRights]::FullControl
if ($mode -eq 'protect') {
  if ($kind -eq 'directory') {
    $security = [System.Security.AccessControl.DirectorySecurity]::new()
    $security.SetOwner($current)
    $security.SetAccessRuleProtection($true, $false)
    $inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    $propagation = [System.Security.AccessControl.PropagationFlags]::None
    foreach ($sid in @($current, $system, $administrators)) {
      $security.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid, $full, $inheritance, $propagation, $allow))
    }
    [System.IO.Directory]::SetAccessControl($target, $security)
  } else {
    $security = [System.Security.AccessControl.FileSecurity]::new()
    $security.SetOwner($current)
    $security.SetAccessRuleProtection($true, $false)
    foreach ($sid in @($current, $system, $administrators)) {
      $security.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid, $full, $allow))
    }
    [System.IO.File]::SetAccessControl($target, $security)
  }
}
$sections = [System.Security.AccessControl.AccessControlSections]::Owner -bor [System.Security.AccessControl.AccessControlSections]::Group -bor [System.Security.AccessControl.AccessControlSections]::Access
$acl = if ($kind -eq 'directory') {
  [System.IO.Directory]::GetAccessControl($target, $sections)
} else {
  [System.IO.File]::GetAccessControl($target, $sections)
}
$owner = $acl.GetOwner([System.Security.Principal.SecurityIdentifier])
$bytes = $acl.GetSecurityDescriptorBinaryForm()
$raw = [System.Security.AccessControl.RawSecurityDescriptor]::new($bytes, 0)
$rules = @()
foreach ($rule in $acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])) {
  $rules += [ordered]@{
    sid = $rule.IdentityReference.Value
    type = $rule.AccessControlType.ToString()
    rights = ([uint32]$rule.FileSystemRights).ToString()
    inherited = [bool]$rule.IsInherited
    inheritOnly = [bool](($rule.PropagationFlags -band [System.Security.AccessControl.PropagationFlags]::InheritOnly) -ne 0)
  }
}
[void][System.Reflection.Assembly]::Load('System.Web.Extensions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')
$serializer = [System.Web.Script.Serialization.JavaScriptSerializer]::new()
[Console]::Out.Write($serializer.Serialize([ordered]@{
  kind = $kind
  owner = $owner.Value
  current = $current.Value
  protected = [bool]$acl.AreAccessRulesProtected
  daclPresent = [bool]($null -ne $raw.DiscretionaryAcl)
  sddl = $acl.GetSecurityDescriptorSddlForm($sections)
  rules = $rules
}))
`

export function validateSnapshot(snapshot: Snapshot, input: { kind: Kind; requireProtected?: boolean }) {
  if (snapshot.kind !== input.kind || !SID.test(snapshot.owner) || !SID.test(snapshot.current) ||
      snapshot.owner !== snapshot.current || !snapshot.daclPresent || typeof snapshot.sddl !== "string" ||
      !snapshot.sddl.includes("D:") || !Array.isArray(snapshot.rules))
    throw new Error("Credential key Windows ACL identity or DACL is invalid")
  if (input.requireProtected && !snapshot.protected)
    throw new Error("Credential key Windows ACL must be protected from parent inheritance")

  const trusted = new Set([snapshot.current, LOCAL_SYSTEM, ADMINISTRATORS, OWNER_RIGHTS])
  for (const rule of snapshot.rules) {
    if (!rule || !SID.test(rule.sid) || !["Allow", "Deny"].includes(rule.type) ||
        typeof rule.rights !== "string" || typeof rule.inherited !== "boolean" ||
        typeof rule.inheritOnly !== "boolean")
      throw new Error("Credential key Windows ACL contains an invalid access rule")
    // An inherit-only ACE is inert on a file, but on a private directory it grants access to future children.
    if (rule.type === "Allow" && !trusted.has(rule.sid) && (snapshot.kind === "directory" || !rule.inheritOnly))
      throw new Error("Credential key Windows ACL grants access outside the current user, LocalSystem, and Administrators")
  }
  return snapshot
}

export function assertPrivatePath(target: string, kind: Kind, requireProtected = false) {
  return validateSnapshot(run(target, kind, "inspect"), { kind, requireProtected })
}

export function protectPrivatePath(target: string, kind: Kind) {
  return validateSnapshot(run(target, kind, "protect"), { kind, requireProtected: true })
}

const CHILD_ENVIRONMENT = new Set([
  "appdata",
  "comspec",
  "localappdata",
  "systemroot",
  "temp",
  "tmp",
  "userprofile",
  "windir",
])

export function childEnvironment(source: Readonly<Record<string, string | undefined>> = process.env) {
  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(source))
    if (value !== undefined && CHILD_ENVIRONMENT.has(name.toLowerCase())) env[name] = value
  return env
}

function describeSpawnFailure(result: {
  readonly exitCode: number | null
  readonly signalCode?: string | number | null
  readonly exitedDueToTimeout?: boolean
  readonly exitedDueToMaxBuffer?: boolean
}) {
  if (result.exitedDueToTimeout) return "timed out"
  if (result.exitedDueToMaxBuffer) return "exceeded the output limit"
  if (result.signalCode) return `was terminated by ${result.signalCode}`
  return `failed with exit ${String(result.exitCode)}`
}

function refreshSpawnSyncTimeoutClock(root: string) {
  const executable = path.win32.join(root, "System32", "cmd.exe")
  if (!existsSync(executable)) throw new Error("Windows command processor is unavailable for credential ACL validation")

  // Bun 1.3.x can start a Windows spawnSync timeout from a stale libuv loop clock after an idle interval,
  // producing an immediate false timeout. This static, no-timeout child refreshes the clock immediately
  // before the bounded PowerShell call. Remove after the repository moves to Bun 1.4.0 or newer.
  const result = Bun.spawnSync({
    cmd: [executable, "/d", "/c", "exit", "0"],
    env: childEnvironment(),
    stdin: "ignore",
    stdout: "ignore",
    stderr: "pipe",
    maxBuffer: 4 * 1024,
    windowsHide: true,
  })
  if (result.exitCode !== 0)
    throw new Error(`Credential key Windows ACL preflight ${describeSpawnFailure(result)}`)
}

function run(target: string, kind: Kind, mode: Mode): Snapshot {
  if (process.platform !== "win32") throw new Error("Windows ACL validation requires Windows")
  if (typeof Bun === "undefined") throw new Error("Windows ACL validation requires the Bun runtime")
  const root = (process.env.SystemRoot ?? process.env.WINDIR ?? "").replaceAll("/", "\\").replace(/\\+$/, "")
  if (!/^[A-Za-z]:\\Windows$/i.test(root)) throw new Error("Windows system root is unavailable")
  const executable = path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
  if (!existsSync(executable)) throw new Error("Windows PowerShell is unavailable for credential ACL validation")

  refreshSpawnSyncTimeoutClock(root)
  const result = Bun.spawnSync({
    cmd: [executable, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
    env: {
      ...childEnvironment(),
      ORCHESTRA_CREDENTIAL_ACL_PATH: path.win32.resolve(target),
      ORCHESTRA_CREDENTIAL_ACL_KIND: kind,
      ORCHESTRA_CREDENTIAL_ACL_MODE: mode,
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    timeout: 10_000,
    maxBuffer: 64 * 1024,
    windowsHide: true,
  })
  if (result.exitCode !== 0)
    throw new Error(`Credential key Windows ACL ${mode} ${describeSpawnFailure(result)}`)
  const text = Buffer.from(result.stdout).toString("utf8").replace(/^\uFEFF/, "").trim()
  if (!text || text.length > 64 * 1024) throw new Error("Credential key Windows ACL response is missing or oversized")
  let parsed: unknown
  try { parsed = JSON.parse(text) }
  catch { throw new Error("Credential key Windows ACL response is invalid") }
  return decodeSnapshot(parsed)
}

function decodeSnapshot(value: unknown): Snapshot {
  if (!value || typeof value !== "object") throw new Error("Credential key Windows ACL response is invalid")
  const input = value as Record<string, unknown>
  if (!["file", "directory"].includes(String(input.kind)) || typeof input.owner !== "string" ||
      typeof input.current !== "string" || typeof input.protected !== "boolean" ||
      typeof input.daclPresent !== "boolean" || typeof input.sddl !== "string" || !Array.isArray(input.rules))
    throw new Error("Credential key Windows ACL response is invalid")
  const rules = input.rules.map((entry) => {
    if (!entry || typeof entry !== "object") throw new Error("Credential key Windows ACL response is invalid")
    const rule = entry as Record<string, unknown>
    if (typeof rule.sid !== "string" || !["Allow", "Deny"].includes(String(rule.type)) ||
        typeof rule.rights !== "string" || typeof rule.inherited !== "boolean" ||
        typeof rule.inheritOnly !== "boolean")
      throw new Error("Credential key Windows ACL response is invalid")
    return {
      sid: rule.sid,
      type: rule.type as Rule["type"],
      rights: rule.rights,
      inherited: rule.inherited,
      inheritOnly: rule.inheritOnly,
    }
  })
  return {
    kind: input.kind as Kind,
    owner: input.owner,
    current: input.current,
    protected: input.protected,
    daclPresent: input.daclPresent,
    sddl: input.sddl,
    rules,
  }
}

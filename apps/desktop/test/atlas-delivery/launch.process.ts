import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile, readlink } from "node:fs/promises"
import { join } from "node:path"
import { machine } from "node:os"
import timers from "node:timers/promises"
import { command } from "./launch.command"

export type Identity = {
  pid: number; ppid: number; startTicks: string; state: string; executable: string;
  flags: { available: boolean; noSandbox?: boolean; recognized?: string[]; observation?: {
    source: "procfs-cmdline"; bytes: number; sha256: string; nulTerminated: boolean; nulCount: number;
    nonemptySegments: number; compactExecutablePrefixMatches: boolean;
    representation: "nul-separated-arguments" | "chromium-space-joined-process-title" | "unrecognized";
    boundaryScope: string;
  } };
}
type NativeRow = Identity | { pid: number; unknown: true; reason?: string; errno?: number }

export async function identity(pid: number): Promise<Identity | undefined> {
  if (process.platform !== "linux") return fromTable(pid, await nativeTable())
  const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(missing)
  if (stat === undefined) return
  const fields = stat.slice(stat.lastIndexOf(")") + 2).trim().split(/\s+/)
  const executable = await readlink(`/proc/${pid}/exe`).catch((error: unknown) => {
    if (["Z", "X"].includes(fields[0]!)) return ""
    if (restrictedImage(error)) return ""
    return missing(error) ?? ""
  })
  const argumentsBytes = await readFile(`/proc/${pid}/cmdline`).catch((error: unknown) => {
    if (restrictedImage(error)) return undefined
    return missing(error)
  })
  const checked = await readFile(`/proc/${pid}/stat`, "utf8").catch(missing)
  if (checked === undefined) return
  const now = checked.slice(checked.lastIndexOf(")") + 2).trim().split(/\s+/)
  if (fields[19] !== now[19]) throw new Error("PROCESS_CHANGED_DURING_OBSERVATION")
  if (!fields[19] || !/^\d+$/.test(fields[19])) throw new Error("PROCESS_BIRTH_UNREADABLE")
  return { pid, ppid: Number(now[1]), startTicks: now[19]!, state: now[0]!, executable,
    flags: argumentsBytes ? linuxFlags(argumentsBytes, executable) : { available: false } }
}

export async function observe(known: Map<string, Identity>, root: Identity) {
  const table = process.platform === "linux" ? undefined : await nativeTable()
  const queue = [root, ...known.values()]
  const visited = new Set<string>()
  while (queue.length) {
    const expected = queue.shift()!
    const key = `${expected.pid}:${expected.startTicks}`
    if (visited.has(key)) continue
    visited.add(key)
    const current = table ? fromTable(expected.pid, table) : await identity(expected.pid)
    if (!current || current.startTicks !== expected.startTicks) continue
    known.set(key, current.executable ? current : { ...current, executable: expected.executable })
    if (table) {
      for (const row of table.values()) {
        if ("unknown" in row || row.ppid !== current.pid) continue
        // A stale parent PID must not adopt an older, unrelated process after PID reuse.
        if (birth(row) >= birth(current)) queue.push(row)
      }
      continue
    }
    const children = await readFile(`/proc/${current.pid}/task/${current.pid}/children`, "utf8").catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && ["ENOENT", "ESRCH"].includes(String(error.code))) return ""
      throw error
    })
    for (const child of children.trim().split(/\s+/).filter(Boolean)) {
      const found = await identity(Number(child))
      if (found) queue.push(found)
    }
  }
}

export async function remaining(known: Map<string, Identity>) {
  const table = process.platform === "linux" ? undefined : await nativeTable()
  const rows = await Promise.all([...known.values()].map(async (expected) => {
    const current = table ? fromTable(expected.pid, table) : await identity(expected.pid)
    return { ...expected, observedState: current?.startTicks === expected.startTicks ? current.state : "absent-or-replaced",
      terminated: !current || current.startTicks !== expected.startTicks || ["Z", "X"].includes(current.state) }
  }))
  return rows
}

export async function emergency(known: Map<string, Identity>) {
  if (process.platform === "win32") {
    const victims = (await remaining(known)).filter((row) => !row.terminated).reverse()
    const actions = victims.length ? JSON.parse((await command("pwsh.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", windowsHelper(), "-Action", "kill"], {
      input: JSON.stringify(victims.map(({ pid, startTicks }) => ({ pid, startTicks }))), timeout: 20_000,
    })).stdout) : []
    const final = await remaining(known)
    return { qualification: "failure-cleanup-only", actions, remaining: final, allObservedIdentitiesTerminated: final.every((row) => row.terminated) }
  }
  const actions: { pid: number; startTicks: string; signal: string }[] = []
  for (const signal of ["SIGTERM", "SIGKILL"] as const) {
    for (const item of (await remaining(known)).filter((row) => !row.terminated).reverse()) {
      const current = await identity(item.pid)
      if (current?.startTicks !== item.startTicks) continue
      try {
        process.kill(item.pid, signal)
        actions.push({ pid: item.pid, startTicks: item.startTicks, signal })
      } catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "ESRCH")) throw error
      }
    }
    await timers.setTimeout(1_000)
  }
  const final = await remaining(known)
  return { qualification: "failure-cleanup-only", actions, remaining: final, allObservedIdentitiesTerminated: final.every((row) => row.terminated) }
}

export async function normalMacQuit(main: Identity, bundle: string) {
  assert.equal(process.platform, "darwin")
  const result = await command(macHelper(), ["quit", String(main.pid), main.startTicks, main.executable, bundle], { timeout: 8_000 })
  const receipt = JSON.parse(result.stdout)
  assert.equal(receipt.method, "NSRunningApplication.terminate")
  assert.equal(receipt.requested, true)
  assert.equal(receipt.pid, main.pid)
  assert.equal(receipt.birth, main.startTicks)
  assert.equal(receipt.executableArchitecture, process.arch === "arm64" ? 0x0100000c : 0x01000007)
  return receipt
}

export function observerSource() {
  return process.platform === "darwin" ? join(import.meta.dirname, "launch.macos.m")
    : process.platform === "win32" ? windowsHelper() : undefined
}

export function macHelper() {
  const file = process.env.ATLAS_DELIVERY_NATIVE_OBSERVER
  assert.ok(file, "CI must compile and provide the native macOS observer")
  return file
}

export async function nativeHost() {
  if (process.platform === "linux") {
    const observed = machine()
    assert.equal(observed, "x86_64")
    assert.equal(process.arch, "x64")
    return { observer: "uname via node:os.machine", machine: observed, arch: "x64", driverArch: process.arch }
  }
  const result = process.platform === "darwin" ? await command(macHelper(), ["host"])
    : await command("pwsh.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", windowsHelper(), "-Action", "host"])
  const value = JSON.parse(result.stdout)
  assert.equal(value.schemaVersion, 1)
  if (process.platform === "darwin") {
    assert.ok(value.arm64 === 0 || value.arm64 === 1)
    assert.equal(value.translated, 0, "Rosetta is not a native qualification host")
    assert.equal(value.arm64 === 1 ? "arm64" : "x64", process.arch)
  } else {
    assert.ok(value.nativeMachine === 0x8664 || value.nativeMachine === 0xaa64)
    assert.equal(value.nativeMachine === 0xaa64 ? "arm64" : "x64", process.arch,
      "A driver compiled for another host architecture cannot qualify this cell")
  }
  return { ...value, arch: process.arch, driverArch: process.arch,
    scope: "Native host architecture plus Node's compiled architecture; live main and CLI image headers are checked separately" }
}

async function nativeTable() {
  const result = process.platform === "darwin" ? await command(macHelper(), ["snapshot"])
    : await command("pwsh.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", windowsHelper(), "-Action", "snapshot"])
  const value = JSON.parse(result.stdout) as { schemaVersion: number; pid: number; rows: NativeRow[] }
  assert.equal(value.schemaVersion, 1)
  assert.ok(Array.isArray(value.rows) && value.rows.length > 0)
  const rows = new Map<number, NativeRow>()
  for (const row of value.rows) {
    assert.ok(Number.isSafeInteger(row.pid) && row.pid >= 0)
    assert.equal(rows.has(row.pid), false, "Duplicate process identity in native snapshot")
    if (!("unknown" in row)) {
      assert.ok(Number.isSafeInteger(row.ppid) && row.ppid >= 0)
      assert.match(row.startTicks, process.platform === "darwin" ? /^\d+\.\d{6}$/ : /^\d+$/)
      assert.equal(typeof row.executable, "string")
      assert.equal(typeof row.state, "string")
      assert.equal(typeof row.flags.available, "boolean")
    }
    rows.set(row.pid, row)
  }
  assert.ok(fromTable(value.pid, rows), "Native observer must see itself")
  assert.ok(fromTable(process.pid, rows), "Native observer must see the journey process")
  return rows
}

function fromTable(pid: number, table: Map<number, NativeRow>) {
  const row = table.get(pid)
  if (row && "unknown" in row) throw new Error(`PROCESS_OBSERVATION_UNKNOWN: ${pid}`)
  return row
}

function birth(value: Identity) {
  return BigInt(value.startTicks.replace(".", ""))
}

function windowsHelper() {
  return join(import.meta.dirname, "launch.windows.ps1")
}

export function linuxFlags(bytes: Buffer, executable: string): Identity["flags"] {
  const text = bytes.toString("utf8")
  const fields = text.split("\0")
  const segments = fields.filter(Boolean)
  const nulTerminated = bytes.length > 0 && bytes.at(-1) === 0
  const compactExecutablePrefixMatches = executable.length > 0 && text.startsWith(executable + " ")
  // Chromium 148's SetProcessTitleFromCommandLine joins argv with spaces on Linux.
  // That title is observable, but its original argument boundaries cannot be reconstructed.
  const representation = !nulTerminated || segments.length === 0 ? "unrecognized"
    : segments.length === 1 && compactExecutablePrefixMatches ? "chromium-space-joined-process-title"
    : executable.length > 0 && fields[0] === executable ? "nul-separated-arguments"
    : "unrecognized"
  const switchWords = representation === "chromium-space-joined-process-title"
    ? segments[0]!.slice(executable.length + 1).split(" ") : representation === "nul-separated-arguments" ? segments : []
  // Refuse disabling switches conservatively even in unknown or compacted input.
  const forbidden = /(?:^|[\0\s])--(?:no-sandbox|disable-sandbox|disable-setuid-sandbox)(?:[=\0\s]|$)/.test(text)
  return { available: representation !== "unrecognized",
    noSandbox: forbidden ? true : representation === "unrecognized" ? undefined : false,
    recognized: ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US"]
      .filter((value) => switchWords.includes(value)),
    observation: { source: "procfs-cmdline", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
      nulTerminated, nulCount: fields.length - 1, nonemptySegments: segments.length, compactExecutablePrefixMatches,
      representation, boundaryScope: representation === "chromium-space-joined-process-title"
        ? "Only complete space-delimited switch words observed; original argv boundaries unavailable"
        : representation === "nul-separated-arguments" ? "NUL-separated fields observed" : "Argument representation unavailable" } }
}

function missing(error: unknown): undefined {
  if (error && typeof error === "object" && "code" in error && ["ENOENT", "ESRCH"].includes(String(error.code))) return
  throw error
}

// A transient setuid mount helper can deny image access while its stat still proves a live owned identity.
// This never applies to stat: main and backend qualification separately require their exact accessible images.
function restrictedImage(error: unknown) {
  return Boolean(error && typeof error === "object" && "code" in error && ["EACCES", "EPERM"].includes(String(error.code)))
}

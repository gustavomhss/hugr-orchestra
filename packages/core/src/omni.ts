export * as Omni from "./omni.ts"

// The only module in Orchestra that imports hugr-fabric (D-L2), and only through a dynamic import(): nothing loads the
// native addon unless the omni flag is on and a caller asks for it. Every other module reaches omni through here.
// It must also load under Node with --experimental-strip-types (the desktop server and the node test runner), so it
// imports only node: builtins and types.

import { existsSync, realpathSync, statSync } from "node:fs"
import path from "node:path"

type Binding = typeof import("hugr-fabric")
export type Child = import("hugr-fabric").Child
export type Paths = { addon?: string; supervisor?: string }
export type Found = { addon: string; supervisor: string }

const SUPERVISOR = `hugr-fabric-supervisor${process.platform === "win32" ? ".exe" : ""}`
// The shipped file name (D-L8) and the name Cargo gives the addon in a checkout.
const SHIPPED_ADDON = "hugr_fabric.node"
const BUILT_ADDON =
  ({ darwin: "libhugr_fabric_node.dylib", win32: "hugr_fabric_node.dll" } as Record<string, string>)[process.platform] ??
  "libhugr_fabric_node.so"
const EXPLICIT_ADDONS = [SHIPPED_ADDON, "hugr-fabric.node", BUILT_ADDON]

let injected: Paths = {}
let loading: Promise<Binding> | undefined

/** Hands the loader explicit addon and supervisor paths (D-L8). Must run before the first load(). */
export function configure(paths: Paths) {
  if (loading) throw new Error("Omni.configure() must run before the first Omni.load().")
  injected = { ...injected, ...paths }
}

/**
 * Loads hugr-fabric once. Rejects, loudly and with every place it looked, when the addon or the supervisor is
 * missing; callers that asked for omni (the flag is on) must never fall back silently.
 */
export function load() {
  loading ??= open()
  return loading
}

/** Private Linux host hook for processes that hold a custody credential. */
export async function protectProcessMemory() {
  if (process.platform !== "linux") return false
  const binding = await load()
  return "protectProcessMemory" in binding && typeof binding.protectProcessMemory === "function" &&
    binding.protectProcessMemory() === true
}

export type ProtectedQuarantine = {
  quarantineProtectedInspect: (root: string, file: string) => Promise<string | null>
  quarantineProtectedOccupied?: (root: string, file: string) => Promise<boolean>
  quarantineProtectedRename: (root: string, source: string, destination: string, identity: string) =>
    Promise<"accepted" | "refused" | "unknown">
  quarantineProtectedRestore?: (root: string, quarantine: string, original: string, identity: string) =>
    Promise<"accepted" | "refused" | "unknown">
  quarantineProtectedDisposeBatch?: (root: string, items: readonly { path: string; identity: string }[]) =>
    Promise<"accepted" | "refused" | "unknown">
}

/** This capability uses the credentials of an already trusted Linux sidecar. */
export async function quarantineLinuxProtected(root: string): Promise<ProtectedQuarantine | undefined> {
  if (process.platform !== "linux" || process.geteuid?.() !== 0) return undefined
  const candidate = await load() as Binding & Partial<ProtectedQuarantine & {
    quarantineProtectedAvailable: (root: string) => Promise<boolean>
    quarantineProtectedRestoreAvailable: () => boolean
    quarantineProtectedDisposeBatchAvailable: () => boolean
  }>
  if (typeof candidate.quarantineProtectedAvailable !== "function" ||
    typeof candidate.quarantineProtectedInspect !== "function" || typeof candidate.quarantineProtectedRename !== "function" ||
    !(await candidate.quarantineProtectedAvailable(root))) return undefined
  return {
    quarantineProtectedInspect: candidate.quarantineProtectedInspect,
    ...(typeof candidate.quarantineProtectedOccupied === "function" ? { quarantineProtectedOccupied: candidate.quarantineProtectedOccupied } : {}),
    quarantineProtectedRename: candidate.quarantineProtectedRename,
    ...(typeof candidate.quarantineProtectedRestore === "function" &&
      typeof candidate.quarantineProtectedRestoreAvailable === "function" && candidate.quarantineProtectedRestoreAvailable()
      ? { quarantineProtectedRestore: candidate.quarantineProtectedRestore } : {}),
    ...(typeof candidate.quarantineProtectedDisposeBatch === "function" &&
      typeof candidate.quarantineProtectedDisposeBatchAvailable === "function" && candidate.quarantineProtectedDisposeBatchAvailable()
      ? { quarantineProtectedDisposeBatch: async (selectedRoot: string, items: readonly { path: string; identity: string }[]) => {
        if (selectedRoot !== root || items.length === 0 || items.length > 16) return "refused" as const
        const captured = items.map((item) => ({ path: item.path, identity: item.identity }))
        if (new Set(captured.map((item) => item.path)).size !== captured.length ||
          new Set(captured.map((item) => item.identity)).size !== captured.length || captured.some((item) =>
            path.dirname(item.path) !== path.join(root, "quarantine") || path.resolve(item.path) !== item.path ||
            !/^q-[a-f0-9]{64}$/.test(path.basename(item.path)) || !/^\d+:[1-9]\d*$/.test(item.identity))) return "refused" as const
        return candidate.quarantineProtectedDisposeBatch!(root, captured)
      } } : {}),
  }
}

export type ProtectedBlob = {
  identity: (input: { worktreeComponent: string }) => Promise<string>
  publish: (input: { worktreeComponent: string; expectedIdentity: string; hash: string; data: Uint8Array }) =>
    Promise<"stored" | "existing" | "unknown">
  read: (input: { worktreeComponent: string; expectedIdentity: string; hash: string; bytes: number }) => Promise<Uint8Array>
  moveInspect?: (input: { worktreeComponent: string; expectedIdentity: string; hash: string; moved: boolean }) => Promise<string | null>
  moveRead?: (input: { worktreeComponent: string; expectedIdentity: string; hash: string; bytes: number }) => Promise<Uint8Array>
  moveRename?: (input: { worktreeComponent: string; expectedIdentity: string; hash: string; identity: string; restore: boolean }) => Promise<"accepted" | "refused" | "unknown">
}

/** The root is supplied only by the previously admitted administrator custody host. */
export async function protectedBlobLinux(root: string): Promise<ProtectedBlob | undefined> {
  if (process.platform !== "linux" || process.geteuid?.() !== 0) return undefined
  const candidate = await load() as Binding & {
    protectedBlobMoveAvailable?: () => boolean
    protectedBlobMoveInspect?: (root: string, component: string, expected: string, hash: string, moved: boolean) => Promise<string | null>
    protectedBlobMoveRead?: (root: string, component: string, expected: string, hash: string, bytes: number) => Promise<Uint8Array>
    protectedBlobMoveRename?: (root: string, component: string, expected: string, hash: string, identity: string, restore: boolean) => Promise<"accepted" | "refused" | "unknown">
    protectedBlobAvailable?: () => boolean
    protectedBlobIdentity?: (root: string, component: string) => Promise<string>
    protectedBlobPublish?: (root: string, component: string, identity: string, hash: string, data: Uint8Array) => Promise<"stored" | "existing" | "unknown">
    protectedBlobRead?: (root: string, component: string, identity: string, hash: string, bytes: number) => Promise<Uint8Array>
  }
  if (typeof candidate.protectedBlobAvailable !== "function" || !candidate.protectedBlobAvailable() ||
    typeof candidate.protectedBlobIdentity !== "function" || typeof candidate.protectedBlobPublish !== "function" ||
    typeof candidate.protectedBlobRead !== "function") return undefined
  const identity = candidate.protectedBlobIdentity
  const publish = candidate.protectedBlobPublish
  const read = candidate.protectedBlobRead
  return {
    identity: (input) => identity(root, input.worktreeComponent),
    publish: (input) => publish(root, input.worktreeComponent, input.expectedIdentity, input.hash, input.data),
    read: (input) => read(root, input.worktreeComponent, input.expectedIdentity, input.hash, input.bytes),
    ...(candidate.protectedBlobMoveAvailable?.() && candidate.protectedBlobMoveInspect && candidate.protectedBlobMoveRead && candidate.protectedBlobMoveRename ? {
      moveInspect: (input) => candidate.protectedBlobMoveInspect!(root, input.worktreeComponent, input.expectedIdentity, input.hash, input.moved),
      moveRead: (input) => candidate.protectedBlobMoveRead!(root, input.worktreeComponent, input.expectedIdentity, input.hash, input.bytes),
      moveRename: (input) => candidate.protectedBlobMoveRename!(root, input.worktreeComponent, input.expectedIdentity, input.hash, input.identity, input.restore),
    } : {}),
  }
}

type DisposeBatch = (items: readonly { path: string; identity: string }[]) => Promise<"accepted" | "refused" | "unknown">

/** The supported native operation pins the whole batch before disposing any item. */
export async function quarantineBatch(): Promise<DisposeBatch | undefined> {
  if (process.platform !== "win32") return undefined
  const binding = await load()
  if (!("quarantineDisposeBatchAvailable" in binding) || typeof binding.quarantineDisposeBatchAvailable !== "function" ||
      !binding.quarantineDisposeBatchAvailable() || !("quarantineDisposeBatch" in binding) ||
      typeof binding.quarantineDisposeBatch !== "function") return undefined
  const dispose = binding.quarantineDisposeBatch
  return async (items) => {
    const result: unknown = await dispose(items)
    return result === "accepted" || result === "refused" ? result : "unknown"
  }
}

async function open(): Promise<Binding> {
  const found = locate()
  const binding: Binding = await import("hugr-fabric").catch((cause: unknown) => {
    throw new Error(`hugr-fabric could not load its native addon ${found.addon}: ${String(cause)}`, { cause })
  })
  // The vendored Fabric binding must configure the selected pair. Never use an older binding or ambient
  // native environment lookup as a fallback (a process.env write under Bun does not reach native code).
  if (typeof binding.configure !== "function") throw new Error("hugr-fabric: the binding must support configure().")
  binding.configure(found)
  return binding
}

/**
 * Paths given to configure() take precedence over HUGR_FABRIC_ADDON and HUGR_FABRIC_SUPERVISOR (CI).
 * HUGR_OMNI_ADDON / HUGR_OMNI_SUPERVISOR remain host-only aliases to Fabric files, not to Omni binaries;
 * simultaneous namespaces used for lookup must agree in full. A complete given pair bypasses ambient paths.
 * An explicit single path requires its companion beside it (including standalone Fabric's hugr-fabric.node).
 * Otherwise look next to realpath(process.execPath) (the CLI), then in ../omni from there (the desktop's
 * CLI, run standalone from Resources/cli), then process.resourcesPath/omni (the desktop), then this
 * checkout's native/omni/target/{release,debug}. The Orchestra directory names intentionally stay put.
 * Every pair must be co-located: never borrow across candidates or load the former Omni binaries.
 */
export function locate(given: Paths = injected): Found {
  if (given.addon !== undefined && given.supervisor !== undefined)
    return requirePair({ addon: given.addon, supervisor: given.supervisor })
  const overrides = hostOverrides()
  const explicit = {
    addon: given.addon ?? overrides.addon,
    supervisor: given.supervisor ?? overrides.supervisor,
  }
  if (explicit.addon !== undefined)
    return requirePair({ addon: explicit.addon, supervisor: explicit.supervisor ?? sibling(explicit.addon, SUPERVISOR) })
  if (explicit.supervisor !== undefined) {
    requireFile("supervisor", explicit.supervisor)
    requireName("supervisor", explicit.supervisor, [SUPERVISOR])
    const supervisor = explicit.supervisor
    const candidates = EXPLICIT_ADDONS.map((name) => sibling(supervisor, name))
      .filter((file) => existsSync(file))
    if (candidates.length !== 1)
      throw new Error(`hugr-fabric: the configured supervisor ${explicit.supervisor} requires exactly one sibling addon; set HUGR_FABRIC_ADDON to select its companion.`)
    return requirePair({ addon: candidates[0]!, supervisor })
  }
  const resources = "resourcesPath" in process && typeof process.resourcesPath === "string" ? process.resourcesPath : ""
  const target = path.join(import.meta.dirname, "..", "..", "..", "native", "omni", "target")
  const binary = path.dirname(realpath(process.execPath))
  const locations = [
    { addon: path.join(binary, SHIPPED_ADDON), supervisor: path.join(binary, SUPERVISOR) },
    { addon: path.join(binary, "..", "omni", SHIPPED_ADDON), supervisor: path.join(binary, "..", "omni", SUPERVISOR) },
    ...(resources
      ? [{ addon: path.join(resources, "omni", SHIPPED_ADDON), supervisor: path.join(resources, "omni", SUPERVISOR) }]
      : []),
    ...["release", "debug"].map((profile) => ({
      addon: path.join(target, profile, BUILT_ADDON),
      supervisor: path.join(target, profile, SUPERVISOR),
    })),
  ]
  const pair = locations.find((entry) => existsSync(entry.addon) && existsSync(entry.supervisor))
  if (pair) return requirePair(pair)
  throw new Error(
    [
      `hugr-fabric is required (ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER) but its ${locations.some((entry) => existsSync(entry.addon)) ? "supervisor" : "addon"} was not found. Looked at:`,
      ...locations.map((entry) => `  ${entry.addon} + ${entry.supervisor}`),
      "Build it with `bun run omni:build`, or set HUGR_FABRIC_ADDON and HUGR_FABRIC_SUPERVISOR.",
    ].join("\n"),
  )
}

function hostOverrides(): Paths {
  const fabric = { addon: process.env.HUGR_FABRIC_ADDON, supervisor: process.env.HUGR_FABRIC_SUPERVISOR }
  const omni = { addon: process.env.HUGR_OMNI_ADDON, supervisor: process.env.HUGR_OMNI_SUPERVISOR }
  const current = fabric.addon !== undefined || fabric.supervisor !== undefined
  const former = omni.addon !== undefined || omni.supervisor !== undefined
  if (current && former && (fabric.addon === undefined || fabric.supervisor === undefined ||
      fabric.addon !== omni.addon || fabric.supervisor !== omni.supervisor))
    throw new Error("hugr-fabric: conflicting HUGR_FABRIC_* and HUGR_OMNI_* paths; set only HUGR_FABRIC_* or identical aliases.")
  return current ? fabric : omni
}

function requireFile(kind: string, file: string) {
  if (!existsSync(file)) throw new Error(`hugr-fabric: the configured ${kind} ${file} does not exist.`)
  if (!statSync(file).isFile()) throw new Error(`hugr-fabric: the configured ${kind} ${file} is not a file.`)
}

function requireName(kind: string, file: string, allowed: readonly string[]) {
  const name = (value: string) => process.platform === "win32" ? path.basename(value).toLowerCase() : path.basename(value)
  if (!allowed.includes(name(file)) || !allowed.includes(name(realpathSync(file))))
    throw new Error(`hugr-fabric: the configured ${kind} ${file} must be a Fabric file named ${allowed.join(" or ")}; legacy Omni files are not supported.`)
}

function requirePair(found: Found): Found {
  requireFile("addon", found.addon)
  requireFile("supervisor", found.supervisor)
  requireName("addon", found.addon, EXPLICIT_ADDONS)
  requireName("supervisor", found.supervisor, [SUPERVISOR])
  if (path.dirname(realpathSync(found.addon)) !== path.dirname(realpathSync(found.supervisor)))
    throw new Error(`hugr-fabric: the addon ${found.addon} and supervisor ${found.supervisor} must be in the same build directory.`)
  return found
}

function sibling(file: string, name: string) {
  return path.join(path.dirname(file), name)
}

function realpath(file: string) {
  if (!existsSync(file)) return file
  return realpathSync(file)
}

const counters = { spawns: 0, delegations: 0 }
export type Counter = keyof typeof counters

/**
 * Counts one spawn that omni ran, or one that was delegated to the legacy spawner (D-L1 positive control). `by` lets
 * a test take back what it counted itself, so its own counting never satisfies (or fails) a run's control.
 */
export function count(kind: Counter, by = 1) {
  counters[kind] += by
}

export function snapshot() {
  return { ...counters }
}

/**
 * The positive control for a test run (D-L1): a run with the flag on that made no omni spawn proved nothing about
 * omni, and a strict run must not have delegated. `expected` false (a focused run in which no test declared an omni
 * spawn, script/test-omni-control.ts) still fails a run that delegated without any omni spawn: it did spawn, just never
 * through omni. Undefined means the run passes.
 */
export function verdict(mode: "off" | "on" | "strict", counts: { spawns: number; delegations: number }, expected = true) {
  if (mode === "off") return
  if (counts.spawns === 0 && (expected || counts.delegations > 0))
    return `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=${mode === "on" ? "1" : mode}, but this run made no omni spawn${
      counts.delegations > 0 ? ` and delegated ${counts.delegations} spawn(s) to legacy` : ""
    }.`
  if (mode === "strict" && counts.delegations > 0)
    return `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=strict, but this run delegated ${counts.delegations} spawn(s) to legacy.`
}

/**
 * The environment of an omni child (D-L3), always used with inheritEnv:false: `base` (process.env unless given), then
 * `extra`, with undefined values dropped and HUGR_FABRIC_* and HUGR_OMNI_* removed from the final object. On Windows names are
 * case-insensitive: a later layer's `Path` replaces an earlier `PATH`, and only one key survives.
 */
export function childEnv(extra?: Record<string, string | undefined>, base: Record<string, string | undefined> = process.env) {
  const env: Record<string, string> = {}
  const names = new Map<string, string>()
  for (const layer of [base, extra ?? {}]) {
    for (const [key, value] of Object.entries(layer)) {
      const folded = process.platform === "win32" ? key.toUpperCase() : key
      const previous = names.get(folded)
      if (previous !== undefined) delete env[previous]
      names.delete(folded)
      if (value === undefined || /^HUGR_(?:FABRIC|OMNI)_/i.test(key)) continue
      names.set(folded, key)
      env[key] = value
    }
  }
  return env
}

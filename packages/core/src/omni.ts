export * as Omni from "./omni.ts"

// The only module in Orchestra that imports hugr-omni (D-L2), and only through a dynamic import(): nothing loads the
// native addon unless the omni flag is on and a caller asks for it. Every other module reaches omni through here.
// It must also load under Node with --experimental-strip-types (the desktop server and the node test runner), so it
// imports only node: builtins and types.

import { existsSync, realpathSync } from "node:fs"
import path from "node:path"

type Binding = typeof import("hugr-omni")
export type Child = import("hugr-omni").Child
export type Paths = { addon?: string; supervisor?: string }
export type Found = { addon: string; supervisor: string }
// WP-H adds configure() to the binding; until then it is feature-checked.
type Configurable = Binding & { configure?: (paths: Found) => void }

const SUPERVISOR = `hugr-omni-supervisor${process.platform === "win32" ? ".exe" : ""}`
// The shipped file name (D-L8) and the name Cargo gives the addon in a checkout.
const SHIPPED_ADDON = "hugr_omni.node"
const BUILT_ADDON =
  ({ darwin: "libhugr_omni_node.dylib", win32: "hugr_omni_node.dll" } as Record<string, string>)[process.platform] ??
  "libhugr_omni_node.so"

let injected: Paths = {}
let loading: Promise<Binding> | undefined

/** Hands the loader explicit addon and supervisor paths (D-L8). Must run before the first load(). */
export function configure(paths: Paths) {
  if (loading) throw new Error("Omni.configure() must run before the first Omni.load().")
  injected = { ...injected, ...paths }
}

/**
 * Loads hugr-omni once. Rejects, loudly and with every place it looked, when the addon or the supervisor is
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

/** Kernel-authenticated peer identity for a connected Linux Unix socket; missing capability fails closed. */
export async function socketPeerIdentityReader() {
  if (process.platform !== "linux") return undefined
  const binding = await load()
  if (!("socketPeerAvailable" in binding) || typeof binding.socketPeerAvailable !== "function" ||
    binding.socketPeerAvailable() !== true || !("socketPeerIdentity" in binding) || typeof binding.socketPeerIdentity !== "function") return undefined
  const read = binding.socketPeerIdentity
  return (fd: number) => {
    if (!Number.isSafeInteger(fd) || fd < 0) return undefined
    const identity: unknown = read(fd)
    if (typeof identity !== "string") return undefined
    const match = /^([1-9][0-9]{0,9}):([1-9][0-9]{0,19})$/.exec(identity)
    if (!match) return undefined
    return { pid: Number(match[1]), startTicks: match[2]! }
  }
}

export type Quarantine = {
  quarantineInspect: (path: string) => Promise<string | null>
  quarantineRename: (source: string, destination: string, identity: string) => Promise<string>
  quarantineRenameExclusive?: (source: string, destination: string, identity: string) => Promise<string | null>
  quarantineDispose?: (path: string, identity: string) => Promise<void>
}

/** Private hooks from the bundled Windows addon. A missing capability refuses the operation. */
export async function quarantine(): Promise<Quarantine | undefined> {
  if (process.platform !== "win32") return undefined
  const binding = await load()
  if ("quarantineInspect" in binding && typeof binding.quarantineInspect === "function" &&
    "quarantineRename" in binding && typeof binding.quarantineRename === "function") {
    const native = binding as Binding & Quarantine & {
      quarantineDisposeAvailable?: () => boolean
      quarantineRenameExclusiveAvailable?: () => boolean
    }
    return {
      quarantineInspect: native.quarantineInspect,
      quarantineRename: native.quarantineRename,
      ...(typeof native.quarantineDispose === "function" &&
        typeof native.quarantineDisposeAvailable === "function" && native.quarantineDisposeAvailable()
        ? { quarantineDispose: native.quarantineDispose } : {}),
      ...(typeof native.quarantineRenameExclusive === "function" &&
        typeof native.quarantineRenameExclusiveAvailable === "function" && native.quarantineRenameExclusiveAvailable()
        ? { quarantineRenameExclusive: native.quarantineRenameExclusive } : {}),
    }
  }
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

/** Copies a host-authorized Git store into a private scratch directory. The caller joins finished before cleanup. */
export async function reviewHistoryProjection(
  repository: string, destination: string, sha256: boolean, milliseconds: number, signal?: AbortSignal,
) {
  const binding = await load() as Binding & {
    reviewHistoryProject?: (repository: string, destination: string, sha256: boolean, milliseconds: number,
      signal: AbortSignal) => Promise<string | null | undefined>
  }
  if (typeof binding.reviewHistoryProject !== "function") throw new Error("History projection primitive unavailable")
  const controller = new AbortController()
  return {
    finished: binding.reviewHistoryProject(repository, destination, sha256, milliseconds,
      signal ? AbortSignal.any([signal, controller.signal]) : controller.signal),
    cancel: () => controller.abort(),
  }
}

async function open(): Promise<Binding> {
  const found = locate()
  const binding: Configurable = await import("hugr-omni").catch((cause: unknown) => {
    throw new Error(`hugr-omni could not load its native addon ${found.addon}: ${String(cause)}`, { cause })
  })
  if (typeof binding.configure === "function") {
    binding.configure(found)
    return binding
  }
  // Without configure() the native side finds the supervisor next to the addon, or through a real (process-start)
  // HUGR_OMNI_SUPERVISOR. A process.env write under Bun never reaches native code (H4), so nothing else works.
  const native = process.env.HUGR_OMNI_SUPERVISOR
  if (path.dirname(found.supervisor) === path.dirname(found.addon) || native === found.supervisor) return binding
  throw new Error(
    `hugr-omni: the supervisor ${found.supervisor} is not next to the addon ${found.addon}, and this hugr-omni has no configure().`,
  )
}

/**
 * Where the addon and the supervisor are, in this order: the paths given to configure(), then HUGR_OMNI_ADDON and
 * HUGR_OMNI_SUPERVISOR (CI). An explicit addon requires its sibling supervisor unless explicitly overridden; it
 * never borrows a supervisor from another candidate. Otherwise look next to realpath(process.execPath) (the
 * CLI), then in ../omni from there (the desktop's CLI, run standalone from Resources/cli), then
 * process.resourcesPath/omni (the desktop), then this checkout's native/omni/target/{release,debug}.
 * A non-explicit location counts only when it holds both files, so a release addon never pairs a debug supervisor.
 */
export function locate(given: Paths = injected): Found {
  const explicit = {
    addon: given.addon ?? process.env.HUGR_OMNI_ADDON,
    supervisor: given.supervisor ?? process.env.HUGR_OMNI_SUPERVISOR,
  }
  if (explicit.addon !== undefined) {
    const found = { addon: explicit.addon, supervisor: explicit.supervisor ?? sibling(explicit.addon, SUPERVISOR) }
    const missing = Object.entries(found).filter(([, file]) => !existsSync(file))
    if (missing.length > 0)
      throw new Error(
        `hugr-omni: the configured ${missing.map(([kind, file]) => `${kind} ${file} does not exist`).join("; ")}.`,
      )
    return found
  }
  if (explicit.supervisor !== undefined && !existsSync(explicit.supervisor))
    throw new Error(`hugr-omni: the configured supervisor ${explicit.supervisor} does not exist.`)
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
  const pair = locations.find(
    (entry) => existsSync(entry.addon) && (explicit.supervisor !== undefined || existsSync(entry.supervisor)),
  )
  const addon = pair?.addon
  const supervisor = explicit.supervisor ?? pair?.supervisor
  if (addon && supervisor) return { addon, supervisor }
  throw new Error(
    [
      `hugr-omni is required (ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER) but its ${locations.some((entry) => existsSync(entry.addon)) ? "supervisor" : "addon"} was not found. Looked at:`,
      ...locations.map((entry) => `  ${entry.addon} + ${entry.supervisor}`),
      "Build it with `bun run omni:build`, or set HUGR_OMNI_ADDON and HUGR_OMNI_SUPERVISOR.",
    ].join("\n"),
  )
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
 * `extra`, with undefined values dropped and HUGR_OMNI_* removed from the final object. On Windows names are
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
      if (value === undefined || key.toUpperCase().startsWith("HUGR_OMNI_")) continue
      names.set(folded, key)
      env[key] = value
    }
  }
  return env
}

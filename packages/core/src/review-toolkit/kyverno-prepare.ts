export * as ReviewKyvernoPrepare from "./kyverno-prepare"

import path from "node:path"
import { constants, type Stats } from "node:fs"
import { lstat, mkdtemp, open, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import { BackendToolkit } from "../backend-toolkit"
import kyverno from "../backend-toolkit/packs/kyverno"
import type { AppProcess } from "../process"
import { ResearchProcess } from "../research-toolkit/process"
import { ReviewLocalTools } from "./local-tools"

export type Identity = {
  readonly id: "kyverno"
  readonly version: "1.20.0"
  readonly target: "linux-x64"
  readonly executable: string
  readonly integrity: string
  readonly proof: "version-probe"
}
type Refused = { readonly ok: false; readonly reason: string }
export type Readiness = { readonly ok: true; readonly identity: Identity } | Refused
type Host = { readonly target: "linux-x64"; readonly root: string }
const prepared = new Map<string, string>()
const BYTES = 256 * 1024 * 1024

/** Explicit host preparation only; every call checks the payload and runs a new version probe. */
export function prepare(): Effect.Effect<Readiness, never, AppProcess.Service> {
  return Effect.gen(function* () {
    const context = yield* host()
    if (!context.ok) return context
    prepared.delete(context.host.root)
    const acquired = yield* configured(context.host, BackendToolkit.ensure<string>(kyverno.id)).pipe(
      Effect.catchTag("BackendToolkit.NotReady", (error) => Effect.succeed(error)),
    )
    if (acquired instanceof BackendToolkit.NotReady) return unavailable(acquired.reason)
    const before = yield* installed(context.host)
    if (!before.ok) return before
    const outcome = yield* probe(before.identity.executable)
    if (!outcome || outcome.exitCode !== 0 || outcome.failure !== undefined || outcome.timedOut || outcome.overflow ||
      outcome.memoryExceeded || outcome.stdout.truncated || outcome.stderr.truncated) return unavailable("host-runtime-unavailable")
    if (!new RegExp(`^Version: v?${kyverno.version.replaceAll(".", "\\.")}$`).test(outcome.stdout.data.toString("utf8").split(/\r?\n/, 1)[0]) ||
      outcome.stderr.bytes !== 0 || outcome.stderr.data.byteLength !== 0) return unavailable("host-version-mismatch")
    const after = yield* installed(context.host)
    if (!after.ok) return after
    if (after.stamp !== before.stamp) return unavailable("host-binary-changed")
    prepared.set(context.host.root, after.stamp)
    return { ok: true, identity: { ...after.identity, proof: "version-probe" } } as const
  })
}

const host = Effect.fn("ReviewKyvernoPrepare.host")(function* () {
  const target = yield* BackendToolkit.Target
  if (process.platform !== "linux" || process.arch !== "x64" || !("target" in target) || target.target !== "linux-x64")
    return unavailable("host-runtime-unqualified")
  const root = yield* ReviewLocalTools.Root
  // A changed declaration gets a fresh private cache; completed global installs are never repaired here.
  const namespace = createHash("sha256").update(JSON.stringify({ id: kyverno.id, version: kyverno.version,
    target: target.target, artifact: kyverno.targets[target.target], binary: kyverno.binaryIntegrity[target.target],
    notices: kyverno.notices })).digest("hex")
  return { ok: true, host: { target: target.target, root: path.join(root, namespace) } } as const
})

const installed = Effect.fn("ReviewKyvernoPrepare.installed")(function* (context: Host) {
  // Status rechecks required notices both before and after the executable invocation.
  const states = yield* configured(context, BackendToolkit.status<string>(kyverno.id))
  const state = states[0]
  if (state?.status !== "ready") return unavailable(state?.status === "unsupported" ? state.reason : "host-tool-unavailable")
  // Descriptor/name checks detect observed replacement, without claiming isolation from a hostile same-uid writer.
  const descriptor = yield* Effect.acquireRelease(
    Effect.promise(() => open(state.executable, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => undefined)),
    (file) => file ? Effect.promise(() => file.close()) : Effect.void,
  )
  if (!descriptor) return unavailable("host-binary-unavailable")
  const info = yield* Effect.promise(() => descriptor.stat().catch(() => undefined))
  if (!info?.isFile() || info.nlink !== 1 || info.size > BYTES) return unavailable("host-binary-unavailable")
  const bytes = Buffer.alloc(info.size + 1)
  const read = yield* Effect.promise(() => descriptor.read(bytes, 0, bytes.length, 0).catch(() => undefined))
  const after = yield* Effect.promise(() => descriptor.stat().catch(() => undefined))
  const named = yield* Effect.promise(() => lstat(state.executable).catch(() => undefined))
  if (!read || read.bytesRead !== info.size || !after || !named?.isFile() || named.isSymbolicLink() || named.nlink !== 1 ||
    stamp(info) !== stamp(after) || stamp(info) !== stamp(named)) return unavailable("host-binary-unavailable")
  const integrity = `sha256-${createHash("sha256").update(bytes.subarray(0, read.bytesRead)).digest("base64")}`
  if (integrity !== kyverno.binaryIntegrity[context.target]) return unavailable("host-binary-mismatch")
  return { ok: true, stamp: stamp(info), identity: { id: kyverno.id, version: kyverno.version, target: context.target,
    executable: state.executable, integrity } } as const
}, Effect.scoped)

function stamp(info: Stats) {
  return `${info.dev}:${info.ino}:${info.size}:${info.ctimeMs}:${info.mtimeMs}`
}

const probe = Effect.fn("ReviewKyvernoPrepare.probe")(function* (executable: string) {
  const home = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(path.join(tmpdir(), "orchestra-kyverno-probe-")).then((made) => realpath(made)).catch(() => undefined)),
    (directory) => directory ? Effect.promise(() => rm(directory, { recursive: true, force: true })) : Effect.void,
  )
  if (!home) return undefined
  return yield* ResearchProcess.run({ command: executable, args: ["version"], cwd: home, env: ReviewLocalTools.environment(home),
    timeoutMs: 5_000, maxBytes: 4096, maxRssBytes: 128 * 1024 * 1024 })
}, Effect.scoped)

function configured<A, E, R>(context: Host, work: Effect.Effect<A, E, R>) {
  return work.pipe(Effect.provideService(BackendToolkit.Root, context.root),
    Effect.provideService(BackendToolkit.Manifest, { [kyverno.id]: kyverno }),
    Effect.provideService(BackendToolkit.Target, { target: context.target }))
}

function unavailable(reason: string): Refused {
  return { ok: false, reason }
}

/** Lookup checks installed bytes and notices only, with no acquisition or probe. */
export function locate() {
  return Effect.gen(function* () {
    const context = yield* host()
    if (!context.ok) return context
    const result = yield* installed(context.host)
    if (!result.ok) { prepared.delete(context.host.root); return result }
    if (prepared.get(context.host.root) !== result.stamp) return unavailable("host-runtime-unprepared")
    return { ok: true, identity: { ...result.identity, proof: "version-probe" } } as const
  })
}

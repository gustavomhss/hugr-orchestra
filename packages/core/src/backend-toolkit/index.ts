export * as BackendToolkit from "./index"

import path from "path"
import { readFile } from "fs/promises"
import { Context, Effect } from "effect"
import { Global } from "../global"
import { PinnedArtifact } from "../pinned-artifact"
import { attempts, INSTALL_MS, NotReady } from "./attempts"
import { hosted } from "./hosted"
import { executable, fileReady, launchText, shim } from "./launcher"
import { noticeArtifacts, noticeReadiness, type NoticeLayout } from "./native-notices"
import { ENGINES, RUNTIMES, type Engine, type EngineId, type NativeEngine, type Runtime, type RuntimeId } from "./manifest"
import { below, current, detect, type Host, type TargetId } from "./target"

export { NotReady } from "./attempts"
export { hosted } from "./hosted"

// The backend specialist's engines are fetched by the host on first use (the backend seat's shell has no network),
// verified against the pinned manifest and cached per user (ruling M3-4: an evicted engine is fetched again). Each
// engine installs into `<root>/engines/<id>/<version>-<target>/` and, once ready, gets a shim at `<root>/bin/<id>`
// (`<id>.cmd` on Windows) that carries the engine's environment; the shell exposes `<root>/bin` as BACKEND_TOOLKIT_BIN.
// A hosted engine (ruling M4-1) first needs its private runtime, installed once per user into
// `<root>/runtimes/<id>/<version>-<target>/` and shared by every engine on it. Its own install then carries a launcher
// `<id>` (`<id>.cmd` for Windows) that runs the runtime with the engine's arguments; that launcher is its executable.
// A source engine (ruling M5-1) is instead built once from its pinned source by the runtime toolchain; the built binary
// is its executable and the shim execs it.

export type EngineState =
  | { readonly status: "absent" }
  | { readonly status: "fetching"; readonly at: number; readonly budgetMs: number }
  | { readonly status: "ready"; readonly directory: string; readonly executable: string }
  | { readonly status: "failed"; readonly cause: string; readonly at: number }
  | { readonly status: "unsupported"; readonly reason: string }

/**
 * One engine's state on one target; `target` is absent only when the host has no supported target. Generic over the
 * engine id so another toolkit (the discovery seat's research toolkit, J6.1) runs this lifecycle over its own manifest.
 */
export type State<Id extends string = EngineId> = { readonly engine: Id; readonly version: string; readonly target?: TargetId } & EngineState

/** Cache root holding one install directory per engine version and target. */
export const Root = Context.Reference<string>("@orchestra/BackendToolkit/Root", {
  defaultValue: () => process.env.BACKEND_TOOLKIT_ROOT ?? path.join(Global.Path.cache, "backend-toolkit"),
})

/** The engines this lifecycle serves; a toolkit over other ids provides its own manifest together with its own Root. */
export const Manifest = Context.Reference<Readonly<Record<string, Engine>>>("@orchestra/BackendToolkit/Manifest", {
  defaultValue: () => ENGINES,
})

export const Runtimes = Context.Reference<Readonly<Record<RuntimeId, Runtime>>>("@orchestra/BackendToolkit/Runtimes", {
  defaultValue: () => RUNTIMES,
})

/** The host's toolkit target, or why it has none. */
export const Target = Context.Reference<ReturnType<typeof detect>>("@orchestra/BackendToolkit/Target", {
  defaultValue: () => detect(),
})

/** The host the measured floors of F5.4 are checked against; tests inject descriptions instead of probing. */
export const Machine = Context.Reference<Host>("@orchestra/BackendToolkit/Machine", {
  defaultValue: () => current(),
})

// Acquisition outlives a shell call. A cold source build must not consume an entire model scenario in silence.
const PREPARE_MS = 60_000

export const status = Effect.fn("BackendToolkit.status")(function* <Id extends string = EngineId>(engine?: Id) {
  const manifest = yield* Manifest
  const host = yield* Target
  // The caller names the id type of the manifest it provides.
  const ids = engine ? [engine] : Object.values(manifest).map((item) => item.id as Id)
  if ("unsupported" in host)
    return ids.map(
      (id): State<Id> => ({ engine: id, version: manifest[id].version, status: "unsupported", reason: host.unsupported }),
    )
  return yield* states(ids, host.target)
})

/** The host-target executable of a ready engine, fetching it first when absent. */
export const ensure = Effect.fn("BackendToolkit.ensure")(function* <Id extends string = EngineId>(engine: Id) {
  const host = yield* Target
  if ("unsupported" in host) return yield* new NotReady({ reason: `unsupported-target:${host.unsupported}` })
  return yield* request(engine, host.target, true)
})

/** Fetch engines (all by default) for a target (the host's by default); shims are written only for the host target. */
export const prefetch = Effect.fn("BackendToolkit.prefetch")(function* <Id extends string = EngineId>(
  engines?: ReadonlyArray<Id>,
  target?: TargetId,
): Effect.fn.Return<ReadonlyArray<State<Id>>> {
  const manifest = yield* Manifest
  const host = yield* Target
  const ids = engines ?? Object.values(manifest).map((item) => item.id as Id)
  const chosen = target ?? ("target" in host ? host.target : undefined)
  if (!chosen) return yield* status<Id>().pipe(Effect.map((all) => all.filter((state) => ids.includes(state.engine))))
  yield* Effect.forEach(ids, (id) => request(id, chosen, "target" in host && host.target === chosen).pipe(Effect.ignore), {
    concurrency: "unbounded",
    discard: true,
  })
  return yield* states(ids, chosen)
})

/**
 * The toolkit environment for one shell command. Engines named through BACKEND_TOOLKIT_BIN and their owned dependencies
 * acquire on demand. A command naming none never fetches. A cold acquisition exceeding the shell wait returns a named
 * fetching blocker while acquisition continues; `ensure`/`prefetch` await the install budget.
 */
export const prepare = Effect.fn("BackendToolkit.prepare")(function* (command: string, callerEnv: NodeJS.ProcessEnv = process.env) {
  const root = yield* Root
  const manifest = yield* Manifest
  // `$BACKEND_TOOLKIT_BIN/<id>`, `${BACKEND_TOOLKIT_BIN}/<id>`, `"$BACKEND_TOOLKIT_BIN"/<id>` and PowerShell's
  // `$env:BACKEND_TOOLKIT_BIN\<id>.cmd`, with either separator.
  const named = Object.values(manifest)
    .map((engine) => engine.id)
    .filter((id) =>
      new RegExp(String.raw`\$(?:env:)?(?:BACKEND_TOOLKIT_BIN|\{BACKEND_TOOLKIT_BIN\})"?[\\/]${id}(?![\w-])`).test(
        command,
      ),
    )
  const env = {
    BACKEND_TOOLKIT_BIN: path.join(root, "bin"),
    // Naming an engine puts its bin on PATH so the sandbox can read its install prefix and private runtime.
    // Commands that name no engine add no PATH entry; existing deny roots still apply.
    ...(named.length > 0
      ? { PATH: [path.join(root, "bin"), callerEnv.PATH ?? callerEnv.Path ?? ""].join(path.delimiter) }
      : {}),
  }
  const blocked = yield* Effect.forEach(named, (id) => ensure(id).pipe(Effect.timeoutOrElse({
    duration: PREPARE_MS,
    orElse: () => Effect.fail(new NotReady({ reason: `toolkit-not-ready:fetching:${id}` })),
  })), { concurrency: "unbounded", discard: true }).pipe(
    Effect.match({ onSuccess: () => undefined, onFailure: (error) => error.reason }),
  )
  if (blocked) return { env, blocked }
  return { env }
})

/** Validate the reachable graph before fetching any bytes; postorder puts each owned dependency before its caller. */
export function dependencyOrder(manifest: Readonly<Record<string, Engine>>, id: string): string[] | string {
  const active = new Set<string>()
  const done = new Set<string>()
  const ordered: string[] = []
  const visit = (current: string): string | undefined => {
    const engine = Object.entries(manifest).find(([key]) => key === current)?.[1]
    if (!engine) return `toolkit-dependency-missing:${current}`
    if (active.has(current)) return `toolkit-dependency-cycle:${[...active, current].join("->")}`
    if (done.has(current)) return
    active.add(current)
    for (const dependency of engine.dependencies ?? []) {
      const failure = visit(dependency)
      if (failure) return failure
    }
    active.delete(current)
    done.add(current)
    if (current !== id) ordered.push(engine.id)
  }
  return visit(id) ?? ordered
}

/**
 * Why the host is below the measured floor of an engine, its owned dependencies or the runtimes they run on (F5.4),
 * e.g. `glibc-below-2.34`. Each pack records only what its own binaries need, so the engine's floor is the maximum.
 */
function belowFloor(
  manifest: Readonly<Record<string, Engine>>,
  runtimes: Readonly<Record<RuntimeId, Runtime>>,
  id: string,
  target: TargetId,
  machine: Host,
) {
  const order = dependencyOrder(manifest, id)
  if (typeof order === "string") return
  return [id, ...order]
    .flatMap((engine) => {
      const item = manifest[engine]
      return [item.floor?.[target], "runtime" in item ? runtimes[item.runtime].floor?.[target] : undefined]
    })
    .map((floor) => below(machine, target, floor))
    .find((reason) => reason !== undefined)
}

const request = Effect.fnUntraced(function* (id: string, target: TargetId, host: boolean) {
  const root = yield* Root
  const manifest = yield* Manifest
  const runtimes = yield* Runtimes
  const machine = yield* Machine
  const dependencies = dependencyOrder(manifest, id)
  if (typeof dependencies === "string") return yield* new NotReady({ reason: dependencies })
  const engine = manifest[id]
  const unsupported = "runtime" in engine ? engine.unsupported?.[target] : undefined
  if (unsupported) return yield* new NotReady({ reason: `unsupported-target:${unsupported}` })
  // Before any fetch. A cross-target prefetch (`host` false) is never executed here, so it has no floor to meet.
  const floor = host ? belowFloor(manifest, runtimes, id, target, machine) : undefined
  if (floor) return yield* new NotReady({ reason: `unsupported-target:${id}:${floor}` })
  const refused = refusedNotices(manifest, [id, ...dependencies], target)
  if (refused) return yield* new NotReady({ reason: refused })
  const directory = path.join(root, "engines", id, `${engine.version}-${target}`)
  const cause = yield* attempts.once(requestKey(directory, host), Effect.gen(function* () {
    yield* Effect.forEach([...dependencies, id], (dependency) => acquire(root, manifest[dependency], runtimes, target, host), { discard: true })
  }))
  if (cause !== undefined) return yield* new NotReady({ reason: cause.startsWith("toolkit-not-ready:") || cause.startsWith("unsupported-target:") ? cause : `toolkit-not-ready:failed:${id}:${cause}` })
  return { executable: executable(engine, directory, target) }
})

const requestKey = (directory: string, host: boolean) => `${directory}:request:${host ? "host" : "cross"}`

function refusedNotices(manifest: Readonly<Record<string, Engine>>, ids: readonly string[], target: TargetId) {
  for (const current of ids) {
    const item = manifest[current]
    if (!item || "runtime" in item) continue
    const checked = noticeArtifacts(item.notices, noticeLayout(item, target))
    if (typeof checked === "string") return `toolkit-not-ready:failed:${current}:${checked}`
  }
}

function noticeLayout(engine: NativeEngine, target: TargetId): NoticeLayout {
  const pin = engine.targets[target]
  return {
    executable: pin?.executable ?? "",
    entries: pin?.artifact.entries.map((entry) => entry.to) ?? [],
    caseFold: target === "win32-x64" || target.startsWith("darwin-"),
  }
}

const acquire = Effect.fnUntraced(function* (root: string, engine: Engine, runtimes: Readonly<Record<RuntimeId, Runtime>>, target: TargetId, host: boolean) {
  const id = engine.id
  const directory = path.join(root, "engines", id, `${engine.version}-${target}`)
  const unsupported = "runtime" in engine ? engine.unsupported?.[target] : undefined
  if (unsupported) return yield* new NotReady({ reason: `unsupported-target:${unsupported}` })
  const notices = "runtime" in engine ? [] : noticeArtifacts(engine.notices, noticeLayout(engine, target))
  if (typeof notices === "string") return yield* new NotReady({ reason: `toolkit-not-ready:failed:${id}:${notices}` })
  const work =
    "runtime" in engine
      ? hosted(root, engine, runtimes, directory, target, host)
      : PinnedArtifact.install(
          directory,
          [engine.targets[target].artifact],
          (stage) => noticeReadiness(stage, engine.notices, noticeLayout(engine, target)).pipe(
            Effect.flatMap((reason) =>
              reason === undefined ? Effect.void : Effect.fail(new PinnedArtifact.Failed({ cause: reason })),
            ),
          ),
          notices,
        ).pipe(
          Effect.andThen(
            host
              ? shim(root, engine.id, launchText(root, engine, runtimes, directory, target))
              : Effect.void,
          ),
        )
  const cause = yield* attempts.once(directory, work.pipe(Effect.andThen(Effect.gen(function* () {
    const missing = yield* readiness(root, engine, runtimes, directory, target, host)
    if (missing) return yield* new PinnedArtifact.Failed({ cause: missing })
  }))))
  if (cause !== undefined) return yield* new NotReady({ reason: `toolkit-not-ready:failed:${id}:${cause}` })
  return { executable: executable(engine, directory, target) }
})

const states = Effect.fnUntraced(function* <Id extends string>(ids: ReadonlyArray<Id>, target: TargetId) {
  const root = yield* Root
  const manifest = yield* Manifest
  const runtimes = yield* Runtimes
  const host = yield* Target
  const machine = yield* Machine
  const local = "target" in host && host.target === target
  return yield* Effect.forEach(ids, (id) =>
    Effect.gen(function* () {
      const engine = manifest[id]
      const directory = path.join(root, "engines", id, `${engine.version}-${target}`)
      const base = { engine: id, version: engine.version, target }
      const dependencies = dependencyOrder(manifest, id)
      if (typeof dependencies === "string") return { ...base, status: "failed", cause: dependencies, at: 0 } satisfies State<Id>
      const unsupported = "runtime" in engine ? engine.unsupported?.[target] : undefined
      if (unsupported) return { ...base, status: "unsupported", reason: unsupported } satisfies State<Id>
      const floor = local ? belowFloor(manifest, runtimes, id, target, machine) : undefined
      if (floor) return { ...base, status: "unsupported", reason: floor } satisfies State<Id>
      // A complete parent artifact cannot hide a failed request, missing dependency, launcher or host shim.
      for (const dependency of [id, ...dependencies]) {
        const item = manifest[dependency]
        const install = path.join(root, "engines", dependency, `${item.version}-${target}`)
        const excluded = "runtime" in item ? item.unsupported?.[target] : undefined
        if (excluded) return { ...base, status: "unsupported", reason: excluded } satisfies State<Id>
        for (const key of [requestKey(install, local), install]) {
          const attempt = attempts.get(key)
          if (attempt && "running" in attempt) return { ...base, status: "fetching", at: attempt.at, budgetMs: INSTALL_MS } satisfies State<Id>
          if (attempt && "failed" in attempt) {
            const prefix = `toolkit-not-ready:failed:${id}:`
            return { ...base, status: "failed", cause: dependency !== id ? `dependency:${dependency}:${attempt.failed}`
              : attempt.failed.startsWith(prefix) ? attempt.failed.slice(prefix.length) : attempt.failed, at: attempt.at } satisfies State<Id>
          }
        }
        if (yield* readiness(root, item, runtimes, install, target, local)) return { ...base, status: "absent" } satisfies State<Id>
      }
      return { ...base, status: "ready", directory, executable: executable(engine, directory, target) } satisfies State<Id>
    }),
  )
})

/** Cache markers alone are not executable readiness. Status observes; acquisition repairs launchers before success. */
const readiness = Effect.fnUntraced(function* (root: string, engine: Engine, runtimes: Readonly<Record<RuntimeId, Runtime>>, directory: string, target: TargetId, host: boolean) {
  if (!(yield* PinnedArtifact.installed(directory))) return "install-incomplete"
  if (!(yield* fileReady(executable(engine, directory, target), target))) return "executable-missing"
  if ("runtime" in engine) {
    const runtime = runtimes[engine.runtime]
    const home = path.join(root, "runtimes", runtime.id, `${runtime.version}-${target}`)
    if (!(yield* PinnedArtifact.installed(home)) || !(yield* fileReady(path.join(home, runtime.targets[target].executable), target))) return "runtime-executable-missing"
  }
  if (!("runtime" in engine)) {
    const notice = yield* noticeReadiness(directory, engine.notices, noticeLayout(engine, target))
    if (notice) return notice
  }
  if (!host) return
  const file = path.join(root, "bin", target === "win32-x64" ? `${engine.id}.cmd` : engine.id)
  if (!(yield* fileReady(file, target))) return "host-shim-missing"
  if ((yield* Effect.promise(() => readFile(file, "utf8").catch(() => undefined))) !== launchText(root, engine, runtimes, directory, target)) return "host-shim-stale"
})

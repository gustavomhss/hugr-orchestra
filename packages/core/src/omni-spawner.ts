export * as OmniSpawner from "./omni-spawner"

// The Effect ChildProcessSpawner over hugr-fabric (integration plan WP1: D-L1, D-L3..D-L6, D-L12, R2-1..R2-4, R2-17).
// cross-spawn-spawner.ts builds it when ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER is 1 or strict and hands it the legacy
// spawn function for what omni does not support: `1` delegates, `strict` refuses. A cmd.exe
// shell runs through omni too, with Node's verbatim command line (WP8b).
//
// Output (D-L5, R2-1). Each managed binary pipe child preclaims its single Fabric consumer before native readers
// start, with backpressure while attached and live. One pump moves items into two host queues (stdout, stderr) and stops
// pulling while a queue holds HIGH_WATER bytes nobody took: the omni queue fills, then the child blocks on its writes,
// as with a legacy pipe nobody reads. A stream subscribed late replays from those queues; `all` merges both in the
// pump's order. A gap (`lostBefore`) fails the stream with a PlatformError, or, under GapPolicy "marker", becomes a
// visible marker line. Effect callers never get gapped bytes.
//
// Completion (D-L6). `exitCode` resolves when the root exited and the output ended, or DRAIN_GRACE after the root
// exited; then the host streams end (a stream whose data was still unread in omni fails instead of ending short). The
// pump then keeps draining, so a descendant that holds the pipe never blocks: into the background registry's ring
// when the tree may still be adopted (OmniAdoption with policy "tool", R2-4), otherwise it discards. Kill and the scope
// release stop the tree with `forceKillAfter ?? 2000` (bounded); the release adopts through OmniAdoption.release.

import { Context, Deferred, Duration, Effect, Exit, Scope, Sink, Stream } from "effect"
import * as PlatformError from "effect/PlatformError"
import type * as ChildProcess from "effect/unstable/process/ChildProcess"
import { ExitCode, makeHandle, ProcessId, type ChildProcessHandle } from "effect/unstable/process/ChildProcessSpawner"
import path from "node:path"
import { describe, kind, millis, signalExitCode, stdinConfig, summarize, toError, toPlatformError, transduce } from "./child-process-common"
import { Omni } from "./omni"
import { OmniAdoption } from "./omni-adoption"
import { OmniBackground } from "./omni-background"
import { drain, observeOutput } from "./omni-output"
import { Shell } from "./shell"
import { ActivityMonitor } from "./activity-monitor"
import { ActivityIsolationPolicy } from "./activity-isolation-policy"
import { ProcessProvenance } from "./process-provenance"
import type { ActivityStopOwnedCohort } from "./activity-stop-owned-cohort"

// The output pump and the drain grace live in omni-output.ts.
export { DRAIN_GRACE_MS, outputCompletion } from "./omni-output"
/** How long a stopped tree gets to wind down when `forceKillAfter` is not set (D-L6). */
export const STOP_GRACE_MS = 2_000

/**
 * What a reader gets at a gap in a pipe stream. `fail` (default): the stream fails with a PlatformError. `marker`: a
 * visible line saying how many bytes were lost, then the stream goes on (the shell tool, R2-2). Native backpressure
 * is released on tree end, stop or detach; keep this second line of defence. Read at spawn.
 */
export const GapPolicy = Context.Reference<"fail" | "marker">("@orchestra/OmniSpawner/GapPolicy", {
  defaultValue: () => "fail",
})

/**
 * The memory cap of the next omni spawn, in bytes of resident memory summed over the whole process tree (omni samples it
 * every 250 ms and kills the tree above it). Read at spawn, like GapPolicy. Not enforced by the legacy spawner.
 */
export const MemoryCap = Context.Reference<number | undefined>("@orchestra/OmniSpawner/MemoryCap", {
  defaultValue: () => undefined,
})

let stopCohort: ActivityStopOwnedCohort.Service | undefined
let closingStopCohort: Promise<void> | undefined

/** Bind only for an authenticated private sidecar's serving lifetime; there is no default cohort. */
export function bindStopCohort(cohort: ActivityStopOwnedCohort.Service) {
  if (stopCohort || closingStopCohort) throw new Error("An Activity Monitor stop cohort is already bound")
  stopCohort = cohort
  let bound = true
  return async () => {
    if (!bound) return
    bound = false
    if (stopCohort !== cohort) return
    stopCohort = undefined
    closingStopCohort = cohort.close()
    await closingStopCohort
    closingStopCohort = undefined
  }
}

/** What a tree that went over its MemoryCap fails with: distinct from a timeout and from an exit code. */
export class MemoryExceeded extends Error {
  override readonly name = "MemoryExceeded"
  constructor(readonly maxRssBytes: number | undefined) {
    super(`Memory exceeded: the process tree went over ${maxRssBytes} bytes of resident memory and was killed`)
  }
}

export type Binding = Awaited<ReturnType<typeof Omni.load>>
type Spawn = (
  command: ChildProcess.Command,
) => Effect.Effect<ChildProcessHandle, PlatformError.PlatformError, Scope.Scope>

/**
 * Builds the omni spawn function. Loads hugr-fabric now and fails loudly (a defect) when the addon or the supervisor is
 * missing: a caller that asked for omni never falls back silently (D-L2).
 */
export const make = Effect.fnUntraced(function* (input: {
  mode: "on" | "strict"
  legacy: Spawn
  cwd: (opts: ChildProcess.CommandOptions) => Effect.Effect<string | undefined, PlatformError.PlatformError>
}) {
  const omni = yield* Effect.promise(() => Omni.load())
  const spawn: Spawn = Effect.fnUntraced(function* (command) {
    const isolate = ActivityIsolationPolicy.activityIsolationRequested(command)
    const reason = unsupported(command)
    if (reason === undefined && command._tag === "StandardCommand") {
      const cwd = yield* input.cwd(command.options)
      const currentIsolate = ActivityIsolationPolicy.activityIsolationRequested(command)
      if (isolate && !currentIsolate) return yield* PlatformError.badArgument({
        module: "ChildProcess",
        method: "spawn",
        description: "Activity isolation changed during spawn admission",
      })
      const cohort = currentIsolate ? stopCohort : undefined
      const enrollment = cohort?.beginSpawn()
      return yield* start(omni, command, cwd, currentIsolate, enrollment, cohort).pipe(
        Effect.ensuring(Effect.sync(() => enrollment?.abort())),
      )
    }
    if (isolate) return yield* PlatformError.badArgument({
      module: "ChildProcess",
      method: "spawn",
      description: `Isolated Activity Monitor commands require an Omni pipe command (${reason})`,
    })
    if (input.mode === "strict")
      return yield* PlatformError.badArgument({
        module: "ChildProcess",
        method: "spawn",
        description: `ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=strict runs ${reason} nowhere: omni does not support it and strict never delegates to legacy (${describe(command)})`,
      })
    Omni.count("delegations")
    yield* Effect.logDebug("omni delegation", { event: "omni.delegation", reason, command: summarize(command) })
    return yield* input.legacy(command)
  })
  return spawn
})

/** Why omni cannot run this command as asked, or undefined when it can. */
export function unsupported(command: ChildProcess.Command) {
  if (command._tag === "PipedCommand") return "a piped command (pipeTo)"
  const opts = command.options
  const inherited = (["stdin", "stdout", "stderr"] as const).find((key) => kind(opts[key]) === "inherit")
  if (inherited) return `${inherited}: "inherit"`
  if (opts.additionalFds && Object.keys(opts.additionalFds).length > 0) return "additionalFds"
  // SIGKILL means "no grace" and omni's stop with graceMs 0 gives exactly that; any other signal has no equivalent.
  if (opts.killSignal !== undefined && opts.killSignal !== "SIGTERM" && opts.killSignal !== "SIGKILL")
    return `killSignal ${opts.killSignal}`
  return undefined
}

/**
 * The program omni runs: the command itself, or `shell: true | string` made explicit by Shell.invocation (D-L4).
 * cmd.exe (where Shell.invocation gives undefined) parses its own command line, so it gets ComSpec with no arguments
 * and the tail Node builds, `/d /s /c "<joined>"`, verbatim (WP8b).
 */
export function program(command: ChildProcess.StandardCommand): { file: string; args: string[]; verbatim?: string } {
  const shell = command.options.shell
  if (!shell) return { file: command.command, args: [...command.args] }
  const explicit = Shell.invocation(shell, command.command, command.args)
  if (explicit) return explicit
  const file = shell === true ? (process.env.ComSpec ?? "cmd.exe") : shell
  return { file, args: [], verbatim: `/d /s /c "${[command.command, ...command.args].join(" ")}"` }
}

/**
 * The child's environment, always passed with inheritEnv:false (D-L3): process.env under `env` when the command
 * inherits (extendEnv, or no env at all, as Node does), otherwise `env` alone. Neither native override prefix
 * (HUGR_FABRIC_* or HUGR_OMNI_*) reaches a child.
 */
export function environment(opts: ChildProcess.CommandOptions) {
  if (opts.extendEnv || opts.env === undefined) return Omni.childEnv(opts.env)
  return Omni.childEnv(opts.env, {})
}

const start = Effect.fnUntraced(function* (
  omni: Binding,
  command: ChildProcess.StandardCommand,
  cwd: string | undefined,
  isolate: boolean,
  enrollment?: ActivityStopOwnedCohort.SpawnEnrollment,
  cohort?: ActivityStopOwnedCohort.Service,
) {
  const parent = yield* Scope.Scope
  // A failed or interrupted admission must release its pair immediately, even if the caller catches the error
  // and leaves the surrounding scope alive. Successful handles retain their ordinary parent-scope lifetime.
  return yield* Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
    const scope = yield* Scope.fork(parent)
    return yield* restore(startOwned(omni, command, cwd, isolate, parent, enrollment, cohort).pipe(Scope.provide(scope))).pipe(
      Effect.onExit((result) => Exit.isFailure(result) ? Scope.close(scope, result) : Effect.void),
    )
  }))
})

const startOwned = Effect.fnUntraced(function* (
  omni: Binding,
  command: ChildProcess.StandardCommand,
  cwd: string | undefined,
  isolate: boolean,
  parent: Scope.Scope,
  enrollment?: ActivityStopOwnedCohort.SpawnEnrollment,
  cohort?: ActivityStopOwnedCohort.Service,
) {
  const ownedScope = yield* Scope.Scope
  const opts = command.options
  const run = program(command)
  const provenance = yield* ProcessProvenance.Current
  const readOwner = yield* ProcessProvenance.Owner
  const owner = yield* readOwner
  const policy = yield* GapPolicy
  const maxRssBytes = yield* MemoryCap
  const adoptable = yield* Effect.serviceOption(OmniAdoption.Service)
  const context = yield* Effect.context()
  const stdinCfg = stdinConfig(opts)
  const immediate = opts.killSignal === "SIGKILL"
  const graceMs = immediate ? 0 : (millis(opts.forceKillAfter) ?? STOP_GRACE_MS)
  const exit = Deferred.makeUnsafe<readonly [number | null, string | null], PlatformError.PlatformError>()
  const log = (effect: Effect.Effect<void>) => void Effect.runForkWith(context)(effect)
  // Set from omni's promises, which may settle before this generator resumes.
  const state: { root?: { exitCode: number | null; signal: string | null; reason: string }; ended: boolean } = {
    ended: false,
  }
  let recordID: string | undefined
  const settle = () => {
    if (!state.root || !state.ended) return
    if (state.root.reason === "memory_exceeded")
      return Deferred.doneUnsafe(
        exit,
        Exit.fail(toPlatformError("exitCode", new MemoryExceeded(maxRssBytes), command)),
      )
    Deferred.doneUnsafe(exit, Exit.succeed([state.root.exitCode, state.root.signal] as const))
  }

  // Only the pair acquisition is native and async. Mask the handoff until the scope owns it and the cohort has
  // recorded the exact child. Neither monitoring nor pump construction belongs inside the resource acquisition.
  const handoff: { output?: ReturnType<typeof drain>; closed?: boolean; committed: boolean } = { committed: false }
  const pair = yield* Effect.uninterruptible(Effect.gen(function* () {
    const pair = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: () => omni.spawnWithOutput(run.file, run.args, {
          windowsVerbatimArgs: run.verbatim,
          ...(isolate ? { memberIsolation: true } : {}),
          cwd,
          env: environment(opts),
          inheritEnv: false,
          text: false,
          backpressure: true,
          maxRssBytes,
          stdin: kind(stdinCfg.stream) === "ignore" ? "closed" : "pipe",
        }),
        catch: (err) => fromOmni("spawn", err, command),
      }),
      (pair, result) => {
        const child = pair.child
        const retire = Effect.gen(function* () {
          enrollment?.abort()
          if (cohort) yield* Effect.promise(() => Promise.all([cohort.unregister(child), cohort.resolve(child)]))
        })
        return Effect.gen(function* () {
          handoff.closed = true
          enrollment?.abort()
          const adoption = yield* Effect.serviceOption(OmniAdoption.Service)
          const adopting = handoff.committed && Exit.isSuccess(result) && adoption._tag === "Some" && adoption.value.policy === "tool"
          handoff.output?.close(adopting)
          if (adopting)
            yield* Effect.logInfo("omni adoption", { event: "omni.adoption", pid: child.pid, command: summarize(command) })
          // Not adopted: stop here with the Effect-clock escalation; release()'s own stop is then a no-op.
          else yield* Effect.ignore(stop(child, opts.forceKillAfter, command, immediate))
          // An incomplete handoff cannot be adopted, even when a surrounding scope closed successfully.
          yield* OmniAdoption.release(child, handoff.committed ? result : Exit.fail(new Error("Incomplete process admission")), {
            title: describe(command), graceMs,
          })
        }).pipe(
          // If output closing or adoption itself fails, still attempt to stop the exact child.
          Effect.onExit((result) => Exit.isFailure(result) ? Effect.ignore(stop(child, opts.forceKillAfter, command, immediate)) : Effect.void),
          Effect.ensuring(Effect.gen(function* () {
            // No pump took ownership: returning the preclaimed iterator also detaches it before its first next().
            if (!handoff.output) yield* Effect.promise(() => Promise.resolve(pair.output.return?.()))
          }).pipe(Effect.ensuring(retire))),
          Effect.provide(context),
        )
      },
    )
    yield* Effect.try({
      try: () => {
        if (handoff.closed) throw new Error("Spawn scope closed during native handoff")
        enrollment?.spawned(pair.child)
      },
      catch: (err) => fromOmni("activity stop cohort handoff", err, command),
    })
    return pair
  }))
  const child = pair.child
  const output = yield* Effect.try({
    try: () => {
      if (handoff.closed) throw new Error("Spawn scope closed before output handoff")
      recordID = ActivityMonitor.observe(child, run.file, owner, provenance)
      // The returned iterator already owns the consumer; there is no second claim.
      const output = drain(pair.output, {
        policy,
        overflow:
          adoptable._tag === "Some" && adoptable.value.policy === "tool"
            ? () => OmniBackground.sink(child)
            : undefined,
        ignored: { stdout: kind(opts.stdout) === "ignore", stderr: kind(opts.stderr) === "ignore" },
        gap: (stream, bytes) =>
          log(
            Effect.logWarning("omni gap", { event: "omni.gap", stream, bytes, policy, command: summarize(command) }),
          ),
        ended: () => {
          state.ended = true
          settle()
        },
      })
      handoff.output = output
      return output
    },
    catch: (err) => fromOmni("spawn", err, command),
  })
  if (enrollment) yield* Effect.tryPromise({
    try: () => enrollment.enroll(child, { recordID: recordID!, executable: run.file, owner, pid: child.pid }),
    catch: (error) => fromOmni("activity stop cohort enrollment", error, command),
  })
  yield* Effect.logDebug("omni spawn", { event: "omni.spawn", pid: child.pid, command: summarize(command) })

  child.wait().then(
    (status) => {
      state.root = status
      output.rootExited()
      settle()
      if (cohort) void cohort.unregister(child)
    },
    (err: unknown) => Deferred.doneUnsafe(exit, Exit.fail(fromOmni("wait", err, command))),
  )

  const write = (chunk: Uint8Array) =>
    Effect.tryPromise({ try: () => child.write(chunk), catch: (err) => fromOmni("write(stdin)", err, command) })
  const stdin: Sink.Sink<void, Uint8Array, never, PlatformError.PlatformError> =
    kind(stdinCfg.stream) === "ignore"
      ? Sink.drain
      : Sink.forEach(write).pipe(
          Sink.mapEffect(() =>
            stdinCfg.endOnDone === false
              ? Effect.void
              : Effect.tryPromise({
                  try: () => child.closeStdin(),
                  catch: (err) => fromOmni("end(stdin)", err, command),
                }),
          ),
        )
  if (Stream.isStream(stdinCfg.stream)) yield* Effect.forkScoped(Stream.run(stdinCfg.stream, stdin))

  return yield* Effect.try({
    try: () => {
      const handle = observeOutput(makeHandle({
        pid: ProcessId(child.pid),
        stdin,
        stdout: transduce(output.stream(["stdout"]), opts.stdout),
        stderr: transduce(output.stream(["stderr"]), opts.stderr),
        all: output.stream(["stdout", "stderr"]),
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
        isRunning: Effect.map(Deferred.isDone(exit), (done) => !done),
        exitCode: Effect.flatMap(Deferred.await(exit), ([code, signal]) => {
          if (code !== null) return Effect.succeed(ExitCode(code))
          return signalExitCode(signal, command)
        }),
        kill: (options?: ChildProcess.KillOptions) =>
          Effect.sync(output.stopping).pipe(
            Effect.andThen(stop(child, options?.forceKillAfter, command, immediate || options?.killSignal === "SIGKILL")),
            Effect.andThen(Effect.sync(() => output.halt())),
            Effect.andThen(Deferred.await(exit)),
            Effect.asVoid,
          ),
        unref: Effect.fail(
          PlatformError.badArgument({
            module: "ChildProcess",
            method: "unref",
            description: "the omni spawner has no unref(): its children hold the host until they exit",
          }),
        ),
      }), output.completion)
      // The iterator and pump may already be owned while admission is still pending. Only the final synchronous
      // publication commits ownership and counts a managed spawn. A closing parent may still be running earlier
      // finalizers before this child's release is reached, so check both real scopes as well as the handoff.
      if (handoff.closed || parent.state._tag === "Closed" || ownedScope.state._tag === "Closed")
        throw new Error("Spawn scope closed before handle publication")
      handoff.committed = true
      Omni.count("spawns")
      return handle
    },
    catch: (err) => fromOmni("spawn", err, command),
  })
})

/**
 * Stops the tree. With `forceKillAfter`, omni gets it as the grace and an Effect sleep of the same length forces the
 * stop, like legacy's SIGKILL escalation, so a test clock drives it too. Bounded either way (D-L6). `immediate` (a
 * SIGKILL kill signal) asks for no grace at all and needs no timer.
 */
function stop(child: Omni.Child, after: Duration.Input | undefined, command: ChildProcess.Command, immediate = false) {
  const ask = (graceMs: number) =>
    Effect.tryPromise({ try: () => child.stop({ graceMs }), catch: (err) => fromOmni("kill", err, command) })
  if (immediate) return ask(0)
  if (after === undefined) return ask(STOP_GRACE_MS)
  return Effect.timeoutOrElse(ask(millis(after) ?? STOP_GRACE_MS), { duration: after, orElse: () => ask(0) })
}

/** FabricError code → PlatformError tag (plan WP1). */
function fromOmni(method: string, err: unknown, command: ChildProcess.Command) {
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : undefined
  const tag = (
    {
      NOT_FOUND: "NotFound",
      INVALID_CWD: "NotFound",
      NOT_EXECUTABLE: "PermissionDenied",
      CLOSED: "BadResource",
    } as Record<string, PlatformError.SystemErrorTag>
  )[code ?? ""]
  if (code === "INVALID_ARGUMENT")
    return PlatformError.badArgument({ module: "ChildProcess", method, description: toError(err).message, cause: err })
  return toPlatformError(method, toError(err), command, tag ?? "Unknown")
}

/**
 * AppProcess.run through omni's own collection (R2-1), without streaming or partial-output limits. Omni collects in
 * native code, so an event-loop stall cannot cost output. The caller checks collectable() first.
 */
export const collect = Effect.fnUntraced(function* (
  omni: Binding,
  command: ChildProcess.StandardCommand,
  options: {
    combineOutput?: boolean
    signal?: AbortSignal
    timeout?: Duration.Input
    stdin?: string | Uint8Array
    maxRssBytes?: number
    maxOutputBytes?: number
  },
) {
  const run = program(command)
  Omni.count("spawns")
  yield* Effect.logDebug("omni spawn", { event: "omni.spawn", collect: true, command: summarize(command) })
  const signal = options.signal
  const result = yield* Effect.tryPromise({
    try: (interrupt) =>
      omni.run(run.file, run.args, {
        windowsVerbatimArgs: run.verbatim,
        cwd: command.options.cwd === undefined ? undefined : path.resolve(command.options.cwd),
        env: environment(command.options),
        inheritEnv: false,
        text: false,
        input: options.stdin,
        mergeStderr: options.combineOutput,
        maxOutputBytes: options.maxOutputBytes ?? Number.MAX_SAFE_INTEGER,
        timeoutMs: millis(options.timeout),
        maxRssBytes: options.maxRssBytes,
        signal: signal ? AbortSignal.any([interrupt, signal]) : interrupt,
      }),
    catch: (err) => fromOmni("run", err, command),
  })
  if (result.reason === "timeout") return yield* Effect.fail(new Error("Timed out"))
  if (result.reason === "memory_exceeded") return yield* Effect.fail(new MemoryExceeded(options.maxRssBytes))
  if (result.exitCode === null)
    return yield* Effect.fail(
      toPlatformError(
        "exitCode",
        new Error(`Process interrupted due to receipt of signal: '${result.signal}'`),
        command,
      ),
    )
  return { exitCode: result.exitCode, stdout: Buffer.from(result.stdout), stderr: Buffer.from(result.stderr) }
})

/** Native collection supports a shared hard cap, no inspect hook and no streamed stdin. */
export function collectable(
  command: ChildProcess.Command,
  options?: { inspect?: unknown; maxOutputBytes?: number; maxErrorBytes?: number; requireCompleteOutput?: boolean; stdin?: unknown },
): command is ChildProcess.StandardCommand {
  if (command._tag !== "StandardCommand" || unsupported(command) !== undefined) return false
  if (options?.inspect) return false
  if ((options?.maxOutputBytes !== undefined || options?.maxErrorBytes !== undefined) &&
    (!options.requireCompleteOutput || options.maxOutputBytes !== options.maxErrorBytes)) return false
  if (options?.stdin !== undefined && typeof options.stdin !== "string" && !(options.stdin instanceof Uint8Array))
    return false
  return (["stdin", "stdout", "stderr"] as const).every((key) => kind(command.options[key]) === "pipe")
}

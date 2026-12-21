export * as TcpProxyStartup from "./tcp-proxy-startup"

import { Cause, Deferred, Effect, Exit, Stream } from "effect"
import { BackendToolkitDiagnostics } from "./backend-toolkit/diagnostics"
import { ToolSafetyContract } from "./tool-safety-contract"
import { outputCompletion } from "./omni-output"

const FRAME = Buffer.from("READY\n")
const STDERR_LIMIT = 16 * 1024

type Phase = "ready-timeout" | "child-exit-before-ready" | "stdout-eof-before-ready" |
  "invalid-ready" | "stdout-error" | "exit-observation-error"

type Child = {
  readonly stdout: Stream.Stream<Uint8Array, unknown>
  readonly stderr: Stream.Stream<Uint8Array, unknown>
  readonly exitCode: Effect.Effect<number, unknown>
}

type Observation = {
  readonly started: number
  readonly child: Child
  readyPrefixBytes: number
  exitCode?: number
  readonly stderr: {
    readonly buffer: Buffer
    bytes: number
    retained: number
    overflow: boolean
    state: "open" | "eof" | "error" | "interrupted"
  }
}

/** Start pumps before the caller registers its LIFO child finalizer; await the returned effect afterward. */
export const observe = Effect.fn("TcpProxyStartup.observe")(function* (child: Child) {
  const observation: Observation = {
    started: performance.now(),
    child,
    readyPrefixBytes: 0,
    stderr: { buffer: Buffer.alloc(STDERR_LIMIT), bytes: 0, retained: 0, overflow: false, state: "open" },
  }
  yield* child.stderr.pipe(
    Stream.runForEach((chunk) => Effect.sync(() => {
      if (!chunk.length) return
      const stderr = observation.stderr
      stderr.bytes = Math.min(Number.MAX_SAFE_INTEGER, stderr.bytes + chunk.length)
      const copied = Math.min(chunk.length, STDERR_LIMIT - stderr.retained)
      // Copy into owned storage: retaining a small view could retain an arbitrarily large backing buffer.
      if (copied) stderr.buffer.set(chunk.subarray(0, copied), stderr.retained)
      stderr.retained += copied
      if (chunk.length > copied) stderr.overflow = true
      // Keep draining after the cap so diagnostics cannot block the worker's stderr pipe.
    })),
    Effect.onExit((exit) => Effect.sync(() => {
      observation.stderr.state = Exit.isSuccess(exit) ? "eof" : Cause.hasInterrupts(exit.cause) ? "interrupted" : "error"
    })),
    Effect.ignore,
    Effect.forkScoped,
  )
  const ready = yield* Deferred.make<void, ToolSafetyContract.Denied>()
  yield* Effect.gen(function* () {
    yield* child.stdout.pipe(
      Stream.mapError(() => denied("stdout-error", observation)),
      Stream.runForEach((chunk) => Effect.gen(function* () {
        if (observation.readyPrefixBytes === FRAME.length) return
        if (chunk.length > FRAME.length - observation.readyPrefixBytes ||
          chunk.some((byte, index) => byte !== FRAME[observation.readyPrefixBytes + index]))
          return yield* denied("invalid-ready", observation)
        observation.readyPrefixBytes += chunk.length
        if (observation.readyPrefixBytes === FRAME.length) yield* Deferred.succeed(ready, undefined)
      })),
    )
    if (observation.readyPrefixBytes !== FRAME.length)
      return yield* denied("stdout-eof-before-ready", observation)
  }).pipe(
    Effect.onExit((exit) => Exit.isFailure(exit) ? Deferred.failCause(ready, exit.cause) : Effect.void),
    Effect.ignore,
    Effect.forkScoped,
  )
  return Deferred.await(ready).pipe(
    Effect.raceFirst(child.exitCode.pipe(
      Effect.mapError(() => denied("exit-observation-error", observation)),
      Effect.flatMap((exitCode) => {
        observation.exitCode = exitCode
        return Effect.fail(denied("child-exit-before-ready", observation))
      }),
    )),
    Effect.timeoutOrElse({
      duration: "5 seconds",
      orElse: () => Effect.fail(denied("ready-timeout", observation)),
    }),
  )
})

/** Freeze the observed failure before cleanup; its phase is evidence, not a claim about the underlying cause. */
function denied(observedPhase: Phase, observation: Observation) {
  try {
    const stderr = observation.stderr
    // A partial prefix could end inside a credential. Only inspect complete, naturally closed output.
    const completion = outputCompletion(observation.child, "stderr")
    const inspect = stderr.state === "eof" && !stderr.overflow && completion.state === "natural-eof" && completion.bytes === stderr.bytes
    const text = inspect ? BackendToolkitDiagnostics.details(stderr.buffer.toString("utf8", 0, stderr.retained)) : undefined
    return new ToolSafetyContract.Denied({
      reason: "sandbox-tcp-proxy-listen-acquisition",
      detail: JSON.stringify({
        observedPhase,
        elapsedMs: Math.max(0, Math.round(performance.now() - observation.started)),
        readyPrefixBytes: observation.readyPrefixBytes,
        // This is handle observation time, not the OS exit time; cleanup must not fill in a later exit.
        exitCode: observation.exitCode,
        stderr: {
          state: stderr.state,
          bytes: stderr.bytes,
          retainedBytes: stderr.retained,
          overflow: stderr.overflow,
          completion: completion.state,
          redacted: inspect && text === undefined,
          text,
        },
      }),
    })
  } catch {
    // Diagnostics are best effort and must never replace the refusal with a formatter defect.
    return new ToolSafetyContract.Denied({
      reason: "sandbox-tcp-proxy-listen-acquisition",
      detail: `observedPhase=${observedPhase}; diagnostics-unavailable`,
    })
  }
}

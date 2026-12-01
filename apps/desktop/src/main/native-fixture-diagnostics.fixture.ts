import { Cause, Effect, Exit, Stream } from "effect"
import type { ChildProcessHandle } from "effect/unstable/process/ChildProcessSpawner"
import { outputCompletion } from "@orchestra/core/omni-spawner"
import { BackendToolkitDiagnostics } from "@orchestra/core/backend-toolkit/diagnostics"

const diagnosticBytes = 16 * 1024
type StreamStatus = "pending" | "eof" | "interrupted" | "failed"
type ObservedExit = { status: "pending" | "interrupted" | "error" } | { status: "code"; code: number }

/** Observes the existing consumers; the original runCollect buffers and their assertions remain unchanged. */
export function observeNativeFixture(child: ChildProcessHandle, input: {
  fixture: string
  mode: string
  privateValues?: readonly string[]
  context?: () => Record<string, unknown>
  emit?: (line: string) => void
}) {
  return Effect.gen(function* () {
    const started = Date.now()
    const state = {
      phase: "spawned", reason: undefined as string | undefined,
      handleRunning: undefined as boolean | undefined,
      observedExit: { status: "pending" } as ObservedExit,
      failure: undefined as { phase: string; reason?: string; elapsedMs: number; handleRunning?: boolean; observedExit: ObservedExit } | undefined,
      cleanup: { phase: "not-started", status: "pending" as "pending" | "running" | "success" | "failed" },
      stdout: { bytes: 0, status: "pending" as StreamStatus },
      stderr: { bytes: 0, status: "pending" as StreamStatus, overflow: false, ownerStopped: false, chunks: [] as Uint8Array[] },
    }
    const collect = (name: "stdout" | "stderr", stream: ChildProcessHandle["stdout"]) => Stream.runCollect(stream.pipe(
      Stream.tap((chunk) => Effect.sync(() => {
        state[name].bytes = Math.min(Number.MAX_SAFE_INTEGER, state[name].bytes + chunk.byteLength)
        if (chunk.byteLength === 0 || name !== "stderr" || state.stderr.overflow) return
        if (state.stderr.bytes > diagnosticBytes) {
          state.stderr.overflow = true
          state.stderr.chunks = []
          return
        }
        state.stderr.chunks.push(Uint8Array.from(chunk))
      })),
    )).pipe(Effect.onExit((exit) => Effect.sync(() => {
      state[name].status = Exit.isSuccess(exit) ? "eof"
        : exit.cause.reasons.every(Cause.isInterruptReason) ? "interrupted" : "failed"
    })))
    const output = yield* collect("stdout", child.stdout).pipe(Effect.forkChild)
    const errors = yield* collect("stderr", child.stderr).pipe(Effect.forkChild)
    // This observer is outside marker races. Interrupting a waiter is not evidence that the process exited.
    const exitObserver = yield* child.exitCode.pipe(Effect.onExit((exit) => Effect.sync(() => {
      state.observedExit = Exit.isSuccess(exit) ? { status: "code", code: Number(exit.value) }
        : { status: exit.cause.reasons.every(Cause.isInterruptReason) ? "interrupted" : "error" }
    })), Effect.exit, Effect.forkChild)
    const isRunning = child.isRunning.pipe(Effect.tap((running) => Effect.sync(() => { state.handleRunning = running })))
    const beforeOwnerStop = () => {
      // Omni kill can halt its output pump. That EOF must not legitimize an incomplete secret prefix.
      if (state.stderr.status !== "eof") state.stderr.ownerStopped = true
    }
    const snapshot = () => {
      const completion = outputCompletion(child, "stderr")
      const suppressed = state.stderr.overflow ? "overflow" : state.stderr.ownerStopped ? "owner-stop"
        : state.stderr.status !== "eof" ? state.stderr.status
        : completion.state !== "natural-eof" ? completion.state
        : completion.bytes !== state.stderr.bytes ? "incomplete" : undefined
      const text = suppressed ? undefined : BackendToolkitDiagnostics.details(Buffer.concat(state.stderr.chunks).toString("utf8"), {
        ...process.env,
        ...Object.fromEntries((input.privateValues ?? []).map((value, index) => [`FIXTURE_${index}_SECRET`, value])),
      })
      return {
        kind: "native-fixture-diagnostic", fixture: input.fixture, mode: input.mode, pid: Number(child.pid),
        elapsedMs: Date.now() - started, phase: state.failure?.phase ?? state.phase, failure: state.failure,
        handleRunning: state.handleRunning, observedExit: state.observedExit, cleanup: { ...state.cleanup },
        stdout: { ...state.stdout },
        stderr: { bytes: state.stderr.bytes, status: state.stderr.status, overflow: state.stderr.overflow,
          completion: completion.state, text, suppressed: suppressed ?? (text === undefined ? "sensitive" : undefined) },
        context: input.context?.(),
      }
    }
    const finish = <A, E, R, R2>(body: Effect.Effect<A, E, R>, cleanup: Effect.Effect<unknown, never, R2>) => body.pipe(
      Effect.onExit((exit) => Effect.sync(() => {
        if (Exit.isFailure(exit) && !state.failure) state.failure = {
          phase: state.phase, reason: state.reason, elapsedMs: Date.now() - started,
          handleRunning: state.handleRunning, observedExit: { ...state.observedExit },
        }
      })),
      // beta83 replaces a failed body when its finalizer fails; retain both original cause sequences explicitly.
      Effect.onExit((bodyExit) => Effect.suspend(() => {
        beforeOwnerStop()
        state.cleanup.status = "running"
        return cleanup
      }).pipe(
        Effect.onExit((exit) => Effect.sync(() => { state.cleanup.status = Exit.isSuccess(exit) ? "success" : "failed" })),
        Effect.catchCause((cause) => Effect.failCause(Cause.fromReasons<E>(
          Exit.isFailure(bodyExit) ? [...bodyExit.cause.reasons, ...cause.reasons] : cause.reasons,
        ))),
      )),
      Effect.onExit((exit) => Exit.isFailure(exit)
        ? Effect.sync(() => (input.emit ?? console.error)(JSON.stringify(snapshot()))).pipe(Effect.catchCause(() => Effect.void))
        : Effect.void),
    )
    return {
      output, errors, exitObserver, isRunning, snapshot, finish, beforeOwnerStop,
      phase: (phase: string) => { state.phase = phase },
      reason: (reason: string) => { state.reason = reason },
      cleanupStep: <A, E, R>(phase: string, effect: Effect.Effect<A, E, R>) => Effect.suspend(() => {
        state.cleanup.phase = phase
        return effect
      }),
    }
  })
}

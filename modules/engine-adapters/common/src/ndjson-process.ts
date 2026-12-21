export * as NdjsonProcess from "./ndjson-process"

import path from "node:path"
import { AppProcess } from "@orchestra/core/process"
import { Deferred, Effect, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"

/** Qualification budget for a single JSON-RPC line, in bytes excluding its LF terminator. */
export const MAX_FRAME_BYTES = 4 * 1024 * 1024

export interface Options {
  readonly executable: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string
  readonly env: Record<string, string | undefined>
  readonly diagnosticName: string
  /** Keep incomplete stdout away from decoders that parse and log pending bytes on cancellation. */
  readonly bufferOutputFrames?: boolean
}

export interface Transport {
  readonly input: ReadableStream<Uint8Array>
  readonly output: WritableStream<Uint8Array>
  readonly pid: number
}

/**
 * One scoped, backpressured NDJSON subprocess. The caller owns protocol encoding and decoding; this bridge
 * enforces a byte budget before forwarding chunks, and fails the owning scope on pipe/budget failure
 * independently of whether the protocol client notices its stream closing. No subprocess or credential registry.
 */
export function withTransport<A, E, R>(options: Options, use: (transport: Transport) => Effect.Effect<A, E, R>) {
  return Effect.scoped(Effect.gen(function* () {
    const label = options.diagnosticName
    if (!path.isAbsolute(options.executable) || !path.isAbsolute(options.cwd))
      return yield* Effect.fail(new Error(`${label} requires an absolute executable and working directory`))
    const processes = yield* AppProcess.Service
    if (!processes.omniEnabled) return yield* Effect.fail(new Error(`${label} qualification requires Omni`))
    const child = yield* processes.spawn(ChildProcess.make(options.executable, [...options.args], {
      cwd: options.cwd,
      env: options.env,
      extendEnv: false,
      shell: false,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      forceKillAfter: "2 seconds",
    }))
    const closed = yield* Deferred.make<void>()
    const failed = yield* Deferred.make<never, Error>()
    const toChild = new TransformStream<Uint8Array, Uint8Array>()
    const fail = (error: Error) => Deferred.fail(failed, error).pipe(Effect.asVoid)
    // Flush an unterminated final frame on normal EOF only, never on interruption or budget failure.
    const fromChild = Stream.toReadableStream(bounded(child.stdout, label, "stdout", fail).pipe(
      (output) => options.bufferOutputFrames ? completeFrames(output) : output,
      Stream.interruptWhen(Deferred.await(closed)),
    ))
    yield* bounded(Stream.fromReadableStream({
      evaluate: () => toChild.readable,
      onError: () => new Error(`${label} input failed`),
    }), label, "stdin", fail).pipe(
      Stream.run(child.stdin),
      Effect.catch(() => fail(new Error(`${label} input pipe failed`))),
      Effect.forkScoped,
    )
    // Separate diagnostics from the protocol; never retain arbitrary vendor stderr.
    yield* child.stderr.pipe(
      Stream.runDrain,
      Effect.catch(() => fail(new Error(`${label} diagnostic pipe failed`))),
      Effect.forkScoped,
    )
    yield* Effect.addFinalizer(() => Deferred.succeed(closed, undefined))
    return yield* Effect.raceFirst(
      use({ input: fromChild, output: toChild.writable, pid: Number(child.pid) }),
      Deferred.await(failed),
    )
  }))
}

function bounded<E, R>(
  source: Stream.Stream<Uint8Array, E, R>,
  label: string,
  direction: "stdout" | "stdin",
  fail: (error: Error) => Effect.Effect<void>,
) {
  return Stream.suspend(() => {
    let bytes = 0
    return source.pipe(Stream.mapEffect((chunk) => Effect.suspend(() => {
      // Count raw bytes, not decoded characters, across fragmented UTF-8 and pipe reads.
      for (let offset = 0; offset < chunk.length;) {
        const lf = chunk.indexOf(10, offset)
        const end = lf < 0 ? chunk.length : lf
        bytes += end - offset
        if (bytes > MAX_FRAME_BYTES) {
          const error = new Error(`${label} ${direction} exceeded the NDJSON frame budget`)
          return fail(error).pipe(Effect.andThen(Effect.fail(error)))
        }
        if (lf < 0) break
        bytes = 0
        offset = lf + 1
      }
      return Effect.succeed(chunk)
    })))
  })
}

// Applied after the byte limit. Keep a single growing buffer for fragmented frames, and forward
// complete chunks without copying. The SDK still owns UTF-8 decoding and protocol validation.
function completeFrames<E, R>(source: Stream.Stream<Uint8Array, E, R>) {
  return Stream.suspend(() => {
    let tail = new Uint8Array(0)
    let used = 0
    const frames = source.pipe(Stream.map((chunk) => {
      const end = chunk.lastIndexOf(10) + 1
      if (!used && end === chunk.length) return chunk
      const ready = end && used ? Buffer.concat([tail.subarray(0, used), chunk.subarray(0, end)]) : chunk.subarray(0, end)
      if (end) used = 0
      const next = used + chunk.length - end
      if (tail.length < next) {
        const grown = new Uint8Array(Math.min(MAX_FRAME_BYTES, Math.max(next, tail.length * 2)))
        grown.set(tail.subarray(0, used))
        tail = grown
      }
      tail.set(chunk.subarray(end), used)
      used = next
      return ready
    }), Stream.filter((chunk) => chunk.length > 0))
    return Stream.concat(frames, Stream.suspend(() => used ? Stream.succeed(tail.subarray(0, used)) : Stream.empty))
  })
}

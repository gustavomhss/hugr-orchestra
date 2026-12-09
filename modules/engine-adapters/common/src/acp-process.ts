export * as AcpProcess from "./acp-process"

import path from "node:path"
import { AppProcess } from "@orchestra/core/process"
import { Deferred, Effect, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AcpSession } from "./acp-session"

export interface Options extends Omit<AcpSession.Options, "input" | "output"> {
  /** Explicitly resolved, trusted vendor executable. Never resolved from project instructions or a tool call. */
  readonly executable: string
  /** Fixed documented arguments supplied by the trusted adapter. */
  readonly args: ReadonlyArray<string>
  /** The caller owns the environment; this layer reads or modifies no credentials. */
  readonly env: Record<string, string | undefined>
}

type Session = Awaited<ReturnType<typeof AcpSession.open>>

/**
 * Scoped qualification seam, not a registered ExecutionHost. Omni owns the whole process tree.
 * A failed setup, interrupted use or normal return closes the scope and cannot leave a live conversation behind.
 */
export function withSession<A, E, R>(
  options: Options,
  use: (session: Session & { readonly pid: number }) => Effect.Effect<A, E, R>,
) {
  return Effect.scoped(Effect.gen(function* () {
    const label = options.diagnosticName ?? "ACP"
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
    const toChild = new TransformStream<Uint8Array, Uint8Array>()
    // Web-stream input remains backpressured by the SDK. Ending the owning scope ends its source, too.
    const fromChild = child.stdout.pipe(Stream.interruptWhen(Deferred.await(closed)), Stream.toReadableStream)
    // The SDK owns its output writer; the process scope owns the consumer. Errors stop the process,
    // which makes the SDK reject outstanding JSON-RPC requests rather than hang on a failed pipe.
    const stop = () => child.kill({ forceKillAfter: "2 seconds" }).pipe(Effect.ignore)
    yield* Stream.fromReadableStream({
      evaluate: () => toChild.readable,
      onError: (cause) => new Error(`${label} input failed`, { cause }),
    }).pipe(Stream.run(child.stdin), Effect.catch(stop), Effect.forkScoped)
    // Never interleave stderr with JSON-RPC stdout or retain arbitrary vendor diagnostics.
    yield* child.stderr.pipe(Stream.runDrain, Effect.catch(stop), Effect.forkScoped)
    yield* Effect.addFinalizer(() => Deferred.succeed(closed, undefined))
    const session = yield* Effect.tryPromise({
      try: () => AcpSession.open({
        cwd: options.cwd,
        diagnosticName: options.diagnosticName,
        resumeID: options.resumeID,
        model: options.model,
        thoughtLevel: options.thoughtLevel,
        mcpServers: options.mcpServers,
        onUpdate: options.onUpdate,
        input: fromChild,
        output: toChild.writable,
      }),
      catch: (cause) => new Error(`${label} setup failed`, { cause }),
    }).pipe(Effect.timeout("15 seconds"))
    return yield* use({ ...session, pid: Number(child.pid) })
  }))
}

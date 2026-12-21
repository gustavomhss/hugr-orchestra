export * as AcpProcess from "./acp-process"

import { Effect } from "effect"
import { AcpSession } from "./acp-session"
import { NdjsonProcess } from "./ndjson-process"

export interface Options extends Omit<AcpSession.Options, "input" | "output"> {
  /** Explicitly resolved, trusted vendor executable. Never resolved from project instructions or a tool call. */
  readonly executable: string
  /** Fixed documented arguments supplied by the trusted adapter. */
  readonly args: ReadonlyArray<string>
  /** The caller owns the environment; this layer reads or modifies no credentials. */
  readonly env: Record<string, string | undefined>
}

type Session = Awaited<ReturnType<typeof AcpSession.open>>

/** ACP setup and use over the common process lifetime. No second process manager. */
export function withSession<A, E, R>(
  options: Options,
  use: (session: Session & { readonly pid: number }) => Effect.Effect<A, E, R>,
) {
  const label = options.diagnosticName ?? "ACP"
  return NdjsonProcess.withTransport({
    bufferOutputFrames: true,
    executable: options.executable, args: options.args, cwd: options.cwd, env: options.env, diagnosticName: label,
  }, (transport) => Effect.gen(function* () {
    const session = yield* Effect.tryPromise({
      try: (signal) => AcpSession.open({
        cwd: options.cwd,
        diagnosticName: options.diagnosticName,
        resumeID: options.resumeID,
        model: options.model,
        thoughtLevel: options.thoughtLevel,
        mode: options.mode,
        onPermission: options.onPermission,
        mcpServers: options.mcpServers,
        onUpdate: options.onUpdate,
        input: transport.input,
        output: transport.output,
      }, signal),
      catch: (cause) => new Error(`${label} setup failed`, { cause }),
    }).pipe(Effect.timeout("15 seconds"))
    return yield* use({ ...session, pid: transport.pid })
  }))
}


export * as CliObservation from "./cli-observation"

import path from "node:path"
import { AppProcess } from "@orchestra/core/process"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"

export interface Options {
  readonly executable: string
  /** Trusted service-owned directory, not a selected project's cwd. */
  readonly cwd: string
  /** Caller-owned environment. No credential source is inspected or copied into the observation. */
  readonly env: Record<string, string | undefined>
}

/** A fixed adapter-owned non-inference command. Never feed arguments from model or project instructions.
 * Return bounded stdout only; stderr, nonzero exit, incomplete output and unavailable transport stay unknown.
 */
export function read(options: Options, args: readonly string[]): Effect.Effect<string | undefined, never, AppProcess.Service> {
  return Effect.gen(function* () {
    if (!path.isAbsolute(options.executable) || !path.isAbsolute(options.cwd)) return undefined
    const process = yield* AppProcess.Service
    if (!process.omniEnabled) return undefined
    return yield* process.run(ChildProcess.make(options.executable, [...args], {
      cwd: options.cwd, env: options.env, extendEnv: false, shell: false,
      stdin: "ignore", stdout: "pipe", stderr: "pipe", forceKillAfter: "2 seconds",
    }), {
      maxOutputBytes: 64 * 1024, maxErrorBytes: 4 * 1024, requireCompleteOutput: true, timeout: "15 seconds",
    }).pipe(Effect.map((result) =>
      result.exitCode === 0 && !result.stdoutTruncated && !result.stderrTruncated ? result.stdout.toString("utf8") : undefined,
    ), Effect.catch(() => Effect.succeed(undefined)))
  })
}

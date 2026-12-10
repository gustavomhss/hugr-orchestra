export * as GeminiAccount from "./account"

import path from "node:path"
import { AppProcess } from "@orchestra/core/process"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"

export interface Options {
  readonly executable: string
  /** Trusted service-owned directory, not a selected project's cwd. */
  readonly cwd: string
  /** Caller-owned environment. No credential source is inspected or copied into the observation. */
  readonly env: Record<string, string | undefined>
}

export interface Observation {
  readonly account: ExecutionHost.AccountObservation
  readonly version?: string
  /** Whether the documented quota command returned structured data, not a subscription or login receipt. */
  readonly quotaProbe: "not-probed" | "unavailable" | "json-response"
}

const unknown: Observation = { account: ExecutionHost.UNKNOWN_ACCOUNT, quotaProbe: "not-probed" }

/** A fixed, non-inference CLI query. Capture only a bounded response and never project vendor stderr or raw JSON. */
export function observe(options: Options): Effect.Effect<Observation, never, AppProcess.Service> {
  return Effect.gen(function* () {
    if (!path.isAbsolute(options.executable) || !path.isAbsolute(options.cwd)) return unknown
    const process = yield* AppProcess.Service
    if (!process.omniEnabled) return unknown
    const query = (args: readonly string[]) => process.run(ChildProcess.make(options.executable, [...args], {
      cwd: options.cwd, env: options.env, extendEnv: false, shell: false,
      stdin: "ignore", stdout: "pipe", stderr: "pipe", forceKillAfter: "2 seconds",
    }), {
      maxOutputBytes: 64 * 1024, maxErrorBytes: 4 * 1024, requireCompleteOutput: true, timeout: "15 seconds",
    }).pipe(Effect.map((result) =>
      result.exitCode === 0 && !result.stdoutTruncated && !result.stderrTruncated ? result.stdout.toString("utf8") : undefined,
    ), Effect.catch(() => Effect.succeed(undefined)))
    const reported = yield* query(["--version"])
    const version = reported === undefined ? undefined : parseVersion(reported)
    if (!version) return unknown
    const account: ExecutionHost.AccountObservation = { installation: "installed", authentication: "unknown" }
    // The quota subcommand is documented only at and after 1.5.22. Do not invoke it on an unrecognized version.
    if (!supportsUsage(version)) return { account, version, quotaProbe: "not-probed" }
    const raw = yield* query(["usage", "--json"])
    return { account, version, quotaProbe: raw !== undefined && structured(raw) ? "json-response" : "unavailable" }
  })
}

function parseVersion(raw: string) {
  // A single, bounded stable version; arbitrary banners and prerelease formats remain unknown.
  const match = /^(?:(?:agy|Antigravity CLI)(?: version)?\s+)?v?(\d{1,5}\.\d{1,5}\.\d{1,5})$/i.exec(raw.trim())
  return match?.[1]
}

function supportsUsage(version: string) {
  const [major = 0, minor = 0, patch = 0] = version.split(".").map(Number)
  return major > 1 || major === 1 && (minor > 5 || minor === 5 && patch >= 22)
}

function structured(raw: string) {
  try {
    const value: unknown = JSON.parse(raw)
    // The vendor documents JSON output but not a stable field schema. Treat it as response evidence only.
    return typeof value === "object" && value !== null &&
      (Array.isArray(value) ? value.length > 0 : Object.keys(value).length > 0)
  } catch {
    return false
  }
}

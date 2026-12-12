export * as GeminiAccount from "./account"

import { AppProcess } from "@orchestra/core/process"
import { CliObservation } from "@orchestra/engine-common/cli-observation"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { Effect } from "effect"

export type Options = CliObservation.Options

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
    const query = (args: readonly string[]) => CliObservation.read(options, args)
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

/**
 * Private qualification account service. Capture the trusted invocation once at the global
 * service scope; Location hosts share this port. A completed quota query is not sign-in proof.
 * The documented interactive CLI login has not established a machine-readable receipt for
 * the existing AccountPort sign-in actions, so expose no action until that mapping is qualified.
 */
export function make(options: Options) {
  return Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    const fixed: Options = { executable: options.executable, cwd: options.cwd, env: { ...options.env } }
    let closed = false
    yield* Effect.addFinalizer(() => Effect.sync(() => { closed = true }))
    return {
      observe: Effect.suspend(() => closed ? Effect.succeed(unknown) : observe(fixed)).pipe(
        Effect.provideService(AppProcess.Service, processes),
        Effect.map((result) => result.account),
      ),
      login: "unsupported",
    } satisfies ExecutionHost.AccountPort
  })
}

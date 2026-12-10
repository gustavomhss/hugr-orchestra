export * as ZCodeAccount from "./account"

import type { AppProcess } from "@orchestra/core/process"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { CliObservation } from "@orchestra/engine-common/cli-observation"
import { Effect } from "effect"

export type Options = CliObservation.Options
export type Observation = {
  readonly account: ExecutionHost.AccountObservation
  readonly version?: string
}
const unknown: Observation = { account: ExecutionHost.UNKNOWN_ACCOUNT }

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * Upstream ZCode doctor returns runtime/packaging metadata only. It is not a sign-in check.
 * Project only the validated version and installation observation, not user paths, platform data or diagnostics.
 */
export function observe(options: Options): Effect.Effect<Observation, never, AppProcess.Service> {
  return CliObservation.read(options, ["doctor", "--json"]).pipe(Effect.map((raw) => {
    if (raw === undefined) return unknown
    try {
      const result: unknown = JSON.parse(raw)
      if (!record(result) || !record(result.cli) || result.cli.name !== "zcode" ||
          result.cli.processName !== "zcode-cli" || typeof result.cli.version !== "string" ||
          !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(result.cli.version) ||
          !record(result.runtime) || typeof result.runtime.sea !== "boolean" ||
          !record(result.packaging) || result.packaging.default !== "node-bundle" ||
          result.packaging.sea !== "optional") return unknown
      return { account: { installation: "installed", authentication: "unknown" }, version: result.cli.version }
    } catch {
      return unknown
    }
  }))
}

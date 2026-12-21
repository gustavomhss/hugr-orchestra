export * as ZCodeAccount from "./account"

import { AppProcess } from "@orchestra/core/process"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { CliObservation } from "@orchestra/engine-common/cli-observation"
import { Effect } from "effect"
import { ZCodeLogin } from "./login"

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

/**
 * Private account-service factory for qualification. The caller must instantiate it once in a
 * global account-service Scope, not once per Location, and supply a trusted executable and cwd.
 * The existing native process owner performs all login operations. The doctor observation remains
 * installation-only even after a completed login; no cached authentication or credential access.
 */
export function make(options: Options) {
  return Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    const fixed: Options = { executable: options.executable, cwd: options.cwd, env: { ...options.env } }
    const authorization = yield* ZCodeLogin.makeAuthorization(fixed)
    let closed = false
    yield* Effect.addFinalizer(() => Effect.sync(() => { closed = true }))
    const observation = Effect.suspend(() => closed ? Effect.succeed(unknown) : observe(fixed))
      .pipe(Effect.provideService(AppProcess.Service, processes))
    return {
      observe: observation.pipe(Effect.map((value) => value.account)),
      login: "supported",
      signIn: {
        kind: "browser-only",
        start: Effect.gen(function* () {
          if ((yield* observation).account.installation !== "installed" || closed)
            return yield* Effect.fail(new Error("Official ZCode installation could not be verified"))
          return yield* authorization.start
        }).pipe(Effect.provideService(AppProcess.Service, processes)),
        status: (id) => Effect.suspend(() => closed ? Effect.succeed(undefined) : authorization.status(id)),
        cancel: (id) => Effect.suspend(() => closed ? Effect.succeed(undefined) : authorization.cancel(id)),
      },
    } satisfies ExecutionHost.AccountPort
  })
}

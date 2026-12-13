export * as GeminiRuntime from "./runtime"

import fs from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { GeminiAccount } from "./account"
import type { GeminiInstructionProfile } from "./instruction-profile"
import type { GeminiTurn } from "./turn"
import { NativeConfiguration } from "./native-configuration"

export interface Options extends GeminiAccount.Options {
  /** Optional existing instruction-file candidate; this does not qualify native tool composition. */
  readonly instructionProfile?: GeminiInstructionProfile.Options
}

export const SUPPORTED_VERSION = "1.5.29"
type Policy = "configured" | "home-unavailable" | "settings-unavailable" | "account-route-required" | "strict-required" | "version-unsupported"
const SETTINGS_BYTES = 64 * 1024

/** One captured native account owner, with exact managed bindings derived for Core Sessions. */
export function make(options: Options) {
  const fixed = { ...options, env: { ...options.env } }
  const instructionProfile = options.instructionProfile ? { ...options.instructionProfile } : undefined
  return Effect.gen(function* () {
    const account = yield* GeminiAccount.make(fixed)
    const inspect = Effect.gen(function* () {
      const observed = yield* account.inspect
      const policy = !account.invocation || observed.reason === "closed"
        ? "not-checked" as const : observed.version !== SUPPORTED_VERSION
          ? "version-unsupported" as const : yield* configuration(fixed.env)
      return { ...observed, policy }
    })
    const observerFor = (owner: GeminiAccount.SessionObserver, managed: boolean): GeminiAccount.SessionObserver => ({
      begin: (binding) => Effect.gen(function* () {
        // Account invocation binding is checked first; a residual caller option cannot retarget
        // the observation. Re-read native route/strict settings immediately before every spawn.
        const pending = yield* owner.begin(binding)
        return yield* Effect.gen(function* () {
          const observed = yield* inspect
          if (observed.policy !== "configured")
            return yield* Effect.fail(new Error(`Gemini native configuration requires ${observed.policy}`))
          if (managed) {
            const configuration = yield* NativeConfiguration.check({
              home: fixed.env.HOME ?? "", workspace: binding.cwd, additionalDirectories: binding.additionalDirectories,
            })
            if (configuration.status !== "ready") return yield* Effect.fail(new Error(configuration.message))
          }
          return pending
        }).pipe(Effect.onExit((exit) => exit._tag === "Failure" ? Effect.sync(pending.close) : Effect.void))
      }),
    })
    const observer = observerFor(account.observer, false)
    return {
      account,
      inspect,
      bind: (binding: { readonly cwd: string; readonly coreSessionID: string }) => account.bind(binding).pipe(
        Effect.map((owned) => ({ ...owned.invocation, env: { ...owned.invocation.env }, observer: observerFor(owned.observer, true) })),
      ),
      turnOptions: (mapping: Parameters<typeof GeminiTurn.run>[1]["mapping"]) => account.invocation ? {
        ...account.invocation,
        env: { ...account.invocation.env },
        observer,
        instructionProfile: instructionProfile ? { ...instructionProfile } : undefined,
        mapping,
      } : undefined,
    }
  })
}

/** Read only documented routing and permission fields. Never read a token store or change HOME/settings. */
function configuration(env: Readonly<Record<string, string | undefined>>): Effect.Effect<Policy> {
  return Effect.gen(function* () {
    // The documented account route disables ADC by leaving this explicit opt-in unset.
    if (env.AGY_ADC_AUTH !== undefined && env.AGY_ADC_AUTH !== "") return "account-route-required"
    const home = env.HOME
    if (!home || !path.isAbsolute(home)) return "home-unavailable"
    const text = yield* Effect.tryPromise({
      try: async () => {
        const file = await fs.open(path.join(home, ".gemini", "antigravity-cli", "settings.json"), "r")
        try {
          const stat = await file.stat()
          if (!stat.isFile() || stat.size > SETTINGS_BYTES) throw new Error("Invalid settings file")
          const bytes = await file.readFile()
          if (bytes.length > SETTINGS_BYTES || Buffer.from(bytes.toString("utf8"), "utf8").compare(bytes) !== 0)
            throw new Error("Invalid settings text")
          return bytes.toString("utf8")
        } finally {
          await file.close()
        }
      },
      catch: (error) => error,
    }).pipe(Effect.catch((error) => Effect.succeed(
      typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT" ? "{}" : undefined,
    )))
    if (text === undefined) return "settings-unavailable"
    const settings = yield* Effect.try({
      try: () => JSON.parse(text) as unknown,
      catch: () => undefined,
    }).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (typeof settings !== "object" || settings === null || Array.isArray(settings)) return "settings-unavailable"
    const provider = "modelProvider" in settings ? settings.modelProvider : undefined
    if (provider !== undefined && provider !== "") return "account-route-required"
    return "toolPermission" in settings && settings.toolPermission === "strict" ? "configured" : "strict-required"
  })
}

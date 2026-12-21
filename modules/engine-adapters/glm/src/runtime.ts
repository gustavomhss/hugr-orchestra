export * as ZCodeRuntime from "./runtime"

import fs from "node:fs/promises"
import path from "node:path"
import { AppProcess } from "@orchestra/core/process"
import { Global } from "@orchestra/core/global"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { CliObservation } from "@orchestra/engine-common/cli-observation"
import { InstalledRuntime } from "@orchestra/engine-common/installed-runtime"
import { Cause, Context, Effect, Layer, Option, Schema, Scope, Semaphore } from "effect"
import { ZCodeAccount } from "./account"

export const SOURCE = "82a618d43999f50b22115cfba5d602ec2c6b9e8b"
export const CLI_VERSION = "0.18.4"
export type AccountType = "zai" | "bigmodel"
export type Model = {
  readonly modelId: string
  readonly reasoning: { readonly values: readonly string[]; readonly defaultLevel?: string }
  readonly contextWindow: number
  readonly supportsText: boolean
  readonly supportsToolCall: boolean
  readonly maxOutputTokens?: number
}
export type Account = {
  readonly providerId: string
  readonly access: { readonly type: "zhipu-account"; readonly mode: "individual-coding-plan"; readonly accountType: AccountType }
  readonly authenticated: boolean
  readonly models: readonly Model[]
}
export type Observation = {
  readonly schema: 1
  readonly source: typeof SOURCE
  readonly cliVersion: typeof CLI_VERSION
  readonly runtimeProtocol: { readonly name: "ZCode Protocol"; readonly version: 1 }
  readonly accountBasis: "native-credential-presence"
  readonly accountType: AccountType
  readonly accounts: readonly Account[]
}
export interface Interface {
  readonly account: ExecutionHost.AccountPort
  readonly accountType: AccountType | undefined
  readonly observe: Effect.Effect<Observation | undefined>
  readonly root: string
  readonly nativeDataRoot: string
  readonly invocation: Effect.Effect<CliObservation.Options | undefined>
}
export class Service extends Context.Service<Service, Interface>()("@orchestra/ZCodeRuntime") {}
export const Environment = Context.Reference<Readonly<Record<string, string | undefined>>>(
  "@orchestra/ZCodeRuntime/Environment", { defaultValue: () => process.env },
)

/** This is the pinned launcher's bounded projection of native registry facts, not arbitrary account JSON.
 * Native credential presence establishes local sign-in only; no model request or live entitlement is inferred.
 */
export function decode(raw: string, accountType: unknown): Observation | undefined {
  if ((accountType !== "zai" && accountType !== "bigmodel") || Buffer.byteLength(raw, "utf8") > 64 * 1024)
    return undefined
  const value = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(raw))
  if (!record(value, ["schema", "source", "cliVersion", "runtimeProtocol", "accountBasis", "accounts"]) ||
      value.schema !== 1 || value.source !== SOURCE || value.cliVersion !== CLI_VERSION ||
      !record(value.runtimeProtocol, ["name", "version"]) ||
      value.runtimeProtocol.name !== "ZCode Protocol" || value.runtimeProtocol.version !== 1 ||
      value.accountBasis !== "native-credential-presence" ||
      !Array.isArray(value.accounts) || value.accounts.length > 16) return undefined
  const providers = new Set<string>()
  const accounts: Account[] = []
  for (const account of value.accounts) {
    if (!record(account, ["providerId", "access", "authenticated", "models"]) ||
        !identity(account.providerId) || providers.has(account.providerId) ||
        !record(account.access, ["type", "mode", "accountType"]) ||
        account.access.type !== "zhipu-account" || account.access.mode !== "individual-coding-plan" ||
        (account.access.accountType !== "zai" && account.access.accountType !== "bigmodel") ||
        typeof account.authenticated !== "boolean" ||
        !Array.isArray(account.models) || account.models.length > 256) return undefined
    providers.add(account.providerId)
    const identifiers = new Set<string>()
    const models: Model[] = []
    for (const model of account.models) {
      if (!record(model, ["modelId", "reasoning", "contextWindow", "supportsText", "supportsToolCall", "maxOutputTokens"]) ||
          !identity(model.modelId) || identifiers.has(model.modelId) ||
          !record(model.reasoning, ["values", "defaultLevel"]) ||
          !Array.isArray(model.reasoning.values) || model.reasoning.values.length > 128 ||
          !model.reasoning.values.every(identity) || new Set(model.reasoning.values).size !== model.reasoning.values.length ||
          (model.reasoning.defaultLevel !== undefined &&
            (!identity(model.reasoning.defaultLevel) || model.reasoning.defaultLevel !== model.reasoning.values.at(-1))) ||
          !positive(model.contextWindow) || typeof model.supportsText !== "boolean" ||
          typeof model.supportsToolCall !== "boolean" ||
          (model.maxOutputTokens !== undefined && !positive(model.maxOutputTokens))) return undefined
      identifiers.add(model.modelId)
      models.push(Object.freeze({
        modelId: model.modelId,
        reasoning: Object.freeze({
          values: Object.freeze([...model.reasoning.values]),
          ...(model.reasoning.defaultLevel === undefined ? {} : { defaultLevel: model.reasoning.defaultLevel }),
        }),
        contextWindow: model.contextWindow,
        supportsText: model.supportsText,
        supportsToolCall: model.supportsToolCall,
        ...(model.maxOutputTokens === undefined ? {} : { maxOutputTokens: model.maxOutputTokens }),
      }))
    }
    accounts.push(Object.freeze({
      providerId: account.providerId,
      access: Object.freeze({ type: "zhipu-account", mode: "individual-coding-plan", accountType: account.access.accountType }),
      authenticated: account.authenticated,
      models: Object.freeze(models),
    }))
  }
  return Object.freeze({
    schema: 1, source: SOURCE, cliVersion: CLI_VERSION,
    runtimeProtocol: Object.freeze({ name: "ZCode Protocol", version: 1 }),
    accountBasis: "native-credential-presence", accountType, accounts: Object.freeze(accounts),
  })
}

/** Global owner of installation discovery and the stock CLI's browser login.
 * Every observation gets a fresh owned HOME; invocation deliberately preserves the raw owner environment for
 * the per-Session instruction profile to bind. Credentials stay under the same native data root in both paths.
 */
export const make = Effect.gen(function* () {
  const global = yield* Global.Service
  const processes = yield* AppProcess.Service
  const environment = yield* Environment
  const layerScope = yield* Scope.Scope
  const owner = yield* Scope.fork(layerScope)
  const fixed = Object.freeze({ ...environment })
  const configured = fixed.ORCHESTRA_ZCODE_ACCOUNT_TYPE ?? "zai"
  const accountType = configured === "zai" || configured === "bigmodel" ? configured : undefined
  const root = path.join(global.data, "plugin-mode", "glm")
  const cwd = path.join(root, "observe")
  const configuredRoot = fixed.ZCODE_DATA_BASE_DIR ?? global.home
  const nativeDataRoot = absolute(configuredRoot) ? path.normalize(configuredRoot) : configuredRoot
  const env = Object.freeze({ ...fixed, ZCODE_DATA_BASE_DIR: nativeDataRoot })
  const valid = accountType !== undefined && absolute(root) && absolute(nativeDataRoot)
  const discovery = InstalledRuntime.resolve({
    name: "orchestra-zcode", executable: fixed.ORCHESTRA_ZCODE_EXECUTABLE, environment: env,
  })
  let closed = false
  let login: ExecutionHost.AccountPort | undefined
  yield* Effect.addFinalizer(() => Effect.sync(() => { closed = true }))

  const invocation: Interface["invocation"] = Effect.gen(function* () {
    if (closed || !valid) return undefined
    const installed = yield* discovery
    if (installed.status !== "installed") return undefined
    return yield* Effect.tryPromise(async () => {
      await fs.mkdir(cwd, { recursive: true, mode: 0o700 })
      if (!(await fs.lstat(cwd)).isDirectory() || await fs.realpath(cwd) !== cwd) return undefined
      return closed ? undefined : { executable: installed.executable, cwd, env: installed.env }
    }).pipe(Effect.catch(() => Effect.succeed(undefined)))
  })

  const observe: Interface["observe"] = Semaphore.makeUnsafe(1).withPermit(Effect.gen(function* () {
    const active = yield* invocation
    if (!active || closed || accountType === undefined) return undefined
    // The existing official browser-login adapter is Z.AI-specific. BigModel still observes its own native
    // credentials, but must not be offered an unrelated Z.AI authorization action.
    if (!login && accountType === "zai") {
      const stock = yield* InstalledRuntime.resolve({
        name: "zcode", executable: fixed.ORCHESTRA_ZCODE_CLI_EXECUTABLE, environment: env,
      })
      if (stock.status === "installed" && !closed)
        login = yield* ZCodeAccount.make({ executable: stock.executable, cwd, env: stock.env }).pipe(
          Effect.provideService(AppProcess.Service, processes), Effect.provideService(Scope.Scope, owner),
        )
    }
    const observed = yield* Effect.scoped(Effect.gen(function* () {
      const home = yield* Effect.acquireRelease(
        Effect.tryPromise(() => fs.mkdtemp(path.join(cwd, "home-"))),
        (directory) => Effect.promise(() => fs.rm(directory, { recursive: true, force: true })),
      )
      const personal = path.join(home, "personal-providers.json")
      yield* Effect.uninterruptible(Effect.tryPromise(async () => {
        await fs.mkdir(path.join(home, ".zcode", "cli"), { recursive: true, mode: 0o700 })
        await fs.writeFile(path.join(home, ".zcode", "cli", "config.json"), JSON.stringify({
          plugins: { enabled: false }, hooks: { enabled: false, events: {} }, features: { mcp: false },
        }) + "\n", { flag: "wx", mode: 0o600 })
        await fs.writeFile(personal, JSON.stringify({
          schemaVersion: 1, config: {
            providerConfigRules: { providerRules: [] },
            modelConfigRules: { providerModelRules: [], manualProviderModelRules: [] },
          },
        }) + "\n", { flag: "wx", mode: 0o600 })
      }))
      const raw = yield* CliObservation.read({
        executable: active.executable, cwd,
        env: { ...active.env, HOME: home, USERPROFILE: home, ZCODE_PERSONAL_PROVIDER_CONFIG_FILE: personal },
      }, ["observe"]).pipe(Effect.provideService(AppProcess.Service, processes))
      return raw === undefined ? undefined : decode(raw, accountType)
    }))
    return closed ? undefined : observed
  })).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause)
    ? Effect.failCause(cause).pipe(Effect.orDie)
    : Effect.succeed(undefined)))

  const account: ExecutionHost.AccountPort = {
    observe: Effect.gen(function* () {
      if (closed) return ExecutionHost.UNKNOWN_ACCOUNT
      const installed = yield* discovery
      if (closed) return ExecutionHost.UNKNOWN_ACCOUNT
      if (installed.status !== "installed") return installed.reason === "not-installed"
        ? { installation: "uninstalled", authentication: "unknown" } as const
        : ExecutionHost.UNKNOWN_ACCOUNT
      const observed = yield* observe
      if (closed) return ExecutionHost.UNKNOWN_ACCOUNT
      // A failed or incompatible native report cannot erase the independently observed installed file.
      return {
        installation: "installed",
        authentication: observed === undefined ? "unknown"
          : observed.accounts.some((item) => item.access.accountType === observed.accountType && item.authenticated)
            ? "signed-in" : "signed-out",
      } as const
    }),
    get login() { return closed ? "unsupported" : login?.login ?? "unsupported" },
    get signIn() { return closed ? undefined : login?.signIn },
  }
  return { account, accountType, observe, root, nativeDataRoot, invocation } satisfies Interface
})

export const node = makeGlobalNode({
  service: Service, layer: Layer.effect(Service, make), deps: [AppProcess.node, Global.node],
})

function record(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).every((key) => fields.includes(key))
}
function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512 && value.trim() === value &&
    !/[\x00-\x1f\x7f]/.test(value)
}
function positive(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}
function absolute(value: string) {
  return path.isAbsolute(value) && value.trim() === value && !/[\x00-\x1f\x7f]/.test(value)
}

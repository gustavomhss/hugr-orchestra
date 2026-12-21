export * as GeminiProductRuntime from "./product-runtime"

import path from "node:path"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { Global } from "@orchestra/core/global"
import { AppProcess } from "@orchestra/core/process"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { Context, Effect, Layer } from "effect"
import { GeminiRuntime } from "./runtime"

type Runtime = Effect.Success<ReturnType<typeof GeminiRuntime.make>>
export interface Interface {
  readonly account: ExecutionHost.AccountPort
  readonly inspect: Runtime["inspect"]
  readonly bind: Runtime["bind"]
  readonly root: string
}
export class Service extends Context.Service<Service, Interface>()("@orchestra/GeminiProductRuntime") {}
export const Environment = Context.Reference<Readonly<Record<string, string | undefined>>>(
  "@orchestra/GeminiProductRuntime/Environment", { defaultValue: () => process.env },
)

/** One global installation/account observation owner. Native HOME retains the vendor's
 * supported sign-in; each turn derives a bound owned workspace without copying credentials. */
export const make = Effect.gen(function* () {
  const global = yield* Global.Service
  const environment = yield* Environment
  const env = { ...environment, AGY_CLI_DISABLE_AUTO_UPDATE: "true" }
  const runtime = yield* GeminiRuntime.make({
    executable: environment.ORCHESTRA_GEMINI_EXECUTABLE,
    cwd: global.home,
    env,
  })
  return {
    account: runtime.account,
    inspect: runtime.inspect,
    bind: runtime.bind,
    root: path.join(global.data, "plugin-mode", "gemini"),
  } satisfies Interface
})

export const node = makeGlobalNode({
  service: Service, layer: Layer.effect(Service, make), deps: [AppProcess.node, Global.node],
})

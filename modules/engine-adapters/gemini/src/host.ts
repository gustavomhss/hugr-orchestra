export * as GeminiHost from "./host"

import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import type { Host } from "@orchestra/core/host"
import { Location } from "@orchestra/core/location"
import type { ModelV2 } from "@orchestra/core/model"
import { ModelExecutionOptions } from "@orchestra/core/model-execution-options"
import { AppProcess } from "@orchestra/core/process"
import { ProviderV2 } from "@orchestra/core/provider"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { LLMError, TransportReason } from "@orchestra/llm"
import { Effect, Stream } from "effect"
import { GeminiProductRuntime } from "./product-runtime"
import { GeminiRuntime } from "./runtime"
import { GeminiTurn } from "./turn"

export const ID = "gemini"
export const STATE_KEY = "gemini"
const CAPABILITIES = ["stream", "cancel", "session-identity", "context-delivery", "resume",
  "orchestra-tools", "model-selection"] as const

/** The product owns native account/configuration discovery and this factory's composition.
 * Authentication is observed by the requested managed setup; it is not guessed before that setup. */
export function make(
  account: ExecutionHost.AccountPort,
  providerID: ProviderV2.ID,
  execution?: { readonly runtime: GeminiProductRuntime.Interface; readonly directory: string; readonly processes: AppProcess.Interface },
): ExecutionHost.Interface {
  const governed = ExecutionHost.governedPlaybookGate()
  return {
    id: ID, stateKey: STATE_KEY, providerID, account,
    capabilities: { documented: execution ? CAPABILITIES : [], qualified: execution ? CAPABILITIES : [] },
    describeModel: (input) => Effect.gen(function* () {
      if (!execution) return unavailable()
      // Runtime readiness is separate from choosing a model. Every actual turn still
      // requires an exact canonical identity and native ACP confirmation before prompting.
      if (!input.ref) return ready(yield* execution.runtime.inspect) ? { status: "ready" } as const : unavailable()
      if (input.ref?.providerID === providerID && input.ref.variant !== undefined)
        return { status: "unsupported", reason: "host-options-unsupported" } as const
      const selected = selection(input.ref, providerID)
      if (!selected || !input.model || input.model.providerID !== providerID || input.model.id !== input.ref?.id)
        return { status: "unsupported", reason: "host-model-unsupported" } as const
      if (!input.model.enabled) return unavailable()
      const options = yield* ModelExecutionOptions.selectVariant(input.model, input.ref?.variant).pipe(
        Effect.flatMap((value) => ModelExecutionOptions.options(value.model, value.variant).pipe(
          Effect.map((options) => ({ ...options, variant: value.variant?.id })),
        )),
        Effect.catch(() => Effect.succeed(undefined)),
      )
      if (!options || options.variant !== undefined || options.generation !== undefined ||
          Object.keys(options.providerOptions).length !== 0 ||
          Object.keys(input.model.request.headers).length !== 0 || Object.keys(input.model.request.body).length !== 0)
        return { status: "unsupported", reason: "host-options-unsupported" } as const
      const observed = yield* execution.runtime.inspect
      return ready(observed) ? { status: "ready" } as const : unavailable()
    }),
    stream: (turn) => {
      if (!execution) return Stream.fail(failure("The native Gemini runtime was not supplied by this embedding"))
      return Stream.unwrap(Effect.gen(function* () {
        const observed = yield* execution.runtime.inspect
        if (!ready(observed)) return yield* Effect.fail(new Error(
          "Install Antigravity CLI 1.5.29 and configure native account authentication with strict permissions before starting this turn",
        ))
        const mapping = selection(turn.model, providerID)
        if (!mapping) return yield* Effect.fail(new Error("The selected Google model or options are unavailable in Gemini"))
        const stored = yield* turn.state.get
        if (stored !== undefined && (!stored || typeof stored !== "object" || Array.isArray(stored)))
          return yield* Effect.fail(new Error("The existing Gemini Session metadata is invalid"))
        if (stored && "pendingDelivery" in stored && stored.pendingDelivery !== undefined)
          return yield* Effect.fail(new Error("Gemini delivery outcome is unresolved; refusing to replay"))
        const sessionRoot = path.join(execution.runtime.root, "sessions",
          createHash("sha256").update(JSON.stringify([turn.session.id, execution.directory])).digest("hex"))
        const workspace = path.join(sessionRoot, "workspace")
        yield* Effect.tryPromise(async () => {
          await fs.mkdir(workspace, { recursive: true, mode: 0o700 })
          if (!(await fs.lstat(workspace)).isDirectory() || await fs.realpath(workspace) !== workspace)
            throw new Error("The owned Gemini workspace is unavailable")
        })
        const invocation = yield* execution.runtime.bind({ cwd: workspace, coreSessionID: turn.session.id })
        return GeminiTurn.streamWithTools(turn, {
          ...invocation,
          mapping,
          instructionProfile: { root: path.join(sessionRoot, "profiles"), mode: "managed", coreWorkspace: execution.directory },
        }, governed)
      })).pipe(
        Stream.provideService(AppProcess.Service, execution.processes),
        Stream.mapError((error) => failure(error instanceof Error ? error.message : "Gemini execution failed")),
      )
    },
  }
}

/** Exact identity mapping only. The real ACP setup must advertise and confirm this value
 * before prompting. No aliases, display-name matching, first-option choice or variant inference. */
export function selection(ref: ModelV2.Ref | undefined, providerID: ProviderV2.ID) {
  if (providerID !== ProviderV2.ID.google || !ref || ref.providerID !== providerID || ref.variant !== undefined ||
      !ref.id.trim() || ref.id.length > 512 || ref.id !== ref.id.trim() || /[\x00-\x1f\x7f]/.test(ref.id)) return undefined
  return { canonical: { ...ref }, native: { model: ref.id } }
}

function ready(observed: Effect.Success<GeminiProductRuntime.Interface["inspect"]>) {
  return observed.account.installation === "installed" && observed.version === GeminiRuntime.SUPPORTED_VERSION &&
    observed.policy === "configured"
}
function unavailable() { return { status: "unavailable", reason: "host-unavailable" } as const }
function failure(message: string) {
  return new LLMError({ module: "GeminiHost", method: "stream", reason: new TransportReason({ message }) })
}

const product = Effect.gen(function* () {
  const runtime = yield* GeminiProductRuntime.Service
  const location = yield* Location.Service
  const processes = yield* AppProcess.Service
  return make(runtime.account, ProviderV2.ID.google, { runtime, directory: location.directory, processes })
})
export const registration = { make: product, deps: [GeminiProductRuntime.node, Location.node, AppProcess.node] } as const
export const services: Host.Contribution = { id: "engine-gemini", nodes: [GeminiProductRuntime.node] }

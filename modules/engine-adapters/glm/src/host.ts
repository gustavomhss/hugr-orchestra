export * as ZCodeHost from "./host"

import { createHash, randomBytes } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import type { Host } from "@orchestra/core/host"
import { Location } from "@orchestra/core/location"
import { ModelExecutionOptions } from "@orchestra/core/model-execution-options"
import type { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { AppProcess } from "@orchestra/core/process"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { LLMError, TransportReason } from "@orchestra/llm"
import { Effect, Stream } from "effect"
import { ZCodeRuntime } from "./runtime"
import { ZCodeTurn } from "./turn"

export const ID = "glm"
export const STATE_KEY = "zcode"
const CAPABILITIES = ["stream", "cancel", "session-identity", "context-delivery", "resume",
  "orchestra-tools", "model-selection", "reasoning-selection"] as const
// Explicit catalog/native translations for the pinned official Coding Plan baseline; no case-folded guessing.
const NATIVE_MODELS: Readonly<Record<string, string>> = {
  "glm-5.4": "GLM-5.4",
  "glm-5.3": "GLM-5.3",
  "glm-5.3-flash": "GLM-5.3-Flash",
}

/** A missing composition stays unavailable for old private embeddings. Product registration always supplies the
 * native standalone runtime. Native model calls, credentials and request authentication remain inside ZCode. */
export function make(
  account: ExecutionHost.AccountPort,
  providerID: ProviderV2.ID,
  execution?: { readonly runtime: ZCodeRuntime.Interface; readonly directory: string; readonly processes: AppProcess.Interface },
): ExecutionHost.Interface {
  const governed = ExecutionHost.governedPlaybookGate()
  return {
    id: ID,
    stateKey: STATE_KEY,
    providerID,
    account,
    capabilities: { documented: execution ? CAPABILITIES : [], qualified: execution ? CAPABILITIES : [] },
    describeModel: (input) => Effect.gen(function* () {
      if (!execution) return unavailable()
      let resolvedRef = input.ref
      if (input.ref) {
        if (input.ref.providerID !== providerID || !input.model || input.model.providerID !== providerID ||
            input.model.id !== input.ref.id)
          return { status: "unsupported", reason: "host-model-unsupported" } as const
        if (!input.model.enabled) return unavailable()
        const selected = yield* ModelExecutionOptions.selectVariant(input.model, input.ref.variant).pipe(
          Effect.flatMap((value) => ModelExecutionOptions.options(value.model, value.variant).pipe(
            Effect.map((options) => ({ ...options, variant: value.variant?.id })),
          )),
          Effect.catch(() => Effect.succeed(undefined)),
        )
        if (!selected || selected.generation !== undefined || Object.keys(selected.providerOptions).length !== 0)
          return { status: "unsupported", reason: "host-options-unsupported" } as const
        resolvedRef = { ...input.ref, ...(selected.variant === undefined ? {} : { variant: selected.variant }) }
      }
      const observed = yield* execution.runtime.observe
      if (!observed) return unavailable()
      const accounts = observed.accounts.filter((item) => item.access.accountType === execution.runtime.accountType && item.authenticated)
      if (!accounts.length) return unavailable()
      if (!input.ref) return accounts.some((account) => account.models.some((model) =>
        model.supportsText && model.supportsToolCall &&
        accounts.filter((candidate) => candidate.models.some((item) =>
          item.modelId === model.modelId && item.supportsText && item.supportsToolCall)).length === 1))
          ? { status: "ready" } as const : unavailable()
      return uniqueSelection(resolvedRef!, providerID, accounts)
        ? { status: "ready" } as const
        : { status: "unsupported", reason: "host-model-unsupported" } as const
    }),
    stream: (turn) => {
      if (!execution) return Stream.fail(failure("The native ZCode runtime was not supplied by this embedding"))
      return Stream.unwrap(Effect.gen(function* () {
        const invocation = yield* execution.runtime.invocation
        const observed = yield* execution.runtime.observe
        if (!invocation || !observed)
          return yield* Effect.fail(new Error("Install the supported Orchestra ZCode runtime and refresh Plugin Mode"))
        const accounts = observed.accounts.filter((item) => item.access.accountType === execution.runtime.accountType && item.authenticated)
        if (!accounts.length)
          return yield* Effect.fail(new Error("Sign in to the selected ZCode Coding Plan account before starting this turn"))
        const selected = turn.model ? uniqueSelection(turn.model, providerID, accounts) : undefined
        if (!selected) return yield* Effect.fail(new Error("The selected GLM model or reasoning level is unavailable in ZCode"))
        const stored = yield* turn.state.get
        if (stored !== undefined && (!stored || typeof stored !== "object" || Array.isArray(stored)))
          return yield* Effect.fail(new Error("The existing GLM session metadata is invalid"))
        const previous = stored as Record<string, unknown> | undefined
        if (previous?.pendingDelivery !== undefined)
          return yield* Effect.fail(new Error("The previous GLM delivery remains unresolved; it will not be replayed"))
        if (previous?.sessionId !== undefined &&
            (typeof previous.sessionId !== "string" || !previous.sessionId.trim()))
          return yield* Effect.fail(new Error("The existing GLM native conversation identity is invalid"))
        const sessionId = typeof previous?.sessionId === "string" ? previous.sessionId : nativeSessionID(turn.session.id)
        const sessionRoot = path.join(execution.runtime.root, "sessions",
          createHash("sha256").update(JSON.stringify([turn.session.id, execution.directory])).digest("hex"))
        const workspace = path.join(sessionRoot, "workspace")
        // The native harness has an owned empty workspace. Core MCP keeps the canonical project's filesystem owner.
        yield* Effect.tryPromise(async () => {
          await fs.mkdir(workspace, { recursive: true, mode: 0o700 })
          if (!(await fs.lstat(workspace)).isDirectory() || await fs.realpath(workspace) !== workspace)
            throw new Error("The owned GLM workspace is unavailable")
        })
        return ZCodeTurn.streamWithTools(turn, {
          ...invocation,
          cwd: workspace,
          sessionId,
          clientId: "orchestra-plugin-mode",
          commandId: commandID(),
          issuedAt: Date.now(),
          ...(previous?.sessionId === undefined ? { draftCommandId: commandID() } : {}),
          workspace: { workspacePath: workspace, workspaceKey: workspace },
          selection: selected,
          requireRequestAttribution: true,
          instructionProfile: {
            configuration: "standalone",
            root: path.join(sessionRoot, "profiles"),
            storageRoot: path.join(sessionRoot, "storage"),
            sessionDatabase: path.join(sessionRoot, "sessions.sqlite"),
            personalProviderConfig: path.join(sessionRoot, "personal-provider.json"),
            nativeDataRoot: execution.runtime.nativeDataRoot,
            coreWorkspace: execution.directory,
            nativeExecutable: invocation.executable,
          },
        }, governed)
      })).pipe(
        Stream.provideService(AppProcess.Service, execution.processes),
        Stream.mapError((error) => failure(error instanceof Error ? error.message : "ZCode execution failed")),
      )
    },
  }
}

/** Explicit canonical/native mapping and advertised reasoning choices only; there is no API fallback. */
export function selection(
  ref: ModelV2.Ref,
  providerID: ProviderV2.ID,
  account: ZCodeRuntime.Observation["accounts"][number],
) {
  if (ref.providerID !== providerID || !account.authenticated) return undefined
  const nativeID = NATIVE_MODELS[ref.id] ?? ref.id
  const model = account.models.find((item) => item.modelId === nativeID && item.supportsText && item.supportsToolCall)
  if (!model) return undefined
  const level = ref.variant ?? model.reasoning.defaultLevel
  if (level === undefined ? model.reasoning.values.length !== 0 : !model.reasoning.values.includes(level)) return undefined
  const native = { providerId: account.providerId, modelId: model.modelId,
    ...(level === undefined ? {} : { options: { reasoningLevel: level } }) }
  return {
    mapping: { canonical: { ...ref }, native },
    available: [{ ref: native, ...(model.reasoning.values.length ? { reasoning: {
      levels: model.reasoning.values.map((value) => ({ value })),
      ...(model.reasoning.defaultLevel === undefined ? {} : { defaultLevel: model.reasoning.defaultLevel }),
    } } : {}) }],
  }
}

function unavailable() { return { status: "unavailable", reason: "host-unavailable" } as const }
function uniqueSelection(ref: ModelV2.Ref, providerID: ProviderV2.ID, accounts: ZCodeRuntime.Observation["accounts"]) {
  const candidates = accounts.flatMap((account) => {
    const candidate = selection(ref, providerID, account)
    return candidate ? [candidate] : []
  })
  return candidates.length === 1 ? candidates[0] : undefined
}

/** The pinned native command schema requires UUIDv7; Node bundles must not depend on Bun globals. */
export function commandID() {
  const bytes = randomBytes(16)
  bytes.writeUIntBE(Date.now(), 0, 6)
  bytes[6] = (bytes[6]! & 0x0f) | 0x70
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytes.toString("hex")
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-")
}

function failure(message: string) {
  return new LLMError({ module: "ZCodeHost", method: "stream", reason: new TransportReason({ message }) })
}

/** A stable native UUID names this Core Session; it never adopts the native CLI's most recent conversation. */
export function nativeSessionID(id: string) {
  const bytes = createHash("sha1").update("orchestra-plugin-mode-zcode\0").update(id).digest()
  bytes[6] = (bytes[6]! & 0x0f) | 0x50
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = bytes.subarray(0, 16).toString("hex")
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-")
}

const product = Effect.gen(function* () {
  const runtime = yield* ZCodeRuntime.Service
  const location = yield* Location.Service
  const processes = yield* AppProcess.Service
  const providerID = ProviderV2.ID.make(runtime.accountType === "bigmodel" ? "zhipuai-coding-plan" : "zai-coding-plan")
  return make(runtime.account, providerID, { runtime, directory: location.directory, processes })
})

export const registration = { make: product, deps: [ZCodeRuntime.node, Location.node, AppProcess.node] } as const
export const services: Host.Contribution = { id: "engine-glm", nodes: [ZCodeRuntime.node] }

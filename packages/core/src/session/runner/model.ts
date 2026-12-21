export * as SessionRunnerModel from "./model"

import { makeLocationNode } from "../../effect/app-node"
import { GenerationOptions, ProviderOptions, type Model } from "@orchestra/llm"
import { AnthropicMessages, Gemini, OpenAICompatibleChat, OpenAIResponses } from "@orchestra/llm/protocols"
import { Auth, type AnyRoute } from "@orchestra/llm/route"
import { Context, Effect, Layer, Schema } from "effect"
import { produce } from "immer"
import { registered, reconnect, resource } from "../../plugin/provider/chatgpt-plan"
import { Catalog } from "../../catalog"
import { Credential } from "../../credential"
import { Integration } from "../../integration"
import { ModelV2 } from "../../model"
import {
  ModelExecutionOptions,
  ModelUnavailableError,
  VariantUnavailableError,
  UnsupportedApiError,
} from "../../model-execution-options"

import { ProviderV2 } from "../../provider"
import { SessionSchema } from "../schema"
import { SessionSubagentModels } from "../subagent-models"

export { ModelUnavailableError, VariantUnavailableError, UnsupportedApiError }

const references = new WeakMap<Model, ModelV2.Ref>()
const prices = new WeakMap<Model, ReadonlyArray<ModelV2.Cost>>()

export const reference = (model: Model): ModelV2.Ref | undefined => references.get(model)

/** The catalog price list of a model this module resolved; empty for an embedded resolver's own models. */
export const pricing = (model: Model): ReadonlyArray<ModelV2.Cost> => prices.get(model) ?? []

/**
 * USD for one settled step under a price list (rates per million tokens). The tier whose context size the prompt
 * exceeds, the largest such, replaces the base rate; reasoning tokens bill at the output rate, as the earlier runtime billed them.
 */
export const estimate = (
  list: ReadonlyArray<ModelV2.Cost>,
  tokens: {
    readonly input: number
    readonly output: number
    readonly reasoning: number
    readonly cache: { readonly read: number; readonly write: number }
  },
) => {
  if (![tokens.input, tokens.output, tokens.reasoning, tokens.cache.read, tokens.cache.write]
    .every((value) => Number.isSafeInteger(value) && value >= 0)) return undefined
  const prompt = tokens.input + tokens.cache.read + tokens.cache.write
  if (!Number.isSafeInteger(prompt)) return undefined
  const tier = list
    .filter((item) => item.tier !== undefined && prompt > item.tier.size)
    .toSorted((a, b) => (b.tier?.size ?? 0) - (a.tier?.size ?? 0))[0]
  const rate = tier ?? list.find((item) => item.tier === undefined)
  if (!rate || ![rate.input, rate.output, rate.cache.read, rate.cache.write]
    .every((value) => Number.isFinite(value) && value >= 0)) return undefined
  const total =
    (tokens.input * rate.input +
      (tokens.output + tokens.reasoning) * rate.output +
      tokens.cache.read * rate.cache.read +
      tokens.cache.write * rate.cache.write) /
    1_000_000
  return Number.isFinite(total) ? total : undefined
}

/** Numeric compatibility view. New accounting uses estimate so an unavailable rate is not a measured zero. */
export const cost = (list: ReadonlyArray<ModelV2.Cost>, tokens: Parameters<typeof estimate>[1]) => estimate(list, tokens) ?? 0

/** Captures catalog identity before transport/deployment lowering, including for embedded resolvers. */
export const withReference = (model: Model, ref: ModelV2.Ref): Model => {
  references.set(
    model,
    ModelV2.Ref.make({
      id: ref.id,
      providerID: ref.providerID,
      ...(ref.variant === undefined ? {} : { variant: ref.variant }),
    }),
  )
  return model
}

export class ModelNotSelectedError extends Schema.TaggedErrorClass<ModelNotSelectedError>()(
  "SessionRunnerModel.ModelNotSelectedError",
  {
    sessionID: SessionSchema.ID,
  },
) {
  override get message() {
    return `No model is available for session ${this.sessionID}`
  }
}

export type Error =
  | SessionSubagentModels.Error
  | ModelNotSelectedError
  | ModelUnavailableError
  | VariantUnavailableError
  | UnsupportedApiError
  | Integration.AuthorizationError
  | Credential.InheritedError

export interface Interface {
  readonly resolve: (session: SessionSchema.Info) => Effect.Effect<Model, Error>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/SessionRunnerModel") {}

/** Test or embedding seam for supplying a model resolver directly. */
export const layerWith = (resolve: Interface["resolve"]) => Layer.succeed(Service, Service.of({ resolve }))

/** The headers every provider call of a Session carries, so the provider keeps the Session's calls on one affinity. */
export const sessionHeaders = (model: Model, sessionID: string, parentID?: string) => ({
  "x-session-affinity": sessionID,
  "X-Session-Id": sessionID,
  ...(parentID ? { "x-parent-session-id": parentID } : {}),
  // OpenCode Go refuses a call without its own session header (400 MissingSessionID); Zen takes the same header.
  ...(model.provider === "opencode" || model.provider === "opencode-go" ? { "x-opencode-session": sessionID } : {}),
})

const apiKey = (model: ModelV2.Info, credential?: Credential.Value) => {
  if (credential?.type === "key") return Auth.value(credential.key)
  if (credential?.type === "oauth") return Auth.value(credential.access)
  const value = model.request.body.apiKey ?? model.api.settings?.apiKey
  if (typeof value === "string") return Auth.value(value)
}

const withDefaults = (
  model: ModelV2.Info,
  route: AnyRoute,
  generation: GenerationOptions | undefined,
  providerOptions: ProviderOptions,
) => {
  const body = model.request.body
  const httpBody = Object.hasOwn(body, "apiKey")
    ? Object.fromEntries(Object.entries(body).filter(([key]) => key !== "apiKey"))
    : body
  return route.with({
    provider: model.providerID,
    endpoint: model.api.url === undefined ? undefined : { baseURL: model.api.url },
    headers: model.request.headers,
    http: { body: httpBody },
    limits: {
      context: model.limit.context,
      ...(model.limit.input === undefined ? {} : { input: model.limit.input }),
      output: model.limit.output,
    },
    generation,
    providerOptions,
  })
}

const apiName = (model: ModelV2.Info) =>
  model.api.type === "aisdk" ? `${model.api.type}:${model.api.package}` : model.api.type

export const fromCatalogModel = (
  model: ModelV2.Info,
  credential?: Credential.Value,
  variant?: ModelV2.Info["variants"][number],
): Effect.Effect<Model, UnsupportedApiError | ModelUnavailableError> =>
  Effect.gen(function* () {
    const options = yield* ModelExecutionOptions.options(model, variant)
    const resolved =
      credential?.type !== "key" || credential.metadata === undefined
        ? model
        : produce(model, (draft) => {
            Object.assign(draft.request.body, credential.metadata)
          })
    yield* ModelExecutionOptions.validateBody(resolved)
    if (credential?.type === "oauth" && (resolved.providerID === ProviderV2.ID.openai ||
      credential.methodID === "chatgpt-browser" || credential.methodID === "chatgpt-headless")) {
      const refuse = (cause: string) => new ModelUnavailableError({ providerID: model.providerID, modelID: model.id, cause })
      if (!registered(credential.metadata)) return yield* refuse(reconnect)
      if (resolved.providerID !== ProviderV2.ID.openai || resolved.api.type !== "aisdk" ||
        resolved.api.package !== "@ai-sdk/openai" || (resolved.api.url && resolved.api.url.replace(/\/$/, "") !== resource))
        return yield* refuse("ChatGPT plan usage requires the OpenAI Responses endpoint")
      if (options.generation?.maxTokens !== undefined)
        return yield* refuse("ChatGPT plan usage cannot enforce maxTokens")
      if (!Array.isArray(credential.metadata?.models) || !credential.metadata.models.includes(resolved.api.id))
        return yield* refuse("Model unavailable for this ChatGPT account")
      const plan = withDefaults(resolved, OpenAIResponses.chatGPTRoute, options.generation, options.providerOptions)
        .with({ endpoint: { baseURL: resource }, auth: Auth.bearer(Auth.value(credential.access)) })
        .model({ id: resolved.api.id })
      return withReference(plan, model)
    }
    const key = apiKey(resolved, credential)
    if (resolved.api.type === "aisdk" && resolved.api.package === "@ai-sdk/openai") {
      return yield* Effect.succeed(
        withDefaults(resolved, OpenAIResponses.route, options.generation, options.providerOptions)
          .with({ auth: key === undefined ? Auth.none : Auth.bearer(key) })
          .model({ id: resolved.api.id }),
      ).pipe(Effect.map((value) => withPrices(withReference(value, model), model)))
    }
    if (resolved.api.type === "aisdk" && resolved.api.package === "@ai-sdk/anthropic") {
      return yield* Effect.succeed(
        withDefaults(resolved, AnthropicMessages.route, options.generation, options.providerOptions)
          .with({ auth: key === undefined ? Auth.none : Auth.header("x-api-key", key) })
          .model({ id: resolved.api.id }),
      ).pipe(Effect.map((value) => withPrices(withReference(value, model), model)))
    }
    if (resolved.api.type === "aisdk" && resolved.api.package === "@ai-sdk/google") {
      return yield* Effect.succeed(
        withDefaults(resolved, Gemini.route, options.generation, options.providerOptions)
          .with({ auth: key === undefined ? Auth.none : credential?.type === "oauth" ? Auth.bearer(key) : Auth.header("x-goog-api-key", key) })
          .model({ id: resolved.api.id }),
      ).pipe(Effect.map((value) => withPrices(withReference(value, model), model)))
    }
    if (openAICompatible(resolved)) {
      return yield* Effect.succeed(
        withDefaults(resolved, OpenAICompatibleChat.route, options.generation, options.providerOptions)
          .with({ auth: key === undefined ? Auth.none : Auth.bearer(key) })
          .model({ id: resolved.api.id }),
      ).pipe(Effect.map((value) => withPrices(withReference(value, model), model)))
    }
    return yield* Effect.fail(
      new UnsupportedApiError({
        providerID: resolved.providerID,
        modelID: resolved.id,
        api: apiName(resolved),
      }),
    )
  })

const withPrices = (value: Model, model: ModelV2.Info) => {
  prices.set(value, model.cost)
  return value
}

export const resolve = (session: SessionSchema.Info, model: ModelV2.Info, credential?: Credential.Value) =>
  ModelExecutionOptions.selectVariant(model, session.model?.variant).pipe(
    Effect.flatMap((selected) => fromCatalogModel(selected.model, credential, selected.variant)),
    Effect.map((value) =>
      withReference(value, { id: model.id, providerID: model.providerID, variant: session.model?.variant }),
    ),
  )

export const supported = ModelExecutionOptions.supported

const openAICompatible = ModelExecutionOptions.openAICompatible

/** Resolves models from the catalog belonging to the current Location runtime. */
export const locationLayer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const catalog = yield* Catalog.Service
    const integrations = yield* Integration.Service
    const policies = yield* SessionSubagentModels.Service
    return Service.of({
      resolve: Effect.fn("SessionRunnerModel.resolve")(function* (session) {
        // Location plugins populate and filter the catalog asynchronously during layer startup.
        const ceilings = yield* policies.forSession(session.id)
        if (session.model && !SessionSubagentModels.permits(ceilings, session.model))
          return yield* new SessionSubagentModels.ModelDeniedError({
            sessionID: session.id,
            model: session.model,
            reason: "not-allowed",
          })
        const candidates = (yield* catalog.model.available()).filter((model) =>
          SessionSubagentModels.permits(ceilings, model),
        )
        const defaultModel = session.model || candidates.length === 0 ? undefined : yield* catalog.model.default()
        const selected = session.model
          ? candidates.find((model) => model.providerID === session.model?.providerID && model.id === session.model.id)
          : (candidates.find(
              (model) =>
                model.providerID === defaultModel?.providerID && model.id === defaultModel.id && supported(model),
            ) ?? candidates.find(supported))
        if (!selected && session.model)
          return yield* new ModelUnavailableError({
            providerID: session.model.providerID,
            modelID: session.model.id,
          })
        if (!selected) return yield* new ModelNotSelectedError({ sessionID: session.id })
        return yield* resolve(session, selected, yield* credential(catalog, integrations, selected))
      }),
    })
  }),
)

/**
 * The credential a catalog model runs with: a virtual provider's own credential connection, else the provider's
 * active connection. Also used to run a model outside any Session (the Atlas screen's one-shot model calls).
 */
export const credential = Effect.fn("SessionRunnerModel.credential")(function* (
  catalog: Catalog.Interface,
  integrations: Integration.Interface,
  selected: ModelV2.Info,
) {
  const provider = yield* catalog.provider.get(selected.providerID)
  const virtual = Catalog.parseVirtualID(selected.providerID)
  const baseID = virtual?.base ?? selected.providerID
  const fallback = provider?.integrationID ?? Integration.ID.make(baseID)
  if (virtual) {
    const connection = (yield* integrations.get(Integration.ID.make(baseID)))?.connections.find(
      (item) => item.type === "credential" && item.id === virtual.credentialID,
    )
    if (!connection)
      return yield* new ModelUnavailableError({
        providerID: selected.providerID,
        modelID: selected.id,
        cause: `credential ${virtual.credentialID} not found`,
      })
    return yield* integrations.connection.resolve(connection)
  }
  const connection = yield* integrations.connection.active(fallback)
  return connection ? yield* integrations.connection.resolve(connection) : undefined
})

export const node = makeLocationNode({
  service: Service,
  layer: locationLayer,
  deps: [Catalog.node, Integration.node, SessionSubagentModels.node],
})

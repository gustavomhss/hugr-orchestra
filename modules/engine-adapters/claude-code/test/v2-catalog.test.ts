import { expect, test } from "bun:test"
import type { Catalog } from "@orchestra/core/catalog"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Config } from "@orchestra/core/config"
import { CatalogAvailability } from "@orchestra/core/host/catalog-availability"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { type Context, Effect, Layer, Stream } from "effect"
import { ClaudeCodeSDK } from "../src/sdk"
import { ClaudeCodeHost } from "../src/v2/host"
import { ClaudeCodeCatalog } from "../src/v2/catalog"

// Claude mode lists Anthropic through the signed-in binary, with no API key and no ordinary connection.

const provider = ProviderV2.Info.empty(ProviderV2.ID.anthropic)
const model = (id: string, enabled = true) => ({ ...ModelV2.Info.empty(provider.id, ModelV2.ID.make(id)), enabled })
const unsupported = { ...model("unsupported"), request: { headers: {}, body: {}, variant: "other" },
  variants: [{ id: ModelV2.VariantID.make("other"), headers: {}, body: {} }] }
const models = [model("opus", false), unsupported, model("sonnet"), model("haiku")]
const catalog = (anthropic: ProviderV2.Info | undefined = provider) =>
  ({
    provider: { get: () => Effect.succeed(anthropic) },
    model: {
      get: (_provider: string, id: string) => Effect.succeed(models.find((item) => item.id === id)),
      all: () => Effect.succeed(models),
    },
  }) as unknown as Catalog.Interface

function resolve(input: { info: object; signedIn?: boolean; catalog?: Catalog.Interface; otherHosts?: readonly ExecutionHost.Interface[]; omitClaude?: boolean }) {
  const config = Layer.succeed(
    Config.Service,
    Config.Service.of({ entries: () => Effect.succeed([{ type: "document", info: input.info } as unknown as Config.Entry]) }),
  )
  const account = Layer.succeed(
    ClaudeCodeAccount.Service,
    ClaudeCodeAccount.Service.of({
      account: Effect.succeed({ signedIn: input.signedIn ?? true }),
      startLogin: Effect.never,
      sendCode: () => Effect.succeed(false),
    }),
  )
  const sdk = Layer.succeed(ClaudeCodeSDK.Service, ClaudeCodeSDK.Service.of({
    query: () => { throw new Error("Catalog discovery must not start an SDK query") },
  }))
  const hosts = Layer.effect(ExecutionHost.Service, ClaudeCodeHost.make.pipe(
    Effect.provide(Layer.mergeAll(sdk, account)),
    Effect.provideService(ClaudeCodeSDK.Environment, {}),
    Effect.map((host) => ExecutionHost.of([...(input.omitClaude ? [] : [host]), ...(input.otherHosts ?? [])])),
  ))
  const locations = Layer.succeed(LocationServiceMap.Service, { get: () => Layer.mergeAll(config, hosts) } as unknown as Context.Service.Shape<typeof LocationServiceMap.Service>)
  const location = Layer.succeed(Location.Service, { directory: "/project" } as unknown as Location.Interface)
  return Effect.runPromise(
    Effect.gen(function* () {
      const target = input.catalog ?? catalog()
      const additional = yield* CatalogAvailability.AdditionalProviders
      const preferred = yield* CatalogAvailability.DefaultModel
      const additionalModels = yield* CatalogAvailability.AdditionalModels
      return {
        providers: (yield* additional(target).pipe(Effect.provide(location))).map((item) => item.api.settings),
        models: (yield* additionalModels(target).pipe(Effect.provide(location)))?.map((item) => String(item.id)),
        model: (yield* preferred(target).pipe(Effect.provide(location)))?.id as string | undefined,
      }
    }).pipe(Effect.provide(ClaudeCodeCatalog.layer.pipe(Layer.provideMerge(Layer.mergeAll(locations, account))))),
  )
}

test("Claude mode lists Anthropic through the execution host and defaults to the first enabled model", async () => {
  expect(await resolve({ info: { agents: { maestro: { engine: "claude-code" } } } })).toEqual({
    providers: [{ executionHost: "claude-code" }],
    models: ["sonnet", "haiku"],
    model: "sonnet",
  })
})

test("the configured Maestro or default model wins when it is an enabled Anthropic model", async () => {
  const maestro = { agents: { maestro: { engine: "claude-code", model: "anthropic/haiku" } }, model: "anthropic/sonnet" }
  expect((await resolve({ info: maestro })).model).toBe("haiku")
  expect((await resolve({ info: { agents: { maestro: { engine: "claude-code" } }, model: "anthropic/haiku" } })).model).toBe("haiku")
  // A disabled or foreign model falls back to the first enabled Anthropic one.
  expect((await resolve({ info: { agents: { maestro: { engine: "claude-code", model: "anthropic/opus" } } } })).model).toBe("sonnet")
  expect((await resolve({ info: { agents: { maestro: { engine: "claude-code" } }, model: "openai/gpt" } })).model).toBe("sonnet")
})

test("nothing is advertised outside Claude mode, when signed out, or when Anthropic is disabled", async () => {
  const off = { providers: [], models: [], model: undefined }
  expect(await resolve({ info: { agents: { maestro: { engine: "orchestra" } } } })).toEqual(off)
  expect(await resolve({ info: {} })).toEqual(off)
  expect(await resolve({ info: { agents: { maestro: { engine: "claude-code" } } }, signedIn: false })).toEqual(off)
  expect(
    await resolve({
      info: { agents: { maestro: { engine: "claude-code" } } },
      catalog: catalog({ ...provider, disabled: true } as ProviderV2.Info),
    }),
  ).toEqual(off)
})

test("the registry, not a provider-specific catalog hook, selects the primary host and exact eligible models", async () => {
  const qualified: ExecutionHost.QualificationProfile = {
    documented: ["stream", "cancel", "session-identity", "context-delivery"],
    qualified: ["stream", "cancel", "session-identity", "context-delivery"],
  }
  const other: ExecutionHost.Interface = {
    id: "fixture-other", stateKey: "fixtureOther", providerID: provider.id, capabilities: qualified,
    describeModel: ({ ref }) => Effect.succeed(ref?.id === "haiku"
      ? { status: "ready" } : { status: "unsupported", reason: "host-model-unsupported" }),
    stream: () => Stream.empty,
  }
  const info = { agents: { maestro: { engine: other.id, model: "anthropic/sonnet" } } }
  expect(await resolve({ info, signedIn: false, otherHosts: [other] })).toEqual({
    providers: [{ executionHost: other.id }], models: ["haiku"], model: "haiku",
  })
  expect(await resolve({ info, otherHosts: [{ ...other, capabilities: undefined }] })).toEqual({
    providers: [], models: [], model: undefined,
  })
  expect(await resolve({ info, otherHosts: [] })).toEqual({ providers: [], models: [], model: undefined })
  expect(await resolve({ info: { agents: { maestro: { engine: "claude-code" } } }, omitClaude: true, otherHosts: [other] }))
    .toEqual({ providers: [], models: [], model: undefined })
})

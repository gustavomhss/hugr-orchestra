import { describe, expect } from "bun:test"
import { GenerationOptions, LLM, ToolDefinition } from "@orchestra/llm"
import { LLMClient, RequestExecutor } from "@orchestra/llm/route"
import { DateTime, Effect, Layer, Schema } from "effect"
import { Headers } from "effect/unstable/http"
import { Credential } from "@orchestra/core/credential"
import { Integration } from "@orchestra/core/integration"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { ProjectV2 } from "@orchestra/core/project"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionV2 } from "@orchestra/core/session"
import { AbsolutePath } from "@orchestra/core/schema"
import { it } from "./lib/effect"

type Api =
  | {
      readonly type: "aisdk"
      readonly package: string
      readonly url?: string
      readonly settings?: Record<string, unknown>
    }
  | { readonly type: "native"; readonly url?: string; readonly settings: Record<string, unknown> }

const model = (api: Api, variants: ModelV2.Info["variants"] = []) =>
  ModelV2.Info.make({
    id: ModelV2.ID.make("test-model"),
    providerID: ProviderV2.ID.make("test-provider"),
    name: "Test model",
    api: { id: ModelV2.ID.make("api-test-model"), ...api },
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    request: {
      headers: { "x-test": "header" },
      body: { apiKey: "secret", custom_extension: { enabled: true } },
    },
    variants,
    time: { released: 0 },
    cost: [],
    status: "active",
    enabled: true,
    limit: { context: 100, output: 20 },
  })

describe("SessionRunnerModel", () => {
  it.live("lowers canonical generation temperature zero to real HTTP and preserves omitted defaults", () =>
    Effect.gen(function* () {
      const captured: Array<Record<string, unknown>> = []
      const server = yield* Effect.acquireRelease(Effect.sync(() => Bun.serve({ port: 0, async fetch(request) {
        captured.push(Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown))(await request.json()))
        return new Response('data: {"id":"test","choices":[{"index":0,"delta":{"content":"Hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
          { headers: { "Content-Type": "text/event-stream" } })
      } })), (server) => Effect.promise(() => server.stop(true)))
      yield* Effect.forEach([undefined, { temperature: 0 }], (generation) => Effect.gen(function* () {
        const resolved = yield* SessionRunnerModel.fromCatalogModel(model({
          type: "aisdk", package: "@ai-sdk/openai-compatible", url: `${server.url.origin}/v1`,
          settings: generation === undefined ? {} : { generation },
        }))
        if (generation === undefined) expect(resolved.route.defaults.generation).toBeUndefined()
        yield* LLMClient.generate(LLM.request({ model: resolved, prompt: "Hello" })).pipe(
          Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer))),
        )
      }))
      expect(captured).toHaveLength(2)
      expect(Object.hasOwn(captured[0], "temperature")).toBe(false)
      expect(captured[1].temperature).toBe(0)
    }),
  )

  it.effect("rejects invalid generation settings with typed model-resolution failure", () =>
    Effect.gen(function* () {
      for (const generation of ["0", null, { temperature: "0" }, { temperature: 0, typo: true }]) {
        const failure = yield* SessionRunnerModel.fromCatalogModel(model({
          type: "aisdk", package: "@ai-sdk/openai-compatible", url: "https://compatible.example/v1", settings: { generation },
        })).pipe(Effect.flip)
        expect(failure).toMatchObject({ _tag: "SessionRunnerModel.ModelUnavailableError", providerID: "test-provider", modelID: "test-model",
          cause: "Invalid api.settings.generation: expected canonical GenerationOptions" })
      }
    }),
  )

  it.effect("generation settings do not permit protocol-owned http body overlays", () =>
    Effect.gen(function* () {
      const catalog = model({ type: "aisdk", package: "@ai-sdk/openai-compatible", url: "https://compatible.example/v1",
        settings: { generation: { temperature: 0 } } })
      const failure = yield* SessionRunnerModel.fromCatalogModel(ModelV2.Info.make({ ...catalog,
        request: { headers: {}, body: { temperature: 0.5 } },
      })).pipe(Effect.flip)
      expect(failure).toMatchObject({ _tag: "SessionRunnerModel.ModelUnavailableError",
        cause: expect.stringContaining("temperature") })
    }),
  )

  it.live("never overrides the configured user agent, free Zen models included", () =>
    Effect.gen(function* () {
      const captured: Array<{ userAgent: string | null; custom: string | null; auth: string | null }> = []
      const server = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            port: 0,
            fetch: (request) => {
              captured.push({
                userAgent: request.headers.get("user-agent"),
                custom: request.headers.get("x-test"),
                auth: request.headers.get("authorization"),
              })
              return new Response(
                'data: {"id":"test","choices":[{"index":0,"delta":{"content":"Hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
                { headers: { "Content-Type": "text/event-stream" } },
              )
            },
          }),
        ),
        (server) => Effect.promise(() => server.stop(true)),
      )
      const free = { input: 0, output: 0, cache: { read: 0, write: 0 } }
      const cases = [
        { providerID: "opencode", cost: [free], expected: "orchestra/config" },
        { providerID: "opencode#credential", cost: [free], expected: "orchestra/config" },
        { providerID: "openrouter", cost: [free], expected: "orchestra/config" },
      ]
      yield* Effect.forEach(cases, (item) =>
        Effect.gen(function* () {
          const catalog = ModelV2.Info.make({
            ...model({ type: "aisdk", package: "@ai-sdk/openai-compatible", url: `${server.url.origin}/v1` }),
            providerID: ProviderV2.ID.make(item.providerID),
            cost: item.cost,
            request: { headers: { "user-agent": "orchestra/config", "x-test": "header" }, body: { apiKey: "public" } },
            variants: [
              { id: ModelV2.VariantID.make("custom"), headers: { "USER-AGENT": "orchestra/config" }, body: {} },
            ],
          })
          const resolved = yield* SessionRunnerModel.resolve(
            SessionV2.Info.make({
              id: SessionV2.ID.make("ses_free_variant"),
              projectID: ProjectV2.ID.global,
              title: "test",
              model: { id: catalog.id, providerID: catalog.providerID, variant: ModelV2.VariantID.make("custom") },
              cost: 0,
              tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
              time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
              location: { directory: AbsolutePath.make("/project") },
            }),
            catalog,
          )
          yield* LLMClient.generate(LLM.request({ model: resolved, prompt: "Hello" })).pipe(
            Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer))),
          )
          expect(captured.at(-1)).toEqual({ userAgent: item.expected, custom: "header", auth: "Bearer public" })
          expect(catalog.request.headers["user-agent"]).toBe("orchestra/config")
        }),
      )
      expect(captured).toHaveLength(cases.length)
    }),
  )

  it.effect("adds the Zen session header only for Zen and Go models", () =>
    Effect.gen(function* () {
      const headers = (providerID: string) =>
        SessionRunnerModel.fromCatalogModel(
          ModelV2.Info.make({ ...model({ type: "aisdk", package: "@ai-sdk/openai-compatible", url: "https://gateway.test/v1" }), providerID: ProviderV2.ID.make(providerID) }),
        ).pipe(Effect.map((resolved) => SessionRunnerModel.sessionHeaders(resolved, "ses_1", "ses_0")))
      const affinity = { "x-session-affinity": "ses_1", "X-Session-Id": "ses_1", "x-parent-session-id": "ses_0" }
      expect(yield* headers("opencode")).toEqual({ ...affinity, "x-opencode-session": "ses_1" })
      expect(yield* headers("opencode-go")).toEqual({ ...affinity, "x-opencode-session": "ses_1" })
      expect(yield* headers("openrouter")).toEqual(affinity)
    }),
  )

  it.effect("maps catalog OpenAI AI SDK models into native Responses routes", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }),
      )

      expect(resolved).toMatchObject({ id: "api-test-model", provider: "test-provider" })
      expect(resolved.route).toMatchObject({
        id: "openai-responses",
        endpoint: { baseURL: "https://openai.example/v1" },
        defaults: {
          headers: { "x-test": "header" },
          limits: { context: 100, output: 20 },
          http: { body: { custom_extension: { enabled: true } } },
        },
      })
    }),
  )

  it.effect("carries the catalog model's input limit and price list onto the resolved model", () =>
    Effect.gen(function* () {
      const info = ModelV2.Info.make({
        ...model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }),
        limit: { context: 100, input: 80, output: 20 },
        cost: [{ input: 3, output: 15, cache: { read: 0.3, write: 3.75 } }],
      })
      const resolved = yield* SessionRunnerModel.fromCatalogModel(info)

      expect(resolved.route).toMatchObject({ defaults: { limits: { context: 100, input: 80, output: 20 } } })
      expect(SessionRunnerModel.pricing(resolved)).toEqual(info.cost)
    }),
  )

  it.effect("prices a step per million tokens, bills reasoning at the output rate and picks the tier by prompt size", () =>
    Effect.sync(() => {
      const list = [
        { input: 3, output: 15, cache: { read: 0.3, write: 3.75 } },
        { tier: { type: "context" as const, size: 200_000 }, input: 6, output: 22.5, cache: { read: 0.6, write: 7.5 } },
      ]
      const tokens = { input: 1000, output: 400, reasoning: 100, cache: { read: 2000, write: 0 } }

      expect(SessionRunnerModel.cost(list, tokens)).toBeCloseTo((1000 * 3 + 500 * 15 + 2000 * 0.3) / 1e6, 10)
      expect(SessionRunnerModel.cost([], tokens)).toBe(0)
      expect(SessionRunnerModel.estimate([], tokens)).toBeUndefined()
      expect(SessionRunnerModel.estimate([list[1]!], tokens)).toBeUndefined()
      expect(SessionRunnerModel.estimate([{ input: 0, output: 0, cache: { read: 0, write: 0 } }], tokens)).toBe(0)
      const long = { ...tokens, input: 250_000 }
      expect(SessionRunnerModel.cost(list, long)).toBeCloseTo((250_000 * 6 + 500 * 22.5 + 2000 * 0.6) / 1e6, 10)
      expect(SessionRunnerModel.estimate([list[1]!], long)).toBeCloseTo(SessionRunnerModel.cost(list, long), 10)
    }),
  )

  it.effect("keeps catalog apiKey credentials out of provider JSON", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }),
      )
      const prepared = yield* LLMClient.prepare(LLM.request({ model: resolved, prompt: "Hello" }))

      expect(JSON.stringify(prepared.body)).not.toContain("apiKey")
      expect(JSON.stringify(prepared.body)).not.toContain("secret")
    }),
  )

  it.effect("uses merged API settings for OpenAI-compatible auth and request defaults", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        ModelV2.Info.make({
          ...model({
            type: "aisdk",
            package: "@ai-sdk/openai-compatible",
            url: "https://compatible.example/v1",
            settings: { apiKey: "settings-secret", compatibility: "strict" },
          }),
          request: { headers: {}, body: {} },
        }),
      )
      const request = LLM.request({ model: resolved, prompt: "Hello" })
      const headers = yield* resolved.route.auth.apply({
        request,
        method: "POST",
        url: "https://compatible.example/v1/chat/completions",
        body: "{}",
        headers: Headers.empty,
      })

      expect(headers.authorization).toBe("Bearer settings-secret")
      expect(resolved.route.defaults.http?.body).toEqual({})
    }),
  )

  it.effect("overlays selected OpenAI Session variant bodies", () =>
    Effect.gen(function* () {
      const catalog = model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }, [
        {
          id: ModelV2.VariantID.make("high"),
          headers: { "x-variant": "high" },
          generation: GenerationOptions.make({ temperature: 0.2 }),
          body: {
            store: false,
            service_tier: "priority",
            reasoning: { effort: "high" },
          },
        },
      ])
      const session = SessionV2.Info.make({
        id: SessionV2.ID.make("ses_model_variant"),
        projectID: ProjectV2.ID.global,
        title: "test",
        model: {
          id: catalog.id,
          providerID: catalog.providerID,
          variant: ModelV2.VariantID.make("high"),
        },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
        location: { directory: AbsolutePath.make("/project") },
      })

      const resolved = yield* SessionRunnerModel.resolve(session, catalog)

      expect(resolved.route.defaults.headers).toMatchObject({ "x-test": "header", "x-variant": "high" })
      expect(resolved.route.defaults.http?.body).toEqual({
        custom_extension: { enabled: true },
        store: false,
        service_tier: "priority",
        reasoning: { effort: "high" },
      })
      expect(resolved.route.defaults.generation).toMatchObject({ temperature: 0.2 })
    }),
  )

  it.effect("overlays selected OpenAI-compatible Session variant bodies", () =>
    Effect.gen(function* () {
      const catalog = model(
        { type: "aisdk", package: "@ai-sdk/openai-compatible", url: "https://compatible.example/v1" },
        [
          {
            id: ModelV2.VariantID.make("high"),
            headers: {},
            body: { store: false, reasoning_effort: "high" },
          },
        ],
      )
      const session = SessionV2.Info.make({
        id: SessionV2.ID.make("ses_compatible_variant"),
        projectID: ProjectV2.ID.global,
        title: "test",
        model: { id: catalog.id, providerID: catalog.providerID, variant: ModelV2.VariantID.make("high") },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
        location: { directory: AbsolutePath.make("/project") },
      })

      const resolved = yield* SessionRunnerModel.resolve(session, catalog)

      expect(resolved.route.defaults.http?.body).toEqual({
        custom_extension: { enabled: true },
        store: false,
        reasoning_effort: "high",
      })
    }),
  )

  it.effect("rejects an explicit unavailable Session variant during model resolution", () =>
    Effect.gen(function* () {
      const catalog = model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" })
      const session = SessionV2.Info.make({
        id: SessionV2.ID.make("ses_model_variant_unavailable"),
        projectID: ProjectV2.ID.global,
        title: "test",
        model: {
          id: catalog.id,
          providerID: catalog.providerID,
          variant: ModelV2.VariantID.make("unknown"),
        },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
        location: { directory: AbsolutePath.make("/project") },
      })

      const failure = yield* SessionRunnerModel.resolve(session, catalog).pipe(Effect.flip)

      expect(failure).toMatchObject({
        _tag: "SessionRunnerModel.VariantUnavailableError",
        providerID: "test-provider",
        modelID: "test-model",
        variant: "unknown",
      })
      expect(failure.message).toBe("Variant unavailable for test-provider/test-model: unknown")
    }),
  )

  it.effect("lowers selected Anthropic Session variant provider options outside body overlays", () =>
    Effect.gen(function* () {
      const catalog = model({ type: "aisdk", package: "@ai-sdk/anthropic", url: "https://anthropic.example/v1" }, [
        {
          id: ModelV2.VariantID.make("high"),
          headers: {},
          body: {},
          providerOptions: { anthropic: { thinking: { type: "enabled", budget_tokens: 12000 } } },
        },
      ])
      const session = SessionV2.Info.make({
        id: SessionV2.ID.make("ses_anthropic_variant"),
        projectID: ProjectV2.ID.global,
        title: "test",
        model: { id: catalog.id, providerID: catalog.providerID, variant: ModelV2.VariantID.make("high") },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
        location: { directory: AbsolutePath.make("/project") },
      })

      const resolved = yield* SessionRunnerModel.resolve(session, catalog)

      expect(resolved.route.defaults.http?.body).toEqual({
        custom_extension: { enabled: true },
      })
      expect(resolved.route.defaults.providerOptions).toEqual({
        anthropic: { thinking: { type: "enabled", budget_tokens: 12000 } },
      })
    }),
  )

  it.effect("maps catalog OpenRouter AI SDK models into the OpenAI-compatible chat route", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        model({ type: "aisdk", package: "@openrouter/ai-sdk-provider", url: "https://openrouter.ai/api/v1" }),
      )

      expect(resolved.route).toMatchObject({
        id: "openai-compatible-chat",
        endpoint: { baseURL: "https://openrouter.ai/api/v1" },
      })
    }),
  )

  it.effect("maps catalog Anthropic AI SDK models into native routes", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        model({ type: "aisdk", package: "@ai-sdk/anthropic", url: "https://anthropic.example/v1" }),
      )

      expect(resolved.route).toMatchObject({
        id: "anthropic-messages",
        endpoint: { baseURL: "https://anthropic.example/v1" },
      })
    }),
  )

  it.effect("uses resolved credentials for bearer auth", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        ModelV2.Info.make({
          ...model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }),
          request: { headers: {}, body: {} },
        }),
        Credential.Key.make({ type: "key", key: "secret" }),
      )
      const request = LLM.request({ model: resolved, prompt: "Hello" })
      const headers = yield* resolved.route.auth.apply({
        request,
        method: "POST",
        url: "https://openai.example/v1/responses",
        body: "{}",
        headers: Headers.empty,
      })

      expect(headers.authorization).toBe("Bearer secret")
    }),
  )

  it.effect("prefers stored credentials over configured auth", () =>
    Effect.gen(function* () {
      const credential = Credential.Key.make({ type: "key", key: "stored-secret", metadata: { tenant: "work" } })
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        ModelV2.Info.make({
          ...model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }),
          request: { headers: {}, body: { apiKey: "configured-secret" } },
        }),
        credential,
      )
      const headers = yield* resolved.route.auth.apply({
        request: LLM.request({ model: resolved, prompt: "Hello" }),
        method: "POST",
        url: "https://openai.example/v1/responses",
        body: "{}",
        headers: Headers.empty,
      })

      expect(headers.authorization).toBe("Bearer stored-secret")
      expect(resolved.route.defaults.http?.body).toEqual({ tenant: "work" })
    }),
  )

  it.effect("selects plan transport only for consented ChatGPT grants and only on the public endpoint", () =>
    Effect.gen(function* () {
      const catalog = ModelV2.Info.make({
        ...model({ type: "aisdk", package: "@ai-sdk/openai" }),
        providerID: ProviderV2.ID.openai, request: { headers: {}, body: {} },
      })
      const plan = Credential.OAuth.make({
        type: "oauth", methodID: Integration.MethodID.make("chatgpt-browser"), access: "dummy-access",
        refresh: "dummy-refresh", expires: Date.now() + 60_000,
        metadata: { grant: "chatgpt.tokens.use.direct", subject: "test", clientID: "oaiapp_test", models: ["api-test-model"] },
      })
      const resolved = yield* SessionRunnerModel.fromCatalogModel(catalog, plan)
      expect(resolved.route.id).toBe("openai-chatgpt-plan")
      const prepared = yield* LLMClient.prepare(LLM.request({
        model: resolved, system: "Stay on task", prompt: "Hello",
        tools: [ToolDefinition.make({ name: "read", description: "Read file", inputSchema: { type: "object" } })],
      }))
      expect(prepared.body).toMatchObject({ store: false, stream: true, instructions: "Stay on task",
        tools: [{ type: "namespace", name: "orchestra", tools: [{ type: "function", name: "read" }] }] })
      expect(JSON.stringify(prepared.body)).not.toContain("dummy-access")
      expect(JSON.stringify(prepared.body)).not.toContain('"role":"system"')
      const limited = yield* LLMClient.prepare(LLM.request({ model: resolved, prompt: "Hello",
        generation: { maxTokens: 4096 } })).pipe(Effect.flip)
      expect(String(limited)).toContain("maxTokens")
      for (const metadata of [undefined, { ...plan.metadata, models: ["unavailable"] }]) {
        yield* SessionRunnerModel.fromCatalogModel(catalog, Credential.OAuth.make({ ...plan, metadata })).pipe(Effect.flip)
      }
      yield* SessionRunnerModel.fromCatalogModel(ModelV2.Info.make({ ...catalog,
        api: { ...catalog.api, url: "https://other.example/v1" } }), plan).pipe(Effect.flip)
      const paid = yield* SessionRunnerModel.fromCatalogModel(catalog, Credential.Key.make({ type: "key", key: "dummy-key" }))
      expect(paid.route.id).toBe("openai-responses")
    }),
  )

  it.effect("does not project OAuth account metadata into the request body", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        ModelV2.Info.make({
          ...model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }),
          request: { headers: {}, body: {} },
        }),
        Credential.OAuth.make({
          type: "oauth",
          methodID: Integration.MethodID.make("device"),
          access: "secret",
          refresh: "refresh",
          expires: Date.now() + 60_000,
          metadata: { server: "https://console.example", orgID: "org_123" },
        }),
      )

      expect(resolved.route.defaults.http?.body).toEqual({})
    }),
  )

  it.live("routes Gemini through the native HTTP stream with the resolved API key and generation settings", () =>
    Effect.gen(function* () {
      const captured: Array<{ url: string; key: string | null; authorization: string | null; body: unknown }> = []
      const server = yield* Effect.acquireRelease(
        Effect.sync(() => Bun.serve({
          port: 0,
          async fetch(request) {
            captured.push({ url: request.url, key: request.headers.get("x-goog-api-key"),
              authorization: request.headers.get("authorization"), body: await request.json() })
            return new Response('data: {"candidates":[{"content":{"role":"model","parts":[{"text":"Gemini reply"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":2,"totalTokenCount":6}}\n\n',
              { headers: { "Content-Type": "text/event-stream" } })
          },
        })),
        (server) => Effect.promise(() => server.stop(true)),
      )
      const catalog = model({
        type: "aisdk", package: "@ai-sdk/google", url: `${server.url.origin}/v1beta`,
        settings: { generation: { temperature: 0, maxTokens: 12 } },
      })
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        ModelV2.Info.make({ ...catalog, request: { headers: {}, body: { apiKey: "configured-test-key" } } }),
        Credential.Key.make({ type: "key", key: "stored-test-key" }),
      )
      expect(SessionRunnerModel.supported(catalog)).toBe(true)
      const result = yield* LLMClient.generate(LLM.request({ model: resolved, prompt: "Hello" })).pipe(
        Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer))),
      )
      expect(result.text).toBe("Gemini reply")
      expect(result.finishReason).toBe("stop")
      expect(result.usage).toMatchObject({ inputTokens: 4, outputTokens: 2, totalTokens: 6 })
      expect(captured).toEqual([{
        url: `${server.url.origin}/v1beta/models/api-test-model:streamGenerateContent?alt=sse`,
        key: "stored-test-key",
        authorization: null,
        body: {
          contents: [{ role: "user", parts: [{ text: "Hello" }] }],
          generationConfig: { maxOutputTokens: 12, temperature: 0 },
        },
      }])
    }),
  )

  it.effect("rejects catalog APIs without a native route", () =>
    Effect.gen(function* () {
      const failure = yield* SessionRunnerModel.fromCatalogModel(
        model({ type: "aisdk", package: "@ai-sdk/google-vertex", url: "https://vertex.example/v1" }),
      ).pipe(Effect.flip)

      expect(failure).toMatchObject({
        _tag: "SessionRunnerModel.UnsupportedApiError",
        providerID: "test-provider",
        modelID: "test-model",
        api: "aisdk:@ai-sdk/google-vertex",
      })
      expect(failure.message).toBe("Unsupported API for test-provider/test-model: aisdk:@ai-sdk/google-vertex")
    }),
  )

  it.effect("reports whether a catalog model has a supported native route", () =>
    Effect.sync(() => {
      expect(
        SessionRunnerModel.supported(
          model({ type: "aisdk", package: "@ai-sdk/openai", url: "https://openai.example/v1" }),
        ),
      ).toBe(true)
      expect(
        SessionRunnerModel.supported(
          model({ type: "aisdk", package: "@ai-sdk/google", url: "https://google.example/v1" }),
        ),
      ).toBe(true)
      expect(
        SessionRunnerModel.supported(
          model({ type: "aisdk", package: "@ai-sdk/google-vertex", url: "https://vertex.example/v1" }),
        ),
      ).toBe(false)
      expect(
        SessionRunnerModel.supported(
          model({ type: "aisdk", package: "@openrouter/ai-sdk-provider", url: "https://openrouter.ai/api/v1" }),
        ),
      ).toBe(true)
      expect(
        SessionRunnerModel.supported(model({ type: "aisdk", package: "@openrouter/ai-sdk-provider" })),
      ).toBe(false)
      expect(SessionRunnerModel.supported(model({ type: "native", settings: {} }))).toBe(false)
      expect(
        SessionRunnerModel.supported(model({ type: "native", url: "https://native.example/v1", settings: {} })),
      ).toBe(true)
    }),
  )

  it.effect("maps a native catalog model with an endpoint to the OpenAI-compatible chat route", () =>
    Effect.gen(function* () {
      const resolved = yield* SessionRunnerModel.fromCatalogModel(
        model({ type: "native", url: "https://native.example/v1", settings: {} }),
      )

      expect(resolved.route).toMatchObject({
        id: "openai-compatible-chat",
        endpoint: { baseURL: "https://native.example/v1" },
      })
    }),
  )
})

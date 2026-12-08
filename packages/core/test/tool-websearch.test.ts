import { beforeEach, describe, expect, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/unstable/http"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { PermissionV2 } from "@orchestra/core/permission"
import { SessionV2 } from "@orchestra/core/session"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { WebSearchTool } from "@orchestra/core/tool/websearch"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { testEffect } from "./lib/effect"
import { toolIdentity, executeTool, settleTool, toolDefinitions } from "./lib/tool"

const sessionID = SessionV2.ID.make("ses_websearch_test")
const payload = (text: string) =>
  JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    result: { content: [{ type: "text", text }] },
  })

describe("WebSearchTool provider selection", () => {
  test("rejects out-of-range numeric controls", () => {
    const decode = Schema.decodeUnknownSync(WebSearchTool.Input)
    expect(() => decode({ query: "x", numResults: 0 })).toThrow()
    expect(() => decode({ query: "" })).toThrow()
    expect(() => decode({ query: "x".repeat(WebSearchTool.MAX_QUERY_CHARACTERS + 1) })).toThrow()
    expect(decode({ query: "x".repeat(WebSearchTool.MAX_QUERY_CHARACTERS) }).query).toHaveLength(WebSearchTool.MAX_QUERY_CHARACTERS)
    expect(() => decode({ query: "x", numResults: WebSearchTool.MAX_NUM_RESULTS + 1 })).toThrow()
    expect(() => decode({ query: "x", contextMaxCharacters: WebSearchTool.MAX_CONTEXT_CHARACTERS + 1 })).toThrow()
  })
  test("selects a stable provider per session", () => {
    expect(WebSearchTool.selectProvider(sessionID)).toBe(WebSearchTool.selectProvider(sessionID))
  })

  test("supports an explicit operational override", () => {
    expect(WebSearchTool.selectProvider(sessionID, { enableExa: false, enableParallel: false }, "parallel")).toBe(
      "parallel",
    )
    expect(WebSearchTool.selectProvider(sessionID, { enableExa: false, enableParallel: false }, "exa")).toBe("exa")
  })

  test("prefers Parallel when both explicit flags are enabled", () => {
    expect(WebSearchTool.selectProvider(sessionID, { enableExa: true, enableParallel: true })).toBe("parallel")
  })

  test("prefers Exa when only its explicit flag is enabled", () => {
    expect(WebSearchTool.selectProvider(sessionID, { enableExa: true, enableParallel: false })).toBe("exa")
  })
})

describe("WebSearchTool MCP response parser", () => {
  test("parses plain JSON-RPC responses", async () => {
    expect(await Effect.runPromise(WebSearchTool.parseResponse(payload("search results")))).toBe("search results")
  })

  test("parses SSE JSON-RPC responses and ignores non-JSON frames", async () => {
    expect(
      await Effect.runPromise(
        WebSearchTool.parseResponse(`data: [DONE]\nevent: message\ndata: ${payload("search results")}\n\n`),
      ),
    ).toBe("search results")
  })
})

interface Request {
  readonly url: string
  readonly headers: Record<string, string>
  readonly body: unknown
}

const requests: Request[] = []
const assertions: PermissionV2.AssertInput[] = []
let denySearch = false
let responseBody = payload("search results")
let makeResponse = () => new Response(responseBody, { status: 200 })
let config: WebSearchTool.Config = { enableExa: false, enableParallel: false }

beforeEach(() => {
  denySearch = false
  responseBody = payload("search results")
  makeResponse = () => new Response(responseBody, { status: 200 })
})

const http = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.gen(function* () {
      const init = yield* Effect.serviceOption(FetchHttpClient.RequestInit)
      expect(init._tag).toBe("Some")
      if (init._tag === "Some") expect(init.value.redirect).toBe("manual")
      if (request.body._tag !== "Uint8Array") throw new Error(`Unexpected request body: ${request.body._tag}`)
      requests.push({
        url: request.url,
        headers: request.headers,
        body: JSON.parse(new TextDecoder().decode(request.body.body)),
      })
      return HttpClientResponse.fromWeb(request, makeResponse())
    }),
  ),
)
const permission = Layer.succeed(
  PermissionV2.Service,
  PermissionV2.Service.of({
    evaluate: () => Effect.die("unused permission evaluation"),
    authorize: () => Effect.die("unused permission authorization"),
    askExplicit: () => Effect.die("Native askExplicit is unavailable in this normal-path fixture"),
    assert: (input) => Effect.sync(() => assertions.push(input)).pipe(
      Effect.andThen(Effect.suspend(() => denySearch ? Effect.fail(new PermissionV2.BlockedError({ rules: [] })) : Effect.void)),
    ),
    ask: () => Effect.die("unused"),
    reply: () => Effect.die("unused"),
    cancelSession: () => Effect.void,
    get: () => Effect.die("unused"),
    forSession: () => Effect.die("unused"),
    list: () => Effect.die("unused"),
  }),
)
const websearchConfig = Layer.succeed(
  WebSearchTool.ConfigService,
  WebSearchTool.ConfigService.of({
    get provider() {
      return config.provider
    },
    get enableExa() {
      return config.enableExa
    },
    get enableParallel() {
      return config.enableParallel
    },
    get exaApiKey() {
      return config.exaApiKey
    },
    get parallelApiKey() {
      return config.parallelApiKey
    },
  }),
)
const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, WebSearchTool.configNode, WebSearchTool.node]),
    [
      [PermissionV2.node, permission],
      [LayerNodePlatform.httpClient, http],
      [WebSearchTool.configNode, websearchConfig],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    ],
  ),
)

describe("WebSearchTool registration", () => {
  it.effect("registers websearch, asserts query permission, and calls Exa", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      responseBody = payload("exa results")
      config = { provider: "exa", enableExa: false, enableParallel: false }
      const registry = yield* ToolRegistry.Service

      expect((yield* toolDefinitions(registry)).map((tool) => tool.name)).toEqual(["websearch"])
      expect(
        yield* executeTool(registry, {
          sessionID,
          ...toolIdentity,
          call: {
            type: "tool-call",
            id: "call-exa",
            name: "websearch",
            input: {
              query: "effect typescript",
              numResults: 3,
              livecrawl: "preferred",
              type: "fast",
              contextMaxCharacters: 2500,
            },
          },
        }),
      ).toEqual({ type: "text", value: "exa results" })
      expect(assertions).toMatchObject([
        {
          sessionID,
          action: "websearch",
          resources: ["effect typescript"],
          save: ["*"],
          metadata: {
            query: "effect typescript",
            numResults: 3,
            livecrawl: "preferred",
            type: "fast",
            contextMaxCharacters: 2500,
            provider: "exa",
          },
        },
      ])
      expect(requests).toEqual([
        {
          url: WebSearchTool.EXA_URL,
          headers: expect.any(Object),
          body: {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "web_search_exa",
              arguments: {
                query: "effect typescript",
                type: "fast",
                numResults: 3,
                livecrawl: "preferred",
                contextMaxCharacters: 2500,
              },
            },
          },
        },
      ])
    }),
  )

  it.effect("calls Parallel with a provider-local session ID and keeps bearer credentials out of output", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      responseBody = payload("parallel results")
      config = { provider: "parallel", enableExa: false, enableParallel: false, parallelApiKey: "parallel-secret" }
      const registry = yield* ToolRegistry.Service

      const settled = yield* settleTool(registry, {
        sessionID,
        ...toolIdentity,
        call: { type: "tool-call", id: "call-parallel", name: "websearch", input: { query: "effect layers" } },
      })

      expect(requests[0]).toMatchObject({
        url: WebSearchTool.PARALLEL_URL,
        headers: { authorization: "Bearer parallel-secret" },
        body: {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "web_search",
            arguments: { objective: "effect layers", search_queries: ["effect layers"], session_id: expect.stringMatching(/^[a-f0-9]{64}$/) },
          },
        },
      })
      expect(requests[0]?.body).not.toHaveProperty("params.arguments.model_name")
      expect(JSON.stringify(requests[0]?.body)).not.toContain(sessionID)
      expect(settled).toEqual({
        result: { type: "text", value: "parallel results" },
        output: {
          structured: { provider: "parallel", text: "parallel results" },
          content: [{ type: "text", text: "parallel results" }],
        },
      })
      expect(JSON.stringify(settled)).not.toContain("parallel-secret")
    }),
  )

  it.effect("sends an Exa credential in the authorization header and not in model output", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      responseBody = payload("credentialed exa results")
      config = { provider: "exa", enableExa: false, enableParallel: false, exaApiKey: "exa-secret" }
      const registry = yield* ToolRegistry.Service

      const settled = yield* settleTool(registry, {
        sessionID,
        ...toolIdentity,
        call: { type: "tool-call", id: "call-exa-key", name: "websearch", input: { query: "effect schema" } },
      })

      expect(requests[0]?.url).toBe(WebSearchTool.EXA_URL)
      expect(requests[0]?.headers.authorization).toBe("Bearer exa-secret")
      expect(JSON.stringify(requests[0]?.body)).not.toContain("exa-secret")
      expect(JSON.stringify(settled)).not.toContain("exa-secret")
    }),
  )

  it.effect("preserves Parallel grouping within a session without sharing identifiers across sessions", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      config = { provider: "parallel", enableExa: false, enableParallel: false }
      const registry = yield* ToolRegistry.Service
      const query = { query: "same query" }
      for (const [index, id] of [sessionID, sessionID, SessionV2.ID.make("ses_other_websearch_test")].entries()) {
        yield* executeTool(registry, {
          sessionID: id,
          ...toolIdentity,
          call: { type: "tool-call", id: `call-group-${index}`, name: "websearch", input: query },
        })
      }
      expect(requests).toHaveLength(3)
      expect(requests[0]?.body).toEqual(requests[1]?.body)
      expect(requests[0]?.body).not.toEqual(requests[2]?.body)
      expect(JSON.stringify(requests.map((request) => request.body))).not.toContain(sessionID)
      expect(JSON.stringify(requests[2]?.body)).not.toContain("ses_other_websearch_test")
    }),
  )

  it.effect("does not repeat private queries or credentials in provider failure output", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      config = { provider: "exa", enableExa: false, enableParallel: false, exaApiKey: "synthetic-private-key" }
      makeResponse = () => new Response("synthetic-private-key synthetic-private-query", { status: 503 })
      const registry = yield* ToolRegistry.Service
      const settled = yield* settleTool(registry, {
        sessionID,
        ...toolIdentity,
        call: { type: "tool-call", id: "call-private-error", name: "websearch", input: { query: "synthetic-private-query" } },
      })
      expect(settled.result).toEqual({ type: "error", value: "Unable to search the web" })
      expect(JSON.stringify(settled)).not.toContain("synthetic-private-key")
      expect(JSON.stringify(settled)).not.toContain("synthetic-private-query")
    }),
  )

  it.effect("permission refusal sends no request and keeps the canonical denial", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      denySearch = true
      config = { provider: "exa", enableExa: false, enableParallel: false }
      const registry = yield* ToolRegistry.Service
      const settled = yield* settleTool(registry, {
        sessionID, ...toolIdentity,
        call: { type: "tool-call", id: "call-denied-search", name: "websearch", input: { query: "private research" } },
      })
      expect(settled.result).toMatchObject({ type: "error", value: expect.stringContaining("permission rules deny") })
      expect(assertions).toHaveLength(1)
      expect(requests).toHaveLength(0)
    }),
  )

  it.effect("does not follow or expose a provider redirect", () =>
    Effect.gen(function* () {
      requests.length = 0
      config = { provider: "parallel", enableExa: false, enableParallel: false, parallelApiKey: "redirect-fixture-key" }
      makeResponse = () => new Response(null, { status: 307, headers: { location: "https://example.invalid/private-target" } })
      const registry = yield* ToolRegistry.Service
      const settled = yield* settleTool(registry, {
        sessionID, ...toolIdentity,
        call: { type: "tool-call", id: "call-redirect", name: "websearch", input: { query: "redirect-fixture-query" } },
      })
      expect(settled.result).toEqual({ type: "error", value: "Unable to search the web" })
      expect(requests).toHaveLength(1)
      expect(requests[0]?.url).toBe(WebSearchTool.PARALLEL_URL)
      expect(JSON.stringify(settled)).not.toContain("private-target")
      expect(JSON.stringify(settled)).not.toContain("redirect-fixture-key")
    }),
  )

  it.effect("redacts the selected credential even when the provider echoes it in a successful response", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      for (const provider of ["exa", "parallel"] as const) {
        config = { provider, enableExa: false, enableParallel: false, exaApiKey: "fixture-exa-key", parallelApiKey: "fixture-parallel-key" }
        responseBody = payload(provider === "exa" ? "answer fixture-exa-key" : "answer fixture-parallel-key")
        const settled = yield* settleTool(registry, {
          sessionID, ...toolIdentity,
          call: { type: "tool-call", id: `call-echo-${provider}`, name: "websearch", input: { query: "fixture" } },
        })
        expect(settled.result).toEqual({ type: "text", value: "answer [credential redacted]" })
        expect(JSON.stringify(settled)).not.toContain("fixture-exa-key")
        expect(JSON.stringify(settled)).not.toContain("fixture-parallel-key")
      }
    }),
  )

  it.effect("returns the legacy no-results fallback as concise model text", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      responseBody = ""
      config = { provider: "exa", enableExa: false, enableParallel: false }
      const registry = yield* ToolRegistry.Service

      expect(
        yield* executeTool(registry, {
          sessionID,
          ...toolIdentity,
          call: { type: "tool-call", id: "call-empty", name: "websearch", input: { query: "nothing" } },
        }),
      ).toEqual({ type: "text", value: WebSearchTool.NO_RESULTS })
    }),
  )

  it.effect("rejects oversized MCP response bodies", () =>
    Effect.gen(function* () {
      requests.length = 0
      assertions.length = 0
      let chunksRead = 0
      let cancelled = false
      makeResponse = () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              chunksRead++
              if (chunksRead === 10) throw new Error("response was not stopped at the byte limit")
              controller.enqueue(new Uint8Array(64 * 1024))
            },
            cancel() {
              cancelled = true
            },
          }),
          { status: 200 },
        )
      config = { provider: "exa", enableExa: false, enableParallel: false }
      const registry = yield* ToolRegistry.Service

      expect(
        yield* executeTool(registry, {
          sessionID,
          ...toolIdentity,
          call: { type: "tool-call", id: "call-large-response", name: "websearch", input: { query: "too much" } },
        }),
      ).toEqual({ type: "error", value: "Unable to search the web" })
      expect(chunksRead).toBeLessThan(10)
      expect(cancelled).toBe(true)
    }),
  )
})

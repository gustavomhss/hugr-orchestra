import { expect } from "bun:test"
import { LLMError } from "@orchestra/llm"
import { EventV2 } from "@orchestra/core/event"
import { SessionEvent } from "@orchestra/core/session/event"
import { LLMClient, RequestExecutor } from "@orchestra/llm/route"
import { Credential } from "@orchestra/core/credential"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { Cause, Deferred, Effect, Exit, Fiber, Layer, Schema } from "effect"
import { Harness } from "./session-runner-harness"

const fixture = { endpoint: "", executions: [] as string[] }
const models = SessionRunnerModel.layerWith(() => Effect.suspend(() => {
  if (!fixture.endpoint) return Effect.die("Missing loopback endpoint")
  return SessionRunnerModel.fromCatalogModel(ModelV2.Info.make({
    id: ModelV2.ID.make("gemini-catalog-fixture"),
    providerID: ProviderV2.ID.make("google"),
    name: "Gemini fixture",
    api: { type: "aisdk", package: "@ai-sdk/google", id: ModelV2.ID.make("gemini-wire-fixture"), url: fixture.endpoint },
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    request: { headers: {}, body: {} },
    variants: [],
    time: { released: 0 },
    cost: [],
    status: "active",
    enabled: true,
    limit: { context: 100_000, output: 1000 },
  }), Credential.Key.make({ type: "key", key: "fixture-key" }))
}))
const echo = Layer.effectDiscard(
  ToolRegistry.Service.use((registry) => registry.register({
    echo: Tool.make({
      description: "Echo text",
      input: Schema.Struct({ text: Schema.String }),
      output: Schema.Struct({ text: Schema.String }),
      toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
      execute: ({ text }) => Effect.sync(() => {
        fixture.executions.push(text)
        return { text }
      }),
    }),
  })),
)
const it = Harness.make({
  client: LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer)),
  models,
  echo,
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
})

it.live("Gemini native session executes a tool once and replays its signature and result over HTTP", () =>
  Effect.gen(function* () {
    const calls: Array<{ url: string; key: string | null; body: Record<string, unknown> }> = []
    const signature = "dG9vbC1zaWc="
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          calls.push({
            url: request.url,
            key: request.headers.get("x-goog-api-key"),
            body: Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown))(await request.json()),
          })
          if (calls.length > 2) return new Response("Unexpected provider turn", { status: 400 })
          const parts = calls.length === 1
            ? [{ functionCall: { name: "echo", args: { text: "hello" } }, thoughtSignature: signature }]
            : [{ text: "Done" }]
          const event = { candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }],
            usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 3, totalTokenCount: 13 } }
          return new Response(`data: ${JSON.stringify(event)}\n\n`, {
            headers: { "Content-Type": "text/event-stream" },
          })
        },
      })),
      (server) => Effect.promise(() => server.stop(true)),
    )
    fixture.endpoint = `${server.url.origin}/v1beta`
    fixture.executions.length = 0
    yield* Effect.addFinalizer(() => Effect.sync(() => {
      fixture.endpoint = ""
      fixture.executions.length = 0
    }))
    yield* Harness.setup
    const session = yield* SessionV2.Service
    yield* session.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Echo hello" }), resume: false })
    yield* session.resume(Harness.sessionID)

    expect(fixture.executions).toEqual(["hello"])
    expect(calls).toHaveLength(2)
    expect(calls.map(({ url, key }) => ({ url, key }))).toEqual(Array.from({ length: 2 }, () => ({
      url: `${fixture.endpoint}/models/gemini-wire-fixture:streamGenerateContent?alt=sse`, key: "fixture-key",
    })))
    expect(calls[0]?.body).toMatchObject({
      tools: [{ functionDeclarations: expect.arrayContaining([expect.objectContaining({ name: "echo" })]) }],
    })
    expect(calls[1]?.body).toMatchObject({
      contents: expect.arrayContaining([
        { role: "model", parts: [{ functionCall: { name: "echo", args: { text: "hello" } }, thoughtSignature: signature }] },
        { role: "user", parts: [{ functionResponse: { name: "echo", response: { name: "echo", content: "hello" } } }] },
      ]),
    })
    expect(yield* session.context(Harness.sessionID)).toMatchObject([
      { type: "user", text: "Echo hello" },
      { type: "assistant", finish: "tool-calls", content: [
        { type: "tool", name: "echo", state: { status: "completed", input: { text: "hello" },
          structured: { text: "hello" }, content: [{ type: "text", text: "hello" }] } },
      ] },
      { type: "assistant", finish: "stop", content: [{ type: "text", text: "Done" }] },
    ])
    expect(yield* session.active).toEqual(new Set())
  }),
)

// Exercise the real session and transport, changing only the loopback provider's response.
const setupResponse = (respond: (request: Request) => Response) => Effect.gen(function* () {
  const calls: string[] = []
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        calls.push(request.url)
        return respond(request)
      },
    })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  fixture.endpoint = `${server.url.origin}/v1beta`
  fixture.executions.length = 0
  yield* Effect.addFinalizer(() => Effect.sync(() => {
    fixture.endpoint = ""
    fixture.executions.length = 0
  }))
  yield* Harness.setup
  const session = yield* SessionV2.Service
  yield* session.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Use local provider" }), resume: false })
  return { session, calls }
})
const partialFrame = {
  candidates: [{ content: { role: "model", parts: [{ text: "partial" }] } }],
  usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 1 },
}
const partialSse = `data: ${JSON.stringify(partialFrame)}\n\n`
const streamHeaders = { "Content-Type": "text/event-stream" }

it.live("Gemini usage without a finish reason cannot settle a native session successfully", () =>
  Effect.gen(function* () {
    const { session, calls } = yield* setupResponse(() => new Response(partialSse, { headers: streamHeaders }))
    const error = yield* session.resume(Harness.sessionID).pipe(Effect.flip)
    expect(error).toBeInstanceOf(LLMError)
    if (!(error instanceof LLMError)) throw new Error("Expected typed provider error")
    expect(error.reason).toMatchObject({
      _tag: "InvalidProviderOutput",
      message: "Provider stream ended without a terminal finish event",
    })
    expect(calls).toHaveLength(1)
    expect(fixture.executions).toEqual([])
    expect(yield* session.context(Harness.sessionID)).toMatchObject([
      { type: "user" },
      { type: "assistant", finish: "error",
        error: { message: expect.stringContaining("without a terminal finish") },
        content: [{ type: "text", text: "partial" }] },
    ])
    expect(yield* session.active).toEqual(new Set())
  }),
)

it.live("Gemini authentication rejection fails once and redacts echoed credentials", () =>
  Effect.gen(function* () {
    const { session, calls } = yield* setupResponse((request) =>
      new Response(JSON.stringify({ error: { message: `Invalid credential ${request.headers.get("x-goog-api-key")}` } }), {
        status: 401, headers: { "Content-Type": "application/json" },
      }),
    )
    const error = yield* session.resume(Harness.sessionID).pipe(Effect.flip)
    expect(error).toBeInstanceOf(LLMError)
    if (!(error instanceof LLMError)) throw new Error("Expected typed authentication failure")
    expect(error.reason).toMatchObject({ _tag: "Authentication", kind: "invalid" })
    expect(error.message).toContain("HTTP 401")
    expect(JSON.stringify(error.reason)).not.toContain("fixture-key")
    expect(calls).toHaveLength(1)
    expect(fixture.executions).toEqual([])
    const context = yield* session.context(Harness.sessionID)
    expect(context).toMatchObject([
      { type: "user" },
      { type: "assistant", finish: "error", error: { message: expect.stringContaining("HTTP 401") } },
    ])
    expect(JSON.stringify(context)).not.toContain("fixture-key")
    expect(yield* session.active).toEqual(new Set())
  }),
)

it.live("Gemini Stop interrupts a live HTTP stream and preserves partial output without continuing", () =>
  Effect.gen(function* () {
    const { session, calls } = yield* setupResponse(() => new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(partialSse))
        },
      }), { headers: streamHeaders },
    ))
    const consumed = yield* Deferred.make<void>()
    const events = yield* EventV2.Service
    const unlisten = yield* events.listen((event) =>
      Schema.is(SessionEvent.Text.Delta)(event) && event.data.sessionID === Harness.sessionID && event.data.delta === "partial"
        ? Deferred.succeed(consumed, undefined).pipe(Effect.asVoid)
        : Effect.void,
    )
    yield* Effect.addFinalizer(() => unlisten)
    const run = yield* session.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
    yield* Deferred.await(consumed).pipe(Effect.timeout("10 seconds"))
    expect(yield* session.active).toEqual(new Set([Harness.sessionID]))
    yield* session.interrupt(Harness.sessionID)
    const exit = yield* Fiber.join(run)
    expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true)
    expect(calls).toHaveLength(1)
    expect(fixture.executions).toEqual([])
    expect(yield* session.context(Harness.sessionID)).toMatchObject([
      { type: "user" },
      { type: "assistant", finish: "error", error: { message: "Provider turn interrupted" },
        content: [{ type: "text", text: "partial" }] },
    ])
    expect(yield* session.active).toEqual(new Set())
  }),
)

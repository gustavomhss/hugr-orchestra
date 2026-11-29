# @orchestra/llm

Schema-first LLM core. One typed request, response, event and tool language; provider differences live in adapters (protocols, routes, providers), not in calling code. Core's Session runner uses it for every model turn. For the product view of models and providers see [models](../../docs/guides/models.md).

## Who uses it

`packages/core` (Session runner, tool safety), `modules/maestro`, `modules/continuity`, `modules/engine-adapters` and `packages/server`.

## Quick start

```ts
import { Config, Effect, Layer } from "effect"
import { LLM, LLMClient } from "@orchestra/llm"
import { RequestExecutor } from "@orchestra/llm/route"
import { OpenAI } from "@orchestra/llm/providers"

const model = OpenAI.configure({ apiKey: Config.redacted("OPENAI_API_KEY") }).model("gpt-4o-mini")
const request = LLM.request({ model, system: "You are concise.", prompt: "Say hello.", generation: { maxTokens: 40 } })

const deps = RequestExecutor.fetchLayer
const program = Effect.gen(function* () {
  const response = yield* LLMClient.generate(request)
  console.log(response.text)
}).pipe(Effect.provide(Layer.mergeAll(deps, LLMClient.layer.pipe(Layer.provide(deps)))))
```

Use `LLMClient.stream(request)` for incremental `LLMEvent`s; the event shape is the same across all protocols. Provide `WebSocketExecutor.layer` as well for WebSocket routes. `example/tutorial.ts` is a longer walkthrough.

A fully consumed stream must end with a normalized `finish` or `provider-error` event. A truncated provider response fails instead of appearing complete; cancellation and partial downstream consumption retain their cancellation semantics. Protocols that emit their terminal event when the response ends remain supported.

WebSocket receive buffering is bounded to 128 messages. When a stalled consumer lets the queue overflow, the stream reports a transport failure and closes the socket with code 1011; frames are never silently dropped.

HTTP and WebSocket streams share `RequestAdmission` within an LLM client: eight active requests per provider, endpoint
origin and credential, with queues of up to 128 per identity and 1,024 total. The native runner supplies a host-owned
`RequestAdmission.Caller` for each Session: queued callers take turns, each caller retains FIFO order, and one caller
can queue at most sixteen requests by default. This identity does not split the credential quota and is never sent
to the provider. Requests without a caller retain ordinary FIFO order. Slots last through response consumption
and release on failure or cancellation. Queue overflow is an explicit admission error, before transport execution.
Authentication fingerprints stay private; diagnostics contain only aggregate counts. AWS request signatures and Session
affinity headers do not create separate quotas. Embedders can supply `RequestAdmission.Service` with `make(limits)` to share
one queue across client layers or choose measured deployment limits. Custom transports should use the runtime admission
service around their full stream, as the built-in transports do.

Retryable HTTP status failures respect the provider's complete `Retry-After` delay. Exponential backoff limits apply only
when the provider supplies no delay; consumed streams and uncertain side effects are never retried by this layer.

Request diagnostics also emit Effect-native metrics into the current `Metric.MetricRegistry`:

| Metric | Meaning and fixed attributes |
| --- | --- |
| `orchestra.llm.request.wait.duration` | Histogram in milliseconds (`time_unit=milliseconds`). `kind` is `capacity` for a queued admission, `rate_limit` for an HTTP rate-limit retry, or `provider_retry` for another retryable HTTP failure. `outcome` is `completed`, `cancelled`, or `failed`. |
| `orchestra.llm.provider.errors` | Counter for each HTTP error response (`source=http_status`), including each failed retry attempt, and each normalized provider-error event (`source=stream`). |

Wait durations record elapsed time when waiting ends, including partial waits on cancellation. They exclude identity
hashing, immediately admitted requests, response consumption, and a retry that was never scheduled. Queue rejection,
local validation, transport failure without a provider response, and caller cancellation do not count as provider errors.
HTTP failures propagated through the stream are counted only at the HTTP boundary. Metrics never label provider,
model, endpoint, request, credential, or Session identity; ambient metric attributes are cleared for these emissions.
Consumers can read `Metric.snapshot` or attach their Effect metric exporter to the same registry. Emitting metrics does
not change retry eligibility, retry limits, credential quotas, or caller fairness.

## Entry points

- `@orchestra/llm`: `LLM.request`, `LLMClient` (`generate`, `stream`, `prepare`), `Tool`, `ToolRuntime`, the canonical schema classes (`Message`, `Model`, `LLMEvent`, ...).
- `@orchestra/llm/route`: `Route`, `Auth`, `Endpoint`, `Framing`, `Protocol`, transports and `RequestExecutor`.
- `@orchestra/llm/providers` and `.../providers/<name>`: facades for OpenAI, Anthropic, Google, Amazon Bedrock, Azure, Cloudflare, GitHub Copilot, OpenRouter, xAI and generic OpenAI-compatible endpoints.
- `@orchestra/llm/protocols` and `.../protocols/<name>`: wire protocols (OpenAI Chat and Responses, Anthropic Messages, Gemini, Bedrock Converse, OpenAI-compatible chat).

`LLMClient.prepare(request)` compiles a request without sending it, which is the way to inspect or test a request.

## Behavior worth knowing

- Prompt caching is on by default (`cache: "auto"`): breakpoints go on the last tool definition, last system part and latest user message. Opt out with `cache: "none"`, tune with a policy object, or set an inline `CacheHint` on a part (manual hints win). OpenAI and Gemini cache server-side, so auto is a no-op there. Normalized usage appears as `response.usage.cacheReadInputTokens` and `cacheWriteInputTokens`.
- Escape hatches, in order of stability: `generation` (portable knobs), `providerOptions: { <provider>: ... }` (typed per facade), then `http: { body, headers, query }` overlays.
- A provider facade configures endpoint, auth and deployment first, then selects a model id; the model carries its executable route. A new model is usually a short `Route.make({ protocol, endpoint, auth, framing })`.

## Commands

From this directory: `bun typecheck`. Tests run on CI from the repository root: `bun run test:ci llm <test-file>`. Protocol tests are fixture-first in `test/provider/*.test.ts`; `*.recorded.test.ts` files replay live cassettes.

## Limits

This package owns schemas, protocols, routes and transports. Model selection, permissions, tools, history and continuation belong to the Session runner in Core. Capability and catalog metadata live outside it; unsupported request shapes fail during protocol lowering. Architecture and contributor rules: [AGENTS.md](./AGENTS.md), [DESIGN.md](./DESIGN.md).

<!-- module-contract:start (generated by script/module-readme.ts from script/module-architecture.json; do not edit) -->
## Module contract
- Package: `@orchestra/llm` at `packages/llm` (alias `llm`)
- Summary: Schema-first LLM request, response, event and tool language with provider adapters.
- Layer: `library`; may depend on: `foundation`, `native`
- Status: `canonical`
- Owner: provider runtime maintainer
- Public entry: explicit `exports` in package.json
- Legacy and compatibility: none
- Enforced by `bun run check:boundaries`; exceptions in `script/boundary-ledger.json`.
<!-- module-contract:end -->

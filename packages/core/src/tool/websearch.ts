export * as WebSearchTool from "./websearch"

import { ToolFailure } from "@orchestra/llm"
import { Context, Duration, Effect, Layer, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/unstable/http"
import { makeLocationNode } from "../effect/app-node"
import { LayerNodePlatform } from "../effect/app-node-platform"
import { truthy } from "../flag/flag"
import { InstallationVersion } from "../installation/version"
import { PositiveInt } from "../schema"
import { PermissionV2 } from "../permission"
import { Tool } from "./tool"
import { Tools } from "./tools"
import { collectBoundedResponseBody } from "./http-body"
import { checksum, hash } from "../util/encode"
import { ToolRegistry } from "./registry"
import { ToolText } from "./text"
import { ToolPermissionFailure } from "./permission-failure"

export const name = "websearch"
export const NO_RESULTS = "No search results found. Please try a different query."
export const EXA_URL = "https://mcp.exa.ai/mcp"
export const PARALLEL_URL = "https://search.parallel.ai/mcp"
export const MAX_NUM_RESULTS = 20
export const MAX_QUERY_CHARACTERS = 8 * 1024
export const MAX_CONTEXT_CHARACTERS = 50_000
export const MAX_RESPONSE_BYTES = 256 * 1024

/**
 * Provider-independent local web search retained in V2 core for launch parity.
 * This invokes the legacy Exa/Parallel product backends itself. It is distinct
 * from provider-hosted web search tools, which remain route-owned and execute
 * at the model provider. Ownership of this compromise can be revisited later.
 */
export const description = ToolText.websearch(new Date().getFullYear())

export const Input = Schema.Struct({
  query: Schema.NonEmptyString.check(Schema.isMaxLength(MAX_QUERY_CHARACTERS)).annotate({ description: "Websearch query" }),
  numResults: Schema.optional(PositiveInt.check(Schema.isLessThanOrEqualTo(MAX_NUM_RESULTS))).annotate({
    description: `Number of search results to return (default: 8, maximum: ${MAX_NUM_RESULTS})`,
  }),
  livecrawl: Schema.optional(Schema.Literals(["fallback", "preferred"])).annotate({
    description:
      "Live crawl mode - 'fallback': use live crawling as backup if cached unavailable, 'preferred': prioritize live crawling (default: 'fallback')",
  }),
  type: Schema.optional(Schema.Literals(["auto", "fast", "deep"])).annotate({
    description: "Search type - 'auto': balanced search (default), 'fast': quick results, 'deep': comprehensive search",
  }),
  contextMaxCharacters: Schema.optional(PositiveInt.check(Schema.isLessThanOrEqualTo(MAX_CONTEXT_CHARACTERS))).annotate(
    {
      description: `Maximum characters for context string optimized for models (default: 10000, maximum: ${MAX_CONTEXT_CHARACTERS})`,
    },
  ),
})

/** A lower-case host name; a result passes when its host is the name or a subdomain of it. */
export const Domain = Schema.String.check(
  Schema.isPattern(/^(?=.{1,253}(?![\s\S]))(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}(?![\s\S])/),
)
export const Domains = Schema.Array(Domain).check(Schema.isMinLength(1), Schema.isMaxLength(32))

/**
 * The dispatch's web domain list (J1.9). The host provides it around one research dispatch; no model input sets it.
 * Absent means unrestricted.
 */
export const AllowedDomains = Context.Reference<ReadonlyArray<string> | undefined>("@orchestra/WebSearch/AllowedDomains", {
  defaultValue: () => undefined,
})

export function allows(domains: ReadonlyArray<string>, url: string) {
  const parsed = URL.parse(url)
  if (!parsed || !["http:", "https:"].includes(parsed.protocol)) return false
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "")
  return domains.some((domain) => host === domain || host.endsWith(`.${domain}`))
}

/** Parallel honours `site:` operators: one query per allowed domain (at most four) steers it before the host filter. */
export function parallelQueries(query: string, domains: ReadonlyArray<string> | undefined) {
  return domains?.length ? domains.slice(0, 4).map((domain) => `${query} site:${domain}`) : [query]
}

/**
 * Keeps only results whose URL the domain list admits. Neither backend filters by domain itself, so this is the
 * enforcement. Parallel answers JSON with `results[].url`; Exa answers text blocks that open with `Title:` and carry one
 * `URL:` line. A response that cannot be attributed to URLs returns nothing rather than an unchecked result.
 */
export function restrict(provider: Provider, text: string, domains: ReadonlyArray<string>) {
  const scope = `Results restricted to ${domains.join(", ")}`
  if (!text.trim() || text === NO_RESULTS) return { text: `${scope}. ${NO_RESULTS}`, withheld: 0 }
  const kept = provider === "parallel" ? parallelResults(text, domains) : exaResults(text, domains)
  if (!kept) return { text: `${scope}. The search response could not be matched to URLs, so no result is returned.`, withheld: undefined }
  if (kept.count === 0) return { text: `${scope}. No result within those domains (${kept.withheld} withheld).`, withheld: kept.withheld }
  return { text: `${scope}; ${kept.withheld} result(s) outside them withheld.\n\n${kept.text}`, withheld: kept.withheld }
}

function parallelResults(text: string, domains: ReadonlyArray<string>) {
  const decoded = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(text)
  if (decoded._tag === "None" || !record(decoded.value) || !Array.isArray(decoded.value.results)) return
  const results: unknown[] = decoded.value.results
  if (!results.every((item) => record(item) && typeof item.url === "string")) return
  const kept = results.filter((item) => record(item) && typeof item.url === "string" && allows(domains, item.url))
  return { text: JSON.stringify({ ...decoded.value, results: kept }, null, 2), count: kept.length, withheld: results.length - kept.length }
}

function exaResults(text: string, domains: ReadonlyArray<string>) {
  const blocks = text.split(/(?=^Title: )/m)
  const urls = blocks.map((block) => /^URL: (\S+)$/m.exec(block)?.[1])
  if (urls.some((url) => url === undefined)) return
  const kept = blocks.filter((_, index) => allows(domains, urls[index] ?? ""))
  return { text: kept.join(""), count: kept.length, withheld: blocks.length - kept.length }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export const Provider = Schema.Literals(["exa", "parallel"])
export type Provider = typeof Provider.Type

export interface Config {
  readonly provider?: Provider
  readonly enableExa: boolean
  readonly enableParallel: boolean
  readonly exaApiKey?: string
  readonly parallelApiKey?: string
}

export class ConfigService extends Context.Service<ConfigService, Config>()("@orchestra/v2/WebSearchConfig") {}

/** Isolates the retained product environment contract from the generic tool implementation. */
export const defaultConfigLayer = Layer.sync(ConfigService, () =>
  ConfigService.of({
    provider:
      process.env.ORCHESTRA_WEBSEARCH_PROVIDER === "exa" || process.env.ORCHESTRA_WEBSEARCH_PROVIDER === "parallel"
        ? process.env.ORCHESTRA_WEBSEARCH_PROVIDER
        : undefined,
    enableExa: truthy("ORCHESTRA_EXPERIMENTAL") || truthy("ORCHESTRA_ENABLE_EXA") || truthy("ORCHESTRA_EXPERIMENTAL_EXA"),
    enableParallel: truthy("ORCHESTRA_ENABLE_PARALLEL") || truthy("ORCHESTRA_EXPERIMENTAL_PARALLEL"),
    exaApiKey: process.env.EXA_API_KEY,
    parallelApiKey: process.env.PARALLEL_API_KEY,
  }),
)

export const configNode = makeLocationNode({ service: ConfigService, layer: defaultConfigLayer, deps: [] })

export function selectProvider(
  sessionID: string,
  flags: Pick<Config, "enableExa" | "enableParallel"> = { enableExa: false, enableParallel: false },
  override?: Provider,
): Provider {
  if (override) return override
  if (flags.enableParallel) return "parallel"
  if (flags.enableExa) return "exa"
  return Number.parseInt(checksum(sessionID) ?? "0", 36) % 2 === 0 ? "exa" : "parallel"
}

const McpResult = Schema.Struct({
  result: Schema.Struct({
    content: Schema.Array(Schema.Struct({ type: Schema.String, text: Schema.String })),
  }),
})
const decodeMcpResult = Schema.decodeUnknownEffect(Schema.fromJsonString(McpResult))

const parsePayload = (payload: string) =>
  Effect.gen(function* () {
    const trimmed = payload.trim()
    if (!trimmed.startsWith("{")) return undefined
    return (yield* decodeMcpResult(trimmed)).result.content.find((item) => item.text)?.text
  })

export const parseResponse = Effect.fn("WebSearchTool.parseResponse")(function* (body: string) {
  const trimmed = body.trim()
  const direct = trimmed ? yield* parsePayload(trimmed) : undefined
  if (direct) return direct
  for (const line of body.split("\n")) {
    if (!line.startsWith("data: ")) continue
    const data = yield* parsePayload(line.substring(6))
    if (data) return data
  }
  return undefined
})

const ExaArgs = Schema.Struct({
  query: Schema.String,
  type: Schema.String,
  numResults: Schema.Number,
  livecrawl: Schema.String,
  contextMaxCharacters: Schema.optional(Schema.Number),
})
const ParallelArgs = Schema.Struct({
  objective: Schema.String,
  search_queries: Schema.Array(Schema.String),
  session_id: Schema.String,
})
const McpRequest = <F extends Schema.Struct.Fields>(args: Schema.Struct<F>) =>
  Schema.Struct({
    jsonrpc: Schema.Literal("2.0"),
    id: Schema.Literal(1),
    method: Schema.Literal("tools/call"),
    params: Schema.Struct({ name: Schema.String, arguments: args }),
  })

const callMcp = <F extends Schema.Struct.Fields>(
  http: HttpClient.HttpClient,
  url: string,
  tool: string,
  args: Schema.Struct<F>,
  value: Schema.Struct.Type<F>,
  headers: Record<string, string> = {},
) =>
  Effect.gen(function* () {
    const request = yield* HttpClientRequest.post(url).pipe(
      HttpClientRequest.accept("application/json, text/event-stream"),
      HttpClientRequest.setHeaders(headers),
      HttpClientRequest.schemaBodyJson(McpRequest(args))({
        jsonrpc: "2.0" as const,
        id: 1 as const,
        method: "tools/call" as const,
        params: { name: tool, arguments: value },
      }),
    )
    return yield* Effect.gen(function* () {
      // The approved destination is fixed. Never forward credentials or search text through redirects.
      const response = yield* HttpClient.filterStatusOk(http).execute(request).pipe(
        Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
      )
      const body = yield* collectBoundedResponseBody(
        response,
        MAX_RESPONSE_BYTES,
        () => new Error(`${tool} response exceeded ${MAX_RESPONSE_BYTES} bytes`),
      )
      return yield* parseResponse(body.toString("utf8"))
    }).pipe(
      Effect.timeoutOrElse({
        duration: Duration.seconds(25),
        orElse: () => Effect.fail(new Error(`${tool} request timed out`)),
      }),
    )
  })

const Output = Schema.Struct({
  provider: Provider,
  text: Schema.String,
})

const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const tools = yield* Tools.Service
    const http = yield* HttpClient.HttpClient
    const config = yield* ConfigService
    const permission = yield* PermissionV2.Service

    yield* tools
      .register({
        [name]: Tool.make({
          description,
          input: Input,
          output: Output,
          toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
          execute: (input, context) => {
            const provider = selectProvider(context.sessionID, config, config.provider)
            return Effect.gen(function* () {
              const domains = yield* AllowedDomains
              yield* permission.assert({
                action: name,
                resources: [input.query],
                save: ["*"],
                metadata: { ...input, provider, ...(domains ? { allowedDomains: domains } : {}) },
                sessionID: context.sessionID,
                agent: context.agent,
                source: { type: "tool", messageID: context.assistantMessageID, callID: context.toolCallID },
              })

              const text =
                provider === "exa"
                  ? yield* callMcp(http, EXA_URL, "web_search_exa", ExaArgs, {
                      query: input.query,
                      type: input.type || "auto",
                      numResults: input.numResults || 8,
                      livecrawl: input.livecrawl || "fallback",
                      contextMaxCharacters: input.contextMaxCharacters,
                    }, config.exaApiKey ? { Authorization: `Bearer ${config.exaApiKey}` } : {})
                  : yield* callMcp(
                      http,
                      PARALLEL_URL,
                      "web_search",
                      ParallelArgs,
                      {
                        objective: input.query,
                        search_queries: parallelQueries(input.query, domains),
                        // Preserve provider-local grouping without transmitting the internal Session ID.
                        session_id: yield* Effect.promise(() => hash(`orchestra:websearch:parallel:v1:${context.sessionID}`)),
                        // V2 invocation context does not safely expose the model yet.
                      },
                      {
                        "User-Agent": `orchestra/${InstallationVersion}`,
                        ...(config.parallelApiKey ? { Authorization: `Bearer ${config.parallelApiKey}` } : {}),
                      },
                    )
              const credential = provider === "exa" ? config.exaApiKey : config.parallelApiKey
              const safeText = credential && text ? text.replaceAll(credential, "[credential redacted]") : (text ?? NO_RESULTS)
              return {
                provider,
                text: domains ? restrict(provider, safeText, domains).text : safeText,
              }
            }).pipe(Effect.mapError((error) => ToolPermissionFailure.of(error) ?? new ToolFailure({ message: "Unable to search the web" })))
          },
        }),
      })
      .pipe(Effect.orDie)
  }),
)

export const node = makeLocationNode({
  name: "tool/websearch",
  layer,
  deps: [ToolRegistry.node, PermissionV2.node, LayerNodePlatform.httpClient, configNode],
})

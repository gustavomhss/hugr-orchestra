import path from "node:path"
import { createHash } from "node:crypto"
import { Effect, Layer, Exit, Cause } from "effect"
import { FetchHttpClient } from "effect/unstable/http"
import { LLM, LLMClient, Message, type LLMResponse, type ToolDefinition, type ToolResultValue } from "@orchestra/llm"
import { OpenRouter } from "@orchestra/llm/providers"
import { RequestExecutor } from "@orchestra/llm/route"
import { ReadSymbols } from "../../src/tool/read-symbols"
import { ReadEvaluationFixture } from "./read-evaluation"
import { ReadEvaluationCases } from "./read-evaluation-cases"
import { ReadEvaluationConfig } from "./read-evaluation-config"
import { ReadEvaluationSurface } from "./read-evaluation-surface"
import { ReadEvaluationBudget } from "./read-evaluation-budget"
import { ReadEvaluationTransport } from "./read-evaluation-transport"

export type Call = {
  phase: number
  id: string
  name: string
  input: unknown
  canonicalInput?: unknown
  result: ToolResultValue
  native?: unknown
  receipt?: unknown
  milliseconds: number
  denied: boolean
  surfaceInvalid: boolean
}
export type Turn = {
  phase: number
  prepared: unknown
  preparedBytes: number
  response?: { message: Message; events: LLMResponse["events"]; usage?: LLMResponse["usage"]; finishReason: string }
  milliseconds: number
}
export type Episode = {
  id: string
  model: string
  variant: ReadEvaluationSurface.Variant
  repetition: number
  condition: "cold" | "warm"
  scenario: string
  fixtureHash: string
  sourceSha: string
  status: string
  success: boolean
  answerCorrect: boolean
  evidenceCorrect: boolean
  denialObserved: boolean
  compactionVerified: boolean
  phaseAnswers: string[]
  calls: Call[]
  turns: Turn[]
  attempts: ReadEvaluationTransport.Attempt[]
  parser: ReadEvaluationFixture.Controls["parser"]
  warmupMs: number
  setupMs: number
  taskMs: number
  totalMs: number
  chargesUSD: number
  error?: string
}

export function fixtureHash(scenario: ReadEvaluationCases.Scenario) {
  return createHash("sha256").update(JSON.stringify(scenario)).digest("hex")
}

export function request(
  profile: ReadEvaluationConfig.Profile,
  apiKey: string,
  definitions: readonly ToolDefinition[],
  messages: readonly Message[],
) {
  return LLM.request({
    model: OpenRouter.configure({
      apiKey, providerOptions: { openrouter: {
        usage: true, ...(profile.reasoning ? { reasoning: profile.reasoning } : {}),
      } },
    }).model(profile.id),
    system: ReadEvaluationConfig.system,
    messages,
    tools: definitions,
    generation: profile.generation,
    cache: "none",
  })
}

export async function run(input: {
  profile: ReadEvaluationConfig.Profile
  variant: ReadEvaluationSurface.Variant
  repetition: number
  scenario: ReadEvaluationCases.Scenario
  sourceSha: string
  secret: string
  budget: ReturnType<typeof ReadEvaluationBudget.budget>
  fetch?: typeof globalThis.fetch
  checkpoint?: (episode: Episode) => Promise<void>
}): Promise<Episode> {
  if (process.env.RECORD !== "true" || !input.secret) throw new Error("Live evaluation requires RECORD=true and an API key")
  if (!Number.isInteger(input.repetition) || input.repetition < 0 || input.repetition >= 3)
    throw new Error("Invalid evaluation repetition")
  const scenario = input.scenario
  const started = performance.now()
  const episode: Episode = {
    id: [input.profile.slug, input.repetition, scenario.id, input.variant].join("-"),
    model: input.profile.id, variant: input.variant, repetition: input.repetition,
    condition: input.repetition === 0 ? "cold" : "warm", scenario: scenario.id,
    fixtureHash: fixtureHash(scenario), sourceSha: input.sourceSha,
    status: "running", success: false, answerCorrect: false, evidenceCorrect: false,
    denialObserved: false, compactionVerified: !scenario.compact,
    phaseAnswers: [], calls: [], turns: [], attempts: [], parser: [],
    warmupMs: 0, setupMs: 0, taskMs: 0, totalMs: 0, chargesUSD: 0,
  }
  const fetch = ReadEvaluationTransport.transport({
    episode: episode.id, profile: input.profile, budget: input.budget, attempts: episode.attempts,
    secret: input.secret, fetch: input.fetch,
  })
  const variant = ReadEvaluationSurface.surface(input.variant)
  const checkpoint = () => input.checkpoint?.(episode) ?? Promise.resolve()
  const task = ReadEvaluationFixture.withFixture(scenario.files, ({ root, registry, controls, call }) =>
    Effect.gen(function* () {
      const materialized = yield* registry.materialize()
      const definitions = ReadEvaluationSurface.definitions(materialized.definitions, input.variant)
      if (definitions.length !== 2 || !definitions.some((item) => item.name === "read") || !definitions.some((item) => item.name === "grep"))
        throw new Error("Evaluation requires canonical read and grep definitions")
      if (episode.condition === "warm") {
        const warmStarted = performance.now()
        yield* ReadSymbols.inspect({ documentSymbolSnapshot: () => Effect.succeed([]) },
          path.join(root, "parser-warmup.ts"), "export function parserWarmup() { return 1 }\n")
        episode.warmupMs = performance.now() - warmStarted
      }
      episode.setupMs = performance.now() - started
      const taskStarted = performance.now()
      let messages: Message[] = []
      let stop = false
      for (let phase = 0; phase < scenario.prompts.length && !stop; phase++) {
        if (phase > 0 && scenario.mutation)
          yield* Effect.promise(() => Bun.write(path.join(root, scenario.mutation!.path), scenario.mutation!.text))
        if (scenario.revoke) {
          if (phase === 2 && !episode.denialObserved) { episode.status = "denial-not-observed"; break }
          controls.denied = phase === 1
        }
        if (phase > 0 && scenario.compact) messages = []
        messages.push(Message.user(scenario.prompts[phase]))
        let firstTurn = true
        while (!stop) {
          if (episode.turns.length >= ReadEvaluationConfig.settings.maxProviderTurns) {
            episode.status = "provider-turn-cap"; stop = true; break
          }
          const prompt = request(input.profile, input.secret, definitions, messages)
          const prepared = yield* LLMClient.prepare(prompt)
          const bytes = Buffer.byteLength(JSON.stringify(prepared.body))
          if (bytes > ReadEvaluationConfig.settings.maxInputBytes) {
            episode.status = "input-byte-cap"; stop = true; break
          }
          if (scenario.compact && phase > 0 && firstTurn) {
            episode.compactionVerified = messages.length === 1 &&
              !JSON.stringify(prepared.body).includes(String(scenario.expected))
          }
          firstTurn = false
          const turn: Turn = { phase, prepared: prepared.body, preparedBytes: bytes, milliseconds: 0 }
          episode.turns.push(turn)
          const turnStarted = performance.now()
          const response = yield* LLMClient.generate(prompt)
          turn.milliseconds = performance.now() - turnStarted
          turn.response = { message: response.message, events: response.events, usage: response.usage, finishReason: response.finishReason }
          messages.push(response.message)
          yield* Effect.promise(checkpoint)
          if (!response.toolCalls.length) {
            episode.phaseAnswers[phase] = response.text
            break
          }
          for (const tool of response.toolCalls) {
            if (episode.calls.length >= ReadEvaluationConfig.settings.maxToolCalls) {
              episode.status = "tool-call-cap"; stop = true; break
            }
            const callStarted = performance.now()
            const translated = variant.translate(tool.name, tool.input)
            const settlement = translated.error !== undefined
              ? { result: { type: "error" as const, value: translated.error } }
              : yield* call(tool.name, translated.input, tool.id)
            const result = variant.project(settlement.result)
            const native = "output" in settlement ? settlement.output?.structured : undefined
            const receipt = native !== null && typeof native === "object" && "read" in native ? native.read : undefined
            episode.calls.push({
              phase, id: tool.id, name: tool.name, input: tool.input,
              canonicalInput: translated.input, result, native, receipt,
              milliseconds: performance.now() - callStarted,
              denied: controls.denied, surfaceInvalid: translated.error !== undefined,
            })
            if (controls.denied && translated.error === undefined && tool.name === "read" && result.type === "error")
              episode.denialObserved = true
            messages.push(Message.tool({ id: tool.id, name: tool.name, result }))
            yield* Effect.promise(checkpoint)
          }
        }
      }
      episode.taskMs = performance.now() - taskStarted
      episode.parser = [...controls.parser]
      if (episode.status === "running") episode.status = "completed"
    }), scenario.limits)
    .pipe(
      Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer))),
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.timeout(ReadEvaluationConfig.settings.maxMilliseconds),
      Effect.exit,
    )
  try {
    const exit = await Effect.runPromise(task)
    if (Exit.isFailure(exit)) {
      const reason = episode.attempts.findLast((item) => item.error)?.error
      episode.error = ReadEvaluationTransport.redact(Cause.pretty(exit.cause), input.secret).slice(0,4000)
      episode.status = reason === "budget-exhausted" || reason === "episode-budget-exhausted" || reason === "input-byte-cap" ? reason
        : episode.error.includes("Timeout") ? "timeout" : "error"
    }
  } catch (error) {
    episode.status = "error"
    episode.error = ReadEvaluationTransport.redact(error instanceof Error ? error.message : "evaluation-failure", input.secret).slice(0,4000)
  }
  episode.totalMs = performance.now() - started
  if (!episode.taskMs) episode.taskMs = Math.max(0, episode.totalMs - episode.setupMs)
  episode.chargesUSD = episode.attempts.reduce((sum, item) => sum + (item.charge?.charged ?? 0), 0)
  const final = episode.phaseAnswers[scenario.prompts.length - 1] ?? ""
  try { episode.answerCorrect = ReadEvaluationCases.score(final, scenario.expected) } catch { episode.answerCorrect = false }
  episode.evidenceCorrect = evidence(scenario, episode)
  episode.success = episode.status === "completed" && episode.answerCorrect && episode.evidenceCorrect
  await checkpoint()
  return episode
}

export function evidence(scenario: ReadEvaluationCases.Scenario, episode: Pick<Episode,
  "calls" | "denialObserved" | "compactionVerified">) {
  const successful = episode.calls.filter((call) => call.result.type !== "error")
  if (!successful.some((call) => call.name === "read")) return false
  const text = (phase?: number) => successful.filter((call) => phase === undefined || call.phase === phase)
    .map((call) => ReadEvaluationSurface.resultText(call.result)).join("\n")
  const markers: Record<string, readonly string[]> = {
    R01: ["retryLimit = 7"], R02: ["renewSessionToken", "renewal-42"],
    R03: ["crystal-7f2c"], R04: ["invoiceLimit", "731"], R05: ["right-beta"],
    R06: ["7443", "blue"], R07: ["null", "false"], R08: ["B=3", "C=4"],
    R09: ["jade-927"], R10: ["orchid-b83e"],
  }
  if (!(markers[scenario.id] ?? []).every((marker) => text(scenario.prompts.length - 1).includes(marker))) return false
  if (scenario.mutation && (!text(0).includes("A=1") || !text(0).includes("B=2"))) return false
  if (scenario.revoke && (!episode.denialObserved || episode.calls.some((call) => call.denied && call.result.type !== "error"))) return false
  if (scenario.compact && (!episode.compactionVerified || !successful.some((call) => call.name === "read" && call.phase > 0))) return false
  return episode.calls.every((call) => validUnicode(ReadEvaluationSurface.resultText(call.result)))
}

export function summary(episode: Episode) {
  const parserMs = episode.parser.reduce((sum, item) => sum + item.milliseconds, 0)
  const toolMs = episode.calls.reduce((sum, item) => sum + item.milliseconds, 0)
  const usage = episode.turns.flatMap((turn) => turn.response?.usage ? [turn.response.usage] : [])
  return {
    id: episode.id, model: episode.model, variant: episode.variant, repetition: episode.repetition,
    scenario: episode.scenario, condition: episode.condition, status: episode.status,
    success: episode.success, answerCorrect: episode.answerCorrect, evidenceCorrect: episode.evidenceCorrect,
    calls: episode.calls.length, readCalls: episode.calls.filter((call) => call.name === "read").length,
    grepCalls: episode.calls.filter((call) => call.name === "grep").length,
    invalidCalls: episode.calls.filter((call) => call.result.type === "error" && !call.denied).length,
    recoveryCalls: episode.calls.filter((call) => {
      const input = call.canonicalInput
      return input !== null && typeof input === "object" && "ref" in input
    }).length,
    httpAttempts: episode.attempts.length,
    inputTokens: usage.length ? usage.reduce((sum, item) => sum + (item.inputTokens ?? 0), 0) : null,
    outputTokens: usage.length ? usage.reduce((sum, item) => sum + (item.outputTokens ?? 0), 0) : null,
    cachedInputTokens: usage.length ? usage.reduce((sum, item) => sum + (item.cacheReadInputTokens ?? 0), 0) : null,
    usageComplete: usage.length === episode.turns.length && usage.every((item) => item.inputTokens !== undefined && item.outputTokens !== undefined),
    costUSD: episode.chargesUSD,
    accounting: [...new Set(episode.attempts.map((item) => item.charge?.accounting).filter(Boolean))],
    taskMs: episode.taskMs, totalMs: episode.totalMs, setupMs: episode.setupMs,
    parserMs, toolMs, otherToolMs: Math.max(0, toolMs - parserMs),
    warmupMs: episode.warmupMs, denialObserved: episode.denialObserved,
    compactionVerified: episode.compactionVerified,
  }
}

function validUnicode(value: string) {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++index)
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false
    } else if (code >= 0xdc00 && code <= 0xdfff) return false
  }
  return true
}

export * as ReadEvaluationDriver from "./read-evaluation-driver"

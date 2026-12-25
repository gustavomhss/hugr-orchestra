export * as SessionCompaction from "./compaction"

import { LLM, LLMClient, LLMError, LLMEvent, Message, type LLMRequest, type Model } from "@orchestra/llm"
import { Cause, Context, DateTime, Effect, Exit, Layer, Stream } from "effect"
import { Config } from "../config"
import { Flag } from "../flag/flag"
import { makeLocationNode } from "../effect/app-node"
import { llmClient } from "../effect/app-node-platform"
import { EventV2 } from "../event"
import { AuxiliaryContext } from "./auxiliary-context"
import { SessionEvent } from "./event"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { Token } from "../util/token"
import { SessionSubagentModels } from "./subagent-models"
import { SessionRunnerModel } from "./runner/model"
import { PromptEstimate } from "./prompt-estimate"
import type { ModelV2 } from "../model"

const DEFAULT_BUFFER = 20_000
const DEFAULT_KEEP_TOKENS = 8_000
const TOOL_OUTPUT_MAX_CHARS = 2_000
const SUMMARY_OUTPUT_TOKENS = 4_096
const SUMMARY_TEMPLATE = `Output exactly the Markdown structure shown inside <template> and keep the section order unchanged. Do not include the <template> tags in your response.
<template>
## Objective
- [one or two brief sentences describing what the user is trying to accomplish]

## Important Details
- [constraints/preferences, decisions and why, important facts/assumptions, exact context needed to continue, or "(none)"]

## Work State
### Completed
- [finished work, verified facts, or changes made; otherwise "(none)"]

### Active
- [current work, partial changes, or investigation state; otherwise "(none)"]

### Blocked
- [blockers, failing commands, or unknowns; otherwise "(none)"]

## Next Move
1. [immediate concrete action, or "(none)"]
2. [next action if known, or "(none)"]

## Relevant Files
- [file or directory path: why it matters, or "(none)"]
</template>

Rules:
- Keep every section, even when empty.
- Use terse bullets, not prose paragraphs.
- Preserve exact file paths, symbols, commands, error strings, URLs, and identifiers when known.
- Do not mention the summary process or that context was compacted.`
const SUMMARY_UPDATE_INSTRUCTIONS = `The <prior-summary> summarizes everything that happened before the <conversation>. Construct a new summary that combines both. The <prior-summary> is discarded after this: anything you do not carry into the new summary is lost.

When combining:
- Carry forward objectives, constraints, user directives, decisions, and parallel workstreams from the <prior-summary> even when the <conversation> does not mention them. Drop only what is finished and no longer needed.
- The <conversation> is more recent than the <prior-summary>. Where they conflict, the conversation wins: state the corrected fact and drop the old claim.
- Add new progress, decisions, constraints, and context from the conversation.
- Move completed work from "Active" to "Completed".
- If a blocker has been resolved, update the summary to reflect that while keeping any details still needed to continue the work.
- Update "Objective" and "Next Move" to reflect the current work state.`

export type Entry = {
  readonly seq: number
  readonly message: SessionMessage.Message
}

type Settings = {
  readonly auto: boolean
  readonly buffer: number
  readonly tokens: number
}

type Dependencies = {
  readonly events: EventV2.Interface
  readonly llm: {
    readonly stream: (request: LLMRequest) => Stream.Stream<LLMEvent, LLMError>
  }
  readonly config: readonly Config.Entry[]
  readonly subagentModels: SessionSubagentModels.Interface
}

export type Input = {
  readonly sessionID: SessionSchema.ID
  readonly entries: readonly Entry[]
  readonly model: Model
  readonly request: LLMRequest
}

/**
 * The prompt budget before compaction: the context window less the output reserve. A provider-stated `input` limit is a
 * hard cap on the prompt itself and wins when it is the smaller (the earlier runtime's `usable`), less the buffer so the next step fits.
 */
export const usable = (
  limits: { readonly input?: number } | undefined,
  context: number,
  output: number,
  buffer: number,
) => {
  const window = context - Math.max(output, buffer)
  return limits?.input !== undefined && limits.input > 0 ? Math.min(window, limits.input - buffer) : window
}

const truncate = (value: string) =>
  value.length <= TOOL_OUTPUT_MAX_CHARS ? value : `${value.slice(0, TOOL_OUTPUT_MAX_CHARS)}\n[truncated]`

export const serializeToolContent = (content: SessionMessage.ToolStateCompleted["content"]) =>
  content
    .map((item) =>
      item.type === "text" ? item.text : `[Attached ${item.mime}${item.name === undefined ? "" : `: ${item.name}`}]`,
    )
    .join("\n")

const serialize = (message: SessionMessage.Message) => {
  if (message.type === "user") {
    const files = message.files?.map((file) => `[Attached ${file.mime}: ${file.name ?? file.uri}]`) ?? []
    const reminders = message.promptContext?.reminders.map((note) => `[Hook reminder]: ${note}`) ?? []
    return [`[User]: ${message.text}`, ...files, ...reminders].join("\n")
  }
  if (message.type === "assistant") {
    return message.content
      .flatMap((part) => {
        if (part.type === "text") return [`[Assistant]: ${part.text}`]
        if (part.type === "reasoning") return part.text ? [`[Assistant reasoning]: ${part.text}`] : []
        const input = typeof part.state.input === "string" ? part.state.input : JSON.stringify(part.state.input)
        if (part.state.status === "completed")
          return [
            `[Assistant tool call]: ${part.name}(${input})`,
            `[Tool result]: ${truncate(serializeToolContent(part.state.content))}`,
          ]
        if (part.state.status === "error")
          return [`[Assistant tool call]: ${part.name}(${input})`, `[Tool error]: ${part.state.error.message}`]
        return [`[Assistant tool call]: ${part.name}(${input})`]
      })
      .join("\n")
  }
  if (message.type === "system") return `[System update]: ${message.text}`
  if (message.type === "synthetic") return `[Synthetic context]: ${message.text}`
  if (message.type === "shell") return `[Shell]: ${message.command}\n${truncate(message.output)}`
  return ""
}

export const settings = (documents: readonly Config.Entry[]) => {
  const configured = documents
    .filter((entry): entry is Config.Document => entry.type === "document")
    .flatMap((entry) => (entry.info.compaction ? [entry.info.compaction] : []))
  return configured.reduce<Settings>(
    (result, current) => ({
      auto: current.auto ?? result.auto,
      buffer: current.buffer ?? result.buffer,
      tokens: current.keep?.tokens ?? result.tokens,
    }),
    { auto: true, buffer: DEFAULT_BUFFER, tokens: DEFAULT_KEEP_TOKENS },
  )
}

const select = (
  entries: readonly Entry[],
  tokens: number,
): { readonly head: string; readonly recent: string } | undefined => {
  const conversation = entries
    .filter((entry) => entry.message.type !== "compaction")
    .map((entry) => serialize(entry.message))
    .filter(Boolean)
  if (conversation.length === 0) return
  let total = 0
  let split = conversation.length
  for (let index = conversation.length - 1; index >= 0; index--) {
    const next = total + Token.estimate(conversation[index])
    if (next > tokens) break
    total = next
    split = index
  }
  return {
    head: conversation.slice(0, split).join("\n\n"),
    recent: conversation.slice(split).join("\n\n"),
  }
}

export const buildPrompt = (input: { readonly previousSummary?: string; readonly context: readonly string[] }) => {
  const conversation = `Here is the conversation so far:\n\n<conversation>\n${input.context.join("\n\n")}\n</conversation>`
  if (!input.previousSummary)
    return [
      conversation,
      "Create a new anchored summary from the conversation history in the <conversation> tags above so another coding agent can continue the work.",
      SUMMARY_TEMPLATE,
    ].join("\n\n")
  return [
    conversation,
    `Here is the summary of the conversation before the <conversation> above:\n\n<prior-summary>\n${input.previousSummary}\n</prior-summary>`,
    SUMMARY_UPDATE_INSTRUCTIONS,
    SUMMARY_TEMPLATE,
  ].join("\n\n")
}

export type PromptMeasure = {
  readonly ids: readonly (string | undefined)[]
  readonly messageTokens: readonly number[]
  readonly system: number
  readonly tools: number
  readonly structural: number
}

// The carried total is the last full measurement, plus a fresh measurement of the system, the tools, and the
// tail from the previous last message. Messages before that tail are reused only when their ids still line up.
// At 80% of the budget the whole request is measured again, so a drifted sum cannot cross the limit unseen.
export function measurePrompt(
  estimate: (value: unknown) => number,
  request: { readonly system: unknown; readonly tools: unknown; readonly messages: readonly { readonly id?: string }[] },
  previous: PromptMeasure | undefined,
  limit: number,
) {
  const ids = request.messages.map((message) => message.id)
  const reusable = reusablePrefix(previous, ids)
  if (previous === undefined || reusable === undefined) return fullPromptMeasure(estimate, request, ids)
  const messageTokens = [
    ...previous.messageTokens.slice(0, reusable),
    ...request.messages.slice(reusable).map((message) => estimate(message)),
  ]
  const system = estimate(request.system)
  const tools = estimate(request.tools)
  const parts = system + tools + messageTokens.reduce((sum, tokens) => sum + tokens, 0)
  if (parts + previous.structural > limit * 0.8) return fullPromptMeasure(estimate, request, ids)
  return {
    tokens: parts + previous.structural,
    measured: { ids, messageTokens, system, tools, structural: previous.structural },
  }
}

const MEASURE_LIMIT = 64

function rememberMeasure(measures: Map<string, PromptMeasure>, sessionID: string, measured: PromptMeasure) {
  measures.delete(sessionID)
  measures.set(sessionID, measured)
  if (measures.size <= MEASURE_LIMIT) return
  const oldest = measures.keys().next().value
  if (oldest !== undefined) measures.delete(oldest)
}

function reusablePrefix(previous: PromptMeasure | undefined, ids: readonly (string | undefined)[]) {
  if (!previous || ids.length < previous.ids.length) return
  const shared = Math.max(0, previous.ids.length - 1)
  for (let index = 0; index < shared; index++) {
    if (previous.ids[index] === undefined || previous.ids[index] !== ids[index]) return
  }
  return shared
}

function fullPromptMeasure(
  estimate: (value: unknown) => number,
  request: { readonly system: unknown; readonly tools: unknown; readonly messages: readonly { readonly id?: string }[] },
  ids: readonly (string | undefined)[],
) {
  const messageTokens = request.messages.map((message) => estimate(message))
  const system = estimate(request.system)
  const tools = estimate(request.tools)
  const parts = system + tools + messageTokens.reduce((sum, tokens) => sum + tokens, 0)
  const tokens = estimate({ system: request.system, messages: request.messages, tools: request.tools })
  return { tokens, measured: { ids, messageTokens, system, tools, structural: tokens - parts } }
}

export const make = (dependencies: Dependencies) => {
  const config = settings(dependencies.config)
  const automaticEnabled = () => config.auto && !Flag.ORCHESTRA_DISABLE_AUTOCOMPACT
  const estimate = PromptEstimate.make()
  const promptMeasures = new Map<string, PromptMeasure>()
  const summarize = Effect.fnUntraced(function* (input: Input, reason: "auto" | "manual") {
    const context = input.model.route.defaults.limits?.context
    const output = input.request.generation?.maxTokens ?? input.model.route.defaults.limits?.output ?? 0
    const previousSummary = input.entries.find((entry) => entry.message.type === "compaction")?.message
    const kept = select(input.entries, config.tokens)
    // A requested compaction of a conversation shorter than the kept tail summarizes all of it.
    const selected =
      reason === "manual" && kept?.head.length === 0 && previousSummary?.type !== "compaction"
        ? select(input.entries, 0)
        : kept
    if (!selected || (selected.head.length === 0 && previousSummary?.type !== "compaction")) return false
    const summaryPrompt = buildPrompt({
      previousSummary: previousSummary?.type === "compaction" ? previousSummary.summary : undefined,
      context: [previousSummary?.type === "compaction" ? previousSummary.recent : "", selected.head].filter(Boolean),
    })
    const summaryOutput = Math.min(output || SUMMARY_OUTPUT_TOKENS, SUMMARY_OUTPUT_TOKENS)
    if (context !== undefined && context > 0 && Token.estimate(summaryPrompt) > context - summaryOutput) return false
    const messageID = SessionMessage.ID.create()
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        yield* dependencies.events.publish(SessionEvent.Compaction.Started, {
          sessionID: input.sessionID,
          messageID,
          timestamp: yield* DateTime.now,
          reason,
        })
        return yield* Effect.gen(function* () {
          const summary = yield* restore(
            Effect.gen(function* () {
              const chunks: string[] = []
              // Typed LLM failures and provider error events are collected for the existing warning/false path.
              const failures: string[] = []
              yield* dependencies.subagentModels.assert(input.sessionID, SessionRunnerModel.reference(input.model))
              const request = LLM.request({
                model: input.model,
                http: input.request.http,
                messages: [Message.user(summaryPrompt)],
                tools: [],
                generation: { maxTokens: summaryOutput },
              })
              yield* AuxiliaryContext.observe("compaction", request)
              yield* dependencies.llm.stream(request).pipe(
                Stream.runForEach((event) => {
                  if (LLMEvent.is.providerError(event)) failures.push(event.message)
                  if (LLMEvent.is.textDelta(event)) chunks.push(event.text)
                  return Effect.void
                }),
                Effect.catchTag("LLM.Error", (error) => Effect.sync(() => void failures.push(error.message))),
              )
              const summary = chunks.join("")
              if (failures.length > 0 || !summary.trim()) {
                // A false result lets the turn go on with the over-budget request, so the cause is recorded here: the provider
                // error that stopped the summary, or the empty summary it returned.
                yield* Effect.logWarning("Session compaction produced no summary; the Session was not compacted", {
                  sessionID: input.sessionID,
                  reason,
                  failure: failures.length > 0 ? failures.join("; ") : "empty summary",
                })
                return false as const
              }
              return summary
            }),
          )
          if (summary === false) return false
          // Keep the committed successful terminal and its true result masked through the onExit observer.
          yield* dependencies.events.publish(SessionEvent.Compaction.Ended, {
            sessionID: input.sessionID,
            messageID,
            timestamp: yield* DateTime.now,
            reason,
            text: summary,
            recent: selected.recent,
          })
          return true
        }).pipe(
          Effect.onExit((exit) => {
            if (Exit.isSuccess(exit) && exit.value) return Effect.void
            return Effect.gen(function* () {
              yield* dependencies.events.publish(SessionEvent.Compaction.Failed, {
                sessionID: input.sessionID,
                messageID,
                timestamp: yield* DateTime.now,
                reason,
                error: {
                  type: "unknown",
                  message:
                    Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)
                      ? "Compaction interrupted"
                      : "Compaction failed",
                },
              })
            })
          }),
        )
      }),
    )
  })
  const compactAfterOverflow = Effect.fn("SessionCompaction.compactAfterOverflow")(function* (input: Input) {
    const context = input.model.route.defaults.limits?.context
    if (context === undefined || context <= 0) return false
    return yield* summarize(input, "auto")
  })
  /** Compacts on request, whatever the context size; false when there is nothing to summarize or the summary failed. */
  const compact = Effect.fn("SessionCompaction.compact")((input: Input) => summarize(input, "manual"))
  const compactIfNeeded = Effect.fn("SessionCompaction.compactIfNeeded")(function* (input: Input) {
    if (!automaticEnabled()) return false
    const context = input.model.route.defaults.limits?.context
    if (context === undefined || context <= 0) return false
    const output = input.request.generation?.maxTokens ?? input.model.route.defaults.limits?.output ?? 0
    const limit = usable(input.model.route.defaults.limits, context, output, config.buffer)
    const measured = measurePrompt(estimate, input.request, promptMeasures.get(input.sessionID), limit)
    rememberMeasure(promptMeasures, input.sessionID, measured.measured)
    if (measured.tokens <= limit) return false
    return yield* compactAfterOverflow(input)
  })
  return {
    compact,
    compactIfNeeded,
    compactAfterOverflow,
    automaticEnabled,
  }
}

/**
 * Location-scoped compaction. A replacement keeps the summarizing hooks and may reshape what one provider turn sees
 * (`transform`) or react to the usage a settled step reports (`afterStep`); neither may record Session events
 * outside the summary events or fail the turn.
 */
export type NativeSource = {
  readonly request: LLMRequest
  /** Resolve the currently authorized compatible route and fresh session headers. Never dispatch the old request. */
  readonly current: Effect.Effect<Pick<LLMRequest, "model" | "http"> | undefined>
}

export interface Interface {
  readonly compact: (input: Input) => Effect.Effect<boolean, SessionSubagentModels.Error>
  readonly compactIfNeeded: (input: Input) => Effect.Effect<boolean, SessionSubagentModels.Error>
  readonly compactAfterOverflow: (input: Input) => Effect.Effect<boolean, SessionSubagentModels.Error>
  /** The messages one provider-model turn sends; hosted engine turns receive their history unchanged. */
  readonly transform: (input: {
    readonly sessionID: SessionSchema.ID
    readonly messages: readonly Message[]
    readonly model: Model
    /** The tools this turn offers, after the agent's permissions; a replacement may rely on one only if listed. */
    readonly tools: LLMRequest["tools"]
  }) => Effect.Effect<readonly Message[]>
  /** Optional existing Continuity mask membership: read only already-loaded
   * host state, never load archive or create session state for observation.
   * A known mask is not evidence that an original is absent or retrievable. */
  readonly maskedResult?: (sessionID: SessionSchema.ID, callID: string) => true | undefined
  /** Runs after a step settled with its token usage. */
  readonly afterStep: (input: {
    readonly sessionID: SessionSchema.ID
    readonly tokens: EventV2.Data<typeof SessionEvent.Step.Ended>["tokens"]
    readonly model: ModelV2.Ref | undefined
    /** The context window the provider or host reported with the step, when it did. */
    readonly contextWindow?: number
    /** Only a successful native provider turn with known usage has this source. */
    readonly native?: NativeSource
  }) => Effect.Effect<void>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/SessionCompaction") {}

export const node = makeLocationNode({
  service: Service,
  layer: Layer.effect(
    Service,
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      const llm = yield* LLMClient.Service
      const subagentModels = yield* SessionSubagentModels.Service
      const config = yield* Config.Service
      return Service.of({
        ...make({ events, llm, subagentModels, config: yield* config.entries() }),
        transform: (input) => Effect.succeed(input.messages),
        afterStep: () => Effect.void,
      })
    }),
  ),
  deps: [EventV2.node, llmClient, SessionSubagentModels.node, Config.node],
})

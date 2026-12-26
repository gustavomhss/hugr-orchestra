import { LLM, Message, SystemPart, type LLMError, type LLMEvent, type LLMRequest } from "@orchestra/llm"
import { RequestAdmission } from "@orchestra/llm/route"
import { OpenAIResponses } from "@orchestra/llm/protocols"
import { Cause, DateTime, Effect, Exit, Stream } from "effect"
import type { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { isDeepStrictEqual } from "node:util"
import { SessionCompaction, SessionEvent, SessionMessage, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { prepareNativeWorkingMemory, NativePreflightRefusal } from "./native-adapter"
import { NATIVE_CAPS } from "./native-projection"
import { PRODUCER_CORRECTION_REASONS, WORKING_MEMORY_PRODUCER_PROMPT, workingMemoryCorrectionPrompt,
  type ProducerCorrectionReason } from "./producer-prompt"

type Resolved = Pick<LLMRequest, "model" | "http">
type Outcome = "committed" | "failed" | "stale"
type Dependencies = {
  readonly database: Database.Interface
  readonly events: EventV2.Interface
  readonly llm: { readonly stream: (request: LLMRequest) => Stream.Stream<LLMEvent, LLMError> }
  readonly enabled: () => boolean
  readonly liveEnabled: Effect.Effect<boolean>
  readonly canonicalRecall: () => object | undefined
}
type Input = {
  readonly native: SessionCompaction.NativeMaintenance
  readonly reason: "auto" | "manual"
  readonly keepTokens: number
}
class ProducerFailure extends Error {
  constructor(readonly stage: string) { super(stage) }
}
const positive = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0
const bytes = (value: string) => Buffer.byteLength(value, "utf8")
const envelope = (request: LLMRequest) => bytes(JSON.stringify({
  system: request.system, messages: request.messages, tools: request.tools,
}))

/** Never substitute a provider token estimate for a hard input bound. Use
 * every actual route/model capacity constraint, and a 4096 output default
 * limited by the selected model. Actual usage is independently provider data. */
function capacity(resolved: Resolved) {
  const model = resolved.model
  // Common request normalization does not erase selected model/route
  // defaults. The actual Responses protocol accepts independent instructions
  // and raw HTTP overlays may override context or output limits. Never strip
  // user configuration or call a route unable to enforce maxTokens (ChatGPT
  // plan); such a producer is explicitly unavailable.
  if (model.route.id === "openai-chatgpt-plan" || model.route.body.from === OpenAIResponses.chatGPTRoute.body.from ||
    [model.route.defaults.http?.body, model.defaults?.http?.body, resolved.http?.body]
      .some((body) => body !== undefined && Object.keys(body).length > 0) ||
    [model.route.defaults.providerOptions?.openai, model.defaults?.providerOptions?.openai]
      .some((options) => options !== undefined && Object.hasOwn(options, "instructions"))) return
  const context = [model.route.defaults.limits?.context, model.defaults?.limits?.context]
  const input = [model.route.defaults.limits?.input, model.defaults?.limits?.input]
  const output = [model.route.defaults.limits?.output, model.defaults?.limits?.output,
    model.route.defaults.generation?.maxTokens, model.defaults?.generation?.maxTokens]
  if ([...context, ...input, ...output].some((n) => n !== undefined && !positive(n)) ||
    !context.some(positive) || !output.some(positive)) return
  const reserve = Math.min(4096, ...output.filter(positive))
  const limit = Math.min(Math.min(...context.filter(positive)) - reserve, ...input.filter(positive))
  return positive(limit) && positive(reserve) ? { limit, reserve } : undefined
}

function wire(resolved: Resolved, carrier: string, reserve: number, correction?: ProducerCorrectionReason) {
  return LLM.request({ ...resolved,
    system: [SystemPart.make(WORKING_MEMORY_PRODUCER_PROMPT +
      (correction === undefined ? "" : "\n\n" + workingMemoryCorrectionPrompt(correction)))],
    messages: [Message.user(carrier)], tools: [], generation: { maxTokens: reserve },
  })
}

function effectiveCaps(resolved: Resolved, limits: NonNullable<ReturnType<typeof capacity>>) {
  // Reserve the complete static envelope for the data-only carrier and the
  // optional exact correction. JSON escaping is then measured on *each*
  // actual normalized request before any provider dispatch.
  const fixed = Math.max(envelope(wire(resolved, "", limits.reserve)),
    ...PRODUCER_CORRECTION_REASONS.map((reason) => envelope(wire(resolved, "", limits.reserve, reason))))
  const producerBytes = Math.min(NATIVE_CAPS.producerBytes, limits.limit - fixed)
  return positive(producerBytes) ? { ...NATIVE_CAPS, producerBytes } : undefined
}

/** This is a single actual native stream, not a model/tool loop. A malformed
 * transport cannot be turned into a reducer response-phase retry. Reasoning
 * blocks are closed/accounted but never retained as response text. */
const response = Effect.fnUntraced(function* (deps: Dependencies, input: Input, request: LLMRequest, limit: number) {
  let step = false, stepFinished = false, finished = false, count = 0, amount = 0
  const chunks: string[] = []
  const open = new Map<string, "text" | "reasoning">(), used = new Set<string>()
  const fail = () => Effect.fail(new ProducerFailure("producer stream incomplete or invalid"))
  yield* deps.llm.stream(request).pipe(Stream.runForEach((event) => {
    if (++count > 65_536 || finished) return fail()
    if (event.type === "step-start") {
      if (step || event.index !== 0) return fail()
      step = true
      return Effect.void
    }
    if (!step) return fail()
    if (event.type === "finish") {
      if (!stepFinished || event.reason !== "stop" || open.size) return fail()
      finished = true
      return Effect.void
    }
    if (stepFinished) return fail()
    if (event.type === "step-finish") {
      if (event.index !== 0 || event.reason !== "stop" || open.size) return fail()
      stepFinished = true
      return Effect.void
    }
    if (event.type === "text-start" || event.type === "reasoning-start") {
      if (used.has(event.id) || bytes(event.id) > 1024) return fail()
      used.add(event.id)
      open.set(event.id, event.type === "text-start" ? "text" : "reasoning")
      return Effect.void
    }
    if (event.type === "text-delta" || event.type === "reasoning-delta") {
      if (open.get(event.id) !== (event.type === "text-delta" ? "text" : "reasoning")) return fail()
      amount += bytes(event.text)
      if (amount > limit) return fail()
      if (event.type === "text-delta") chunks.push(event.text)
      return Effect.void
    }
    if (event.type === "text-end" || event.type === "reasoning-end") {
      if (open.get(event.id) !== (event.type === "text-end" ? "text" : "reasoning")) return fail()
      open.delete(event.id)
      return Effect.void
    }
    // Tool input/call/result, provider error, retraction and any unknown
    // event are never acceptable to this nonacting auxiliary model.
    return fail()
  }), Effect.provideService(RequestAdmission.Caller, input.native.sessionID))
  const text = chunks.join("")
  if (!step || !stepFinished || !finished || open.size || !text.isWellFormed() || bytes(text) > limit)
    return yield* Effect.fail(new ProducerFailure("producer stream incomplete or invalid"))
  return text
})

/** The original prepared custody is the ONLY source used by both attempts.
 * Recheck it before first dispatch, named correction, and inside the actual
 * native publication transaction. No new data, caller instructions or
 * fallback summary enters either provider request. */
export const produceNativeWorkingMemory = Effect.fnUntraced(function* (deps: Dependencies, input: Input) {
  const { native, keepTokens, reason } = input
  const deadline = performance.now() + 600_000
  const db = deps.database.db
  let admitted = false, lastLive = true
  const registrationCurrent = () => lastLive && deps.enabled() && deps.canonicalRecall() === native.recallRegistration
  const live = Effect.gen(function* () {
    // Actual Config.entries loads global provider policy; evaluate the
    // currently loaded Catalog provider.use rule AFTER that observation.
    lastLive = (yield* deps.liveEnabled) && (yield* native.providerCurrent)
    return registrationCurrent()
  })
  const resolve = Effect.gen(function* () {
    if (!(yield* live)) return
    const selected = yield* native.current
    return (yield* live) ? selected : undefined
  })
  const preflightRefused = (reason: string) => Effect.logWarning("native working memory preflight refused", {
    sessionID: native.sessionID, reason,
  }).pipe(Effect.as("stale" as const))
  const work = Effect.gen(function* () {
    const initial = yield* resolve
    if (!initial) return yield* preflightRefused("native authority unavailable")
    const limits = capacity(initial)
    if (!limits) return yield* preflightRefused("unsupported producer route or unknown capacity")
    const caps = effectiveCaps(initial, limits)
    if (!caps) return yield* preflightRefused("static producer envelope exceeds capacity")
    const prepared = yield* prepareNativeWorkingMemory(db, {
      sessionID: native.sessionID, resolvedAgentID: native.agentID, caps,
      selection: { keepTokens, manual: reason === "manual", deadline,
        carrierFits: (carrier) => envelope(wire(initial, carrier, limits.reserve)) <= limits.limit &&
          PRODUCER_CORRECTION_REASONS.every((code) => envelope(wire(initial, carrier, limits.reserve, code)) <= limits.limit),
      },
    })
    yield* Effect.annotateCurrentSpan({ "orchestra.working_memory.prepare_rows": prepared.readCost.rows,
      "orchestra.working_memory.prepare_bytes": prepared.readCost.bytes })
    const captured = prepared.capture
    if (captured.current.id !== native.currentInput.id || captured.current.seq !== native.currentInput.seq ||
      captured.scope.agentID !== native.agentID || captured.scoped || captured.attempt?.terminal === 1 ||
      captured.attempt?.phase === "held") return "stale" as const
    const make = (selected: Resolved, correction?: ProducerCorrectionReason) => {
      const found = capacity(selected)
      if (!found || found.limit !== limits.limit || found.reserve !== limits.reserve) return
      const request = wire(selected, prepared.carrier, limits.reserve, correction)
      return envelope(request) <= limits.limit ? request : undefined
    }
    const first = yield* resolve
    const initialRequest = first && make(first)
    if (!initialRequest) return yield* preflightRefused("fresh route or complete producer envelope unavailable")
    const messageID = SessionMessage.ID.create()
    const publicationCurrent = Effect.gen(function* () {
      // Last actual config/provider policy observation must follow any
      // awaited owner/permission check, even inside bounded SQL custody.
      // This never invokes the model resolver, transport or credentials.
      return registrationCurrent() && (yield* native.publicationCurrent) && (yield* live)
    })
    return yield* Effect.uninterruptibleMask((restore) => {
      const run = Effect.gen(function* () {
        let correction: ProducerCorrectionReason | undefined
        for (let attempt = 0; attempt < 2; attempt++) {
          const selected = attempt === 0 ? undefined : yield* resolve
          let request = attempt === 0 ? initialRequest : selected && make(selected, correction)
          if (!request) return "stale" as const
          yield* SessionCompaction.observeProducer(request)
          // Observe/resolve may suspend. This final fresh route replaces old
          // auth/headers, then exact bounded physical receipts and read-only
          // current authority must agree just before dispatch.
          const fresh = yield* resolve
          request = fresh && make(fresh, correction)
          if (!request) return "stale" as const
          if (!(yield* publicationCurrent)) return "stale" as const
          yield* prepared.current(db, publicationCurrent)
          if (!registrationCurrent()) return "stale" as const
          const actual = yield* response(deps, input, request, caps.producerBytes)
          const candidate = prepared.apply(actual)
          if (!candidate.ok) {
            // Only a genuine complete producer response passed into the
            // already-authorized reducer can name this one correction.
            if (attempt !== 0 || !PRODUCER_CORRECTION_REASONS.includes(candidate.reason as ProducerCorrectionReason))
              return "failed" as const
            correction = candidate.reason as ProducerCorrectionReason
            continue
          }
          const ready = yield* resolve
          if (!ready || !make(ready, correction)) return "stale" as const
          return { ...candidate.commitInput(reason), messageID }
        }
        return "failed" as const
      })
      return Effect.gen(function* () {
        // Use the real transaction scheduler: its delivery worker is
        // explicitly interruptible even though admission/SQL is masked.
        yield* EventV2.deferNotifications(deps.events.transact(Effect.gen(function* () {
          yield* deps.events.publish(SessionEvent.Compaction.Started, {
            sessionID: native.sessionID, messageID, timestamp: yield* DateTime.now, reason,
          })
        })))
        admitted = true
        const accepted = yield* restore(run)
        if (typeof accepted === "string") return accepted
        // Actual SQL mutation/worker registration is masked. An arbitrary
        // listener cannot hold this pass open or turn a committed marker
        // into a Failed event after commit.
        return yield* EventV2.deferNotifications(Host.commit(deps.database, deps.events, accepted, publicationCurrent, registrationCurrent))
          .pipe(Effect.as("committed" as const), Effect.catchCause((cause) =>
            db.transaction((tx) => Effect.gen(function* () {
              const terminal = yield* Host.compactionLifecycle(tx, native.sessionID, messageID, reason)
              if (terminal.kind !== "terminal" || !terminal.typed) return yield* Effect.failCause(cause)
              const stored = yield* Host.anchor(tx, native.sessionID)
              return stored.anchor.kind === "bound" && stored.anchor.eventID === terminal.eventID &&
                stored.anchor.row.id === messageID && stored.anchor.render === accepted.render &&
                isDeepStrictEqual(stored.anchor.checkpoint, accepted.checkpoint) ? "committed" as const : "stale" as const
            })).pipe(Effect.catchTag("SqlError", Effect.die))))
      }).pipe(Effect.onExit((exit) => {
        if (Exit.isSuccess(exit) && exit.value === "committed") return Effect.void
        // Check the actual durable lifecycle in the same enclosing write
        // transaction as Failed. No duplicate terminal, even if the typed
        // pointer has been invalidated after its real EndedV2 commit.
        return EventV2.deferNotifications(deps.events.transact(Effect.gen(function* () {
          const lifecycle = yield* Host.compactionLifecycle(db, native.sessionID, messageID, reason)
          if (lifecycle.kind !== "started") return
          yield* deps.events.publish(SessionEvent.Compaction.Failed, {
            sessionID: native.sessionID, messageID, timestamp: yield* DateTime.now, reason,
            error: { type: "unknown", message: Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)
              ? "Working memory compaction interrupted" : "Working memory compaction refused or failed" },
          })
        }))).pipe(Effect.catch(() => Effect.logWarning("native compaction terminal receipt unavailable", { sessionID: native.sessionID })))
      }))
    })
  })
  return yield* work.pipe(
    Effect.timeoutOrElse({ duration: "600 seconds", orElse: () => Effect.succeed(admitted ? "failed" as const : "stale" as const) }),
    Effect.catch((error) => Effect.logWarning("native working memory pass refused", {
      sessionID: native.sessionID, reason: error instanceof Host.Refusal || error instanceof NativePreflightRefusal
        ? error.reason : "producer-failed",
    }).pipe(Effect.as(!admitted || error instanceof Host.Refusal || error instanceof NativePreflightRefusal ? "stale" as const : "failed" as const))),
    Effect.catchDefect(() => Effect.logWarning("native working memory internal failure", { sessionID: native.sessionID })
      .pipe(Effect.as(admitted ? "failed" as const : "stale" as const))),
  ) satisfies Effect.Effect<Outcome>
})

export * as GeminiTurn from "./turn"

import { randomUUID } from "node:crypto"
import { HostedText } from "@orchestra/engine-common/hosted-text"
import { AcpOutput } from "@orchestra/engine-common/acp-output"
import { LLMEvent } from "@orchestra/llm"
import { Cause, Effect } from "effect"
import { GeminiProcess } from "./process"

type Turn = HostedText.Turn
type Options = Omit<GeminiProcess.Options, "resumeID" | "onUpdate" | "mcpServers">
type State = Record<string, unknown>
const record = (value: unknown): State => {
  if (value === undefined) return {}
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Gemini qualification state is invalid")
  return value as State
}

function ready(value: unknown) {
  const state = record(value)
  if (state.pendingDelivery !== undefined) throw new Error("Gemini delivery outcome is unresolved; refusing to replay")
  const sessionId = state.sessionId
  if (sessionId !== undefined && (typeof sessionId !== "string" || !sessionId.trim()))
    throw new Error("Gemini qualification session identity is invalid")
  if (sessionId === undefined && (state.delivery !== undefined || state.delivered !== undefined || state.contextHash !== undefined))
    throw new Error("Gemini delivery state has no native conversation identity")
  return { state, sessionId }
}

/**
 * Internal fixture qualification seam, NOT a registered ExecutionHost or an authenticated product entrypoint.
 * ACP user-text is not an authoritative system channel. This text envelope proves delivery only; native
 * tool governance, system instruction semantics, native compaction and entitlement require separate evidence.
 * The pending delivery record lives in the existing host metadata namespace and describes uncertain native
 * acceptance, not a replacement runner recovery journal. It has no automatic release or retry operation.
 */
export function run(turn: Turn, options: Options, emit: (event: LLMEvent) => void) {
  return Effect.gen(function* () {
    const stored = yield* turn.state.get
    const { state, sessionId } = yield* Effect.try({ try: () => ready(stored), catch: (cause) => cause })
    const { prompt, delivery } = yield* Effect.try({
      try: () => HostedText.prepare(turn, state, "Gemini ACP"),
      catch: (cause) => cause,
    })
    const attempt = randomUUID()
    let output: ReturnType<typeof AcpOutput.make> | undefined
    let finish: Extract<LLMEvent, { type: "step-finish" }> | undefined
    let failed = false
    const projected = (event: LLMEvent) => {
      if (LLMEvent.is.stepFinish(event)) { finish = event; return }
      if (LLMEvent.is.providerError(event)) failed = true
      emit(event)
    }
    // A normal scoped return alone is not a receipt: require a valid terminal output, then persist acceptance.
    const accepted = yield* GeminiProcess.withSession({
      ...options,
      resumeID: sessionId,
      mcpServers: [],
      onUpdate: (notification) => {
        if (!output) throw new Error("Gemini update arrived before qualified prompt")
        output.update(notification)
      },
    }, (session) => Effect.gen(function* () {
      if (sessionId !== undefined && session.id !== sessionId)
        return yield* Effect.fail(new Error("Gemini resumed a different conversation"))
      // Refuse concurrent or changed metadata instead of writing over a different attempt.
      yield* turn.state.update((current) => {
        const latest = ready(current)
        if (JSON.stringify(latest.state) !== JSON.stringify(state))
          throw new Error("Gemini delivery state changed before handoff")
        return { ...latest.state, sessionId: session.id, pendingDelivery: attempt }
      })
      const projection = AcpOutput.make({ sessionID: session.id, blockPrefix: attempt, emit: projected })
      output = projection
      const reply = yield* Effect.tryPromise({ try: () => session.prompt(prompt), catch: (cause) => cause })
      projection.finish(reply.stopReason)
      if (!finish) return yield* Effect.fail(new Error("Gemini prompt did not qualify for a delivery receipt"))
      return session.id
    })).pipe(Effect.catchCause((cause) => {
      // Scope cleanup runs before this handler; an interrupted attempt stays unresolved.
      if (Cause.hasInterrupts(cause)) return Effect.failCause(cause)
      if (!failed) {
        if (output && !finish) output.fail("Gemini ACP qualification failed")
        else projected(LLMEvent.providerError({ message: "Gemini ACP qualification failed", retryable: false }))
      }
      return Effect.failCause(cause)
    }))
    const terminal = finish as Extract<LLMEvent, { type: "step-finish" }> | undefined
    if (!terminal) return yield* Effect.fail(new Error("Gemini has no terminal delivery evidence"))
    yield* turn.state.update((current) => {
      const latest = record(current)
      if (latest.pendingDelivery !== attempt || latest.sessionId !== accepted)
        throw new Error("Gemini delivery receipt does not match the pending attempt")
      const next: State = { ...delivery.acknowledgeTurn(latest), sessionId: accepted }
      // Preserve all other metadata while retiring only this attempt's pending marker.
      delete next.pendingDelivery
      return next
    })
    emit(terminal)
    return accepted
  })
}

export * as GeminiTurn from "./turn"

import { randomUUID } from "node:crypto"
import type { ModelV2 } from "@orchestra/core/model"
import type { AppProcess } from "@orchestra/core/process"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { HostedText } from "@orchestra/engine-common/hosted-text"
import { AcpOutput } from "@orchestra/engine-common/acp-output"
import { AcpSession } from "@orchestra/engine-common/acp-session"
import { LLMEvent } from "@orchestra/llm"
import { Cause, Effect, Queue, Stream } from "effect"
import { GeminiProcess } from "./process"
import { GeminiMcp } from "./mcp"
import { GeminiInstructionProfile } from "./instruction-profile"
import { GeminiPermission } from "./permission"

type Turn = HostedText.Turn & Pick<ExecutionHost.Turn, "model"> & {
  readonly session?: Pick<ExecutionHost.Turn["session"], "id">
}
type Options = Omit<GeminiProcess.Options, "resumeID" | "onUpdate" | "onPermission" | "mode" | "mcpServers" | "model" | "thoughtLevel" | "instructionProfile" | "coreSessionID"> & {
  /** The product selects its managed native profile; omission retains the private text-only seam. */
  readonly instructionProfile?: GeminiInstructionProfile.Options
  /** Trusted translation only; the runner's model is the requested identity. */
  readonly mapping: {
    readonly canonical: ModelV2.Ref
    readonly native: { readonly model: string; readonly thoughtLevel?: string }
  }
}
type State = Record<string, unknown>
type Tools = {
  readonly turn: ExecutionHost.Turn
  readonly governed: ReturnType<typeof ExecutionHost.governedPlaybookGate>
}
const OUTPUT_EVENTS = 128
const OUTPUT_BYTES = 4 * 1024 * 1024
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
  if (sessionId === undefined && (state.delivery !== undefined || state.delivered !== undefined || state.contextHash !== undefined ||
      state.instructionProfile !== undefined))
    throw new Error("Gemini delivery state has no native conversation identity")
  return { state, sessionId }
}

/**
 * Internal fixture qualification seam, NOT a registered ExecutionHost or an authenticated product entrypoint.
 * Default ACP user-text is not an authoritative system channel. An opt-in auxiliary workspace projects
 * instructions separately through native rule discovery; neither path proves authenticated vendor delivery.
 * Native tool governance, aggregate rules budgeting, native compaction and entitlement need separate evidence.
 * The pending delivery record lives in the existing host metadata namespace and describes uncertain native
 * acceptance, not a replacement runner recovery journal. It has no automatic release or retry operation.
 */
export function run(turn: Turn, options: Options, emit: (event: LLMEvent) => void) {
  return execute(turn, capture(turn, options), emit)
}

function execute(turn: Turn, captured: ReturnType<typeof capture>, emit: (event: LLMEvent) => void, tools?: Tools) {
  return Effect.gen(function* () {
    const selected = captured.selected
    if (!selected) return yield* Effect.fail(new Error("Exact Gemini model selection is unavailable"))
    const stored = yield* turn.state.get
    const { state, sessionId } = yield* Effect.try({ try: () => ready(stored), catch: (cause) => cause })
    const instructionProfile = yield* Effect.try({
      try: () => {
        const profile = captured.instructionProfile ? GeminiInstructionProfile.snap(
          captured.instructionProfile, captured.coreSessionID,
          { ...captured.invocation, canonical: captured.canonical, native: selected },
        ) : undefined
        if (sessionId !== undefined && (profile
          ? state.instructionProfile !== GeminiInstructionProfile.binding(profile, sessionId)
          : state.instructionProfile !== undefined))
          throw new Error("Gemini instruction profile changed for the existing native conversation")
        return profile
      },
      catch: (cause) => cause,
    })
    const { prompt, delivery, instructions } = yield* Effect.try({
      try: () => HostedText.prepare(turn, state, "Gemini ACP", { separateInstructions: instructionProfile !== undefined }),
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
    const accepted = yield* Effect.scoped(Effect.gen(function* () {
      if (instructionProfile) yield* GeminiInstructionProfile.open(instructionProfile, instructions!)
      const mcp = tools ? yield* GeminiMcp.open(tools.turn, { governed: tools.governed }) : undefined
      const managed = captured.instructionProfile?.mode === "managed"
      const permission = managed ? GeminiPermission.make(tools && !tools.turn.terminal
        ? tools.turn.tools.map((tool) => tool.name) : []) : undefined
      let acceptingMcp = false
      let nativeSessionID: string | undefined
      return yield* GeminiProcess.withSession({
        // Only the captured mapping supplies selectors; residual caller fields cannot override it.
        ...captured.invocation,
        ...selected,
        observer: captured.observer,
        coreSessionID: captured.coreSessionID,
        instructionProfile,
        resumeID: sessionId,
        mcpServers: mcp ? [{ ...mcp.descriptor,
          ...(managed ? { _meta: { antigravity: { forceAllToolsEager: true } } } : {}),
        }] : [],
        mode: managed ? "default" : undefined,
        onPermission: permission ? (request, raw) => acceptingMcp && request.sessionId === nativeSessionID
          ? permission(request, raw) : AcpSession.refusePermission(request) : undefined,
        onUpdate: (notification) => {
          if (!output) throw new Error("Gemini update arrived before qualified prompt")
          if (mcp && notification.sessionId === nativeSessionID &&
              (notification.update.sessionUpdate === "tool_call" || notification.update.sessionUpdate === "tool_call_update")) {
            // ACP observations carry no documented MCP request identity. The Core records the real
            // MCP executions; these updates never authorize, settle, mark a playbook or acknowledge delivery.
            return
          }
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
          return {
            ...latest.state, sessionId: session.id, pendingDelivery: attempt,
            ...(instructionProfile ? { instructionProfile: GeminiInstructionProfile.binding(instructionProfile, session.id) } : {}),
          }
        })
        const projection = AcpOutput.make({ sessionID: session.id, blockPrefix: attempt, emit: projected })
        output = projection
        nativeSessionID = session.id
        if (mcp) yield* mcp.activate
        acceptingMcp = mcp !== undefined
        const reply = yield* Effect.tryPromise({ try: () => session.prompt(prompt), catch: (cause) => cause })
          .pipe(Effect.ensuring(Effect.sync(() => { acceptingMcp = false })))
        projection.finish(reply.stopReason)
        if (!finish) return yield* Effect.fail(new Error("Gemini prompt did not qualify for a delivery receipt"))
        // An invalid/cancelled ACP result exits directly into aborting cleanup. For a valid
        // result, seal admission and join accepted calls before committing or emitting the held terminal.
        if (mcp) yield* mcp.receipt
        return session.id
      }))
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

/** Incremental bridge. A synchronous ACP producer cannot await a slow consumer:
 * bound the pending queue and fail the owned turn on overflow, without silently dropping events or replaying.
 */
export function stream(turn: Turn, options: Options) {
  return streamed(turn, capture(turn, options))
}

/** Core-owned MCP integration used by the managed product host. The runner owns execution and
 * persisted tool events; the adapter admits only its exact active native MCP transport.
 */
export function streamWithTools(
  turn: ExecutionHost.Turn,
  options: Options,
  governed: ReturnType<typeof ExecutionHost.governedPlaybookGate>,
) {
  return streamed(turn, capture(turn, options), { turn, governed })
}

function streamed(turn: Turn, captured: ReturnType<typeof capture>, tools?: Tools) {
  return Stream.suspend(() => {
    let pendingBytes = 0
    let overflow: Error | undefined
    // run emits one of these fixed terminals only after its durable receipt. Reserve both its slot
    // and bytes so that a full normal-event buffer cannot reject that already-committed terminal.
    const terminalBytes = Math.max(...(["stop", "length"] as const).map((reason) =>
      Buffer.byteLength(JSON.stringify(LLMEvent.stepFinish({ index: 0, reason })), "utf8"),
    ))
    return Stream.callback<{ event: LLMEvent; bytes: number }, unknown, AppProcess.Service>((queue) =>
      execute(turn, captured, (event) => {
        if (overflow) throw overflow
        const bytes = Buffer.byteLength(JSON.stringify(event), "utf8")
        if (!LLMEvent.is.stepFinish(event)) {
          const limit = Queue.sizeUnsafe(queue) >= OUTPUT_EVENTS ? "event"
            : pendingBytes + bytes > OUTPUT_BYTES - terminalBytes ? "byte" : undefined
          if (limit) {
            overflow = new Error(`Gemini stream output exceeded the ${limit} budget`)
            throw overflow
          }
        }
        if (!Queue.offerUnsafe(queue, { event, bytes })) throw new Error("Gemini stream consumer is closed")
        pendingBytes += bytes
      }, tools).pipe(
        // run has already joined its managed process before either terminal reaches the consumer.
        // Keep the first overflow diagnostic even if run's error projection also meets the full queue.
        Effect.matchCauseEffect({
          onFailure: (cause) => Queue.failCause(queue,
            overflow && !Cause.hasInterrupts(cause) ? Cause.fail(overflow) : cause),
          onSuccess: () => Queue.end(queue),
        }),
        Effect.asVoid,
      ),
    { bufferSize: OUTPUT_EVENTS + 1 }).pipe(Stream.map(({ event, bytes }) => {
      pendingBytes -= bytes
      return event
    }))
  })
}

function capture(turn: Turn, options: Options) {
  // Both entrypoints snapshot caller-owned selection and invocation before subscription or state waits.
  return {
    selected: selection(turn.model, options.mapping),
    invocation: { executable: options.executable, cwd: options.cwd, env: { ...options.env } },
    observer: options.observer,
    coreSessionID: turn.session?.id,
    canonical: turn.model ? { ...turn.model } : undefined,
    instructionProfile: options.instructionProfile ? { ...options.instructionProfile } : undefined,
  }
}

function selection(ref: Turn["model"], mapping: Options["mapping"]) {
  const canonical = mapping?.canonical
  const native = mapping?.native
  if (!ref || !canonical || !native ||
      !identity(ref.providerID) || !identity(ref.id) ||
      (ref.variant !== undefined && !identity(ref.variant)) ||
      ref.providerID !== canonical.providerID || ref.id !== canonical.id || ref.variant !== canonical.variant ||
      !identity(native.model) || (native.thoughtLevel !== undefined && !identity(native.thoughtLevel)) ||
      (ref.variant !== undefined && native.thoughtLevel === undefined)) return
  return { model: native.model, ...(native.thoughtLevel === undefined ? {} : { thoughtLevel: native.thoughtLevel }) }
}

function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}


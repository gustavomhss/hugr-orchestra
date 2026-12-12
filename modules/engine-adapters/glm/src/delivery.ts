export * as ZCodeDelivery from "./delivery"

import { createHash } from "node:crypto"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { HostedText } from "@orchestra/engine-common/hosted-text"
import { LLMEvent } from "@orchestra/llm"
import { Cause, Effect } from "effect"
import { ZCodeCommand } from "./command"
import { ZCodeCommandEvidence } from "./command-evidence"
import { ZCodeTextProjection } from "./text-projection"
import { ZCodeSelection } from "./model-selection"

type Turn = HostedText.Turn & Pick<ExecutionHost.Turn, "model">
type Draft = ReturnType<typeof ZCodeCommand.createDraft>
type Text = ReturnType<typeof ZCodeCommand.text>
type Plan = { readonly draft?: Draft; readonly text: Text }
type Transcript = {
  readonly draftAck?: unknown
  readonly textAck: unknown
  readonly subscriptionId: string
  readonly logEpoch: string
  readonly turnId: string
  readonly frames: readonly unknown[]
  /** The raw response to the separate v4/commands/query, not a synthetic copy of the direct ACK. */
  readonly query: unknown
}
type State = Record<string, unknown>

function invalid(message: string): never { throw new Error("ZCode qualification: " + message) }
function record(value: unknown): State {
  if (value === undefined) return {}
  if (typeof value !== "object" || value === null || Array.isArray(value)) return invalid("invalid host metadata")
  return value as State
}
function read(value: unknown, options: Omit<Options, "selection">) {
  const state = record(value)
  if (state.pendingDelivery !== undefined) return invalid("native outcome unresolved; refusing to replay")
  const sessionId = state.sessionId
  if (sessionId !== undefined) {
    if (sessionId !== options.sessionId || state.clientId !== options.clientId ||
        state.workspacePath !== options.workspace.workspacePath || state.workspaceKey !== options.workspace.workspaceKey)
      return invalid("native conversation identity or workspace mismatch")
  } else if (state.delivery !== undefined || state.delivered !== undefined || state.contextHash !== undefined ||
      state.clientId !== undefined || state.workspacePath !== undefined || state.workspaceKey !== undefined) {
    return invalid("delivery metadata has no conversation identity")
  }
  if ((sessionId === undefined) !== (options.draftCommandId !== undefined))
    return invalid("exact draft/resume identity required")
  if (state.lastCommandId === options.commandId || options.draftCommandId === options.commandId)
    return invalid("command identity reused")
  return state
}

export type Options = Omit<Parameters<typeof ZCodeCommand.text>[0], "text" | "modelSelection"> & {
  readonly selection: Omit<ZCodeSelection.Request, "ref">
  /** Reserved by the caller before fixture handoff; never invent a replacement session on resume. */
  readonly draftCommandId?: string
}

function admitted(observation: ZCodeCommandEvidence.Observation) {
  if ((observation.acknowledgement !== "accepted" && observation.acknowledgement !== "duplicate") ||
      !("receipt" in observation) || !observation.receipt)
    return invalid("command not confirmed")
  return observation.receipt
}

function qualify(plan: Plan, transcript: Transcript, prompt: string) {
  if (plan.draft) {
    const draft = admitted(ZCodeCommand.acknowledge(plan.draft, transcript.draftAck))
    if (draft.type !== "createSession" || draft.sessionId !== plan.draft.payload.sessionId)
      return invalid("draft identity mismatch")
  } else if (transcript.draftAck !== undefined) return invalid("unexpected draft receipt on resume")
  const direct = admitted(ZCodeCommand.acknowledge(plan.text, transcript.textAck))
  if (direct.type !== "inputAccepted" || direct.input.delivery !== "startNow")
    return invalid("input not admitted as the current turn")
  const key = { sessionId: plan.text.sessionId, commandId: plan.text.commandId }
  const evidence = ZCodeCommandEvidence.decode([key], transcript.query)[0]!
  const reconciled = admitted(evidence)
  if (reconciled.type !== "inputAccepted" || reconciled.input.delivery !== "startNow" ||
      reconciled.input.inputId !== direct.input.inputId ||
      (direct.input.messageId !== undefined && reconciled.input.messageId !== direct.input.messageId))
    return invalid("input receipt changed during reconciliation")
  if (!("turn" in evidence) || evidence.turn?.turnId !== transcript.turnId ||
      evidence.turn.state !== "completedSuccess") return invalid("native turn not completed")
  for (const id of [transcript.subscriptionId, transcript.logEpoch, transcript.turnId])
    if (typeof id !== "string" || !id.trim() || id.length > 512) return invalid("invalid projection identity")
  if (!Array.isArray(transcript.frames) || transcript.frames.length > 4096) return invalid("fixture frame budget exceeded")
  const projection = ZCodeTextProjection.make({
    sessionId: plan.text.sessionId, commandId: plan.text.commandId, turnId: transcript.turnId,
    subscriptionId: transcript.subscriptionId, logEpoch: transcript.logEpoch, blockPrefix: plan.text.commandId,
    expectedText: prompt, expectedSelection: plan.text.payload.modelSelection,
  })
  const events: LLMEvent[] = []
  // Fixture-only batch, no model, tool or RPC executor. Use the actual bounded projection, not an inferred success.
  for (const frame of transcript.frames) for (const event of projection.apply(frame)) events.push(event)
  const terminal = projection.settle(evidence)
  return { events, terminal, inputId: direct.input.inputId, turnId: transcript.turnId }
}

/**
 * Private transcript-qualification seam for the existing runner metadata port. The fixture owner supplies
 * one finite transcript; this function neither opens a real ZCode session nor sends any RPC. Persist a
 * pending handoff before invoking the fixture, refuse every unresolved attempt, and retire the shared
 * delivery cursor only after matching ACK, exact native user row, full output and independent terminal evidence.
 * No automatic release/replay, second recovery journal, context authority or native tool grants.
 */
export function run<E, R>(
  turn: Turn,
  options: Options,
  exchangeFixture: (plan: Plan) => Effect.Effect<Transcript, E, R>,
  emit: (event: LLMEvent) => void,
) {
  return Effect.gen(function* () {
    const input = yield* Effect.try({
      try: () => {
        if (turn.model === undefined) invalid("exact requested model is missing")
        // Keep one invocation identity across asynchronous metadata reads, writes and handoff.
        return {
          sessionId: options.sessionId, clientId: options.clientId, commandId: options.commandId,
          issuedAt: options.issuedAt,
          workspace: { workspacePath: options.workspace.workspacePath, workspaceKey: options.workspace.workspaceKey },
          ...(options.draftCommandId === undefined ? {} : { draftCommandId: options.draftCommandId }),
          modelSelection: ZCodeSelection.resolve({
            ref: turn.model, mapping: options.selection.mapping, available: options.selection.available,
          }),
        }
      },
      catch: (cause) => cause,
    })
    const stored = yield* turn.state.get
    const prepared = yield* Effect.try({
      try: () => {
        const state = read(stored, input)
        const { prompt, delivery } = HostedText.prepare(turn, state, "ZCode")
        const text = ZCodeCommand.text({ ...input, text: prompt })
        const draft = input.draftCommandId === undefined ? undefined
          : ZCodeCommand.createDraft({ ...input, commandId: input.draftCommandId })
        const pending = {
          version: 1, commandId: text.commandId,
          ...(draft ? { draftCommandId: draft.commandId } : {}),
          promptHash: createHash("sha256").update(prompt).digest("hex"), modelSelection: input.modelSelection,
        }
        return { state, prompt, delivery, plan: { ...(draft ? { draft } : {}), text }, pending }
      },
      catch: (cause) => cause,
    })
    const { state, prompt, delivery, plan, pending } = prepared
    yield* turn.state.update((current) => {
      const latest = read(current, input)
      if (JSON.stringify(latest) !== JSON.stringify(state)) return invalid("metadata changed before handoff")
      return {
        ...latest, sessionId: input.sessionId, clientId: input.clientId,
        workspacePath: input.workspace.workspacePath, workspaceKey: input.workspace.workspaceKey,
        pendingDelivery: pending,
      }
    })
    const result = yield* Effect.suspend(() => exchangeFixture(plan)).pipe(
      Effect.flatMap((transcript) => Effect.try({ try: () => qualify(plan, transcript, prompt), catch: (cause) => cause })),
      Effect.catchCause((cause) => {
        if (Cause.hasInterrupts(cause)) return Effect.failCause(cause)
        emit(LLMEvent.providerError({ message: "ZCode delivery qualification failed", retryable: false }))
        return Effect.failCause(cause)
      }),
    )
    // Keep the terminal event behind the durable write. The existing runner owns actual Session publication.
    yield* turn.state.update((current) => {
      const latest = record(current)
      if (latest.sessionId !== input.sessionId || latest.clientId !== input.clientId ||
          latest.workspacePath !== input.workspace.workspacePath || latest.workspaceKey !== input.workspace.workspaceKey ||
          JSON.stringify(latest.pendingDelivery) !== JSON.stringify(pending))
        return invalid("terminal evidence does not match pending delivery")
      const next: State = {
        ...delivery.acknowledgeTurn(latest), lastCommandId: pending.commandId,
        lastInputId: result.inputId, lastTurnId: result.turnId,
      }
      delete next.pendingDelivery
      return next
    })
    for (const event of result.events) emit(event)
    emit(result.terminal)
    return input.sessionId
  })
}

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
function read(value: unknown, options: Omit<Options, "selection">, instructionProfile?: string) {
  const state = record(value)
  if (state.pendingDelivery !== undefined) return invalid("native outcome unresolved; refusing to replay")
  const sessionId = state.sessionId
  if (sessionId !== undefined) {
    if (sessionId !== options.sessionId || state.clientId !== options.clientId ||
        state.workspacePath !== options.workspace.workspacePath || state.workspaceKey !== options.workspace.workspaceKey)
      return invalid("native conversation identity or workspace mismatch")
    if (state.instructionProfile !== instructionProfile)
      return invalid("instruction profile changed for the native conversation")
  } else if (state.delivery !== undefined || state.delivered !== undefined || state.contextHash !== undefined ||
      state.clientId !== undefined || state.workspacePath !== undefined || state.workspaceKey !== undefined ||
      state.instructionProfile !== undefined) {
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
  /** Reserved creation identity: V4 command in fixtures, session/create RPC ID in the private process. */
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
 * Prepare one durable handoff for the private fixture and process consumers. Shared HostedDelivery
 * remains the only context/cursor authority. An uncertain handoff stays pending and cannot replay.
 */
export function prepare<R = never>(
  turn: Turn,
  options: Options,
  creation: "v4-command" | "legacy-session" = "v4-command",
  instructionProfile?: {
    readonly identity: string
    readonly open: (instructions: string) => Effect.Effect<void, unknown, R>
  },
) {
  return Effect.gen(function* () {
    const profile = instructionProfile ? { ...instructionProfile } : undefined
    const input = yield* Effect.try({
      try: () => {
        if (turn.model === undefined) invalid("exact requested model is missing")
        if (profile && !/^[a-f0-9]{64}$/.test(profile.identity)) invalid("invalid instruction profile identity")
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
        const state = read(stored, input, profile?.identity)
        const { prompt, delivery, instructions } = HostedText.prepare(turn, state, "ZCode", profile ? { separateInstructions: true } : undefined)
        const text = ZCodeCommand.text({ ...input, text: prompt })
        const draft = input.draftCommandId === undefined ? undefined
          : ZCodeCommand.createDraft({ ...input, commandId: input.draftCommandId })
        const pending = {
          version: 1, commandId: text.commandId,
          ...(creation === "legacy-session"
            ? { bootstrap: draft
              ? { method: "session/create", requestId: draft.commandId }
              : { method: "session/resume" } }
            : draft ? { draftCommandId: draft.commandId } : {}),
          promptHash: createHash("sha256").update(prompt).digest("hex"), modelSelection: input.modelSelection,
          ...(profile ? {
            instructionProfile: profile.identity,
            instructionHash: createHash("sha256").update(instructions ?? "").digest("hex"),
          } : {}),
        }
        return { state, prompt, delivery, instructions, plan: { ...(draft ? { draft } : {}), text }, pending }
      },
      catch: (cause) => cause,
    })
    const { state, prompt, delivery, plan, pending } = prepared
    // File preparation cannot acknowledge input. Known IO/budget failures occur before an uncertain handoff exists.
    if (profile) yield* profile.open(prepared.instructions ?? "")
    yield* turn.state.update((current) => {
      const latest = read(current, input, profile?.identity)
      if (JSON.stringify(latest) !== JSON.stringify(state)) return invalid("metadata changed before handoff")
      return {
        ...latest, sessionId: input.sessionId, clientId: input.clientId,
        workspacePath: input.workspace.workspacePath, workspaceKey: input.workspace.workspaceKey,
        ...(profile ? { instructionProfile: profile.identity } : {}),
        pendingDelivery: pending,
      }
    })
    return {
      plan, prompt, sessionId: input.sessionId,
      complete: (result: { readonly inputId: string; readonly turnId: string }) => turn.state.update((current) => {
        const latest = record(current)
        if (latest.sessionId !== input.sessionId || latest.clientId !== input.clientId ||
            latest.workspacePath !== input.workspace.workspacePath || latest.workspaceKey !== input.workspace.workspaceKey ||
            latest.instructionProfile !== profile?.identity ||
            JSON.stringify(latest.pendingDelivery) !== JSON.stringify(pending))
          return invalid("terminal evidence does not match pending delivery")
        const next: State = {
          ...delivery.acknowledgeTurn(latest), lastCommandId: pending.commandId,
          lastInputId: result.inputId, lastTurnId: result.turnId,
        }
        delete next.pendingDelivery
        return next
      }),
    }
  })
}

/** Finite synthetic transcript qualification; it does not open a native session or send RPC. */
export function run<E, R>(
  turn: Turn,
  options: Options,
  exchangeFixture: (plan: Plan) => Effect.Effect<Transcript, E, R>,
  emit: (event: LLMEvent) => void,
) {
  return Effect.gen(function* () {
    const prepared = yield* prepare(turn, options)
    const result = yield* Effect.suspend(() => exchangeFixture(prepared.plan)).pipe(
      Effect.flatMap((transcript) => Effect.try({
        try: () => qualify(prepared.plan, transcript, prepared.prompt), catch: (cause) => cause,
      })),
      Effect.catchCause((cause) => {
        if (Cause.hasInterrupts(cause)) return Effect.failCause(cause)
        emit(LLMEvent.providerError({ message: "ZCode delivery qualification failed", retryable: false }))
        return Effect.failCause(cause)
      }),
    )
    yield* prepared.complete(result)
    for (const event of result.events) emit(event)
    emit(result.terminal)
    return prepared.sessionId
  })
}


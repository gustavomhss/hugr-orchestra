export * as ZCodeRequestAttribution from "./request-attribution"

import type { ZCodeSelection } from "./model-selection"

/** The pinned V4 fact is produced by the native model-request lifecycle, separately from requested selection.
 * It identifies native-reported requests, not a claim about the provider's internal model implementation. */
export function make(input: { readonly sessionId: string; readonly commandId: string; readonly model: ZCodeSelection.Native }) {
  const expected = { sessionId: input.sessionId, commandId: input.commandId, providerId: input.model.providerId, modelId: input.model.modelId }
  const requests = new Map<string, { readonly runtimeTurnId?: string; completed: boolean }>()
  let runtimeTurnId: string | undefined
  return {
    observe(fact: Record<string, unknown>) {
      if (fact.kind !== "model.request.status" || fact.querySource !== "main_turn") return
      if (fact.version !== 1 || fact.sessionId !== expected.sessionId || !identity(fact.requestId) ||
          fact.providerId !== expected.providerId || fact.modelId !== expected.modelId ||
          fact.sourceCommandId !== expected.commandId ||
          (fact.turnId !== undefined && !identity(fact.turnId)))
        throw new Error("ZCode native model request attribution differs from the current turn")
      const observed = { ...(typeof fact.turnId === "string" ? { runtimeTurnId: fact.turnId } : {}) }
      if (runtimeTurnId !== undefined && observed.runtimeTurnId !== undefined && runtimeTurnId !== observed.runtimeTurnId)
        throw new Error("ZCode reported a model request for a different native runtime turn")
      const prior = requests.get(fact.requestId)
      if (prior && prior.runtimeTurnId !== observed.runtimeTurnId)
        throw new Error("ZCode native model request identity changed")
      if (!prior && requests.size >= 256) throw new Error("ZCode native request attribution exceeded its bound")
      runtimeTurnId ??= observed.runtimeTurnId
      requests.set(fact.requestId, { ...observed,
        completed: prior?.completed === true || fact.status === "model_request_completed" })
    },
    complete(admittedInputId: string) {
      // Native telemetry turnId is a runtime turn_UUID; the V4 projection uses its product msg_UUID.
      // The native normalizer instead binds sourceCommandId to TurnStarted.payload.inputId. At this
      // pinned sendText boundary that is the command ID, independently confirmed by direct/query ACKs.
      if (!identity(admittedInputId) || admittedInputId !== expected.commandId ||
          ![...requests.values()].some((request) => request.completed))
        throw new Error("ZCode did not report a completed native model request for this turn")
    },
  }
}

function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512 && value === value.trim() &&
    !/[\x00-\x1f\x7f]/.test(value)
}

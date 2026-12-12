import type { ZCodeDelivery } from "../../src/delivery"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"

export const uuid = (index: number) => "019b0000-0000-7000-8000-" + String(index).padStart(12, "0")
export const sessionId = "fixture-session"
export const workspace = { workspacePath: "/fixture/project", workspaceKey: "fixture-workspace" }
export const ref = ModelV2.Ref.make({ providerID: ProviderV2.ID.make("fixture-canonical"), id: ModelV2.ID.make("fixture-model"), variant: ModelV2.VariantID.make("fixture-variant") })
export const native = { providerId: "fixture-native", modelId: "fixture-native-model", options: { reasoningLevel: "fixture-depth" } }
const selection = { ref, mapping: { canonical: ref, native }, available: [{ ref: { providerId: native.providerId, modelId: native.modelId },
  reasoning: { levels: [{ value: "fixture-depth" }], defaultLevel: "fixture-depth" } }] }
export const options = (index: number, draft = false): ZCodeDelivery.Options => ({
  selection,
  sessionId, workspace, clientId: "fixture-client", issuedAt: 123,
  commandId: uuid(index), ...(draft ? { draftCommandId: uuid(1000 + index) } : {}),
})
export type Plan = Parameters<Parameters<typeof ZCodeDelivery.run>[2]>[0]
export function transcript(plan: Plan, mode = "normal") {
  const key = { sessionId: plan.text.sessionId, commandId: plan.text.commandId }
  const turnId = "turn-" + key.commandId
  const subscriptionId = "fixture-subscription"
  const logEpoch = "fixture-epoch"
  const topic = "conversation/" + sessionId
  const inputId = "input-" + key.commandId
  const textAck = { commandId: key.commandId, status: "accepted", revisionAtDecision: 1,
    result: { type: "inputAccepted", delivery: "startNow", inputId } }
  const wire = (ordinal: number, fromSeq: number, toSeq: number, payload: unknown, deliveryKind = "online") => ({
    wireVersion: 3, kind: "complete", deliveryKind, logicalFrameId: "frame-" + ordinal, logicalFrameOrdinal: ordinal,
    topic, subscriptionId, frame: { topic, subscriptionId, fromSeq, toSeq, sentAt: 123, payload },
  })
  const header = (state: string) => ({ rowId: 1, turnId, kind: "turnHeader", origin: "userInput",
    executionKind: "agent", sourceCommandId: key.commandId, state, startedAt: 123 })
  const frames = [
    wire(1, 0, 0, { kind: "snapshot", snapshot: {
      protocolVersion: 1, sessionId, logEpoch, seq: 0, revision: 0, control: { activeWorks: [] },
      pendingInteractions: [], rows: { totalCount: 0, firstRowId: null, window: [] },
    } }, "initial"),
    wire(2, 0, 4, { kind: "deltas", deltas: [
      { op: "row.appended", row: header("running") },
      { op: "row.appended", row: { rowId: 2, turnId, kind: "userInput", origin: "realUser",
        inputKind: "sendText", sourceCommandId: key.commandId, text: mode === "different-text" ? "different text" : plan.text.payload.text,
        ...(mode === "missing-model-selection" ? {} : { modelSelection: mode === "changed-model-selection"
          ? { ...native, modelId: "foreign-model" } : plan.text.payload.modelSelection }) } },
      { op: "row.appended", row: { rowId: 3, turnId, kind: mode === "tool-row" ? "toolCall" : "assistantText", text: "fixture answer", state: "complete" } },
      { op: "row.upserted", row: header(mode === "interrupted" ? "completedInterrupted" : "completedSuccess") },
    ] }),
  ]
  return {
    ...(plan.draft ? { draftAck: {
      commandId: plan.draft.commandId, status: "accepted", revisionAtDecision: 0,
      result: { type: "createSession", sessionId: mode === "foreign-draft" ? "foreign" : sessionId },
    } } : {}),
    textAck: mode === "queued" ? { ...textAck, result: { ...textAck.result, delivery: "queue" } } : textAck,
    subscriptionId, logEpoch, turnId, frames: mode === "no-terminal" ? frames.slice(0, 1) : frames,
    query: { results: [{ key, result: mode === "unknown" ? "unknown" : {
      ...textAck, result: { ...textAck.result, inputId: mode === "foreign-input" ? "foreign" : inputId },
    }, ...(mode === "unknown" ? {} : { turn: { turnId, state: mode === "running" ? "running" : "completedSuccess" } }) }] },
  }
}


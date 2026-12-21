import { expect, test } from "bun:test"
import { LLMEvent } from "@orchestra/llm"
import { ZCodeCommandEvidence } from "../src/command-evidence"
import { ZCodeTextProjection } from "../src/text-projection"

const sessionId = "state-session"
const subscriptionId = "state-subscription"
const logEpoch = "state-epoch"
const commandId = "019b0000-0000-7000-8000-000000000001"
const turnId = "state-turn"
const selection = { providerId: "fixture-provider", modelId: "fixture-model", options: { reasoningLevel: "high" } }
const config = { modelSelection: selection, provider: selection.providerId, model: selection.modelId,
  thought: "high", thoughtLevels: ["low", "high"], followupMode: "queue", mode: "build", planEnabled: false }
const initial = { status: "ready", attemptId: "state-attempt" }
const historical = { rowId: 1, turnId: "old-turn", kind: "assistantText", state: "complete", text: "Old answer",
  createdAt: 1, createdAtSeq: 1 }
const header = (state = "running") => ({ rowId: 2, turnId, kind: "turnHeader", sourceCommandId: commandId,
  origin: "userInput", executionKind: "agent", state, createdAt: 123, createdAtSeq: 11 })
// Upstream onTurnStarted omits inputKind for an ordinary sendText user row.
const user = { rowId: 3, turnId, kind: "userInput", sourceCommandId: commandId, origin: "realUser",
  text: "Exact prompt", modelSelection: selection, createdAt: 123, createdAtSeq: 12 }
const answer = { rowId: 4, turnId, kind: "assistantText", text: "New answer", state: "complete",
  createdAt: 123, createdAtSeq: 14 }
const append = (row: unknown) => ({ op: "row.appended", row })
const upsert = (row: unknown) => ({ op: "row.upserted", row })
const state = (patch: unknown) => ({ op: "state.updated", patch })
const control = (finished: boolean) => ({
  phase: finished ? "completedSuccess" : "running", sessionEnded: finished, canStop: !finished,
  stopState: finished ? "idle" : "stoppable", stopTargetKind: finished ? "unknown" : "assistant",
  activeWorks: finished ? [] : [{ kind: "primaryTurn", sourceCommandId: commandId, startedAt: 123 }],
  lastError: null, apiRetry: null,
})
const terminalState = () => state({ revision: 12, control: control(true), inputRouting: { mode: "startNow" } })

function projection() {
  const result = ZCodeTextProjection.make({ sessionId, subscriptionId, logEpoch, commandId,
    blockPrefix: "state", expectedText: user.text, expectedSelection: selection })
  const topic = `conversation/${sessionId}`
  let ordinal = 1
  let seq = 10
  const frame = (payload: unknown, fromSeq: number, toSeq: number, deliveryKind: string) => ({
    wireVersion: 3, kind: "complete", deliveryKind, logicalFrameId: `state-frame-${ordinal}`, logicalFrameOrdinal: ordinal,
    topic, subscriptionId, frame: { topic, subscriptionId, fromSeq, toSeq, sentAt: 123, payload },
  })
  result.apply(frame({ kind: "snapshot", snapshot: {
    protocolVersion: 1, sessionId, logEpoch, seq, revision: 10,
    control: { phase: "completedSuccess", activeWorks: [], sessionEnded: true },
    config, runtimeInitialization: initial, pendingInteractions: [],
    activitySummaryDismissed: { at: 1, workIds: [], subagentIds: [], workflowRunIds: [] },
    rows: { totalCount: 1, firstRowId: 1, window: [historical] },
  } }, 0, seq, "initial"))
  return {
    result,
    apply(...deltas: unknown[]) {
      const previous = seq
      seq += deltas.length
      ordinal++
      return result.apply(frame({ kind: "deltas", deltas }, previous, seq, "online"))
    },
  }
}
function begin() {
  const p = projection()
  p.apply(append(header()), append(user), state({ revision: 11, control: control(false), inputRouting: { mode: "enqueue" } }))
  return p
}
function evidence() {
  const key = { sessionId, commandId }
  return ZCodeCommandEvidence.decode([key], { results: [{ key,
    result: { commandId, status: "accepted", revisionAtDecision: 11,
      result: { type: "inputAccepted", delivery: "startNow", inputId: "state-input" } },
    turn: { turnId, state: "completedSuccess" },
  }] })[0]!
}

test("ordinary state updates coexist with the source-shaped text lifecycle and post-terminal metadata", () => {
  const p = projection()
  expect(p.apply(append(header()), append(user), state({
    revision: 11, control: control(false), inputRouting: { mode: "enqueue" },
    activitySummaryDismissed: { at: 123, workIds: [], subagentIds: [], workflowRunIds: [] },
    config, runtimeInitialization: initial,
    pendingCommands: [{ commandId, clientId: "state-client", type: "sendText", state: "executing", at: 123 }],
    pendingInteractions: [], backgroundWorks: [], queue: { items: [], autoDrain: true },
    subagents: { revision: 0, childSessionIds: [], running: [], endedTotal: 0 },
  }))).toEqual([LLMEvent.stepStart({ index: 0 })])
  expect(p.result.status()).toEqual({ initial: true, turnId })
  expect(p.apply(append(answer), upsert(header("completedSuccess")), terminalState(), state({
    pendingCommands: [], meta: { title: "Completed fixture", titleSource: "generated" },
    availability: { fork: { allowed: true }, compact: { allowed: false, reasonCode: "fixture" } },
    usage: { contextWindow: null, cumulative: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 } },
    modelTransition: null, goal: null, plan: null, workspaceHookAdmission: null, workspaceMcpAdmission: null,
  }))).toEqual([
    LLMEvent.textStart({ id: "state:4" }), LLMEvent.textDelta({ id: "state:4", text: answer.text }), LLMEvent.textEnd({ id: "state:4" }),
  ])
  expect(p.result.status()).toEqual({ initial: true, turnId, terminal: "completedSuccess" })
  expect(p.result.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
})

test("state completion alone cannot replace the terminal row and independent receipt", () => {
  const p = begin()
  expect(p.apply(append(answer), terminalState())).toEqual([
    LLMEvent.textStart({ id: "state:4" }), LLMEvent.textDelta({ id: "state:4", text: answer.text }), LLMEvent.textEnd({ id: "state:4" }),
  ])
  expect(p.result.status()).toEqual({ initial: true, turnId })
  expect(() => p.result.settle(evidence())).toThrow()
})

test("foreign lifecycle commands and foreign action-row identities cannot alter the observed turn", () => {
  const patches = [
    state({ control: { ...control(false), activeWorks: [{ kind: "primaryTurn", sourceCommandId: "foreign-command", startedAt: 123 }] } }),
    state({ pendingCommands: [{ commandId: "foreign-command", clientId: "state-client", type: "sendText", state: "executing", at: 123 }] }),
    upsert({ ...user, turnId: "foreign-turn", actions: { canEdit: true } }),
    upsert({ ...header(), sourceCommandId: "foreign-command", actions: { canFork: true } }),
  ]
  for (const patch of patches) {
    const p = begin()
    expect(() => p.apply(patch)).toThrow()
    expect(p.result.status()).toEqual({ initial: true, turnId })
    expect(() => p.result.settle(evidence())).toThrow()
  }
})

test("unknown state and unsupported interactions or background work refuse the complete frame", () => {
  const patches = [
    { unrecognizedState: true },
    { pendingInteractions: [{ kind: "permission", id: "external-interaction" }] },
    { backgroundWorks: [{ kind: "bash", workId: "external-work" }] },
    { queue: { items: [{ id: "other-input" }], autoDrain: true } },
    { subagents: { revision: 1, childSessionIds: ["child"], running: [], endedTotal: 0 } },
    { workspaceMcpAdmission: { status: "pending" } },
  ]
  for (const patch of patches) {
    const p = begin()
    expect(() => p.apply(append(answer), upsert(header("completedSuccess")), state(patch))).toThrow()
    // Neither the terminal header nor the answer from this rejected frame commits.
    expect(p.result.status()).toEqual({ initial: true, turnId })
    expect(() => p.result.settle(evidence())).toThrow()
  }
})

test("configuration and runtime identity stay fixed across lifecycle observations", () => {
  const patches = [
    { config: { ...config, modelSelection: { ...selection, modelId: "foreign-model" } } },
    { config: { ...config, followupMode: "guide" } },
    { config: { ...config, mode: "plan", planEnabled: true } },
    { runtimeInitialization: { status: "ready", attemptId: "different-attempt" } },
    { revision: 9 },
  ]
  for (const patch of patches) {
    const p = begin()
    expect(() => p.apply(state(patch))).toThrow()
    expect(p.result.status()).toEqual({ initial: true, turnId })
  }
})

test("different presentation fields and null context limits preserve the exact model selection", () => {
  const p = begin()
  expect(p.apply(state({
    config: { ...config, provider: "Display provider", model: "Display model", thought: "effective-high" },
    usage: { contextWindow: null, cumulative: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 } },
  }), append(answer), upsert(header("completedSuccess")), terminalState())).toEqual([
    LLMEvent.textStart({ id: "state:4" }), LLMEvent.textDelta({ id: "state:4", text: answer.text }), LLMEvent.textEnd({ id: "state:4" }),
  ])
  expect(p.result.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
})

test("action-only row refreshes preserve history and output without duplicate events", () => {
  const p = begin()
  expect(p.apply(
    upsert({ ...historical, actions: { canFork: true } }),
    upsert({ ...user, actions: { canEdit: true, editDisposition: "rewind" } }),
  )).toEqual([])
  expect(p.apply(append(answer), upsert(header("completedSuccess")), terminalState(),
    upsert({ ...header("completedSuccess"), actions: { canRetry: true, canRewindFiles: true } }),
    upsert({ ...answer, actions: { canFork: true } }),
    upsert({ ...user, actions: { canEdit: true, editDisposition: "fork" } }),
  )).toEqual([
    LLMEvent.textStart({ id: "state:4" }), LLMEvent.textDelta({ id: "state:4", text: answer.text }), LLMEvent.textEnd({ id: "state:4" }),
  ])
  expect(p.result.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
})

test("action updates cannot conceal content rewrites or unsupported row actions", () => {
  const changes = [
    { ...historical, text: "Rewritten history", actions: { canFork: true } },
    { ...user, text: "Rewritten prompt", actions: { canEdit: true } },
    { ...answer, text: "Rewritten answer", actions: { canFork: true } },
    { ...answer, actions: { canFork: false } },
    { ...answer, actions: { unexpectedAction: true } },
  ]
  for (const changed of changes) {
    const p = begin()
    expect(() => p.apply(append(answer), upsert(header("completedSuccess")), terminalState(), upsert(changed))).toThrow()
    expect(p.result.status()).toEqual({ initial: true, turnId })
    expect(() => p.result.settle(evidence())).toThrow()
  }
})

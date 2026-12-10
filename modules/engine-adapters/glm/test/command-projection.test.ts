import { expect, test } from "bun:test"
import { LLMEvent } from "@orchestra/llm"
import { ZCodeCommand } from "../src/command"
import { ZCodeCommandEvidence } from "../src/command-evidence"
import { ZCodeTextProjection } from "../src/text-projection"

const commandId = "019b0000-0000-7000-8000-000000000001"
const common = { commandId, clientId: "fixture-client", issuedAt: 123,
  workspace: { workspacePath: "/fixture/project", workspaceKey: "fixture-workspace" } }
const sessionId = "fixture-session"
const turnId = "fixture-turn"
const subscriptionId = "fixture-subscription"
const logEpoch = "fixture-epoch"
const topic = "conversation/" + sessionId

test("draft and text envelopes are pure, preserve trusted IDs, and do not include execution or permission overrides", () => {
  const draft = ZCodeCommand.createDraft({ ...common, sessionId })
  const text = ZCodeCommand.text({ ...common, sessionId, text: "literal fixture text" })
  expect(draft).toEqual({ ...common, sessionId: null, type: "createSession",
    payload: { sessionId, workspaceId: "fixture-workspace" } })
  expect(text).toEqual({ ...common, sessionId, type: "sendText", payload: { text: "literal fixture text" } })
  expect(() => ZCodeCommand.text({ ...common, commandId: "bad", sessionId, text: "hi" })).toThrow()
  expect(() => ZCodeCommand.createDraft({ ...common, workspace: { ...common.workspace, workspacePath: "." }, sessionId })).toThrow()
  expect(() => ZCodeCommand.text({ ...common, sessionId, text: "" })).toThrow()
  expect(() => ZCodeCommand.text({ ...common, sessionId, text: "x".repeat(1024 * 1024 + 1) })).toThrow()
})

const ack = (result: unknown, status = "accepted") => ({ commandId, status, revisionAtDecision: 7, result })
const receipt = { type: "inputAccepted", delivery: "startNow", inputId: "fixture-input" }
test("direct receipts require exact draft identity and preserve queued admission without inventing completion", () => {
  const draft = ZCodeCommand.createDraft({ ...common, sessionId })
  expect(ZCodeCommand.acknowledge(draft, ack({ type: "createSession", sessionId }))).toMatchObject({
    acknowledgement: "accepted", receipt: { type: "createSession", sessionId },
  })
  expect(() => ZCodeCommand.acknowledge(draft, ack({ type: "createSession", sessionId: "foreign" }))).toThrow()
  expect(() => ZCodeCommand.acknowledge(draft, ack({ type: "createSession", sessionId,
    input: { delivery: "startNow", inputId: "unexpected" } }))).toThrow()
  const text = ZCodeCommand.text({ ...common, sessionId, text: "literal fixture" })
  expect(ZCodeCommand.acknowledge(text, ack({ ...receipt, delivery: "queue" }, "duplicate"))).toMatchObject({
    acknowledgement: "duplicate", receipt: { type: "inputAccepted", input: { delivery: "queue" } },
  })
  expect(() => ZCodeCommand.acknowledge(text, ack(undefined))).toThrow()
  expect(() => ZCodeCommand.acknowledge(text, { ...ack(receipt), commandId: "foreign" })).toThrow()
})

function wire(ordinal: number, fromSeq: number, toSeq: number, payload: unknown, deliveryKind = "online") {
  return { wireVersion: 3, kind: "complete", deliveryKind, logicalFrameId: "frame-" + ordinal,
    logicalFrameOrdinal: ordinal, topic, subscriptionId,
    frame: { topic, subscriptionId, fromSeq, toSeq, sentAt: 123, payload } }
}
const snapshot = () => wire(1, 0, 5, { kind: "snapshot", snapshot: {
  protocolVersion: 1, sessionId, logEpoch, seq: 5, revision: 5, control: { activeWorks: [] },
  pendingInteractions: [], rows: { totalCount: 1, firstRowId: 1, window: [
    { rowId: 1, turnId: "historical", kind: "assistantText", text: "do not replay", state: "complete" },
  ] },
} }, "initial")
const header = (state = "running") => ({ rowId: 2, turnId, kind: "turnHeader", origin: "userInput",
  executionKind: "agent", sourceCommandId: commandId, state, startedAt: 123 })
const user = { rowId: 3, turnId, kind: "userInput", origin: "realUser", inputKind: "sendText",
  sourceCommandId: commandId, text: "fixture prompt" }
const thought = { rowId: 4, turnId, kind: "reasoning", state: "streaming", text: "think" }
const answer = { rowId: 5, turnId, kind: "assistantText", state: "streaming", text: "hello" }
const append = (row: unknown) => ({ op: "row.appended", row })
const upsert = (row: unknown) => ({ op: "row.upserted", row })
const chunk = (rowId: number, text: string) => ({ op: "row.delta", rowId, path: "text", append: text })
const deltas = (ordinal: number, from: number, to: number, ...items: unknown[]) =>
  wire(ordinal, from, to, { kind: "deltas", deltas: items })
const f = () => ZCodeTextProjection.make({ sessionId, turnId, commandId, subscriptionId, logEpoch, blockPrefix: "fixture" })
function evidence(state = "completedSuccess", delivery = "startNow") {
  const key = { sessionId, commandId }
  return ZCodeCommandEvidence.decode([key], { results: [{ key, result: ack({ ...receipt, delivery }),
    turn: { turnId, state } }] })[0]!
}

test("logical V4 frames project only the current turn; terminal receipt is separate from streamed blocks", () => {
  const p = f()
  expect(p.apply(snapshot())).toEqual([])
  expect(p.apply(deltas(2, 5, 8, append(header()), append(user), append(thought)))).toEqual([
    LLMEvent.stepStart({ index: 0 }), LLMEvent.reasoningStart({ id: "fixture:4" }),
    LLMEvent.reasoningDelta({ id: "fixture:4", text: "think" }),
  ])
  expect(p.apply(deltas(3, 8, 12, chunk(4, " carefully"), upsert({ ...thought, state: "complete", text: "think carefully" }),
    append(answer), chunk(5, " world")))).toEqual([
    LLMEvent.reasoningDelta({ id: "fixture:4", text: " carefully" }), LLMEvent.reasoningEnd({ id: "fixture:4" }),
    LLMEvent.textStart({ id: "fixture:5" }), LLMEvent.textDelta({ id: "fixture:5", text: "hello" }),
    LLMEvent.textDelta({ id: "fixture:5", text: " world" }),
  ])
  expect(p.apply(deltas(4, 12, 14, upsert({ ...answer, text: "hello world", state: "complete" }),
    upsert(header("completedSuccess"))))).toEqual([LLMEvent.textEnd({ id: "fixture:5" })])
  expect(p.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
  expect(() => p.settle(evidence())).toThrow()
})

test("no replay, gaps, foreign identity, unsupported frames or tool rows may produce a qualified turn", () => {
  const cases = [
    deltas(3, 5, 8, append(header()), append(user)),
    deltas(2, 6, 8, append(header()), append(user)),
    { ...deltas(2, 5, 8, append(header())), subscriptionId: "foreign" },
    { ...deltas(2, 5, 8, append(header())), kind: "fragment" },
    deltas(2, 5, 8, append({ ...header(), sourceCommandId: "foreign" })),
    deltas(2, 5, 8, append(header()), append(user), append({ rowId: 4, turnId, kind: "toolCall" })),
    deltas(2, 5, 8, append(header()), append(user), chunk(1, "replay history")),
    deltas(2, 5, 8, append(header()), append(user), append(answer), upsert({ ...answer, text: "rewritten" })),
    deltas(2, 5, 8, append(header()), append(user), append(answer), upsert(header("completedSuccess"))),
  ]
  for (const bad of cases) {
    const p = f()
    p.apply(snapshot())
    expect(() => p.apply(bad)).toThrow()
    expect(() => p.apply(deltas(2, 5, 6, append(header())))).toThrow()
    expect(() => p.settle(evidence())).toThrow()
  }
})

test("a terminal row alone, queued receipt, unknown outcome or disagreement cannot settle a text turn", () => {
  for (const proof of [
    evidence("running"), evidence("completedSuccess", "queue"), evidence("failed"),
    { key: { sessionId, commandId }, acknowledgement: "unknown" as const },
    { ...evidence(), key: { sessionId: "foreign", commandId } },
  ]) {
    const p = f()
    p.apply(snapshot())
    p.apply(deltas(2, 5, 9, append(header()), append(user), append({ ...answer, state: "complete" }),
      upsert(header("completedSuccess"))))
    expect(() => p.settle(proof)).toThrow()
    expect(() => p.settle(evidence())).toThrow()
  }
  const interrupted = f()
  interrupted.apply(snapshot())
  interrupted.apply(deltas(2, 5, 9, append(header()), append(user), append({ ...answer, state: "complete" }),
    upsert(header("completedInterrupted"))))
  expect(() => interrupted.settle(evidence())).toThrow()
})

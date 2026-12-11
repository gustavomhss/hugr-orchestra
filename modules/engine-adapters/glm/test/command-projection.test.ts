import { expect, test } from "bun:test"
import { LLMEvent } from "@orchestra/llm"
import { ZCodeCommand } from "../src/command"
import { ZCodeCommandEvidence } from "../src/command-evidence"
import { ZCodeTextProjection } from "../src/text-projection"
import { ZCodeWireAssembly } from "../src/wire-assembly"
import { ZCodeSelection } from "../src/model-selection"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"

const commandId = "019b0000-0000-7000-8000-000000000001"
const common = { commandId, clientId: "fixture-client", issuedAt: 123,
  workspace: { workspacePath: "/fixture/project", workspaceKey: "fixture-workspace" } }
const modelSelection = { providerId: "fixture-native-provider", modelId: "fixture-native-model", options: { reasoningLevel: "fixture-depth" } }
const sessionId = "fixture-session"
const turnId = "fixture-turn"
const subscriptionId = "fixture-subscription"
const logEpoch = "fixture-epoch"
const topic = "conversation/" + sessionId

test("draft and text envelopes are pure, preserve trusted IDs, and do not include execution or permission overrides", () => {
  const draft = ZCodeCommand.createDraft({ ...common, sessionId })
  const text = ZCodeCommand.text({ ...common, modelSelection, sessionId, text: "literal fixture text" })
  expect(draft).toEqual({ ...common, sessionId: null, type: "createSession",
    payload: { sessionId, workspaceId: "fixture-workspace" } })
  expect(text).toEqual({ ...common, sessionId, type: "sendText", payload: { text: "literal fixture text", modelSelection } })
  expect(() => ZCodeCommand.text({ ...common, modelSelection, commandId: "bad", sessionId, text: "hi" })).toThrow()
  expect(() => ZCodeCommand.createDraft({ ...common, workspace: { ...common.workspace, workspacePath: "." }, sessionId })).toThrow()
  expect(() => ZCodeCommand.text({ ...common, modelSelection, sessionId, text: "" })).toThrow()
  expect(() => ZCodeCommand.text({ ...common, modelSelection, sessionId, text: "x".repeat(1024 * 1024 + 1) })).toThrow()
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
  const text = ZCodeCommand.text({ ...common, modelSelection, sessionId, text: "literal fixture" })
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
const f = (now?: () => number) => ZCodeTextProjection.make({ sessionId, turnId, commandId, subscriptionId, logEpoch, blockPrefix: "fixture", now })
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


// Independent reference CRC fixture implementation. Check the standard published vector as a negative
// control against an encoder/decoder that merely agree on the same wrong checksum.
function crc32(bytes: Uint8Array) {
  let value = 0xffffffff
  for (const byte of bytes) {
    value ^= byte
    for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0)
  }
  return ((value ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0")
}
function fragments(input: ReturnType<typeof wire>) {
  const { frame, kind: _kind, ...envelope } = input
  const bytes = Buffer.from(JSON.stringify(frame), "utf8")
  const split = Math.max(1, bytes.indexOf(Buffer.from("☕")) + 1)
  const pieces = [bytes.subarray(0, split), bytes.subarray(split)]
  return pieces.map((piece, fragmentIndex) => ({
    ...envelope, kind: "fragment", fragmentIndex, fragmentCount: pieces.length,
    logicalBytes: bytes.length, checksum: { algorithm: "crc32", value: crc32(bytes) }, dataBase64: piece.toString("base64"),
  }))
}

test("fragmented UTF-8 is staged atomically; out-of-order and identical in-flight duplicates produce one frame", () => {
  expect(crc32(Buffer.from("123456789"))).toBe("cbf43926")
  const p = f()
  p.apply(snapshot())
  const pieces = fragments(deltas(2, 5, 9, append(header()), append(user),
    append({ ...answer, text: "café ☕", state: "complete" }), upsert(header("completedSuccess"))))
  expect(p.apply(pieces[1])).toEqual([])
  expect(p.apply(pieces[1])).toEqual([])
  expect(p.apply(pieces[0])).toEqual([
    LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "fixture:5" }),
    LLMEvent.textDelta({ id: "fixture:5", text: "café ☕" }), LLMEvent.textEnd({ id: "fixture:5" }),
  ])
  expect(p.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
})

test("assembly refuses conflicts, invalid checksums, malformed metadata, expired or incomplete frames", () => {
  const parts = fragments(deltas(2, 5, 9, append(header()), append(user),
    append({ ...answer, text: "café ☕", state: "complete" }), upsert(header("completedSuccess"))))
  const first = parts[0]!, second = parts[1]!
  for (const corrupted of [
    { ...first, dataBase64: "AA==" },
    { ...second, checksum: { algorithm: "crc32", value: "00000000" } },
    { ...second, fragmentCount: 1025 }, { ...second, logicalBytes: 16 * 1024 * 1024 + 1 },
    { ...second, fragmentIndex: 2 }, { ...second, subscriptionId: "foreign" },
    { ...second, dataBase64: "!!!!" }, { ...second, logicalFrameId: "other" },
    { ...second, logicalFrameOrdinal: 3 },
  ]) {
    const a = ZCodeWireAssembly.make({ topic, subscriptionId })
    expect(a.accept(first)).toBeUndefined()
    expect(() => a.accept(corrupted)).toThrow()
    expect(() => a.accept(second)).toThrow()
  }
  const a = ZCodeWireAssembly.make({ topic, subscriptionId })
  expect(a.accept(first)).toBeUndefined()
  expect(() => a.assertDrained()).toThrow()
  const badCRC = ZCodeWireAssembly.make({ topic, subscriptionId })
  const checksum = { algorithm: "crc32", value: "00000000" }
  expect(badCRC.accept({ ...first, checksum })).toBeUndefined()
  expect(() => badCRC.accept({ ...second, checksum })).toThrow("checksum")
  let time = 0
  const p = f(() => time)
  p.apply(snapshot())
  p.apply(first)
  time = 30_000
  expect(() => p.apply(second)).toThrow("expired")
  expect(() => p.settle(evidence())).toThrow()
})

function recovery(override: Record<string, unknown> = {}, rows: unknown[] = [
  { rowId: 1, turnId: "historical", kind: "assistantText", text: "do not replay", state: "complete" },
  header("completedSuccess"), user, { ...answer, state: "complete", text: "hello world" },
]) {
  return wire(7, 0, 20, { kind: "snapshot", snapshot: {
    protocolVersion: 1, sessionId, logEpoch, seq: 20, revision: 20, control: { activeWorks: [], sessionEnded: true },
    pendingInteractions: [], rows: { totalCount: rows.length, firstRowId: 1, window: rows }, ...override,
  } }, "recovery")
}

test("a completed same-epoch recovery snapshot can fill only the missing append-only suffix", () => {
  const p = f()
  p.apply(snapshot())
  const first = p.apply(deltas(2, 5, 8, append(header()), append(user), append(answer)))
  expect(first.filter(LLMEvent.is.textDelta).map((event) => event.text)).toEqual(["hello"])
  expect(p.apply(recovery())).toEqual([
    LLMEvent.textDelta({ id: "fixture:5", text: " world" }), LLMEvent.textEnd({ id: "fixture:5" }),
  ])
  expect(p.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
})

test("recovery cannot invent completion for an altered prefix, incomplete history, foreign epoch or active work", () => {
  const history = { rowId: 1, turnId: "historical", kind: "assistantText", text: "do not replay", state: "complete" }
  const rows = [history, header("completedSuccess"), user, { ...answer, state: "complete", text: "hello world" }]
  const cases = [
    recovery({ logEpoch: "foreign" }), recovery({ control: { activeWorks: [], sessionEnded: false } }),
    recovery({ pendingInteractions: [{}] }), recovery({ pendingCommands: [{}] }), recovery({ backgroundWorks: [{}] }),
    recovery({}, rows.slice(1)), recovery({}, [{ ...history, text: "rewritten" }, ...rows.slice(1)]),
    recovery({}, [history, header("completedSuccess"), { ...user, text: "different input" }, rows[3]]),
    recovery({}, [history, header("completedSuccess"), user, { ...answer, state: "complete", text: "rewritten" }]),
    recovery({}, [history, header("completedSuccess"), user, { rowId: 4, turnId, kind: "toolCall" }, rows[3]]),
    recovery({}, [history, header("completedSuccess"), user]),
  ]
  for (const bad of cases) {
    const p = f()
    p.apply(snapshot())
    p.apply(deltas(2, 5, 8, append(header()), append(user), append(answer)))
    expect(() => p.apply(bad)).toThrow()
    expect(() => p.settle(evidence())).toThrow()
  }
})

test("a successful terminal row cannot settle while a following logical frame remains incomplete", () => {
  const p = f()
  p.apply(snapshot())
  p.apply(deltas(2, 5, 9, append(header()), append(user), append({ ...answer, state: "complete" }), upsert(header("completedSuccess"))))
  expect(p.apply(fragments(deltas(3, 9, 10, chunk(5, "late")))[0])).toEqual([])
  expect(() => p.settle(evidence())).toThrow("incomplete logical frame")
})

test("model selection is explicit, exact and supported by the current vendor options; defaults and aliases are not guessed", () => {
  const ref = ModelV2.Ref.make({ providerID: ProviderV2.ID.make("fixture-canonical-provider"),
    id: ModelV2.ID.make("fixture-canonical-model"), variant: ModelV2.VariantID.make("fixture-variant") })
  const mapping = { canonical: ref, native: modelSelection }
  const option = { ref: { providerId: modelSelection.providerId, modelId: modelSelection.modelId },
    reasoning: { levels: [{ value: "fixture-depth", label: "Fixture" }], defaultLevel: "fixture-depth" } }
  const request = { ref, mapping, available: [option] }
  expect(ZCodeSelection.resolve(request)).toEqual(modelSelection)
  for (const invalid of [
    { ...request, ref: { ...ref, variant: undefined } },
    { ...request, ref: { ...ref, providerID: ProviderV2.ID.make("different-provider") } },
    { ...request, available: [] },
    { ...request, available: [option, option] },
    { ...request, available: [{ ...option, disabledReason: "not available" }] },
    { ...request, available: [{ ...option, ref: { ...option.ref, providerId: "other" } }] },
    { ...request, available: [{ ...option, reasoning: { levels: [{ value: "other" }] } }] },
    { ...request, available: [{ ...option, reasoning: { levels: [{ value: "fixture-depth" }, { value: "fixture-depth" }] } }] },
    { ...request, mapping: { ...mapping, native: { ...option.ref } } },
  ]) expect(() => ZCodeSelection.resolve(invalid)).toThrow("Exact ZCode model selection is unavailable")
  expect(() => ZCodeSelection.decode({ ...modelSelection, requestMaterial: "fixture" })).toThrow()
  expect(() => ZCodeSelection.decode({ ...modelSelection, options: { reasoningLevel: "fixture-depth", other: true } })).toThrow()
  expect(ZCodeSelection.matches(modelSelection, { options: { reasoningLevel: "fixture-depth" },
    modelId: modelSelection.modelId, providerId: modelSelection.providerId })).toBe(true)
  expect(ZCodeSelection.matches(modelSelection, { ...modelSelection, modelId: "other" })).toBe(false)
})

import { expect, test } from "bun:test"
import { LLMEvent } from "@orchestra/llm"
import { ZCodeCommandEvidence } from "../src/command-evidence"
import { ZCodeTextProjection } from "../src/text-projection"

const commandId = "019b0000-0000-7000-8000-000000000001"
const sessionId = "projection-session"
const subscriptionId = "projection-subscription"
const logEpoch = "projection-epoch"
const turnId = "projection-turn"
const toolName = "mcp__orchestra__echo"
const modelSelection = { providerId: "fixture-provider", modelId: "fixture-model", options: { reasoningLevel: "fixture-depth" } }
const options = { sessionId, subscriptionId, logEpoch, commandId, blockPrefix: "projection",
  expectedText: "exact submitted prompt", expectedSelection: modelSelection, toolNames: [toolName] }
const topic = "conversation/" + sessionId
const append = (row: unknown) => ({ op: "row.appended", row })
const upsert = (row: unknown) => ({ op: "row.upserted", row })
const chunk = (rowId: number, path: string, text: string) => ({ op: "row.delta", rowId, path, append: text })
const header = (state = "running", overrides: Record<string, unknown> = {}) => ({ rowId: 2, turnId,
  kind: "turnHeader", sourceCommandId: commandId, origin: "userInput", executionKind: "agent", state, ...overrides })
const user = (overrides: Record<string, unknown> = {}) => ({ rowId: 3, turnId, kind: "userInput",
  sourceCommandId: commandId, origin: "realUser", text: options.expectedText,
  modelSelection, ...overrides })
const tool = (status = "running", overrides: Record<string, unknown> = {}) => ({ rowId: 4, turnId,
  createdAt: 123, createdAtSeq: 8, kind: "toolCall", toolName, toolCallId: "native-observation-only",
  status, inputText: '{"text":"hello"}', input: { text: "hello" }, ...overrides })
const answer = { rowId: 5, turnId, kind: "assistantText", state: "complete", text: "done" }

function wire(ordinal: number, fromSeq: number, toSeq: number, payload: unknown, deliveryKind = "online") {
  return { wireVersion: 3, kind: "complete", deliveryKind, logicalFrameId: "projection-frame-" + ordinal,
    logicalFrameOrdinal: ordinal, topic, subscriptionId,
    frame: { topic, subscriptionId, fromSeq, toSeq, sentAt: 123, payload } }
}
function initial(overrides: Record<string, unknown> = {}, rows: readonly unknown[] = []) {
  return wire(1, 0, 5, { kind: "snapshot", snapshot: {
    protocolVersion: 1, sessionId, logEpoch, seq: 5, revision: 5, control: { activeWorks: [] },
    pendingInteractions: [], rows: { totalCount: rows.length, firstRowId: rows.length ? 1 : null, window: rows },
    ...overrides,
  } }, "initial")
}
const online = (ordinal: number, from: number, to: number, ...deltas: unknown[]) =>
  wire(ordinal, from, to, { kind: "deltas", deltas })
const projection = (overrides: Partial<Parameters<typeof ZCodeTextProjection.make>[0]> = {}) =>
  ZCodeTextProjection.make({ ...options, ...overrides })
function begin(overrides: Partial<Parameters<typeof ZCodeTextProjection.make>[0]> = {}) {
  const result = projection(overrides)
  result.apply(initial())
  result.apply(online(2, 5, 7, append(header()), append(user())))
  return result
}
function evidence(nativeTurn = turnId) {
  const key = { sessionId, commandId }
  return ZCodeCommandEvidence.decode([key], { results: [{ key,
    result: { commandId, status: "accepted", revisionAtDecision: 7,
      result: { type: "inputAccepted", delivery: "startNow", inputId: "projection-input" } },
    turn: { turnId: nativeTurn, state: "completedSuccess" },
  }] })[0]!
}

test("native MCP names follow the pinned normalizer and offered names are captured without aliases", () => {
  expect(ZCodeTextProjection.mcpToolName("orchestra", "echo")).toBe(toolName)
  expect(ZCodeTextProjection.mcpToolName("Orchestra..Tools", "seat___tool/$")).toBe("mcp__Orchestra_Tools__seat_tool_")
  expect(ZCodeTextProjection.mcpToolName("", "")).toBe("mcp__unknown__unknown")
  expect(ZCodeTextProjection.mcpToolName("orchestra", "a..b")).toBe(ZCodeTextProjection.mcpToolName("orchestra", "a___b"))
  for (const toolNames of [[toolName, toolName], ["run_command"], ["mcp__orchestra__"], Array(1025).fill(toolName)])
    expect(() => projection({ toolNames })).toThrow()
  const offered = [toolName]
  const p = begin({ toolNames: offered })
  offered.push("mcp__orchestra__later")
  expect(() => p.apply(online(3, 7, 8, append(tool("running", { toolName: offered[1] }))))).toThrow()
})

test("only a validated idle snapshot and the current command's running header bind a dynamic turn", () => {
  const p = projection()
  expect(p.status()).toEqual({ initial: false })
  expect(p.apply(initial())).toEqual([])
  expect(p.status()).toEqual({ initial: true })
  expect(p.apply(online(2, 5, 6, append(header())))).toEqual([LLMEvent.stepStart({ index: 0 })])
  expect(p.status()).toEqual({ initial: true, turnId })
  expect(p.apply(online(3, 6, 8, append(user()), append(answer)))).toEqual([
    LLMEvent.textStart({ id: "projection:5" }), LLMEvent.textDelta({ id: "projection:5", text: "done" }),
    LLMEvent.textEnd({ id: "projection:5" }),
  ])
  expect(p.status()).toEqual({ initial: true, turnId })
  expect(p.apply(online(4, 8, 9, upsert(header("completedSuccess"))))).toEqual([])
  expect(p.status()).toEqual({ initial: true, turnId, terminal: "completedSuccess" })
  expect(p.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
})

test("active or current-command snapshots cannot authorize prompt startup or infer the new turn", () => {
  for (const snapshot of [
    initial({ control: { activeWorks: [{}] } }), initial({ pendingInteractions: [{}] }),
    initial({ pendingCommands: [{}] }), initial({ backgroundWorks: [{}] }),
    initial({}, [{ ...header(), rowId: 1 }]),
    initial({}, [{ rowId: 1, turnId: "old", kind: "assistantText", state: "streaming", text: "old" }]),
    initial({}, [{ ...tool(), rowId: 1, turnId: "old" }]),
  ]) {
    const p = projection()
    expect(() => p.apply(snapshot)).toThrow()
    expect(p.status()).toEqual({ initial: false })
    expect(() => p.apply(initial())).toThrow()
  }
  const reused = projection()
  reused.apply(initial({}, [{ rowId: 1, turnId, kind: "assistantText", text: "old", state: "complete" }]))
  expect(() => reused.apply(online(2, 5, 6, append(header())))).toThrow()
  expect(reused.status()).toEqual({ initial: true })
})

test("turn binding and exact user identity are atomic across each frame", () => {
  for (const rows of [
    [append(user())], [upsert(header())], [append(header("completedSuccess"))],
    [append(header("running", { sourceCommandId: "other-command" }))],
    [append(header("running", { executionKind: "shell" }))],
    [append(header("running", { origin: "backgroundResult" }))],
    [append(header("running", { turnId: "" }))],
    [append(header()), append(user({ text: "different prompt" }))],
    [append(header()), append(user({ modelSelection: { ...modelSelection, modelId: "other" } }))],
    [append(header()), append(user({ turnId: "foreign" }))],
  ]) {
    const p = projection()
    p.apply(initial())
    expect(() => p.apply(online(2, 5, 7, ...rows))).toThrow()
    expect(p.status()).toEqual({ initial: true })
    expect(() => p.settle(evidence())).toThrow()
  }
  const explicit = projection({ turnId: "expected-other-turn" })
  explicit.apply(initial())
  expect(() => explicit.apply(online(2, 5, 6, append(header())))).toThrow()
  const wrongReceipt = begin()
  wrongReceipt.apply(online(3, 7, 9, append(answer), upsert(header("completedSuccess"))))
  expect(() => wrongReceipt.settle(evidence("foreign-turn"))).toThrow()
})

test("offered native tool lifecycle is observation only, including streamed input and output", () => {
  const p = begin()
  expect(p.apply(online(3, 7, 9, append(tool("inputStreaming", { inputText: '{ "text": ', input: undefined })),
    chunk(4, "inputText", '"hello" }')))).toEqual([])
  expect(p.apply(online(4, 9, 11, upsert(tool()), chunk(4, "output.text", "partial")))).toEqual([])
  expect(p.apply(online(5, 11, 12, upsert(tool("success", { output: { text: "partial result" } }))))).toEqual([])
  expect(p.apply(online(6, 12, 14, append(answer), upsert(header("completedSuccess"))))).toEqual([
    LLMEvent.textStart({ id: "projection:5" }), LLMEvent.textDelta({ id: "projection:5", text: "done" }),
    LLMEvent.textEnd({ id: "projection:5" }),
  ])
  expect(p.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
  for (const status of ["error", "cancelled"]) {
    const failedTool = begin()
    failedTool.apply(online(3, 7, 8, append(tool())))
    expect(failedTool.apply(online(4, 8, 9, upsert(tool(status,
      status === "error" ? { error: { code: "fixture", message: "Core returned an error" } } : {}))))).toEqual([])
    failedTool.apply(online(5, 9, 11, append(answer), upsert(header("completedSuccess"))))
    expect(failedTool.settle(evidence())).toEqual(LLMEvent.stepFinish({ index: 0, reason: "stop" }))
  }
})

test("native tools, missing offer and mismatched tool lifecycles cannot be accepted as Orchestra calls", () => {
  for (const toolNames of [undefined, []]) {
    const p = begin({ toolNames })
    expect(() => p.apply(online(3, 7, 8, append(tool())))).toThrow()
  }
  for (const rows of [
    [append(tool("running", { toolName: "run_command" }))],
    [append(tool("running", { toolName: "mcp__foreign__echo" }))],
    [upsert(tool())], [append(tool("success"))],
    [append(tool()), append(tool("running", { rowId: 5 }))],
    [append(tool()), upsert(tool("running", { toolCallId: "changed-native-id" }))],
    [append(tool()), upsert(tool("running", { toolName: "mcp__orchestra__second" }))],
    [append(tool()), upsert(tool("running", { turnId: "other-turn" }))],
    [append(tool()), upsert(tool("running", { inputText: '{"text":"changed"}' }))],
    [append(tool()), upsert(tool("running", { input: { text: "changed" } }))],
    [append(tool()), upsert(tool("running", { input: undefined }))],
    [append(tool()), upsert(tool("inputStreaming"))],
    [append(tool()), chunk(4, "inputText", "late mutation")],
    [append(tool()), chunk(4, "text", "wrong path")],
    [append(tool()), chunk(4, "output.text", "seen"), upsert(tool("success", { output: { text: "rewritten" } }))],
    [append(tool()), upsert(tool("success")), upsert(tool())],
    [append(tool()), upsert(tool("success")), chunk(4, "output.text", "after terminal")],
    [append(tool("running", { backgrounded: true }))], [append(tool("running", { workId: "background" }))],
    [append(tool("running", { actions: { canFork: true } }))],
    [append(tool("running", { output: { text: 1 } }))], [append(tool()), upsert(tool("error"))],
  ]) {
    const p = begin({ toolNames: [toolName, "mcp__orchestra__second"] })
    expect(() => p.apply(online(3, 7, 12, ...rows))).toThrow()
    expect(p.status()).toEqual({ initial: true, turnId })
    expect(() => p.settle(evidence())).toThrow()
  }
})

test("successful headers cannot conceal unfinished tools and failed frames cannot publish a terminal", () => {
  const p = begin()
  p.apply(online(3, 7, 8, append(tool())))
  expect(() => p.apply(online(4, 8, 10, append(answer), upsert(header("completedSuccess"))))).toThrow()
  expect(p.status()).toEqual({ initial: true, turnId })
  const atomic = begin()
  atomic.apply(online(3, 7, 8, append(tool())))
  expect(() => atomic.apply(online(4, 8, 12, upsert(tool("success")), append(answer),
    upsert(header("completedSuccess")), chunk(5, "text", "late")))).toThrow()
  expect(atomic.status()).toEqual({ initial: true, turnId })
})

test("live turns and tool observations cannot be retired by snapshot recovery", () => {
  for (const tools of [false, true]) {
    const p = begin(tools ? { turnId } : {})
    if (tools) p.apply(online(3, 7, 9, append(tool()), upsert(tool("success"))))
    const rows = [header("completedSuccess"), user(), ...(tools ? [tool("success")] : []), answer]
    const recovery = wire(7, 0, 20, { kind: "snapshot", snapshot: {
      protocolVersion: 1, sessionId, logEpoch, seq: 20, revision: 20,
      control: { activeWorks: [], sessionEnded: true }, pendingInteractions: [],
      rows: { totalCount: rows.length, firstRowId: 2, window: rows },
    } }, "recovery")
    expect(() => p.apply(recovery)).toThrow()
    expect(p.status()).toEqual({ initial: true, turnId })
    expect(() => p.settle(evidence())).toThrow()
  }
})

test("tool observation identities and retained bytes stay bounded independently of text", () => {
  const p = begin()
  const rows = Array.from({ length: 1024 }, (_, index) => append(tool("running", {
    rowId: 4 + index, toolCallId: "native-" + index,
  })))
  expect(p.apply(online(3, 7, 1031, ...rows))).toEqual([])
  expect(() => p.apply(online(4, 1031, 1032, append(tool("running", { rowId: 1028, toolCallId: "native-overflow" }))))).toThrow()
  const bytes = begin()
  bytes.apply(online(3, 7, 8, append(tool("inputStreaming", { inputText: "", input: undefined }))))
  for (let index = 0; index < 7; index++)
    expect(bytes.apply(online(4 + index, 8 + index, 9 + index, chunk(4, "inputText", "x".repeat(512 * 1024))))).toEqual([])
  expect(() => bytes.apply(online(11, 15, 16, chunk(4, "inputText", "x".repeat(512 * 1024))))).toThrow()
  expect(() => bytes.settle(evidence())).toThrow()
})

import { expect, test } from "bun:test"
import type { SessionNotification } from "@agentclientprotocol/sdk"
import { LLMEvent } from "@orchestra/llm"
import { AcpOutput } from "../src/acp-output"

function fixture(prefix = "fixture-turn") {
  const events: LLMEvent[] = []
  const output = AcpOutput.make({ sessionID: "session", blockPrefix: prefix, emit: (event) => events.push(event) })
  const update = (update: SessionNotification["update"], sessionId = "session") => output.update({ sessionId, update })
  const text = (text: string) => update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } })
  const thought = (text: string) => update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text } })
  return { output, events, update, text, thought }
}

test("ordered text and reasoning chunks reuse only their current block; no invented usage", () => {
  const f = fixture()
  f.thought("first")
  f.thought(" thought")
  f.update({ sessionUpdate: "config_option_update", configOptions: [] })
  f.text("Hello")
  f.text("")
  f.text(" world")
  f.thought("last")
  f.text("!")
  f.output.finish("end_turn")
  expect(f.events).toEqual([
    LLMEvent.stepStart({ index: 0 }),
    LLMEvent.reasoningStart({ id: "fixture-turn:1" }),
    LLMEvent.reasoningDelta({ id: "fixture-turn:1", text: "first" }),
    LLMEvent.reasoningDelta({ id: "fixture-turn:1", text: " thought" }),
    LLMEvent.reasoningEnd({ id: "fixture-turn:1" }),
    LLMEvent.textStart({ id: "fixture-turn:2" }),
    LLMEvent.textDelta({ id: "fixture-turn:2", text: "Hello" }),
    LLMEvent.textDelta({ id: "fixture-turn:2", text: " world" }),
    LLMEvent.textEnd({ id: "fixture-turn:2" }),
    LLMEvent.reasoningStart({ id: "fixture-turn:3" }),
    LLMEvent.reasoningDelta({ id: "fixture-turn:3", text: "last" }),
    LLMEvent.reasoningEnd({ id: "fixture-turn:3" }),
    LLMEvent.textStart({ id: "fixture-turn:4" }),
    LLMEvent.textDelta({ id: "fixture-turn:4", text: "!" }),
    LLMEvent.textEnd({ id: "fixture-turn:4" }),
    LLMEvent.stepFinish({ index: 0, reason: "stop" }),
  ])
  expect(f.events.filter(LLMEvent.is.stepFinish)[0]?.usage).toBeUndefined()
  expect(() => f.output.finish("end_turn")).toThrow("already ended")
})

test("foreign sessions, native calls and nontext updates cannot become successful text turns", () => {
  const cases: readonly [SessionNotification["update"], string][] = [
    [{ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "foreign" } }, "other"],
    [{ sessionUpdate: "agent_message_chunk", content: { type: "image", data: "AA==", mimeType: "image/png" } }, "session"],
    [{ sessionUpdate: "tool_call", toolCallId: "unknown-call", title: "fixture call", kind: "other", status: "pending" }, "session"],
  ]
  for (const [update, id] of cases) {
    const f = fixture()
    f.text("partial")
    expect(() => f.update(update, id)).toThrow()
    f.output.fail("transport also failed")
    expect(() => f.output.finish("end_turn")).toThrow("already ended")
    expect(f.events.filter(LLMEvent.is.textDelta).map((event) => event.text)).toEqual(["partial"])
    expect(f.events.filter(LLMEvent.is.providerError)).toHaveLength(1)
    expect(f.events.filter(LLMEvent.is.toolCall)).toEqual([])
    expect(f.events.filter(LLMEvent.is.stepFinish)).toEqual([])
  }
})

test("cancelled, refusal, request limits, unknown stop and transport failure preserve partial output without success", () => {
  for (const reason of ["cancelled", "refusal", "max_turn_requests", "future-reason"]) {
    const f = fixture()
    f.text("partial")
    f.output.finish(reason)
    expect(f.events.filter(LLMEvent.is.providerError)).toHaveLength(1)
    expect(f.events.filter(LLMEvent.is.stepFinish)).toEqual([])
  }
  const f = fixture()
  f.text("partial")
  f.output.fail("transport failed")
  f.output.fail("duplicate")
  expect(f.events.filter(LLMEvent.is.providerError)).toEqual([LLMEvent.providerError({ message: "transport failed", retryable: false })])
  expect(f.events.filter(LLMEvent.is.stepFinish)).toEqual([])
  const limited = fixture()
  limited.text("partial")
  limited.output.finish("max_tokens")
  expect(limited.events.at(-1)).toEqual(LLMEvent.stepFinish({ index: 0, reason: "length" }))
  const empty = fixture()
  empty.thought("thinking only")
  empty.output.finish("end_turn")
  expect(empty.events.filter(LLMEvent.is.providerError)).toHaveLength(1)
})

test("parallel conversations do not share block state or terminal receipts", () => {
  const a = fixture("turn-a")
  const b = fixture("turn-b")
  a.text("A")
  b.thought("B thought")
  a.output.finish("end_turn")
  b.text("B")
  b.output.finish("end_turn")
  expect(a.events.filter(LLMEvent.is.textDelta).map((event) => [event.id, event.text])).toEqual([["turn-a:1", "A"]])
  expect(b.events.filter(LLMEvent.is.textDelta).map((event) => [event.id, event.text])).toEqual([["turn-b:2", "B"]])
})

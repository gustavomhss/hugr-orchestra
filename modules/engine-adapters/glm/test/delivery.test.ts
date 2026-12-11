import { expect, test } from "bun:test"
import { SessionMessage } from "@orchestra/core/session/message"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { LLMEvent } from "@orchestra/llm"
import { DateTime, Effect, Exit, Fiber } from "effect"
import { ZCodeDelivery } from "../src/delivery"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"

const uuid = (index: number) => "019b0000-0000-7000-8000-" + String(index).padStart(12, "0")
const sessionId = "fixture-session"
const workspace = { workspacePath: "/fixture/project", workspaceKey: "fixture-workspace" }
const ref = ModelV2.Ref.make({ providerID: ProviderV2.ID.make("fixture-canonical"), id: ModelV2.ID.make("fixture-model"), variant: ModelV2.VariantID.make("fixture-variant") })
const native = { providerId: "fixture-native", modelId: "fixture-native-model", options: { reasoningLevel: "fixture-depth" } }
const selection = { ref, mapping: { canonical: ref, native }, available: [{ ref: { providerId: native.providerId, modelId: native.modelId },
  reasoning: { levels: [{ value: "fixture-depth" }], defaultLevel: "fixture-depth" } }] }
const options = (index: number, draft = false): ZCodeDelivery.Options => ({
  selection,
  sessionId, workspace, clientId: "fixture-client", issuedAt: 123,
  commandId: uuid(index), ...(draft ? { draftCommandId: uuid(1000 + index) } : {}),
})
type Plan = Parameters<Parameters<typeof ZCodeDelivery.run>[2]>[0]
const sessionFixture = () => {
  const state: { value: unknown } = { value: undefined }
  const messages: ExecutionHost.Turn["history"][number][] = []
  const time = { created: DateTime.makeUnsafe(0) }
  const user = (id: string, text: string) => messages.push({
    id: SessionMessage.ID.make(id), type: "user", text, files: [], agents: [], time,
  })
  const system = (id: string, text: string) => messages.push({ id: SessionMessage.ID.make(id), type: "system", text, time })
  const turn = (context = ["Baseline"]): Parameters<typeof ZCodeDelivery.run>[0] => ({
    context, system: ["Seat instructions", ...context], history: [...messages],
    historyEntries: messages.map((message, seq) => ({ seq, message })),
    state: {
      get: Effect.sync(() => state.value),
      update: (fn) => Effect.sync(() => { state.value = fn(state.value) }),
    },
    memory: { recall: Effect.die("Unexpected memory recall"), archive: () => Effect.die("Unexpected archive") },
  })
  return { state, messages, user, system, turn }
}
function transcript(plan: Plan, mode = "normal") {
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

test("exact GLM receipts retire the existing durable cursor and reuse the same context lowering as Gemini", async () => {
  const f = sessionFixture()
  f.user("msg_first", "First")
  const events: LLMEvent[] = []
  const plans: Plan[] = []
  const execute = (index: number, draft = false) => Effect.runPromise(ZCodeDelivery.run(
    f.turn(), options(index, draft),
    (plan) => Effect.sync(() => {
      plans.push(plan)
      expect(f.state.value).toMatchObject({ pendingDelivery: { commandId: plan.text.commandId } })
      expect(f.state.value).not.toHaveProperty("lastCommandId", plan.text.commandId)
      return transcript(plan)
    }),
    (event) => {
      if (LLMEvent.is.stepFinish(event)) expect(f.state.value).not.toHaveProperty("pendingDelivery")
      events.push(event)
    },
  ))
  expect(await execute(1, true)).toBe(sessionId)
  expect(plans[0]?.draft?.payload.sessionId).toBe(sessionId)
  expect(plans[0]?.text.payload.modelSelection).toEqual(native)
  const first = JSON.parse(plans[0]!.text.payload.text)
  expect(first.context).toBe("Baseline")
  expect(first.seatInstructions).toEqual(["Seat instructions"])
  expect(first.history).toEqual([{ id: "msg_first", type: "user", text: "First", reminders: [] }])
  expect(f.state.value).toMatchObject({ sessionId, delivery: { version: 1, through: 0, exceptions: [] }, lastCommandId: uuid(1) })
  f.user("msg_second", "Second")
  expect(await execute(2)).toBe(sessionId)
  expect(plans[1]?.draft).toBeUndefined()
  const second = JSON.parse(plans[1]!.text.payload.text)
  expect(second.context).toBeUndefined()
  expect(second.history.map((message: { id: string }) => message.id)).toEqual(["msg_second"])
  f.system("msg_update", "Board changed")
  f.user("msg_third", "Third")
  expect(await execute(3)).toBe(sessionId)
  const third = JSON.parse(plans[2]!.text.payload.text)
  expect(third.context).toBe("Board changed")
  expect(third.history.map((message: { id: string }) => message.id)).toEqual(["msg_third"])
  expect(f.state.value).toMatchObject({ delivery: { through: 3, exceptions: [] }, lastCommandId: uuid(3) })
  expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(3)
  expect(events.filter(LLMEvent.is.providerError)).toHaveLength(0)
})

for (const mode of ["different-text", "missing-model-selection", "changed-model-selection", "foreign-draft", "foreign-input", "queued", "unknown", "running", "no-terminal", "interrupted", "tool-row"]) {
  test("unqualified GLM evidence preserves the pending delivery: " + mode, async () => {
    const f = sessionFixture()
    f.user("msg_first", "First")
    const events: LLMEvent[] = []
    let calls = 0
    const execute = () => Effect.runPromise(ZCodeDelivery.run(f.turn(), options(1, true),
      (plan) => Effect.sync(() => { calls++; return transcript(plan, mode) }), (event) => events.push(event)).pipe(Effect.exit))
    expect(Exit.isFailure(await execute())).toBe(true)
    expect(f.state.value).toMatchObject({ sessionId, pendingDelivery: { commandId: uuid(1), draftCommandId: uuid(1001), promptHash: expect.any(String) } })
    expect(f.state.value).not.toHaveProperty("delivery")
    expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(0)
    expect(events.filter(LLMEvent.is.providerError)).toHaveLength(1)
    expect(Exit.isFailure(await execute())).toBe(true)
    expect(calls).toBe(1)
  })
}

test("interruption leaves the exact command held without allowing another fixture handoff", async () => {
  const f = sessionFixture()
  f.user("msg_first", "First")
  const entered = Promise.withResolvers<void>()
  const events: LLMEvent[] = []
  const run = ZCodeDelivery.run(f.turn(), options(1, true),
    () => Effect.sync(() => entered.resolve()).pipe(Effect.andThen(Effect.never)),
    (event) => events.push(event))
  await Effect.runPromise(Effect.gen(function* () {
    const fiber = yield* run.pipe(Effect.forkChild)
    yield* Effect.promise(() => entered.promise)
    yield* Fiber.interrupt(fiber)
  }))
  expect(f.state.value).toHaveProperty("pendingDelivery")
  expect(f.state.value).not.toHaveProperty("delivery")
  expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(0)
  expect(Exit.isFailure(await Effect.runPromise(ZCodeDelivery.run(f.turn(), options(2),
    () => Effect.die("Must not hand off again"), () => {}).pipe(Effect.exit)))).toBe(true)
})

test("a changed workspace or reused command identity cannot acquire a new fixture turn", async () => {
  const f = sessionFixture()
  f.user("msg_first", "First")
  await Effect.runPromise(ZCodeDelivery.run(f.turn(), options(1, true), (plan) => Effect.succeed(transcript(plan)), () => {}))
  f.user("msg_second", "Second")
  for (const input of [options(1), { ...options(2), workspace: { ...workspace, workspaceKey: "different" } },
    { ...options(2), sessionId: "foreign" }, options(2, true)]) {
    const result = await Effect.runPromise(ZCodeDelivery.run(f.turn(), input,
      () => Effect.die("Must not hand off"), () => {}).pipe(Effect.exit))
    expect(Exit.isFailure(result)).toBe(true)
  }
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
  expect(f.state.value).toMatchObject({ delivery: { through: 0, exceptions: [] } })
})

test("unadvertised model or variant fails before a pending delivery or fixture exchange", async () => {
  const f = sessionFixture()
  f.user("msg_first", "First")
  const rejected = await Effect.runPromise(ZCodeDelivery.run(f.turn(), { ...options(1, true), selection: { ...selection, available: [] } },
    () => Effect.die("Unexpected native exchange"), () => { throw new Error("Unexpected output") }).pipe(Effect.exit))
  expect(Exit.isFailure(rejected)).toBe(true)
  expect(f.state.value).toBeUndefined()
})

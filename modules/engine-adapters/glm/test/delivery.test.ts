import { expect, test } from "bun:test"
import { SessionMessage } from "@orchestra/core/session/message"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { LLMEvent } from "@orchestra/llm"
import { DateTime, Effect, Exit, Fiber } from "effect"
import { ZCodeDelivery } from "../src/delivery"
import { uuid, sessionId, workspace, native, options, transcript, type Plan } from "./fixture/delivery"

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
  const rejected = await Effect.runPromise(ZCodeDelivery.run(f.turn(), { ...options(1, true), selection: { ...options(1, true).selection, available: [] } },
    () => Effect.die("Unexpected native exchange"), () => { throw new Error("Unexpected output") }).pipe(Effect.exit))
  expect(Exit.isFailure(rejected)).toBe(true)
  expect(f.state.value).toBeUndefined()
})

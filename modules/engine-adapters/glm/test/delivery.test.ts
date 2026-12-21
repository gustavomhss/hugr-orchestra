import { expect, test } from "bun:test"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionMessage } from "@orchestra/core/session/message"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { LLMEvent } from "@orchestra/llm"
import { DateTime, Effect, Exit, Fiber } from "effect"
import { ZCodeDelivery } from "../src/delivery"
import { uuid, sessionId, workspace, ref, native, options, transcript, type Plan } from "./fixture/delivery"

const sessionFixture = () => {
  const state: { value: unknown } = { value: undefined }
  const messages: ExecutionHost.Turn["history"][number][] = []
  const time = { created: DateTime.makeUnsafe(0) }
  const user = (id: string, text: string) => messages.push({
    id: SessionMessage.ID.make(id), type: "user", text, files: [], agents: [], time,
  })
  const system = (id: string, text: string) => messages.push({ id: SessionMessage.ID.make(id), type: "system", text, time })
  const turn = (context = ["Baseline"]): Parameters<typeof ZCodeDelivery.run>[0] => ({
    model: ref, context, system: ["Seat instructions", ...context], history: [...messages],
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

for (const [label, model] of [
  ["missing model", undefined],
  ["different provider", ModelV2.Ref.make({ ...ref, providerID: ProviderV2.ID.make("other-canonical") })],
  ["different model", ModelV2.Ref.make({ ...ref, id: ModelV2.ID.make("other-model") })],
  ["different variant", ModelV2.Ref.make({ ...ref, variant: ModelV2.VariantID.make("other-variant") })],
  ["missing variant", ModelV2.Ref.make({ providerID: ref.providerID, id: ref.id })],
] as const) {
  test("the requested GLM model is checked before state changes or handoff: " + label, async () => {
    const f = sessionFixture()
    f.user("msg_first", "First")
    const stored = { preserved: "fixture metadata" }
    f.state.value = stored
    const turn = f.turn()
    const calls = { updates: 0, exchanges: 0 }
    const events: LLMEvent[] = []
    const result = await Effect.runPromise(ZCodeDelivery.run({
      ...turn, model,
      state: {
        ...turn.state,
        update: (change) => Effect.suspend(() => { calls.updates++; return turn.state.update(change) }),
      },
    }, options(1, true), (plan) => Effect.sync(() => {
      calls.exchanges++
      return transcript(plan)
    }), (event) => events.push(event)).pipe(Effect.exit))
    expect(Exit.isFailure(result)).toBe(true)
    expect(calls).toEqual({ updates: 0, exchanges: 0 })
    expect(f.state.value).toEqual(stored)
    expect(events).toEqual([])
  })
}

test("a residual caller selection ref cannot replace the GLM model requested by the turn", async () => {
  const f = sessionFixture()
  f.user("msg_first", "First")
  const configured = options(1, true)
  // A structurally assignable caller object may still carry a former ref field at runtime.
  const residual = { ...configured, selection: {
    ...configured.selection, ref: ModelV2.Ref.make({ ...ref, id: ModelV2.ID.make("other-model") }),
  } }
  let exchanges = 0
  const result = await Effect.runPromise(ZCodeDelivery.run(f.turn(), residual, (plan) => Effect.sync(() => {
    exchanges++
    expect(plan.text.payload.modelSelection).toEqual(native)
    return transcript(plan)
  }), () => {}))
  expect(result).toBe(sessionId)
  expect(exchanges).toBe(1)
  expect(f.state.value).toMatchObject({ sessionId, lastCommandId: uuid(1), delivery: { through: 0, exceptions: [] } })
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
})

test("GLM captures the validated selection before awaiting host metadata", async () => {
  const f = sessionFixture()
  f.user("msg_first", "First")
  const turn = f.turn()
  const requested = { ...ref }
  const mapped = { ...native, options: { ...native.options } }
  const configured = options(1, true)
  const result = await Effect.runPromise(ZCodeDelivery.run({
    ...turn, model: requested,
    state: {
      ...turn.state,
      get: Effect.promise(async () => {
        await Promise.resolve()
        requested.id = ModelV2.ID.make("changed-after-validation")
        mapped.modelId = "changed-after-validation"
        mapped.options.reasoningLevel = "changed-after-validation"
        return f.state.value
      }),
    },
  }, {
    ...configured,
    selection: { ...configured.selection, mapping: { ...configured.selection.mapping, native: mapped } },
  }, (plan) => Effect.sync(() => {
    expect(plan.text.payload.modelSelection).toEqual(native)
    expect(f.state.value).toMatchObject({ pendingDelivery: { modelSelection: native } })
    return transcript(plan)
  }), () => {}))
  expect(result).toBe(sessionId)
  expect(f.state.value).toMatchObject({ sessionId, lastCommandId: uuid(1), delivery: { through: 0, exceptions: [] } })
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
})

test("GLM keeps one delivery identity when caller options change before the metadata write", async () => {
  const f = sessionFixture()
  f.user("msg_first", "First")
  const turn = f.turn()
  const configured = { ...options(1, true), workspace: { ...workspace } }
  const observed: { plan?: Plan; pending?: unknown } = {}
  let updates = 0
  const result = await Effect.runPromise(ZCodeDelivery.run({
    ...turn,
    state: {
      ...turn.state,
      update: (change) => Effect.promise(async () => {
        await Promise.resolve()
        if (updates++ === 0) {
          configured.sessionId = "changed-session"
          configured.clientId = "changed-client"
          configured.commandId = uuid(2)
          configured.draftCommandId = uuid(1002)
          configured.issuedAt = 456
          configured.workspace.workspacePath = "/changed/project"
          configured.workspace.workspaceKey = "changed-workspace"
        }
      }).pipe(Effect.andThen(turn.state.update(change))),
    },
  }, configured, (plan) => Effect.sync(() => {
    observed.plan = plan
    observed.pending = f.state.value
    return transcript(plan)
  }), () => {}))
  expect(updates).toBe(2)
  expect(observed.plan).toMatchObject({
    draft: { commandId: uuid(1001), clientId: "fixture-client", issuedAt: 123, workspace,
      payload: { sessionId, workspaceId: workspace.workspaceKey } },
    text: { commandId: uuid(1), sessionId, clientId: "fixture-client", issuedAt: 123, workspace,
      payload: { modelSelection: native } },
  })
  expect({ result, pending: observed.pending, settled: f.state.value }).toMatchObject({
    result: sessionId,
    pending: { sessionId, clientId: "fixture-client", workspacePath: workspace.workspacePath,
      workspaceKey: workspace.workspaceKey,
      pendingDelivery: { commandId: uuid(1), draftCommandId: uuid(1001), modelSelection: native } },
    settled: { sessionId, clientId: "fixture-client", workspacePath: workspace.workspacePath,
      workspaceKey: workspace.workspaceKey, lastCommandId: uuid(1), lastInputId: "input-" + uuid(1),
      lastTurnId: "turn-" + uuid(1), delivery: { through: 0, exceptions: [] } },
  })
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
})

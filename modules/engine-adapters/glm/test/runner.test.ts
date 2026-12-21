import { expect } from "bun:test"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { SessionV2 } from "@orchestra/core/session"
import { SessionInput } from "@orchestra/core/session/input"
import { Prompt } from "@orchestra/core/session/prompt"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { LLMClient, LLMError, LLMEvent, TransportReason, type LLMClientShape } from "@orchestra/llm"
import { Effect, Exit, Layer, Stream } from "effect"
import { ZCodeHost } from "../src/host"
import { ZCodeDelivery } from "../src/delivery"
import { native, options, ref, sessionId, transcript, uuid, type Plan } from "./fixture/delivery"

const providerID = ref.providerID
const account = { observe: Effect.succeed(ExecutionHost.UNKNOWN_ACCOUNT), login: "unsupported" } as const
const privateHost = ZCodeHost.make(account, providerID)
const profile = ["stream", "cancel", "session-identity", "context-delivery", "resume"] as const
const id = "fixture-zcode-runner"
const stateKey = "fixtureZCodeRunner"
const seat = AgentV2.ID.make("fixture-zcode-seat")
const plans: Plan[] = []
const receiptMode = { value: "normal" }
const counters = { turns: 0, native: 0, resolves: 0 }

// Test-only finite synthetic transcript exchange through the real delivery transaction.
// Neither the fixture's qualification profile nor its model mapping is a product capability.
const witness: ExecutionHost.Interface = {
  id, stateKey, providerID,
  capabilities: { documented: profile, qualified: profile },
  describeModel: ({ ref: requested }) => Effect.succeed(
    requested?.providerID === ref.providerID && requested.id === ref.id && requested.variant === ref.variant
      ? { status: "ready" }
      : { status: "unsupported", reason: "host-model-unsupported" },
  ),
  stream: (turn) => Stream.unwrap(Effect.gen(function* () {
    counters.turns++
    expect(turn.tools).toEqual([])
    expect(turn.model).toEqual(ref)
    const stored = yield* turn.state.get
    const index = counters.turns
    const events: LLMEvent[] = []
    const exit = yield* ZCodeDelivery.run(turn, options(index, stored === undefined), (plan) =>
      Effect.gen(function* () {
        const pending = yield* turn.state.get
        expect(pending).toMatchObject({ pendingDelivery: { commandId: plan.text.commandId } })
        plans.push(plan)
        return transcript(plan, receiptMode.value)
      }), (event) => events.push(event)).pipe(Effect.exit)
    if (Exit.isFailure(exit)) return Stream.fail(new LLMError({
      module: "ZCodeRunnerFixture", method: "stream", reason: new TransportReason({ message: "Fixture delivery failed" }),
    }))
    return Stream.fromIterable(events)
  })),
}

const it = Harness.make({
  replacements: [[Database.node, Database.layerFromPath(":memory:")]],
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("Unexpected native preparation"),
    stream: (() => {
      counters.native++
      return Stream.die("Unexpected native fallback")
    }) as unknown as LLMClientShape["stream"],
    generate: () => Effect.die("Unexpected native generation"),
  })),
  models: SessionRunnerModel.layerWith(() => Effect.sync(() => { counters.resolves++ }).pipe(
    Effect.andThen(Effect.die("Unexpected native model resolution")),
  )),
  echo: Layer.empty,
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([privateHost, witness])),
})

const setup = (engine: string) => Effect.gen(function* () {
  counters.turns = counters.native = counters.resolves = 0
  plans.length = 0
  receiptMode.value = "normal"
  yield* Harness.setup
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => {
    agent.engine = engine
    agent.mode = "all"
  }))
  const sessions = yield* SessionV2.Service
  yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seat })
  yield* sessions.switchModel({ sessionID: Harness.sessionID, model: ref })
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  return sessions
})

it.live("real runner persists exact GLM model intent and fixture delivery without replay", () => Effect.gen(function* () {
  const sessions = yield* setup(id)
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const first = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "First runner prompt" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect((yield* SessionInput.find(db, first.id))?.promotedSeq).toEqual(expect.any(Number))
  const firstState = yield* state.get
  expect(firstState).toMatchObject({ sessionId, lastCommandId: uuid(1),
    delivery: { version: 1, through: expect.any(Number), exceptions: [] } })
  expect(firstState).not.toHaveProperty("pendingDelivery")
  expect(plans).toHaveLength(1)
  expect(plans[0]?.draft?.payload.sessionId).toBe(sessionId)
  expect(plans[0]?.text.payload.modelSelection).toEqual(native)
  const firstPrompt = JSON.parse(plans[0]!.text.payload.text)
  expect(firstPrompt.history.filter((message: { type: string }) => message.type === "user").map((message: { id: string }) => message.id)).toEqual([first.id])

  const next = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Second runner prompt" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect((yield* SessionInput.find(db, next.id))?.promotedSeq).toEqual(expect.any(Number))
  expect(plans).toHaveLength(2)
  expect(plans[1]?.draft).toBeUndefined()
  expect(plans[1]?.text.sessionId).toBe(sessionId)
  expect(plans[1]?.text.payload.modelSelection).toEqual(native)
  const secondPrompt = JSON.parse(plans[1]!.text.payload.text)
  expect(secondPrompt.history.filter((message: { type: string }) => message.type === "user").map((message: { id: string }) => message.id)).toEqual([next.id])
  const secondState = yield* state.get
  expect(secondState).toMatchObject({ sessionId, lastCommandId: uuid(2), delivery: { exceptions: [] } })
  expect(secondState).not.toHaveProperty("pendingDelivery")
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  expect(messages.flatMap((message) => message.type === "assistant" ? message.content : [])
    .filter((part) => part.type === "text").map((part) => part.text)).toEqual(["fixture answer", "fixture answer"])
  expect(counters).toEqual({ turns: 2, native: 0, resolves: 0 })
  expect(yield* ExecutionHost.state(db, Harness.sessionID, ZCodeHost.STATE_KEY).get).toBeUndefined()
}), 60_000)

it.live("unresolved GLM fixture receipt persists the exact pending command and prevents a second exchange", () => Effect.gen(function* () {
  const sessions = yield* setup(id)
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  receiptMode.value = "unknown"
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Uncertain fixture prompt" }), resume: false })
  const failed = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
  expect(Exit.isFailure(failed)).toBe(true)
  const pending = yield* state.get
  expect(pending).toMatchObject({ sessionId, pendingDelivery: { commandId: uuid(1), draftCommandId: uuid(1001), promptHash: expect.any(String) } })
  expect(pending).not.toHaveProperty("delivery")
  expect(plans).toHaveLength(1)
  receiptMode.value = "normal"
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Next fixture prompt" }), resume: false })
  yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
  expect(yield* state.get).toEqual(pending)
  expect(plans).toHaveLength(1)
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  expect(messages.flatMap((message) => message.type === "assistant" ? message.content : [])
    .filter((part) => part.type === "text")).toEqual([])
  expect(counters.native).toBe(0)
  expect(counters.resolves).toBe(0)
}), 30_000)

it.live("the actual unqualified ZCode descriptor keeps the input pending in the real runner", () => Effect.gen(function* () {
  const sessions = yield* setup(ZCodeHost.ID)
  const { db } = yield* Database.Service
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Keep this input pending" }), resume: false })
  const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
  expect(Exit.isFailure(exit)).toBe(true)
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toBeUndefined()
  expect((yield* sessions.messages({ sessionID: Harness.sessionID })).filter((message) => message.type === "user")).toEqual([])
  expect(yield* ExecutionHost.state(db, Harness.sessionID, ZCodeHost.STATE_KEY).get).toBeUndefined()
  expect(counters).toEqual({ turns: 0, native: 0, resolves: 0 })
}), 30_000)

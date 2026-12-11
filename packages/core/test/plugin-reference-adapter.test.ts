import { expect } from "bun:test"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionMessage } from "@orchestra/core/session/message"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionInputTable } from "@orchestra/core/session/sql"
import { eq } from "drizzle-orm"
import { Deferred, Effect, Exit, Fiber } from "effect"
import { Harness } from "./session-runner-harness"
import { alpha, beta, fixture, refA, refB, response, seatA, seatB, stateA, stateB } from "./fixture/plugin-host-conformance"
import * as Reference from "./fixture/plugin-reference-adapter"

const thirdProvider = ProviderV2.ID.make("fixture-third-provider")
const thirdID = "fixture-third"
const third: ExecutionHost.Interface = {
  id: thirdID, stateKey: "fixtureThird", providerID: thirdProvider,
  capabilities: {
    documented: ["stream", "cancel", "session-identity", "context-delivery"],
    qualified: ["stream", "cancel", "session-identity", "context-delivery"],
  },
  describeModel: ({ ref }) => Effect.succeed(ref?.providerID === thirdProvider && ref.id === "third"
    ? { status: "ready" } : { status: "unsupported", reason: "host-model-unsupported" }),
  stream: () => response("third fixture"),
}
const thirdRef = ModelV2.Ref.make({ providerID: thirdProvider, id: ModelV2.ID.make("third") })
const seatC = AgentV2.ID.make("fixture-third-seat")
const seatD = AgentV2.ID.make("fixture-reference-seat")
const calls: Reference.Request[] = []
let exchange: (request: Reference.Request) => Effect.Effect<Reference.Receipt> =
  (request) => Effect.succeed({ ...request, answer: "reference answer" })
const fourth = Reference.make((request) => Effect.sync(() => calls.push(request)).pipe(Effect.andThen(Effect.suspend(() => exchange(request)))))
const f = fixture({}, { additionalHosts: [third, fourth] })

const setup = Effect.gen(function* () {
  calls.length = 0
  exchange = (request) => Effect.succeed({ ...request, answer: "reference answer" })
  const { agents, sessions } = yield* f.setup
  yield* agents.transform((draft) => {
    draft.update(seatC, (agent) => { agent.engine = thirdID; agent.mode = "all" })
    draft.update(seatD, (agent) => { agent.engine = Reference.id; agent.mode = "all" })
  })
  const choose = (agent: AgentV2.ID, model: ModelV2.Ref) => Effect.gen(function* () {
    yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent })
    yield* sessions.switchModel({ sessionID: Harness.sessionID, model })
  })
  return { sessions, choose }
})

f.it.effect("C12: fourth independent adapter uses the unchanged registry, runner, selection and delivery contract", () => Effect.gen(function* () {
  const { sessions, choose } = yield* setup
  expect(f.registry.all?.().map((host) => host.id)).toEqual([alpha, beta, thirdID, Reference.id])
  expect(f.registry.get(Reference.id)).toBe(fourth)
  expect(yield* ExecutionHost.status(f.registry, Reference.id)).toEqual({
    id: Reference.id, registration: "registered", providerID: Reference.providerID, qualification: "qualified",
    account: { installation: "installed", authentication: "not-applicable" }, login: "unsupported",
  })
  yield* choose(seatA, refA)
  yield* f.send(sessions, Harness.sessionID, "alpha")
  yield* choose(seatB, refB)
  yield* f.send(sessions, Harness.sessionID, "beta")
  yield* choose(seatC, thirdRef)
  yield* f.send(sessions, Harness.sessionID, "third")
  yield* choose(seatD, Reference.model)
  const first = SessionMessage.ID.make("msg_reference_first")
  yield* sessions.prompt({ sessionID: Harness.sessionID, id: first, prompt: Prompt.make({ text: "reference first" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const second = SessionMessage.ID.make("msg_reference_second")
  yield* sessions.prompt({ sessionID: Harness.sessionID, id: second, prompt: Prompt.make({ text: "reference second" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect(calls).toHaveLength(2)
  expect(calls[0]?.inputIDs).toContain(first)
  expect(calls[1]?.inputIDs).toEqual([second])
  expect(calls[0]?.conversation).toBe(calls[1]?.conversation)
  expect(calls[0]?.attempt).not.toBe(calls[1]?.attempt)
  const state = yield* f.metadata(Harness.sessionID)
  expect(state?.[stateA]).toBeDefined()
  expect(state?.[stateB]).toBeDefined()
  expect(state?.[Reference.stateKey]).toMatchObject({
    conversation: calls[0]?.conversation, delivery: { version: 1, exceptions: [] },
  })
  expect(state?.[Reference.stateKey]).not.toHaveProperty("pending")
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  const text = messages.flatMap((message) => message.type === "assistant" ? message.content : [])
    .filter((part) => part.type === "text").map((part) => part.text)
  expect(text.filter((value) => value === "reference answer")).toHaveLength(2)
  expect(text).toContain("third fixture")
  expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  expect(f.executions).toEqual([])
  expect(f.approvals).toEqual([])
}))

f.it.effect("C12: fourth adapter rejects the wrong model before durable input promotion", () => Effect.gen(function* () {
  const { sessions, choose } = yield* setup
  yield* choose(seatD, ModelV2.Ref.make({ ...Reference.model, id: ModelV2.ID.make("not-advertised") }))
  const id = SessionMessage.ID.make("msg_reference_wrong_model")
  yield* sessions.prompt({ sessionID: Harness.sessionID, id, prompt: Prompt.make({ text: "retain input" }), resume: false })
  expect(yield* sessions.resume(Harness.sessionID).pipe(Effect.flip)).toMatchObject({
    engine: Reference.id, reason: "host-model-unsupported",
  })
  const { db } = yield* Database.Service
  const row = yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id, id)).get().pipe(Effect.orDie)
  expect(row?.promoted_seq).toBeNull()
  expect(calls).toHaveLength(0)
  expect(f.native()).toEqual({ calls: 0, resolves: 0 })
}))

f.it.effect("C12: mismatched fourth-adapter receipt leaves uncertainty and refuses automatic replay", () => Effect.gen(function* () {
  const { sessions, choose } = yield* setup
  yield* choose(seatD, Reference.model)
  exchange = (request) => Effect.succeed({ ...request, attempt: "foreign", answer: "not a valid receipt" })
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "unsettled input" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(calls).toHaveLength(1)
  const state = yield* f.metadata(Harness.sessionID)
  expect(state?.[Reference.stateKey]).toMatchObject({ pending: calls[0]?.attempt })
  expect(state?.[Reference.stateKey]).not.toHaveProperty("delivery")
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "later input" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(calls).toHaveLength(1)
  expect(f.native()).toEqual({ calls: 0, resolves: 0 })
}))

f.it.effect("C12: interruption joins the scripted fourth adapter and never acknowledges its pending delivery", () => Effect.gen(function* () {
  const { sessions, choose } = yield* setup
  yield* choose(seatD, Reference.model)
  const entered = yield* Deferred.make<void>()
  const released = yield* Deferred.make<void>()
  exchange = () => Deferred.succeed(entered, undefined).pipe(
    Effect.andThen(Effect.never), Effect.ensuring(Deferred.succeed(released, undefined)),
  )
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "interrupt fixture" }), resume: false })
  const run = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
  yield* Deferred.await(entered)
  yield* sessions.interrupt(Harness.sessionID)
  expect(Exit.isFailure(yield* Fiber.join(run))).toBe(true)
  expect(yield* Deferred.isDone(released)).toBe(true)
  const state = yield* f.metadata(Harness.sessionID)
  expect(state?.[Reference.stateKey]).toMatchObject({ pending: calls[0]?.attempt })
  expect(state?.[Reference.stateKey]).not.toHaveProperty("delivery")
  expect(calls).toHaveLength(1)
  expect(f.native()).toEqual({ calls: 0, resolves: 0 })
}))

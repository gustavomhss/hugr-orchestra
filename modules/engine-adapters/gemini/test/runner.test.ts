import { expect } from "bun:test"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionV2 } from "@orchestra/core/session"
import { SessionInput } from "@orchestra/core/session/input"
import { Prompt } from "@orchestra/core/session/prompt"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { LLMClient, LLMError, LLMEvent, TransportReason, type LLMClientShape } from "@orchestra/llm"
import { Effect, Exit, Layer, Stream } from "effect"
import { GeminiHost } from "../src/host"
import { GeminiTurn } from "../src/turn"
import { fixture, gone } from "./fixture/process"

const providerID = ProviderV2.ID.make("fixture-google")
const account = { observe: Effect.succeed(ExecutionHost.UNKNOWN_ACCOUNT), login: "unsupported" } as const
const privateHost = GeminiHost.make(account, providerID)
const profile = ["stream", "cancel", "session-identity", "context-delivery", "resume"] as const
const processes = AppNodeBuilder.build(AppProcess.node)
const id = "fixture-gemini-runner"
const stateKey = "fixtureGeminiRunner"
const seat = AgentV2.ID.make("fixture-gemini-seat")
let peer: Awaited<ReturnType<typeof fixture>> | undefined
const counters = { turns: 0, native: 0, resolves: 0 }

// A fixture-only, finite-event witness of the existing runner port. The peer is the
// local ACP fixture, not a vendor executable or real subscription. The production
// descriptor stays unqualified; this synthetic host cannot enable any product host.
const witness: ExecutionHost.Interface = {
  id, stateKey, providerID,
  capabilities: { documented: profile, qualified: profile },
  describeModel: () => Effect.succeed({ status: "ready" }),
  stream: (turn) => Stream.unwrap(Effect.gen(function* () {
    counters.turns++
    expect(turn.tools).toEqual([])
    const active = peer
    if (!active) return yield* Effect.die("Fixture peer not selected")
    const events: LLMEvent[] = []
    const exit = yield* GeminiTurn.run(turn, {
      executable: active.executable, cwd: active.directory, env: active.env,
    }, (event) => events.push(event)).pipe(Effect.provide(processes), Effect.exit)
    if (Exit.isFailure(exit)) return Stream.fail(new LLMError({
      module: "GeminiRunnerFixture", method: "stream", reason: new TransportReason({ message: "Fixture delivery failed" }),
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
  peer = undefined
  yield* Harness.setup
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => {
    agent.engine = engine
    agent.mode = "all"
  }))
  const sessions = yield* SessionV2.Service
  yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seat })
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  return sessions
})

const usePeer = (mode: string) => Effect.acquireRelease(
  Effect.promise(() => fixture(mode)),
  (owned) => Effect.promise(() => owned[Symbol.asyncDispose]()),
)

it.live.skipIf(process.platform !== "linux")("real runner persists Gemini fixture delivery and resumes the same conversation without replay", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const sessions = yield* setup(id)
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const first = yield* usePeer("normal")
  peer = first
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "First runner prompt" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toEqual(expect.any(Number))
  const firstState = yield* state.get
  expect(firstState).toMatchObject({
    sessionId: "fixture-process-conversation", delivery: { version: 1, through: expect.any(Number), exceptions: [] },
  })
  expect(firstState).not.toHaveProperty("pendingDelivery")
  const firstRequests = yield* Effect.promise(first.requests)
  expect(firstRequests.map((request) => request.method)).toEqual(["initialize", "session/new", "session/prompt"])
  const firstPrompt = JSON.parse(firstRequests[2].params.prompt[0].text)
  expect(firstPrompt.history).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: input.id, text: "First runner prompt" }),
  ]))
  expect(gone(yield* Effect.promise(first.pid))).toBe(true)

  const second = yield* usePeer("normal")
  peer = second
  const next = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Second runner prompt" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect((yield* SessionInput.find(db, next.id))?.promotedSeq).toEqual(expect.any(Number))
  const secondRequests = yield* Effect.promise(second.requests)
  expect(secondRequests.map((request) => request.method)).toEqual(["initialize", "session/resume", "session/prompt"])
  expect(secondRequests[1].params.sessionId).toBe("fixture-process-conversation")
  const secondPrompt = JSON.parse(secondRequests[2].params.prompt[0].text)
  expect(secondPrompt.history.filter((message: { type: string }) => message.type === "user").map((message: { id: string }) => message.id)).toEqual([next.id])
  expect(yield* state.get).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { exceptions: [] } })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  expect(messages.flatMap((message) => message.type === "assistant" ? message.content : [])
    .filter((part) => part.type === "text").map((part) => part.text)).toEqual(["fixture answer", "fixture answer"])
  expect(gone(yield* Effect.promise(second.pid))).toBe(true)
  expect(counters).toEqual({ turns: 2, native: 0, resolves: 0 })
  expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
}), 60_000)

it.live("the actual unqualified Gemini descriptor keeps the input pending in the real runner", () => Effect.gen(function* () {
  const sessions = yield* setup(GeminiHost.ID)
  const { db } = yield* Database.Service
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Keep this input pending" }), resume: false })
  const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
  expect(Exit.isFailure(exit)).toBe(true)
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toBeUndefined()
  expect((yield* sessions.messages({ sessionID: Harness.sessionID })).filter((message) => message.type === "user")).toEqual([])
  expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
  expect(counters).toEqual({ turns: 0, native: 0, resolves: 0 })
}), 30_000)

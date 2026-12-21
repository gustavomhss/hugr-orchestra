import { describe, expect } from "bun:test"
import { LLMEvent } from "@orchestra/llm"
import { Database } from "@orchestra/core/database/database"
import { SessionMessage } from "@orchestra/core/session/message"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRecovery } from "@orchestra/core/session/recovery"
import { ExecutionHost, HostedDelivery } from "@orchestra/core/session/runner"
import { SessionInputTable } from "@orchestra/core/session/sql"
import { eq } from "drizzle-orm"
import { Cause, Deferred, Effect, Exit, Fiber, Stream } from "effect"
import { Harness } from "./session-runner-harness"
import { alpha, beta, fixture, missing, refB, response, seatA, seatB, stateA, stateB } from "./fixture/plugin-host-conformance"

const f = fixture()
const it = f.it

describe("Plugin Mode universal runner conformance — existing port", () => {
  it.effect("C01/C08: distinct registered hosts resolve without relying on Claude identity", () => Effect.sync(() => {
    expect(f.registry.get(alpha)).toBe(f.hosts[0])
    expect(f.registry.get(beta)).toBe(f.hosts[1])
    expect(f.registry.get(missing)).toBeUndefined()
    expect(ExecutionHost.providerFor(alpha, f.registry)).toBe(f.hosts[0].providerID)
    expect(ExecutionHost.providerFor(beta, f.registry)).toBe(f.hosts[1].providerID)
  }))

  it.effect("C03/C04/C08: concurrent Sessions use one stream each and preserve independent durable metadata", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    yield* Effect.all([
      f.send(sessions, Harness.sessionID, "alpha first"),
      f.send(sessions, Harness.otherSessionID, "beta first"),
    ], { concurrency: "unbounded" })
    yield* f.send(sessions, Harness.sessionID, "alpha second")
    expect(f.turns).toHaveLength(3)
    const a = f.turns.filter((turn) => turn.host === alpha)
    const b = f.turns.filter((turn) => turn.host === beta)
    expect(a).toEqual([
      { host: alpha, session: Harness.sessionID, users: ["alpha first"], prior: undefined },
      { host: alpha, session: Harness.sessionID, users: ["alpha first", "alpha second"], prior: { id: alpha, seen: 1 } },
    ])
    expect(b).toEqual([{ host: beta, session: Harness.otherSessionID, users: ["beta first"], prior: undefined }])
    expect(yield* f.metadata(Harness.sessionID)).toEqual({ [stateA]: { id: alpha, seen: 2 } })
    expect(yield* f.metadata(Harness.otherSessionID)).toEqual({ [stateB]: { id: beta, seen: 1 } })
    const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
    expect(messages.filter((m) => m.type === "assistant").flatMap((m) => m.content)).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "text", text: alpha + ":alpha first" }),
      expect.objectContaining({ type: "text", text: alpha + ":alpha second" }),
    ]))
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  for (const unavailable of [alpha, missing]) {
    it.effect("C02: unavailable host " + unavailable + " cannot promote a prompt or use the native route", () => Effect.gen(function* () {
      const { sessions, agents } = yield* f.setup
      if (unavailable === alpha) f.denied.add(alpha)
      else yield* agents.transform((draft) => draft.update(seatA, (agent) => { agent.engine = f.engine(missing) }))
      const inputID = SessionMessage.ID.make("msg_fixture_pending")
      yield* sessions.prompt({ sessionID: Harness.sessionID, id: inputID, prompt: Prompt.make({ text: "retain this" }), resume: false })
      const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
      expect(Exit.isFailure(exit)).toBe(true)
      if (Exit.isFailure(exit)) expect(Cause.hasDies(exit.cause)).toBe(false)
      expect(f.turns).toHaveLength(0)
      expect(f.executions).toHaveLength(0)
      expect(f.native()).toEqual({ calls: 0, resolves: 0 })
      const { db } = yield* Database.Service
      const row = yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id, inputID)).get().pipe(Effect.orDie)
      expect(row).toMatchObject({ id: inputID, promoted_seq: null })
      expect((yield* sessions.messages({ sessionID: Harness.sessionID })).filter((message) => message.type === "user")).toEqual([])
      f.denied.clear()
      yield* agents.transform((draft) => draft.update(seatA, (agent) => { agent.engine = f.engine(alpha) }))
      yield* sessions.resume(Harness.sessionID)
      expect(f.turns).toHaveLength(1)
      expect(f.turns[0]?.users).toEqual(["retain this"])
      expect(f.native()).toEqual({ calls: 0, resolves: 0 })
    }))
  }

  it.effect("C05/C07: Orchestra tool settles once; native permission denial never becomes a successful call", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript((_id, turn) => Stream.unwrap(Effect.gen(function* () {
      expect(turn.tools.map((tool) => tool.name)).toContain("echo")
      const result = yield* turn.execute({ id: "fixture-echo", name: "echo", input: { text: "once" } })
      expect(result.result.type).toBe("text")
      const blocked = yield* turn.authorize({ callID: "fixture-denied", tool: "NativeFixture", action: "fixture", resources: ["denied"] }).pipe(Effect.exit)
      expect(Exit.isFailure(blocked)).toBe(true)
      return response("after tool")
    })))
    yield* f.send(sessions, Harness.sessionID, "tool")
    expect(f.executions).toEqual(["once"])
    expect(f.approvals.filter((input) => input.resources.includes("denied"))).toHaveLength(1)
    const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
    const calls = messages.flatMap((message) => message.type === "assistant" ? message.content.filter((part) => part.type === "tool") : [])
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ id: "fixture-echo", name: "echo", state: { status: "completed" }, provider: { executed: true, metadata: { orchestra: { executor: "orchestra" } } } })
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  it.effect("C03/C07 negative control: result without a matching call cannot complete successfully", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript(() => Stream.make(
      LLMEvent.stepStart({ index: 0 }),
      LLMEvent.toolResult({ id: "orphan-result", name: "echo", result: { type: "text", value: "invalid" }, providerExecuted: true }),
      LLMEvent.stepFinish({ index: 0, reason: "stop" }),
    ))
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "invalid frame" }), resume: false })
    const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
    expect(Exit.isFailure(exit)).toBe(true)
    expect(f.executions).toHaveLength(0)
    expect(f.turns).toHaveLength(1)
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  it.effect("C02: an explicit host refuses another provider's model without native fallback", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    yield* sessions.switchModel({ sessionID: Harness.sessionID, model: refB })
    const inputID = SessionMessage.ID.make("msg_fixture_wrong_provider")
    yield* sessions.prompt({ sessionID: Harness.sessionID, id: inputID, prompt: Prompt.make({ text: "retain incompatible input" }), resume: false })
    const error = yield* sessions.resume(Harness.sessionID).pipe(Effect.flip)
    expect(error).toMatchObject({ engine: alpha, reason: "host-model-unsupported" })
    const { db } = yield* Database.Service
    const row = yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id, inputID)).get().pipe(Effect.orDie)
    expect(row?.promoted_seq).toBeNull()
    expect(f.turns).toHaveLength(0)
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  it.effect("C03: normalized reasoning and text blocks persist in order", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript(() => Stream.make(
      LLMEvent.stepStart({ index: 0 }),
      LLMEvent.reasoningStart({ id: "reasoning" }),
      LLMEvent.reasoningDelta({ id: "reasoning", text: "fixture reasoning" }),
      LLMEvent.reasoningEnd({ id: "reasoning" }),
      LLMEvent.textStart({ id: "answer" }),
      LLMEvent.textDelta({ id: "answer", text: "one " }),
      LLMEvent.textDelta({ id: "answer", text: "answer" }),
      LLMEvent.textEnd({ id: "answer" }),
      LLMEvent.stepFinish({ index: 0, reason: "stop" }),
    ))
    yield* f.send(sessions, Harness.sessionID, "ordered output")
    const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
    const assistant = messages.filter((message) => message.type === "assistant")
    expect(assistant).toHaveLength(1)
    expect(assistant[0]?.content).toEqual([
      expect.objectContaining({ type: "reasoning", text: "fixture reasoning" }),
      expect.objectContaining({ type: "text", text: "one answer" }),
    ])
    expect(f.turns).toHaveLength(1)
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  it.effect("C04/C08: switching hosts preserves independent state namespaces in the same Session", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    yield* f.send(sessions, Harness.sessionID, "first host")
    yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seatB })
    yield* f.send(sessions, Harness.sessionID, "second host")
    yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seatA })
    yield* f.send(sessions, Harness.sessionID, "return")
    expect(f.turns.map((turn) => ({ host: turn.host, prior: turn.prior }))).toEqual([
      { host: alpha, prior: undefined },
      { host: beta, prior: undefined },
      { host: alpha, prior: { id: alpha, seen: 1 } },
    ])
    expect(yield* f.metadata(Harness.sessionID)).toEqual({
      [stateA]: { id: alpha, seen: 3 },
      [stateB]: { id: beta, seen: 2 },
    })
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  it.effect("C04/C07: a missing native tool receipt creates a durable recovery hold, not a retry", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript((_id, turn) => Stream.unwrap(Effect.gen(function* () {
      // Only record an authorized fixture intent; no actual vendor tool or external side effect is executed.
      const decision = yield* turn.authorize({ callID: "fixture-uncertain", tool: "NativeFixture", action: "fixture", resources: ["allowed"] }).pipe(Effect.exit)
      expect(Exit.isSuccess(decision)).toBe(true)
      return Stream.make(LLMEvent.stepStart({ index: 0 }), LLMEvent.providerError({ message: "fixture peer exited before receipt" }))
    })))
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "uncertain" }), resume: false })
    yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
    const { db } = yield* Database.Service
    const status = yield* SessionRecovery.status(db, Harness.sessionID)
    expect(status).toMatchObject({
      state: "held",
      attempt: { phase: "held", reason: "tool-outcome-unknown", tools: [{ callID: "fixture-uncertain", executor: "host", outcome: "unknown" }] },
    })
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "queued after failure" }), resume: false })
    expect(yield* sessions.resume(Harness.sessionID).pipe(Effect.flip)).toBeInstanceOf(SessionRecovery.RequiredError)
    expect(f.turns).toHaveLength(1)
    expect(f.approvals).toHaveLength(1)
    expect(f.executions).toHaveLength(0)
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  it.effect("C05: terminal hosted turns advertise no tools and refuse both execution ports", () => Effect.gen(function* () {
    const { sessions, agents } = yield* f.setup
    yield* agents.transform((draft) => draft.update(seatA, (agent) => { agent.steps = 1 }))
    f.setScript((_id, turn) => Stream.unwrap(Effect.gen(function* () {
      expect(turn.terminal).toBe(true)
      expect(turn.tools).toEqual([])
      const refused = yield* turn.execute({ id: "terminal-local", name: "echo", input: { text: "forbidden" } })
      expect(refused.result.type).toBe("error")
      const denied = yield* turn.authorize({ callID: "terminal-native", tool: "NativeFixture", action: "fixture", resources: ["allowed"] }).pipe(Effect.exit)
      expect(Exit.isFailure(denied)).toBe(true)
      return response("terminal answer")
    })))
    yield* f.send(sessions, Harness.sessionID, "final step")
    expect(f.turns).toHaveLength(1)
    expect(f.executions).toEqual([])
    expect(f.approvals).toEqual([])
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  it.effect("C05/C08: governed playbook gate is bounded and isolated by host and session", () => Effect.sync(() => {
    const first = ExecutionHost.governedPlaybookGate()
    const second = ExecutionHost.governedPlaybookGate()
    expect(first.allows("one", "maestro_plan")).toBe(false)
    expect(first.allows("one", "maestro_arsenal_read")).toBe(true)
    expect(first.allows("one", "maestro_workflows")).toBe(true)
    first.markLoaded("one")
    expect(first.allows("one", "maestro_plan")).toBe(true)
    expect(first.allows("two", "maestro_plan")).toBe(false)
    expect(second.allows("one", "maestro_plan")).toBe(false)
    for (let index = 0; index < ExecutionHost.GOVERNED_SESSIONS; index++)
      first.markLoaded("later-" + index)
    expect(first.allows("one", "maestro_plan")).toBe(false)
    expect(first.allows("later-0", "maestro_plan")).toBe(true)
  }))

  it.effect("C07 negative control: duplicate local call identity cannot execute twice", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript((_id, turn) => Stream.unwrap(Effect.gen(function* () {
      const call = { id: "repeated", name: "echo", input: { text: "once" } }
      yield* turn.execute(call)
      yield* turn.execute(call)
      return response("must not reach")
    })))
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "duplicate" }), resume: false })
    const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
    expect(Exit.isFailure(exit)).toBe(true)
    expect(f.executions).toEqual(["once"])
    expect(f.turns).toHaveLength(1)
  }))

  it.effect("C06/C08: interruption releases the owned stream without affecting the other host", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    const entered = yield* Deferred.make<void>()
    const released = yield* Deferred.make<void>()
    f.setScript((id) => id === beta ? response("beta unaffected") : Stream.unwrap(Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Deferred.succeed(released, undefined))
      return Stream.concat(
        Stream.make(LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "partial" }), LLMEvent.textDelta({ id: "partial", text: "partial" })),
        Stream.fromEffect(Deferred.succeed(entered, undefined).pipe(Effect.andThen(Effect.never))),
      )
    })))
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "interrupt alpha" }), resume: false })
    const run = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
    yield* Deferred.await(entered)
    yield* f.send(sessions, Harness.otherSessionID, "beta continues")
    yield* sessions.interrupt(Harness.sessionID)
    const exit = yield* Fiber.join(run)
    expect(Exit.isFailure(exit)).toBe(true)
    expect(yield* Deferred.isDone(released)).toBe(true)
    expect(f.turns.map((turn) => turn.host)).toEqual([alpha, beta])
    expect(f.native()).toEqual({ calls: 0, resolves: 0 })
  }))
})


// Use actual durable runner history and state ports; the scripted hosts choose when their transport acknowledged input.
const deliveryFixture = fixture({}, { scriptOwnsState: true })
deliveryFixture.it.effect("C04/C08: shared delivery cursor persists across real turns and stays isolated when switching hosts", () =>
  Effect.gen(function* () {
    const { sessions } = yield* deliveryFixture.setup
    const seen: { host: string; pending: string[] }[] = []
    deliveryFixture.setScript((id, turn) => Stream.unwrap(Effect.gen(function* () {
      expect(turn.historyEntries).toBeDefined()
      const delivery = HostedDelivery.select(turn, yield* turn.state.get)
      const pending = delivery.pending.filter((message) => message.type === "user")
      seen.push({ host: id, pending: pending.map((message) => message.text) })
      yield* turn.state.update((value) => ({
        ...delivery.acknowledge(value, [...delivery.pending, ...delivery.unsent].map((message) => message.id)),
        nativeConversation: id,
      }))
      return response("acknowledged")
    })))
    yield* deliveryFixture.send(sessions, Harness.sessionID, "first")
    const first = yield* deliveryFixture.metadata(Harness.sessionID)
    expect(first?.[stateA]).toMatchObject({ nativeConversation: alpha, delivery: { version: 1, exceptions: [] } })
    yield* deliveryFixture.send(sessions, Harness.sessionID, "second")
    yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seatB })
    yield* deliveryFixture.send(sessions, Harness.sessionID, "third")
    yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seatA })
    yield* deliveryFixture.send(sessions, Harness.sessionID, "fourth")
    expect(seen).toEqual([
      { host: alpha, pending: ["first"] },
      { host: alpha, pending: ["second"] },
      { host: beta, pending: ["first", "second", "third"] },
      { host: alpha, pending: ["third", "fourth"] },
    ])
    const metadata = yield* deliveryFixture.metadata(Harness.sessionID)
    expect(metadata?.[stateA]).toMatchObject({ nativeConversation: alpha, delivery: { version: 1, exceptions: [] } })
    expect(metadata?.[stateB]).toMatchObject({ nativeConversation: beta, delivery: { version: 1, exceptions: [] } })
    expect(deliveryFixture.native()).toEqual({ calls: 0, resolves: 0 })
  }),
)

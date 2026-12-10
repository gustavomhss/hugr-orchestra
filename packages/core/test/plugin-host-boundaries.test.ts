import { describe, expect, test } from "bun:test"
import { InvalidProviderOutputReason, LLMError, LLMEvent, TransportReason } from "@orchestra/llm"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { EventTable } from "@orchestra/core/event/sql"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionMessage } from "@orchestra/core/session/message"
import { Prompt } from "@orchestra/core/session/prompt"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionStore } from "@orchestra/core/session/store"
import { SessionInputTable, SessionTable } from "@orchestra/core/session/sql"
import { eq } from "drizzle-orm"
import { Cause, Effect, Exit, Option, Stream } from "effect"
import { Harness } from "./session-runner-harness"
import { alpha, beta, childSeat, fixture, missing, refA, refB, response, seatA, type QualificationProfile } from "./fixture/plugin-host-conformance"

// Strict target assertions exercise the actual public ExecutionHost port.
const required = ["stream", "cancel", "session-identity", "context-delivery"] as const
const full = [...required, "resume", "orchestra-tools", "native-tools"] as const
const enabled = ExecutionHost.capabilityEnabled

describe("Plugin Mode C09 — qualification intersection", () => {
  test("documented support alone cannot authorize a capability", () => {
    expect(enabled({ documented: full, qualified: required }, "orchestra-tools")).toBe(false)
  })

  test("qualification cannot substitute for documented support", () => {
    expect(enabled({ documented: required, qualified: full }, "native-tools")).toBe(false)
  })

  test("runtime negotiation may narrow but never expand the qualified set", () => {
    const profile = { documented: full, qualified: [...required, "orchestra-tools"] }
    expect(enabled(profile, "orchestra-tools")).toBe(true)
    expect(enabled(profile, "orchestra-tools", full)).toBe(true)
    expect(enabled(profile, "orchestra-tools", required)).toBe(false)
    expect(enabled(profile, "native-tools", full)).toBe(false)
  })

  test("absent and unknown capabilities remain unavailable even if advertised", () => {
    expect(enabled(undefined, "stream", full)).toBe(false)
    const unknown = "fixture-unknown-capability"
    expect(enabled({ documented: [unknown], qualified: [unknown] }, unknown, [unknown])).toBe(false)
    const host: ExecutionHost.Interface = {
      id: "fixture-intersection", stateKey: "fixtureIntersection",
      capabilities: { documented: full, qualified: required },
      negotiatedCapabilities: full,
      describeModel: () => Effect.succeed({ status: "ready" }),
      stream: () => Stream.empty,
    }
    expect(ExecutionHost.qualified(host)).toBe(true)
    expect(ExecutionHost.supports(host, "native-tools")).toBe(false)
  })
})

const profiles = {
  [alpha]: { documented: full, qualified: ["stream", "session-identity", "context-delivery", "resume", "orchestra-tools", "native-tools"] },
  [beta]: { documented: full, qualified: required },
} satisfies Readonly<Record<string, QualificationProfile>>
const qualified = fixture(profiles)

describe("Plugin Mode C09 — real runner admission and tool boundary", () => {
  qualified.it.effect("a registered host reporting ready cannot bypass missing mandatory qualification", () => Effect.gen(function* () {
    const { sessions } = yield* qualified.setup
    expect(yield* qualified.hosts[0]!.describeModel({})).toEqual({ status: "ready" })
    const id = SessionMessage.ID.make("msg_fixture_unqualified")
    yield* sessions.prompt({ sessionID: Harness.sessionID, id, prompt: Prompt.make({ text: "must remain queued" }), resume: false })
    const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
    expect(Exit.isFailure(exit)).toBe(true)
    expect(qualified.turns).toHaveLength(0)
    expect(qualified.native()).toEqual({ calls: 0, resolves: 0 })
    const { db } = yield* Database.Service
    const row = yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id, id)).get().pipe(Effect.orDie)
    expect(row?.promoted_seq).toBeNull()
  }))

  qualified.it.effect("a text-capable host without qualified tool support receives no tools or execution grants", () => Effect.gen(function* () {
    const { sessions } = yield* qualified.setup
    qualified.setScript((_id, turn) => Stream.unwrap(Effect.gen(function* () {
      expect(turn.terminal).not.toBe(true)
      expect(turn.tools).toEqual([])
      const local = yield* turn.execute({ id: "fixture-local", name: "echo", input: { text: "must not execute" } })
      expect(local.result.type).toBe("error")
      const native = yield* turn.authorize({ callID: "fixture-native", tool: "NativeFixture", action: "fixture", resources: ["allowed"] }).pipe(Effect.exit)
      expect(Exit.isFailure(native)).toBe(true)
      return response("text only")
    })))
    yield* qualified.send(sessions, Harness.otherSessionID, "text only")
    expect(qualified.turns).toHaveLength(1)
    expect(qualified.executions).toEqual([])
    expect(qualified.approvals).toEqual([])
    expect(qualified.native()).toEqual({ calls: 0, resolves: 0 })
  }))
})

// These are inert event fixtures, not executable tool requests. A text-only host must not
// publish any of these records as native work or settle a successful step.
const unsupportedToolEvents = [
  LLMEvent.toolInputStart({ id: "fixture-tool", name: "echo" }),
  LLMEvent.toolInputDelta({ id: "fixture-tool", name: "echo", text: "{}" }),
  LLMEvent.toolInputEnd({ id: "fixture-tool", name: "echo" }),
  LLMEvent.toolCall({ id: "fixture-tool", name: "echo", input: {}, providerExecuted: true }),
  LLMEvent.toolResult({ id: "fixture-tool", name: "echo", result: { type: "text", value: "unqualified" }, providerExecuted: true }),
  LLMEvent.toolError({ id: "fixture-tool", name: "echo", message: "unqualified" }),
] as const

for (const event of unsupportedToolEvents) {
  qualified.it.effect("an unqualified native tool event is refused before publication: " + event.type, () => Effect.gen(function* () {
    const { sessions } = yield* qualified.setup
    qualified.setScript(() => Stream.make(
      LLMEvent.stepStart({ index: 0 }),
      event,
      LLMEvent.stepFinish({ index: 0, reason: "stop" }),
    ))
    yield* sessions.prompt({ sessionID: Harness.otherSessionID, prompt: Prompt.make({ text: "text-only fixture" }), resume: false })
    const exit = yield* sessions.resume(Harness.otherSessionID).pipe(Effect.exit)
    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) {
      const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause))
      expect(error).toBeInstanceOf(LLMError)
      if (error instanceof LLMError) expect(error.reason).toBeInstanceOf(InvalidProviderOutputReason)
    }
    const { db } = yield* Database.Service
    const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id, Harness.otherSessionID)).all().pipe(Effect.orDie)
    const ended = EventV2.versionedType(SessionEvent.Step.Ended.type, SessionEvent.Step.Ended.durable!.version)
    const failed = EventV2.versionedType(SessionEvent.Step.Failed.type, SessionEvent.Step.Failed.durable!.version)
    expect(rows.filter((row) => row.type === ended)).toHaveLength(0)
    expect(rows.filter((row) => row.type === failed)).toHaveLength(1)
    const messages = yield* sessions.messages({ sessionID: Harness.otherSessionID })
    expect(messages.flatMap((message) => message.type === "assistant" ? message.content : [])
      .filter((part) => part.type === "tool")).toEqual([])
    expect(qualified.executions).toEqual([])
    expect(qualified.approvals).toEqual([])
    expect(qualified.native()).toEqual({ calls: 0, resolves: 0 })
  }))
}

const localOnly = fixture({
  [alpha]: { documented: full, qualified: [...required, "orchestra-tools"] },
  [beta]: { documented: full, qualified: required },
})
localOnly.it.effect("runner-owned Orchestra tool settlement is independent of unqualified native stream events", () => Effect.gen(function* () {
  const { sessions } = yield* localOnly.setup
  localOnly.setScript((_id, turn) => Stream.unwrap(Effect.gen(function* () {
    expect(turn.tools.map((tool) => tool.name)).toContain("echo")
    const settlement = yield* turn.execute({ id: "fixture-local-echo", name: "echo", input: { text: "once" } })
    expect(settlement.result.type).toBe("text")
    return response("local tool completed")
  })))
  yield* localOnly.send(sessions, Harness.sessionID, "local tool fixture")
  expect(localOnly.executions).toEqual(["once"])
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  const calls = messages.flatMap((message) => message.type === "assistant" ? message.content.filter((part) => part.type === "tool") : [])
  expect(calls).toHaveLength(1)
  expect(calls[0]).toMatchObject({ id: "fixture-local-echo", state: { status: "completed" } })
  expect(localOnly.native()).toEqual({ calls: 0, resolves: 0 })
}))

const optional = [...full, "questions", "live-steering", "native-compaction", "background-notifications", "todos"] as const
const narrowed = fixture({
  [alpha]: { documented: optional, qualified: optional },
  [beta]: { documented: optional, qualified: optional },
}, { negotiated: { [alpha]: ["stream", "session-identity", "context-delivery"], [beta]: required } })

describe("Plugin Mode C09 — negotiated runtime descriptor and optional ports", () => {
  narrowed.it.effect("missing negotiated mandatory capability refuses admission even with a qualified static profile", () => Effect.gen(function* () {
    const { sessions } = yield* narrowed.setup
    expect(ExecutionHost.qualified(narrowed.hosts[0]!)).toBe(false)
    expect(yield* ExecutionHost.status(narrowed.registry, alpha)).toMatchObject({ qualification: "unqualified" })
    const id = SessionMessage.ID.make("msg_negotiated_missing_cancel")
    yield* sessions.prompt({ sessionID: Harness.sessionID, id, prompt: Prompt.make({ text: "retain negotiated input" }), resume: false })
    expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
    expect(narrowed.turns).toHaveLength(0)
    const { db } = yield* Database.Service
    const input = yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id, id)).get().pipe(Effect.orDie)
    expect(input?.promoted_seq).toBeNull()
    expect(narrowed.native()).toEqual({ calls: 0, resolves: 0 })
  }))

  narrowed.it.effect("a negotiated text-only host cannot use unnegotiated optional ports", () => Effect.gen(function* () {
    const { sessions } = yield* narrowed.setup
    const host = narrowed.hosts[1]!
    expect(ExecutionHost.qualified(host)).toBe(true)
    for (const capability of ["orchestra-tools", "native-tools", "questions", "live-steering", "native-compaction", "background-notifications", "todos"] as const)
      expect(ExecutionHost.supports(host, capability)).toBe(false)
    narrowed.setScript((_id, turn) => Stream.unwrap(Effect.gen(function* () {
      expect(turn.tools).toEqual([])
      expect(yield* turn.steers.pipe(Stream.runCollect)).toEqual([])
      const refused: Exit.Exit<unknown, unknown>[] = [
        yield* turn.question({ callID: "not-qualified", questions: [] }).pipe(Effect.exit),
        yield* turn.memory.recall.pipe(Effect.exit),
        yield* turn.memory.archive({ summary: "must not persist", trigger: "auto", nativeSessionID: "fixture" }).pipe(Effect.exit),
        yield* turn.consumed("msg_not_delivered").pipe(Effect.exit),
        yield* turn.notify({ id: "msg_unqualified_notification", text: "must not admit" }).pipe(Effect.exit),
        yield* turn.todos([{ content: "must not write", status: "pending", priority: "medium" }]).pipe(Effect.exit),
      ]
      for (const result of refused) {
        expect(Exit.isFailure(result)).toBe(true)
        if (Exit.isFailure(result)) expect(String(Cause.squash(result.cause))).toContain("has no qualified")
      }
      return response("text only")
    })))
    yield* narrowed.send(sessions, Harness.otherSessionID, "allowed text")
    expect(narrowed.turns).toHaveLength(1)
    expect(narrowed.executions).toEqual([])
    expect(narrowed.approvals).toEqual([])
    const messages = yield* sessions.messages({ sessionID: Harness.otherSessionID })
    expect(messages.filter((message) => message.type === "synthetic")).toEqual([])
    const { db } = yield* Database.Service
    const notification = yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id, SessionMessage.ID.make("msg_unqualified_notification"))).get().pipe(Effect.orDie)
    expect(notification).toBeUndefined()
    expect(narrowed.native()).toEqual({ calls: 0, resolves: 0 })
  }))
})

const f = fixture({
  [alpha]: { documented: full, qualified: full },
  [beta]: { documented: full, qualified: full },
})
describe("Plugin Mode C01/C03 — remaining strict runner boundaries", () => {
  f.it.effect("an unregistered inherited host remains unavailable through a mixed-provider chain", () => Effect.gen(function* () {
    const { agents, sessions } = yield* f.setup
    yield* agents.transform((draft) => draft.update(seatA, (agent) => { agent.engine = f.engine(missing) }))
    yield* sessions.switchAgent({ sessionID: Harness.otherSessionID, agent: childSeat })
    yield* sessions.switchModel({ sessionID: Harness.otherSessionID, model: refA })
    const { db } = yield* Database.Service
    yield* db.update(SessionTable).set({ parent_id: Harness.sessionID }).where(eq(SessionTable.id, Harness.otherSessionID)).run().pipe(Effect.orDie)
    const store = yield* SessionStore.Service
    const selected = yield* ExecutionHost.engineForSelection(agents, store, {
      agent: childSeat, model: refB, parentID: Harness.otherSessionID,
    }, f.registry)
    expect(selected).toBe(missing)
  }))

  f.it.effect("a known incompatible inherited host still forms an intentional native branch", () => Effect.gen(function* () {
    const { agents, sessions } = yield* f.setup
    yield* sessions.switchAgent({ sessionID: Harness.otherSessionID, agent: childSeat })
    yield* sessions.switchModel({ sessionID: Harness.otherSessionID, model: refB })
    const { db } = yield* Database.Service
    yield* db.update(SessionTable).set({ parent_id: Harness.sessionID }).where(eq(SessionTable.id, Harness.otherSessionID)).run().pipe(Effect.orDie)
    const store = yield* SessionStore.Service
    const selected = yield* ExecutionHost.engineForSelection(agents, store, {
      agent: childSeat, model: refA, parentID: Harness.otherSessionID,
    }, f.registry)
    expect(selected).toBeUndefined()
  }))

  const start = LLMEvent.stepStart({ index: 0 })
  const end = LLMEvent.stepFinish({ index: 0, reason: "stop" })
  const partial = [
    LLMEvent.textStart({ id: "partial" }),
    LLMEvent.textDelta({ id: "partial", text: "partial" }),
    LLMEvent.textEnd({ id: "partial" }),
  ]
  const malformedCases = [
    ["empty", []],
    ["missing-terminal", [start, ...partial]],
    ["duplicate-start", [start, start, ...partial, end]],
    ["finish-without-start", [end]],
    ["wrong-step-index", [start, LLMEvent.stepFinish({ index: 1, reason: "stop" })]],
    ["duplicate-finish", [start, ...partial, end, end]],
    ["content-after-finish", [start, end, ...partial]],
    ["inconsistent-final-finish", [start, end, LLMEvent.finish({ reason: "length" })]],
  ] as const satisfies ReadonlyArray<readonly [string, ReadonlyArray<LLMEvent>]>
  for (const [name, frames] of malformedCases) {
    f.it.effect("malformed hosted stream " + name + " cannot complete successfully", () => Effect.gen(function* () {
      const { sessions } = yield* f.setup
      f.setScript(() => Stream.fromIterable<LLMEvent>(frames))
      yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "malformed turn" }), resume: false })
      const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
      const { db } = yield* Database.Service
      const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id, Harness.sessionID)).all().pipe(Effect.orDie)
      const ended = EventV2.versionedType(SessionEvent.Step.Ended.type, SessionEvent.Step.Ended.durable!.version)
      const failed = EventV2.versionedType(SessionEvent.Step.Failed.type, SessionEvent.Step.Failed.durable!.version)
      expect(rows.filter((row) => row.type === ended)).toHaveLength(0)
      expect(rows.filter((row) => row.type === failed)).toHaveLength(1)
      expect(Exit.isFailure(exit)).toBe(true)
      if (Exit.isFailure(exit)) {
        const error = Option.getOrUndefined(Cause.findErrorOption(exit.cause))
        expect(error).toBeInstanceOf(LLMError)
        if (error instanceof LLMError) expect(error.reason).toBeInstanceOf(InvalidProviderOutputReason)
      }
      if (name === "missing-terminal") {
        const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
        expect(messages.flatMap((message) => message.type === "assistant" ? message.content : []))
          .toContainEqual(expect.objectContaining({ type: "text", text: "partial" }))
      }
      expect(f.turns).toHaveLength(1)
      expect(f.native()).toEqual({ calls: 0, resolves: 0 })
    }))
  }

  f.it.effect("a transport failure after a provisional step finish never records successful settlement", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript(() => Stream.make(start, ...partial, end).pipe(Stream.concat(Stream.fail(new LLMError({
      module: "fixture", method: "stream", reason: new TransportReason({ message: "fixture transport failed" }),
    })))))
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "lost transport" }), resume: false })
    const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
    expect(Exit.isFailure(exit)).toBe(true)
    const { db } = yield* Database.Service
    const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id, Harness.sessionID)).all().pipe(Effect.orDie)
    const ended = EventV2.versionedType(SessionEvent.Step.Ended.type, SessionEvent.Step.Ended.durable!.version)
    const failed = EventV2.versionedType(SessionEvent.Step.Failed.type, SessionEvent.Step.Failed.durable!.version)
    expect(rows.filter((row) => row.type === ended)).toHaveLength(0)
    expect(rows.filter((row) => row.type === failed)).toHaveLength(1)
    expect(f.turns).toHaveLength(1)
  }))

  f.it.effect("an explicit provider failure before step start retains its message", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript(() => Stream.make(LLMEvent.providerError({ message: "fixture provider refusal" })))
    yield* f.send(sessions, Harness.sessionID, "refused")
    const { db } = yield* Database.Service
    const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id, Harness.sessionID)).all().pipe(Effect.orDie)
    const ended = EventV2.versionedType(SessionEvent.Step.Ended.type, SessionEvent.Step.Ended.durable!.version)
    const failed = EventV2.versionedType(SessionEvent.Step.Failed.type, SessionEvent.Step.Failed.durable!.version)
    expect(rows.filter((row) => row.type === ended)).toHaveLength(0)
    expect(rows.filter((row) => row.type === failed)).toMatchObject([
      { data: { error: { message: "fixture provider refusal" } } },
    ])
  }))

  f.it.effect("a correctly bounded empty step and optional consistent finish remain valid", () => Effect.gen(function* () {
    const { sessions } = yield* f.setup
    f.setScript(() => Stream.make(start, end, LLMEvent.finish({ reason: "stop" })))
    yield* f.send(sessions, Harness.sessionID, "already delivered")
    const { db } = yield* Database.Service
    const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id, Harness.sessionID)).all().pipe(Effect.orDie)
    const ended = EventV2.versionedType(SessionEvent.Step.Ended.type, SessionEvent.Step.Ended.durable!.version)
    const failed = EventV2.versionedType(SessionEvent.Step.Failed.type, SessionEvent.Step.Failed.durable!.version)
    expect(rows.filter((row) => row.type === ended)).toHaveLength(1)
    expect(rows.filter((row) => row.type === failed)).toHaveLength(0)
    expect(f.turns).toHaveLength(1)
  }))
})

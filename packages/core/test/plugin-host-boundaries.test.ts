import { describe, expect, test } from "bun:test"
import { LLMEvent } from "@orchestra/llm"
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
import { Effect, Exit, Stream } from "effect"
import { Harness } from "./session-runner-harness"
import { alpha, beta, childSeat, fixture, missing, refA, refB, response, seatA, type QualificationProfile } from "./fixture/plugin-host-conformance"

// The following spelling binds the frozen semantic requirements to the existing public
// ExecutionHost port. These are strict target assertions, not a parallel implementation.
// Replace the structural bridge with the exported type/function after WP03 introduces it.
const required = ["stream", "cancel", "session-identity", "context-delivery"] as const
const full = [...required, "resume", "orchestra-tools", "native-tools"] as const
type CapabilityResolver = (profile: QualificationProfile | undefined, capability: string, negotiated?: ReadonlyArray<string>) => boolean
function enabled(profile: QualificationProfile | undefined, capability: string, negotiated?: ReadonlyArray<string>) {
  const resolve = (ExecutionHost as typeof ExecutionHost & { capabilityEnabled?: CapabilityResolver }).capabilityEnabled
  if (typeof resolve !== "function") throw new Error("ExecutionHost.capabilityEnabled is not implemented")
  return resolve(profile, capability, negotiated)
}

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

  for (const malformed of ["empty", "missing-terminal", "duplicate-start"] as const) {
    f.it.effect("malformed hosted stream " + malformed + " cannot complete successfully", () => Effect.gen(function* () {
      const { sessions } = yield* f.setup
      f.setScript(() => malformed === "empty" ? Stream.empty :
        malformed === "duplicate-start" ? Stream.make(
          LLMEvent.stepStart({ index: 0 }),
          LLMEvent.stepStart({ index: 0 }),
          LLMEvent.textStart({ id: "answer" }),
          LLMEvent.textDelta({ id: "answer", text: "fixture" }),
          LLMEvent.textEnd({ id: "answer" }),
          LLMEvent.stepFinish({ index: 0, reason: "stop" }),
        ) : Stream.make(
          LLMEvent.stepStart({ index: 0 }),
          LLMEvent.textStart({ id: "partial" }),
          LLMEvent.textDelta({ id: "partial", text: "partial" }),
          LLMEvent.textEnd({ id: "partial" }),
        ))
      yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "malformed turn" }), resume: false })
      const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
      const { db } = yield* Database.Service
      const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id, Harness.sessionID)).all().pipe(Effect.orDie)
      const ended = EventV2.versionedType(SessionEvent.Step.Ended.type, SessionEvent.Step.Ended.durable!.version)
      const failed = EventV2.versionedType(SessionEvent.Step.Failed.type, SessionEvent.Step.Failed.durable!.version)
      expect(rows.filter((row) => row.type === ended)).toHaveLength(0)
      expect(rows.filter((row) => row.type === failed)).toHaveLength(1)
      expect(Exit.isFailure(exit)).toBe(true)
      expect(f.turns).toHaveLength(1)
      expect(f.native()).toEqual({ calls: 0, resolves: 0 })
    }))
  }
})

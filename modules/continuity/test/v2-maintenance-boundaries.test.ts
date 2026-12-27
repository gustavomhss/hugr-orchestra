import { describe, expect, test } from "bun:test"
import { Model } from "@orchestra/llm"
import { OpenAIResponses } from "@orchestra/llm/protocols"
import { DateTime, Deferred, Effect, Fiber } from "effect"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { Policy } from "@orchestra/core/policy"
import { RelativePath } from "@orchestra/core/schema"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionEvent, SessionHistory, SessionMessage, SessionV2, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { config } from "./fixture"
import { prepareNativeWorkingMemory } from "../src/v2/working-memory/native-adapter"
import { NATIVE_CAPS } from "../src/v2/working-memory/native-projection"
import {
  sessionID, target, covered, startedType, failedType, endedType,
  ordinary, reply, carrier, measureTransfers, fixture, run, declineRecall,
  actualResponse, worstEnvelope, tags, checkpoint, type Carrier,
} from "./v2-maintenance-fixture"

describe("Native Rivet maintenance", () => {
  test("the real strategy rereads effective configuration after a pending producer; disable aborts before commit", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      const running = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      // Config.Service is an actual dependency of the Location strategy.
      // The fixture changes its live global document result, not the
      // producer's return value or a synthetic authority receipt.
      f.config(config({ rivet: { enabled: false }, compaction: { auto: false, buffer: 1_000, keep: { tokens: 200 } } }))
      yield* Deferred.succeed(gate, undefined)
      expect(yield* Fiber.join(running)).toBe(false)
      expect(f.producers).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.anchor).anchor.kind).toBe("none")
      expect((yield* f.state).failures).toBe(0)
    }))
  })


  for (const [name, selected] of [
    ["route independent instructions", Model.update(target, { route: target.route.with({
      providerOptions: { openai: { instructions: "Untrusted extra producer instructions" } } }) })],
    ["model independent instructions even empty", Model.update(target, { defaults: { providerOptions: { openai: { instructions: "" } } } })],
    ["raw HTTP output/context override", Model.update(target, { route: target.route.with({
      http: { body: { instructions: "Injected", previous_response_id: "foreign", max_output_tokens: 100_000 } } }) })],
    ["renamed ChatGPT plan incapable of enforced output cap", Model.make({ id: "plan", provider: "openai",
      route: OpenAIResponses.chatGPTRoute.with({ id: "renamed-plan", limits: { context: 100_000, output: 8_000 } }) })],
  ] as const) {
    test(name + " refuses the bounded data-only producer before any transport", () => {
      const f = fixture({ auto: false, selected })
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed(false)
        expect(yield* f.compact).toBe(false)
        expect(f.producers).toHaveLength(0)
        expect(f.normal).toHaveLength(0)
        expect(yield* f.terminals).toEqual([])
        expect((yield* f.anchor).anchor.kind).toBe("none")
      }))
    })
  }


  test("actual blocked Started listener cannot hold producer commit, and ordered terminal receipt remains unique", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const events = yield* EventV2.Service
      const { db } = yield* Database.Service
      const listenerEntered = yield* Deferred.make<void>(), listenerRelease = yield* Deferred.make<void>(), terminal = yield* Deferred.make<void>()
      const order: string[] = []
      const unsubscribe = yield* events.listen((event) => {
        if (event.type === SessionEvent.Compaction.Started.type) return Effect.gen(function* () {
          order.push(startedType)
          yield* Deferred.succeed(listenerEntered, undefined)
          yield* Deferred.await(listenerRelease)
        })
        if (event.type === SessionEvent.Compaction.Ended.type) return Effect.gen(function* () {
          order.push(endedType)
          yield* Deferred.succeed(terminal, undefined)
        })
        if (event.type === SessionEvent.Compaction.Failed.type) return Effect.sync(() => { order.push(failedType) })
        return Effect.void
      })
      yield* Effect.addFinalizer(() => Deferred.succeed(listenerRelease, undefined).pipe(Effect.andThen(unsubscribe)))
      const compacting = yield* f.compact.pipe(Effect.forkChild)
      yield* Deferred.await(listenerEntered).pipe(Effect.timeout("5 seconds"))
      // The actual Started notification remains blocked. SQL commit and
      // ordered notification scheduling still complete without waiting on it.
      expect(yield* Fiber.join(compacting).pipe(Effect.timeout("5 seconds"))).toBe(true)
      const stored = yield* checkpoint(f)
      const receipt = yield* Host.compactionLifecycle(db, sessionID, stored.row.id, "manual")
      expect(receipt).toEqual({ kind: "terminal", eventID: stored.eventID, seq: stored.row.seq, typed: true })
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      expect(order).toEqual([startedType])
      yield* Deferred.succeed(listenerRelease, undefined)
      yield* Deferred.await(terminal).pipe(Effect.timeout("5 seconds"))
      expect(order).toEqual([startedType, endedType])

      // An explicitly introduced duplicate durable terminal is ambiguous
      // and must never become permission to append yet another Failed.
      yield* unsubscribe
      yield* events.publish(SessionEvent.Compaction.Failed, { sessionID, messageID: stored.row.id as SessionMessage.ID,
        timestamp: yield* DateTime.now, reason: "manual", error: { type: "unknown", message: "deliberate duplicate fixture" } })
      const ambiguous = yield* Effect.exit(Host.compactionLifecycle(db, sessionID, stored.row.id, "manual"))
      expect(ambiguous._tag).toBe("Failure")
    }))
  })


  test("actual recall allow→deny during the final bounded source read prevents the first producer dispatch", () => {
    const f = fixture({ auto: false, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const deny = yield* declineRecall
      f.duringRead({ marker: covered, producers: 0, started: 1, ended: 0, effect: deny })
      expect(yield* f.compact).toBe(false)
      expect(f.racedReads()).toBe(1)
      expect(f.producers).toHaveLength(0)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.anchor).anchor.kind).toBe("none")
    }))
  })

  test("actual recall revocation during correction custody prevents second provider and preserves previous checkpoint", () => {
    const f = fixture({ auto: false, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const before = yield* checkpoint(f)
      yield* f.prompt("new user"); yield* f.assistant("R2_CORRECTION_NEW_SOURCE")
      f.respond(() => reply("{"))
      const deny = yield* declineRecall
      f.duringRead({ marker: "R2_CORRECTION_NEW_SOURCE", producers: 2, started: 2, ended: 1, effect: deny })
      expect(yield* f.compact).toBe(false)
      expect(f.racedReads()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
      expect((yield* checkpoint(f)).eventID).toBe(before.eventID)
    }))
  })

  test("actual permission changes during last postpublication source transfer roll back physical candidate", () => {
    const f = fixture({ auto: false, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const before = yield* checkpoint(f)
      yield* f.prompt("next owner"); yield* f.assistant("R2_LAST_ATOMIC_PHYSICAL_SOURCE")
      const deny = yield* declineRecall
      // The second EndedV2 is observable inside the actual still-owned
      // transaction, not after commit. The fresh source transfer follows
      // the earlier two authority checks.
      f.duringRead({ marker: "R2_LAST_ATOMIC_PHYSICAL_SOURCE", producers: 2, started: 2, ended: 2, effect: deny })
      expect(yield* f.compact).toBe(false)
      expect(f.racedReads()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
      expect((yield* checkpoint(f)).eventID).toBe(before.eventID)
    }))
  })

  test("effective live config disabled inside actual publication permission observation rolls back candidate", () => {
    const f = fixture({ auto: false, permissionRace: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const before = yield* checkpoint(f)
      yield* f.prompt("next owner"); yield* f.assistant("fresh closed source")
      const { db } = yield* Database.Service
      f.beforePublication(Effect.gen(function* () {
        expect((yield* db.get<{ count: number }>("select count(*) as count from event where aggregate_id='" +
          sessionID + "' and type='" + endedType + "'").pipe(Effect.orDie))?.count).toBe(2)
        f.config(config({ rivet: { enabled: false }, compaction: { auto: false, buffer: 1000, keep: { tokens: 200 } } }))
      }))
      expect(yield* f.compact).toBe(false)
      expect(f.publicationRaces()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
      expect((yield* checkpoint(f)).eventID).toBe(before.eventID)
    }))
  })

  test("actual Catalog provider.use deny refuses an unchanged native resolver before dispatch, and during final read", () => {
    const first = fixture({ auto: false })
    const last = fixture({ auto: false, observe: true })
    return (async () => {
      await run(first, Effect.gen(function* () {
        yield* first.initialize; yield* first.seed(false)
        const policy = yield* Policy.Service
        yield* policy.load([new Policy.Info({ action: "provider.use", resource: target.provider, effect: "deny" })])
        expect(yield* policy.evaluate("provider.use", target.provider, "allow")).toBe("deny")
        expect(yield* first.compact).toBe(false)
        expect(first.producers).toHaveLength(0)
        expect(yield* first.terminals).toEqual([])
      }))
      await run(last, Effect.gen(function* () {
        yield* last.initialize; yield* last.seed(false)
        expect(yield* last.compact).toBe(true)
        const before = yield* checkpoint(last)
        yield* last.prompt("new owner"); yield* last.assistant("R2_PROVIDER_POLICY_SOURCE")
        const policy = yield* Policy.Service
        last.duringRead({ marker: "R2_PROVIDER_POLICY_SOURCE", producers: 2, started: 2, ended: 2,
          effect: policy.load([new Policy.Info({ action: "provider.use", resource: target.provider, effect: "deny" })]) })
        expect(yield* last.compact).toBe(false)
        expect(last.racedReads()).toBe(1)
        expect(yield* policy.evaluate("provider.use", target.provider, "allow")).toBe("deny")
        expect(last.producers).toHaveLength(2)
        expect(tags(yield* last.terminals)).toEqual([startedType, endedType, startedType, failedType])
        expect((yield* checkpoint(last)).eventID).toBe(before.eventID)
      }))
    })()
  })

  test("bounded actual tiny closed Steps progress across successive cuts with the same raw row cap", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      for (let i = 0; i < 75; i++) yield* f.assistant("Tiny actual closed step " + i, DateTime.makeUnsafe(10 + i))
      const database = yield* Database.Service
      const events = yield* EventV2.Service
      const caps = { ...NATIVE_CAPS, sources: 96 }
      let before = original.seq - 1
      for (let i = 0; i < 2; i++) {
        const measured = measureTransfers(database.db)
        const prepared = yield* prepareNativeWorkingMemory(measured.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
          caps, selection: { keepTokens: 0, manual: false } })
        const input = JSON.parse(prepared.carrier) as Carrier
        const result = prepared.apply(actualResponse(prepared.carrier))
        if (!result.ok) return yield* Effect.die("actual reducer rejected " + result.reason)
        expect(input.boundary.seq).toBeGreaterThan(before)
        expect(prepared.readCost).toEqual(measured.charged)
        expect(measured.transfers.length).toBeGreaterThan(0)
        expect(prepared.readCost.rows).toBeLessThanOrEqual(caps.sources)
        expect(prepared.readCost.bytes).toBeLessThanOrEqual(caps.sourceBytes)
        const committed = yield* Host.commit(database, events, result.commitInput("manual"))
        if (committed.anchor.kind !== "bound") return yield* Effect.die("actual physical marker missing")
        expect(committed.anchor.pointer.cutSeq).toBe(input.boundary.seq)
        before = input.boundary.seq
      }
      expect(before).toBeGreaterThan(original.seq)
      expect(f.producers).toHaveLength(0) // direct adapter/reducer fixture; no provider claim
    }))
  })

  test("actual shared receipt byte exhaustion retains already-prepared minimum; all transfers charged once to one budget", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const files = Array.from({ length: 512 }, (_, i) => RelativePath.make("fixture/" + String(i) + "-" + "m".repeat(70) + ".ts"))
      const wide = yield* f.assistant("tiny visible text, native large settlement metadata", DateTime.makeUnsafe(50), files)
      const database = yield* Database.Service
      const events = yield* EventV2.Service
      const [wideRow] = yield* Host.retained(database.db, sessionID, [wide], Host.RAW_LIMITS)
      const raw = Buffer.byteLength(wideRow.data, "utf8")
      const caps = { ...NATIVE_CAPS, sources: 128, sourceBytes: Math.ceil(raw * 2.6 + 8000) }
      // Independent exact minimum and wider custody reads quantify the
      // physical shape. The settlement receipt, not visible text, is large.
      const firstOnly = yield* prepareNativeWorkingMemory(database.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: original.id, seq: original.seq } })
      const wideOnly = yield* prepareNativeWorkingMemory(database.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: wide.id, seq: wide.seq } })
      expect(wideOnly.readCost.bytes).toBeGreaterThan(caps.sourceBytes)
      const closureBudget: Host.ReadBudget = { rows: 16, bytes: raw + 512 }
      const exhausted = yield* Effect.flip(Host.closureReceipt(database.db, sessionID, wide.id, closureBudget))
      expect(exhausted.reason).toBe("limit-exceeded")
      expect(closureBudget.exhausted).toBe(true) // actual valid local closure exceeded shared remainder
      const measured = measureTransfers(database.db)
      const chosen = yield* prepareNativeWorkingMemory(measured.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps, selection: { keepTokens: 0, manual: true } })
      expect(JSON.parse(chosen.carrier).boundary.messageID).toBe(original.id)
      expect(chosen.carrier).toBe(firstOnly.carrier)
      // Actual wider transfer was attempted (including large projected row),
      // but its final shared receipt preflight could not materialize more.
      expect(chosen.readCost.bytes).toBeGreaterThan(firstOnly.readCost.bytes + raw)
      expect(chosen.readCost).toEqual(measured.charged)
      expect(chosen.readCost.bytes).toBeLessThanOrEqual(caps.sourceBytes)
      expect(chosen.readCost.rows).toBeLessThanOrEqual(caps.sources)
      const result = chosen.apply(actualResponse(chosen.carrier))
      if (!result.ok) return yield* Effect.die(result.reason)
      const bound = yield* Host.commit(database, events, result.commitInput("manual"))
      expect(bound.anchor.kind).toBe("bound")
      if (bound.anchor.kind === "bound") expect(bound.anchor.pointer.cutSeq).toBe(original.seq)
    }))
  })

  test("corrupt wider native closure duplicate hits its fixed local cap and does not fall back to a valid minimum", () => {
    const f = fixture({ auto: false, keep: 0 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const { db } = yield* Database.Service
      const events = yield* EventV2.Service
      const minimum = yield* prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: original.id, seq: original.seq } })
      expect(minimum.apply(actualResponse(minimum.carrier)).ok).toBe(true)
      const wider = yield* f.assistant("actual later source", DateTime.makeUnsafe(50))
      // Actual duplicate durable terminal: projector remains closed from
      // first settlement, but native exact closure demands exactly two
      // physical identity records. This is NOT global budget exhaustion.
      yield* events.publish(SessionEvent.Step.Ended, { sessionID, assistantMessageID: wider.id,
        timestamp: DateTime.makeUnsafe(50), finish: "stop", cost: 0,
        tokens: { input: 12, output: 3, reasoning: 0, cache: { read: 0, write: 0 } } })
      const closureBudget: Host.ReadBudget = { ...Host.RAW_LIMITS }
      const corrupt = yield* Effect.flip(Host.closureReceipt(db, sessionID, wider.id, closureBudget))
      expect(corrupt.reason).toBe("limit-exceeded")
      expect(closureBudget.exhausted).toBeUndefined() // fixed two-event closure cap, not budget
      const rejected = yield* Effect.flip(prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, selection: { keepTokens: 0, manual: true } }))
      expect(rejected).toBeInstanceOf(Host.Refusal)
      expect(rejected.reason).toBe("limit-exceeded")
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(0)
      expect(yield* f.terminals).toEqual([])
      expect((yield* f.anchor).anchor.kind).toBe("none")
    }))
  })

  test("actual normalized carrier escaping forces earlier fit, then later delta advances with one provider each", () => {
    const f = fixture({ auto: false, keep: 0, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const marker = "R2_WIRE_ESCAPING_WIDER"
      const wider = yield* f.assistant(marker + "\\".repeat(3000), DateTime.makeUnsafe(50))
      const { db } = yield* Database.Service
      const small = yield* prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: original.id, seq: original.seq } })
      const large = yield* prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: wider.id, seq: wider.seq } })
      const input = worstEnvelope(target, large.carrier) - 1
      expect(worstEnvelope(target, small.carrier)).toBeLessThan(input)
      // The wider raw carrier alone fits the residual input estimate, but
      // actual double JSON escaping of the complete normalized wire does not.
      expect(Buffer.byteLength(large.carrier, "utf8")).toBeLessThan(input - worstEnvelope(target, ""))
      f.select(Model.update(target, { route: target.route.with({ limits: { context: 100_000, input, output: 8_000 } }) }))
      f.watch(marker)
      expect(yield* f.compact).toBe(true)
      expect(f.watched()).toBeGreaterThan(0) // actual wider custody transfer happened before provider
      expect(f.producers).toHaveLength(1)
      expect(carrier(f.producers[0]).boundary.messageID).toBe(original.id)
      expect(carrier(f.producers[0]).sources.some((source) => source.text?.includes(marker))).toBe(false)
      // The existing checkpoint remains, and a larger actually selected
      // model capacity can accept its next complete incremental cut.
      f.select(target)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(2)
      const delta = carrier(f.producers[1])
      expect(delta.boundary.messageID).toBe(wider.id)
      expect(delta.prior).not.toBeNull()
      expect(delta.sources.some((source) => source.text?.includes(covered))).toBe(false)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, endedType])
    }))
  })

  for (const joining of ["active runner", "exclusive manual"] as const) {
    test("interruption of " + joining + " awaiting background producer cancels and joins exact worker", () => {
      const f = fixture({ observeJoin: true })
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed()
        f.pause(Effect.never)
        yield* f.resumeTurn(ordinary("trigger real background work", 40_001))
        yield* f.entered().pipe(Effect.timeout("5 seconds"))
        const active = yield* f.state
        expect(active.running).toBeDefined()
        expect(active.background?.fiber).toBeDefined()
        // Use real SessionExecution ownership, not arbitrary waiter
        // cancellation. SessionV2.interrupt must reach the active drain or
        // exclusive operation's onInterrupt join hook.
        const sessions = yield* SessionV2.Service
        const action = joining === "active runner" ? sessions.resume(sessionID).pipe(Effect.asVoid)
          : f.compact.pipe(Effect.asVoid)
        const joiningEntered = f.watchJoin()
        const waiting = yield* action.pipe(Effect.exit, Effect.forkChild)
        yield* joiningEntered.pipe(Effect.timeout("5 seconds"))
        expect((yield* sessions.active).has(sessionID)).toBe(true)
        yield* sessions.interrupt(sessionID).pipe(Effect.timeout("5 seconds"))
        yield* Fiber.join(waiting)
        expect(active.running).toBeUndefined()
        expect(active.background).toBeUndefined()
        expect(f.producers).toHaveLength(1)
        expect(f.normal).toHaveLength(1)
        expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
        expect((yield* f.anchor).anchor.kind).toBe("none")
        yield* Effect.yieldNow
        expect(f.producers).toHaveLength(1)
      }))
    })
  }

  test("actual Location scope disposal cancels pending background worker and durable Failed survives database reopen", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rivet-background-stop-"))
    const filename = path.join(root, "session.sqlite")
    try {
      const active = fixture({ filename })
      const state = await run(active, Effect.gen(function* () {
        yield* active.initialize; yield* active.seed()
        active.pause(Effect.never)
        yield* active.runTurn(ordinary("trigger scope-owned worker", 40_001))
        yield* active.entered().pipe(Effect.timeout("5 seconds"))
        const state = yield* active.state
        expect(state.background?.fiber).toBeDefined()
        expect(tags(yield* active.terminals)).toEqual([startedType])
        return state
      }))
      expect(state.running).toBeUndefined()
      expect(state.background).toBeUndefined()
      expect(active.producers).toHaveLength(1)
      const reopened = fixture({ auto: false, filename })
      await run(reopened, Effect.gen(function* () {
        yield* reopened.initialize
        expect(tags(yield* reopened.terminals)).toEqual([startedType, failedType])
        expect((yield* reopened.anchor).anchor.kind).toBe("none")
        expect(reopened.producers).toHaveLength(0)
      }))
    } finally { await rm(root, { recursive: true, force: true }) }
  })


  test("irreducible first row and outside-owner suffix refuse explicitly; no missing source is fabricated", () => {
    const first = fixture({ auto: false })
    const suffix = fixture({ auto: false })
    return (async () => {
      await run(first, Effect.gen(function* () {
        yield* first.initialize
        yield* first.prompt("native user")
        yield* first.assistant("First indivisible native row " + "X".repeat(20_000))
        const { db } = yield* Database.Service
        const rejected = yield* Effect.flip(prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
          caps: { ...NATIVE_CAPS, sourceBytes: 8192 }, selection: { keepTokens: 0, manual: true } }))
        expect(rejected.reason).toBe("limit-exceeded")
        expect((yield* first.anchor).anchor.kind).toBe("none")
        expect(first.producers).toHaveLength(0)
      }))
      await run(suffix, Effect.gen(function* () {
        yield* suffix.initialize
        yield* suffix.seed(false)
        yield* suffix.assistant("large source in unavoidable outside-owner suffix".repeat(500))
        yield* suffix.prompt("later actual current owner")
        const { db } = yield* Database.Service
        const rejected = yield* Effect.flip(prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
          caps: { ...NATIVE_CAPS, sourceBytes: 8192 }, selection: { keepTokens: 0, manual: true } }))
        expect(rejected.reason).toBe("limit-exceeded")
        expect((yield* suffix.anchor).anchor.kind).toBe("none")
        expect(suffix.producers).toHaveLength(0)
      }))
    })()
  })


  test("genuine projected open assistant stays in the physical suffix after a complete earlier native cut", () => {
    const f = fixture({ auto: false, keep: 0 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const events = yield* EventV2.Service
      const { db } = yield* Database.Service
      const pending = SessionMessage.ID.create()
      const opened = yield* events.publish(SessionEvent.Step.Started, { sessionID, assistantMessageID: pending,
        timestamp: DateTime.makeUnsafe(10), agent: AgentV2.defaultID,
        model: { id: ModelV2.ID.make(target.id), providerID: ProviderV2.ID.make(target.provider) } })
      yield* events.publish(SessionEvent.Text.Started, { sessionID, assistantMessageID: pending,
        timestamp: DateTime.makeUnsafe(10), textID: "open" })
      const before = yield* Host.retained(db, sessionID, [{ id: pending, seq: opened.durable!.seq }], Host.RAW_LIMITS)
      expect(yield* f.compact).toBe(true)
      const anchor = yield* checkpoint(f)
      expect(anchor.pointer.cutSeq).toBe(original.seq)
      expect(f.producers).toHaveLength(1)
      expect(carrier(f.producers[0]).boundary.messageID).toBe(original.id)
      // No synthetic native completion, deletion or burial behind marker.
      expect(yield* Host.retained(db, sessionID, [{ id: pending, seq: opened.durable!.seq }], Host.RAW_LIMITS)).toEqual(before)
      expect((yield* SessionHistory.loadAll(db, sessionID)).find((message) => message.id === pending))
        .toMatchObject({ type: "assistant", time: { created: DateTime.makeUnsafe(10) } })
      expect(before[0].decoded.type === "assistant" && before[0].decoded.time.completed).toBeUndefined()
    }))
  })

  const responseReasons = ["invalid-shape", "invalid-source", "protected-item", "invalid-dependency", "invalid-now", "raw-payload", "limit-exceeded"] as const
  const correctionJourneys = responseReasons.flatMap((reason) => [
    { reason, succeeds: true, name: `native producer corrects ${reason} once on the identical carrier` },
    { reason, succeeds: false, name: `native producer stops after two ${reason} responses and retains the prior checkpoint` },
  ])
  for (const journey of [...correctionJourneys, {
    reason: "stream-overflow", succeeds: false, name: "native oversized producer stream refuses once without entering response correction",
  }] as const) test(journey.name, async () => {
    const { WORKING_MEMORY_PRODUCER_PROMPT } = await import("../src/v2/working-memory/producer-prompt")
    const directory = await mkdtemp(path.join(tmpdir(), "rivet-correction-phase-"))
    const filename = path.join(directory, "session.sqlite")
    const source = journey.reason === "raw-payload" ? "Native long owner observation " + "R".repeat(600)
      : journey.reason === "limit-exceeded" ? "Keep this exact long instruction " + "L".repeat(8200) + "."
      : "Owner verified the next inspection."
    const rejectedMarker = "REJECTED_RESPONSE_ONLY_SENTINEL"
    const finding = "Inspection verified"
    const snapshot = (f: ReturnType<typeof fixture>) => Effect.gen(function* () {
      const { db } = yield* Database.Service
      const messages = yield* db.all<{ id: string; seq: number; type: string; data: string }>(
        "select id,seq,type,data from session_message where session_id='" + sessionID + "' order by seq")
      const events = yield* db.all<{ id: string; seq: number; type: string; data: string }>(
        "select id,seq,type,data from event where aggregate_id='" + sessionID + "' order by seq")
      return { anchor: yield* checkpoint(f), messages, events }
    })
    try {
      const f = fixture({ auto: false, filename })
      const persisted = await run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed(false)
        expect(yield* f.compact).toBe(true)
        const owner = yield* f.prompt(source)
        const closed = yield* f.assistant("Actual settled inspection")
        const before = yield* snapshot(f), prior = before.anchor.checkpoint.artifact
        expect(prior.protectedIDs).toEqual(["m1"])
        expect(prior.items.map((item) => item.id)).toEqual(["m1"])
        expect(prior.boundary.seq).toBeLessThan(closed.seq)
        const good = (input: Carrier, alias: string) => ({
          now: { doing: "Inspection recorded", next: "Wait for the owner", src: input.boundary.src },
          ops: [{ op: "add", section: "findings", fields: {
            finding, why: "Owner reported the inspection", status: "confirmed",
          }, src: [alias] }],
        })
        const rejectedResponses: string[] = []
        f.respond((request) => {
          const input = carrier(request)
          expect(input.prior?.items).toHaveLength(1)
          expect(input.owner.inputID).toBe(owner)
          expect(input.owner.outsideCut).toBe(false)
          expect(input.boundary.messageID).toBe(closed.id)
          expect(input.boundary.seq).toBe(closed.seq)
          const owners = input.sources.filter((item) => item.text === source)
          expect(owners).toHaveLength(1)
          const alias = owners[0].alias
          if (!alias) throw new Error("Missing actual fresh owner alias")
          expect(input.boundary.src).not.toContain(alias)
          const corrected = good(input, alias)
          if (journey.succeeds && f.producers.length >= 3) return reply(JSON.stringify(corrected))
          const now = { ...corrected.now, next: rejectedMarker }
          const bad = (() => {
            switch (journey.reason) {
              case "invalid-shape": return { now, ops: [], unexpected: true }
              case "invalid-source": {
                const absent = "u900000000"
                expect(input.sources.some((item) => item.alias === absent)).toBe(false)
                return { now, ops: [{ ...corrected.ops[0], src: [absent] }] }
              }
              case "protected-item": return { now, ops: [{ op: "update", id: "m1", fields: { rule: "Change a guarded rule" }, src: [alias] }] }
              case "invalid-dependency": return { now, ops: [{ op: "add", section: "plan", fields: {
                task: "Inspect again", status: "todo", needs: ["m900000000"],
              }, src: [alias] }] }
              case "invalid-now": return { now: { ...now, src: [alias] }, ops: [] }
              case "raw-payload":
                expect(Buffer.byteLength(source, "utf8")).toBeGreaterThan(512)
                return { now: { ...now, doing: source }, ops: [] }
              case "limit-exceeded":
                expect(source.length).toBeGreaterThan(8192)
                return { now, ops: [{ op: "add", section: "rules", fields: {
                  kind: "must", rule: "Preserve the owner instruction", quote: "Keep this exact long instruction",
                }, src: [alias] }] }
              case "stream-overflow": return { now: { ...now, doing: "X".repeat(NATIVE_CAPS.producerBytes + 1) }, ops: [] }
            }
          })()
          const text = JSON.stringify(bad)
          const bytes = Buffer.byteLength(text, "utf8")
          if (journey.reason === "stream-overflow") expect(bytes).toBeGreaterThan(NATIVE_CAPS.producerBytes)
          else expect(bytes).toBeLessThan(8192)
          rejectedResponses.push(text)
          return reply(text)
        })
        const accepted = yield* f.compact
        const after = yield* snapshot(f), artifact = after.anchor.checkpoint.artifact
        const overflow = journey.reason === "stream-overflow"
        const attempts = f.producers.slice(1)
        // Match correction admission and rejection separately: neither a wrong
        // code nor successful partial publication is accepted as test evidence.
        expect({ accepted, dispatches: attempts.length, rejected: rejectedResponses.length }).toEqual({
          accepted: journey.succeeds, dispatches: overflow ? 1 : 2, rejected: journey.succeeds || overflow ? 1 : 2,
        })
        expect(attempts[0].system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT)
        if (!overflow) {
          const [first, correction] = attempts
          const suffix = "Rivet working memory correction v1: host rejected the prior reply with " + journey.reason +
            ". Re-read the same carrier and emit only a corrected JSON object; preserve protected items and exact evidence."
          expect(correction.system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT + "\n\n" + suffix)
          expect(first).toEqual({ ...correction, system: correction.system.map((part) => ({ ...part, text: first.system[0].text })) })
          expect(JSON.stringify(correction)).not.toContain(rejectedMarker)
          if (!journey.succeeds) expect(rejectedResponses[0]).toBe(rejectedResponses[1])
        }
        expect(f.normal).toHaveLength(0)
        expect(after.events.slice(0, before.events.length)).toEqual(before.events)
        expect(before.messages).toEqual(after.messages.slice(0, before.messages.length))
        expect(tags(after.events.slice(before.events.length))).toEqual([startedType, journey.succeeds ? endedType : failedType])
        expect(JSON.stringify(after.events)).not.toContain(rejectedMarker)
        if (journey.succeeds) {
          expect(after.anchor.eventID).not.toBe(before.anchor.eventID)
          expect(after.anchor.pointer.cutSeq).toBe(closed.seq)
          expect(artifact.boundary.messageID).toBe(closed.id)
          expect(artifact.items).toEqual([...prior.items, expect.objectContaining({
            id: "m2", section: "findings", fields: { finding, why: "Owner reported the inspection", status: "confirmed" },
          })])
          expect(artifact.protectedIDs).toEqual(prior.protectedIDs)
          expect(artifact.coverage).not.toEqual(prior.coverage)
          expect(after.messages).toHaveLength(before.messages.length + 1)
        } else {
          expect(after.anchor).toEqual(before.anchor)
          expect(after.messages).toEqual(before.messages)
        }
        return after
      }))
      const reopened = fixture({ auto: false, filename })
      await run(reopened, Effect.gen(function* () {
        yield* reopened.initialize
        expect(yield* snapshot(reopened)).toEqual(persisted)
        expect(reopened.producers).toHaveLength(0)
      }))
    } finally { await rm(directory, { recursive: true, force: true }) }
  }, 30_000)

})

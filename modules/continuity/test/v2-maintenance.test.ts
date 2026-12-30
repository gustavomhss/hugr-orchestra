import { describe, expect, test } from "bun:test"
import { LLM, LLMEvent, Message, Model } from "@orchestra/llm"
import { Auth } from "@orchestra/llm/route"
import { DateTime, Deferred, Effect, Fiber, Schema, Scope } from "effect"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { SessionCompaction, SessionHistory, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { WORKING_MEMORY_PRODUCER_PROMPT, workingMemoryCorrectionPrompt } from "../src/v2/working-memory/producer-prompt"
import { model } from "./fixture"
import {
  sessionID, target, rule, covered, tail, startedType, failedType, endedType,
  ordinary, reply, carrier, accept, fixture, run, tags, checkpoint, directedConsumerGolden,
} from "./v2-maintenance-fixture"

const protect = (f: ReturnType<typeof fixture>) => Effect.gen(function* () {
  const anchor = yield* checkpoint(f)
  expect(anchor.checkpoint.artifact.items).toContainEqual(expect.objectContaining({ id: "m1", section: "rules",
    fields: { kind: "must", rule: "Preserve original diagnostic", quote: rule } }))
  expect(anchor.render).not.toContain(covered)
  return anchor
})

describe("Native Rivet maintenance", () => {
  test("actual auto threshold, settled lifecycle, join before next attempt, protected memory and unchanged covered bytes", () => {
    const f = fixture()
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original, owner } = yield* f.seed()
      const { db } = yield* Database.Service
      const before = yield* Host.retained(db, sessionID, [original], Host.RAW_LIMITS)
      // Real provider usage below the trigger does not start memory.
      yield* f.runTurn(ordinary("below trigger", 39_000))
      expect(f.producers).toHaveLength(0)
      const gate = yield* Deferred.make<void>()
      f.pause(Deferred.await(gate))
      yield* f.runTurn(ordinary("above trigger", 40_000))
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      expect(f.phases).toEqual(["settled"])
      expect(tags(yield* f.terminals)).toEqual([startedType])
      const next = yield* f.runTurn(ordinary("After checkpoint")).pipe(Effect.forkChild)
      // The actual runner must join the outstanding pass before opening
      // the next recovery attempt and reading its native model history.
      yield* Effect.yieldNow
      expect(f.normal).toHaveLength(2)
      yield* Deferred.succeed(gate, undefined)
      yield* Fiber.join(next)
      expect(f.producers).toHaveLength(1)
      expect(f.normal).toHaveLength(3)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      const anchor = yield* protect(f)
      expect(anchor.checkpoint.artifact.boundary.messageID).toBe(original.id)
      expect<string | undefined>(anchor.checkpoint.artifact.owner.messageID).toBe(owner)
      expect(carrier(f.producers[0]).owner.outsideCut).toBe(true)
      expect(JSON.stringify(carrier(f.producers[0]))).not.toContain(tail)
      const wire = f.normal[2]
      expect(wire.system.filter((part) => part.metadata?.contextMemory === true)).toHaveLength(1)
      expect(wire.messages.filter((message) => message.id === owner)).toHaveLength(1)
      expect(JSON.stringify(wire.messages)).not.toContain(covered)
      // Real next StepStarted used a new timestamp; previously completed
      // assistant bytes and the validated checkpoint's fence remain exact.
      expect(yield* Host.retained(db, sessionID, [original], Host.RAW_LIMITS)).toEqual(before)
      expect((yield* Host.fence(db, sessionID)).pointer?.eventID).toBe(anchor.eventID)
      expect((yield* f.state).running).toBeUndefined()
    }))
  })

  test("manual exclusive compaction closes short history and typed delta keeps protected item ID", () => {
    const f = fixture({ auto: false, keep: 8_000 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const first = yield* protect(f)
      expect(first.checkpoint.artifact.boundary.messageID).toBe(original.id)
      yield* f.prompt("Continue verified work", DateTime.makeUnsafe(200))
      const next = yield* f.assistant("Fresh closed work", DateTime.makeUnsafe(201))
      expect(yield* f.compact).toBe(true)
      const second = yield* protect(f)
      expect(second.checkpoint.artifact.boundary.messageID).toBe(next.id)
      expect(second.checkpoint.artifact.items).toEqual(first.checkpoint.artifact.items)
      expect(f.producers).toHaveLength(2)
      const delta = carrier(f.producers[1])
      expect(delta.prior).not.toBeNull()
      expect(JSON.stringify(delta.sources)).not.toContain(covered)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, endedType])
    }))
  })

  test("the actual context_compact tool requests a manual pass after its real settlement, never promises success", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      yield* f.seed()
      const call = [LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id: "compact-request", name: "context_compact", input: {} }),
        LLMEvent.stepFinish({ index: 0, reason: "tool-calls", usage: { nonCachedInputTokens: 10, cacheReadInputTokens: 0,
          cacheWriteInputTokens: 0, outputTokens: 1 } }), LLMEvent.finish({ reason: "tool-calls" })]
      yield* f.runTurn(call, ordinary("Context request settled"))
      expect(f.producers).toHaveLength(1)
      expect(f.phases).toEqual(["settled"])
      expect(f.normal).toHaveLength(2)
      expect((yield* f.state).requested).toBe(false)
      expect((yield* checkpoint(f)).row.decoded).toMatchObject({ type: "compaction", reason: "manual" })
      expect(JSON.stringify(f.normal[1])).toContain("rivet-working-memory/v1")
      const history = yield* SessionHistory.loadAll((yield* Database.Service).db, sessionID)
      expect(JSON.stringify(history)).toContain("This request is not a committed checkpoint.")
    }))
  })

  test("provider overflow gets one typed pass and one rebuilt native attempt, no legacy masking success", () => {
    const f = fixture()
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed()
      yield* f.runTurn([LLMEvent.providerError({ message: "context length exceeded", classification: "context-overflow" })], ordinary("recovered"))
      expect(f.normal).toHaveLength(2)
      expect(f.producers).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      expect(f.normal[1].system.some((part) => part.metadata?.contextMemory === true)).toBe(true)
      expect((yield* f.state).masks.size).toBe(0)
    }))
  })

  test("one genuine response rejection invokes exactly one named correction using identical carrier", () => {
    const f = fixture({ auto: false })
    let attempts = 0
    f.respond((request) => ++attempts === 1 ? reply("{") : accept(request))
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(2)
      expect(f.producers[0].system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT)
      expect(f.producers[1].system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT + "\n\n" + workingMemoryCorrectionPrompt("invalid-json"))
      expect(f.producers[1].messages).toEqual(f.producers[0].messages)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      yield* protect(f)
    }))
  })

  for (const [name, malformed] of [
    ["provider error", () => [LLMEvent.providerError({ message: "transport failed" })]],
    ["unfinished stream", () => [LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "x" }), LLMEvent.textDelta({ id: "x", text: "{" })]],
    ["tool action", () => [LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id: "not-allowed", name: "context_compact", input: {} })]],
    ["duplicate terminal", () => [...reply("{}"), LLMEvent.finish({ reason: "stop" })]],
    ["retracted text", () => [LLMEvent.stepStart({ index: 0 }), LLMEvent.retract({ ids: ["x"] })]],
  ] as const) {
    test(name + " is not a correction-phase rejection; one failed terminal, zero checkpoint or tool action", () => {
      const f = fixture({ auto: false }); f.respond(() => malformed())
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed(false)
        expect(yield* f.compact).toBe(false)
        expect(f.producers).toHaveLength(1)
        expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
        expect((yield* f.anchor).anchor.kind).toBe("none")
        expect((yield* f.state).requested).toBe(false)
        expect((yield* f.state).masks.size).toBe(0)
      }))
    })
  }

  test("two explicit response rejections stop without a third request and preserve earlier checkpoint", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const prior = yield* checkpoint(f)
      yield* f.prompt("fresh input"); yield* f.assistant("fresh answer")
      f.respond(() => reply("{"))
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(3)
      expect((yield* checkpoint(f)).eventID).toBe(prior.eventID)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
    }))
  })

  test("a newer steer while the producer is running prevents commit and does not trigger a correction", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      const compacting = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      yield* f.prompt("New actual owner", DateTime.makeUnsafe(200))
      yield* Deferred.succeed(gate, undefined)
      expect(yield* Fiber.join(compacting)).toBe(false)
      expect(f.producers).toHaveLength(1)
      expect((yield* f.anchor).anchor.kind).toBe("none")
      expect((yield* f.state).failures).toBe(0)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
    }))
  })

  test("late real permission change during atomic publication rolls back prior candidate", () => {
    const f = fixture({ auto: false, permissionRace: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const prior = yield* checkpoint(f)
      yield* f.prompt("new input"); yield* f.assistant("new work")
      const agents = yield* AgentV2.Service
      const { db } = yield* Database.Service
      const scope = yield* Scope.Scope
      f.beforePublication(Effect.gen(function* () {
        // The second actual publication check runs after the new durable
        // event and projection exist *inside* the still-owned transaction.
        // The candidate must disappear on refusal, not become inactive.
        const rows = yield* db.get<{ count: number }>("select count(*) as count from event where aggregate_id = '" +
          sessionID + "' and type = '" + endedType + "'").pipe(Effect.orDie)
        expect(rows?.count).toBe(2)
        yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
          agent.permissions = [{ action: "context_recall", resource: "*", effect: "deny" }]
        }))
      }).pipe(Effect.provideService(Scope.Scope, scope)))
      expect(yield* f.compact).toBe(false)
      expect(f.publicationRaces()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect((yield* checkpoint(f)).eventID).toBe(prior.eventID)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
    }))
  })

  test("refreshes compatible route/auth, then rejects incompatible route or revoked canonical registration", () => {
    const original = Model.update(target, { route: target.route.with({ auth: Auth.bearer(Auth.value("fixture-a")), headers: { "x-inert-route": "a" } }) })
    const refresh = Model.update(target, { route: target.route.with({ auth: Auth.bearer(Auth.value("fixture-b")), headers: { "x-inert-route": "b" } }) })
    const f = fixture({ auto: false, selected: original })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      f.onResolve((count) => Effect.sync(() => { if (count >= 2) f.select(refresh) }))
      expect(yield* f.compact).toBe(true)
      expect(f.producers[0].model.route.auth).toBe(refresh.route.auth)
      expect(f.producers[0].model.route.auth).not.toBe(original.route.auth)
      expect(f.producers[0].http?.headers?.["X-Session-Id"]).toBe(sessionID)
      const prior = yield* checkpoint(f)
      yield* f.prompt("new input"); yield* f.assistant("new answer")
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      const compacting = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      f.onResolve(undefined)
      f.select(Model.update(refresh, { route: refresh.route.with({ id: "changed-route", limits: { context: 80_000, output: 8_000 } }) }))
      yield* Deferred.succeed(gate, undefined)
      expect(yield* Fiber.join(compacting)).toBe(false)
      expect((yield* checkpoint(f)).eventID).toBe(prior.eventID)
      f.select(refresh)
      const registry = yield* ToolRegistry.Service
      yield* registry.register({ context_recall: Tool.make({ description: "Wrong registration", input: Schema.Struct({}), output: Schema.String,
        execute: () => Effect.succeed("impostor") }) })
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
    }))
  })

  test("automatic refusal circuit opens after three actual failed streams; manual still explicit", () => {
    const f = fixture(); f.respond(() => [LLMEvent.providerError({ message: "fixture failed" })])
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed()
      for (let attempt = 1; attempt <= 3; attempt++) {
        yield* f.runTurn(ordinary("actual native turn", 40_001))
        yield* f.join
        expect((yield* f.state).failures).toBe(attempt)
      }
      yield* f.runTurn(ordinary("circuit remains open", 40_001)); yield* f.join
      expect(f.producers).toHaveLength(3)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType, startedType, failedType, startedType, failedType])
      f.respond(accept)
      expect(yield* f.compact).toBe(true)
      expect((yield* f.state).failures).toBe(0)
    }))
  })

  test("interrupting the actual manual producer cleans the pending pass and publishes Failed once", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      f.pause(Effect.never)
      const pending = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      yield* Fiber.interrupt(pending)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.state).running).toBeUndefined()
      expect((yield* f.anchor).anchor.kind).toBe("none")
      f.pause(Effect.void)
      expect(yield* f.compact).toBe(true)
    }))
  })

  test("enabled strategy without actual native recall authority cannot summarize or impersonate success", () => {
    const f = fixture({ denied: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed()
      yield* f.runTurn(ordinary("no authorized recall", 40_001))
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(0)
      const compaction = yield* SessionCompaction.Service
      const input = { sessionID, entries: [], model: target, request: LLM.request({ model: target, messages: [Message.user("x".repeat(100_000))] }) }
      expect(yield* compaction.compactIfNeeded(input)).toBe(false)
      expect(yield* compaction.compactAfterOverflow(input)).toBe(false)
      expect(yield* f.terminals).toEqual([])
      expect((yield* f.state).masks.size).toBe(0)
    }))
  })

  test("withdrawn automatic flag after actual producer dispatch refuses terminal; manual still works", () => {
    const previous = process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
    const f = fixture()
    return run(f, Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Effect.sync(() => {
        if (previous === undefined) delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
        else process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = previous
      }))
      delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
      yield* f.initialize; yield* f.seed()
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      yield* f.runTurn(ordinary("trigger", 40_001)); yield* f.entered().pipe(Effect.timeout("5 seconds"))
      process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = "1"
      yield* Deferred.succeed(gate, undefined); yield* f.join
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.state).failures).toBe(0)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(2)
    }))
  })

  test("actual uncovered source mutation between a complete rejection and correction refuses before a second request", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const source = yield* f.seed(false)
      const { db } = yield* Database.Service
      f.pause(db.run("update session_message set data=json_set(data,'$.content[0].text','MUTATED_BETWEEN_RESPONSES') where id='" +
        source.original.id + "'").pipe(Effect.orDie, Effect.asVoid))
      f.respond(() => reply("{"))
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.anchor).anchor.kind).toBe("none")
    }))
  })

  test("a fake completed projected assistant and a known undersized producer capacity cannot dispatch", () => {
    const fake = fixture({ auto: false })
    const tiny = fixture({ auto: false, selected: model(2_000, 1_000) })
    return (async () => {
      await run(fake, Effect.gen(function* () {
        yield* fake.initialize; const original = yield* fake.seed(false)
        const { db } = yield* Database.Service
        // Preserve the visible projected completion, remove its actual
        // native terminal custody event only. Never trust projected shape.
        yield* db.run("delete from event where aggregate_id='" + sessionID +
          "' and type='session.next.step.ended.2' and json_extract(data,'$.assistantMessageID')='" + original.original.id + "'")
        expect(yield* fake.compact).toBe(false)
        expect(fake.producers).toHaveLength(0)
        expect(yield* fake.terminals).toEqual([])
      }))
      await run(tiny, Effect.gen(function* () {
        yield* tiny.initialize; yield* tiny.seed(false)
        expect(yield* tiny.compact).toBe(false)
        expect(tiny.producers).toHaveLength(0)
        expect(yield* tiny.terminals).toEqual([])
      }))
    })()
  })


  for (const scenario of [
    { by: "user", id: "m3", oldChoice: "Use plain text", oldQuote: "Select plain text for the report.",
      withdrawal: "Withdraw the plain-text format choice.", replacement: "Select Markdown for the report.", choice: "Use Markdown",
      current: "Show the current report format.", protectedIDs: ["m1", "m2", "m4", "m5"] },
    { by: "agreed", id: "m4", oldChoice: "Sort entries by identifier", oldQuote: "Agreed: sort entries by identifier.",
      withdrawal: "Withdraw the earlier ordering agreement.", replacement: "Sort entries by date.", choice: "Sort entries by date",
      current: "Show the current report ordering.", protectedIDs: ["m1", "m2", "m3", "m5"] },
  ]) test(`native ${scenario.by} decision replacement survives a database reopen without altering independent guarded items`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rivet-native-decision-"))
    const filename = path.join(root, "session.sqlite")
    const origin = "Prepare one report. Keep the report local. Select plain text for the report."
    const proposal = "I propose sorting entries by identifier."
    const agreement = "Agreed: sort entries by identifier."
    // Independent semantic gold is not constructed from the submitted producer operations.
    type GoldItem = { id: string; section: "objective" | "rules" | "decisions"; fields: Record<string, string> }
    const initialGold: GoldItem[] = [
      { id: "m1", section: "objective", fields: { goal: "Prepare one report", why: "Owner requested it", done_when: "One local report is ready" } },
      { id: "m2", section: "rules", fields: { kind: "must", rule: "Keep report local", quote: "Keep the report local." } },
      { id: "m3", section: "decisions", fields: { decision: "Use plain text", why: "Owner selected the format", by: "user", quote: "Select plain text for the report." } },
      { id: "m4", section: "decisions", fields: { decision: "Sort entries by identifier", why: "Owner agreed to the proposal", by: "agreed", quote: agreement } },
    ]
    const newGold: GoldItem = { id: "m5", section: "decisions", fields: { decision: scenario.choice, why: "Owner selected the new choice", by: "user", quote: scenario.replacement } }
    const expectedGold = [...initialGold.filter((item) => item.id !== scenario.id), newGold]
    const alias = (input: ReturnType<typeof carrier>, text: string) => {
      const matches = input.sources.filter((source) => source.text === text)
      expect(matches).toHaveLength(1)
      const value = matches[0].alias
      if (!value) throw new Error("Missing actual owner or assistant alias")
      return value
    }
    const add = (section: string, fields: Record<string, string>, src: string[]) => ({ op: "add", section, fields, src })
    try {
      const first = fixture({ auto: false, filename })
      const stored = await run(first, Effect.gen(function* () {
        yield* first.initialize
        yield* first.prompt(origin)
        yield* first.runTurn(ordinary(proposal))
        yield* first.prompt(agreement)
        yield* first.runTurn(ordinary("Report format and ordering recorded."))
        first.respond((request) => {
          const input = carrier(request)
          expect(input.prior).toBeNull()
          const owner = alias(input, origin), accepted = alias(input, agreement)
          return reply(JSON.stringify({ now: { doing: "Settings recorded", next: "Await further work", src: input.boundary.src },
            ops: [
              add("objective", { goal: "Prepare one report", why: "Owner requested it", done_when: "One local report is ready" }, [owner]),
              add("rules", { kind: "must", rule: "Keep report local", quote: "Keep the report local." }, [owner]),
              add("decisions", { decision: "Use plain text", why: "Owner selected the format", by: "user", quote: "Select plain text for the report." }, [owner]),
              add("decisions", { decision: "Sort entries by identifier", why: "Owner agreed to the proposal", by: "agreed", quote: agreement }, [alias(input, proposal), accepted]),
            ],
          }))
        })
        expect(yield* first.compact).toBe(true)
        const before = yield* checkpoint(first), old = before.checkpoint.artifact
        expect(old.items.map(({ id, section, fields }) => ({ id, section, fields }))).toEqual(initialGold)
        expect(old.protectedIDs).toEqual(["m1", "m2", "m3", "m4"])
        const confirmation = `Retire ${scenario.id} ${Buffer.from(old.seal, "hex").toString("base64url")}`
        const decisionOwner = yield* first.prompt(confirmation)
        yield* first.runTurn(ordinary("Directed retirement recorded."))
        const replacementOwner = yield* first.prompt(scenario.replacement)
        yield* first.runTurn(ordinary("Report choice change recorded."))
        first.respond((request) => {
          const input = carrier(request)
          expect(input.prior).not.toBeNull()
          expect(JSON.stringify(input.sources)).not.toContain(origin)
          const matches = (input.prior?.items ?? []).filter((item): item is GoldItem => {
            const candidate = item as Partial<GoldItem> | null
            return candidate?.section === "decisions" && candidate.fields?.decision === scenario.oldChoice &&
              candidate.fields.by === scenario.by && typeof candidate.id === "string"
          })
          expect(matches).toHaveLength(1)
          const fresh = alias(input, confirmation), newChoice = alias(input, scenario.replacement)
          return reply(JSON.stringify({ now: { doing: "Choice changed", next: "Await further work", src: input.boundary.src },
            ops: [
              { op: "retire", id: matches[0].id, reason: "Owner changed the choice", src: [fresh], quote: confirmation },
              add("decisions", { decision: scenario.choice, why: "Owner selected the new choice", by: "user", quote: scenario.replacement }, [newChoice]),
            ],
          }))
        })
        expect(yield* first.compact).toBe(true)
        const after = yield* checkpoint(first), actual = after.checkpoint.artifact
        expect(actual.items.some((item) => item.id === scenario.id)).toBe(false)
        expect(actual.items.map(({ id, section, fields }) => ({ id, section, fields }))).toEqual(expectedGold)
        expect(actual.items.slice(0, -1)).toEqual(old.items.filter((item) => item.id !== scenario.id))
        expect(actual.protectedIDs).toEqual(scenario.protectedIDs)
        expect(actual.retired).toHaveLength(1)
        const retired = actual.retired[0]
        expect(retired).toMatchObject({ id: scenario.id, guarded: true, afterSeq: old.boundary.seq,
          quote: { source: { messageID: decisionOwner, kind: "human" }, field: "text", start: 0, end: confirmation.length } })
        expect(retired.src).toEqual([retired.quote!.source])
        expect(retired.quote!.source.seq).toBeGreaterThan(old.boundary.seq)
        expect(actual.items.at(-1)?.exact.quote?.source.messageID).toBe(replacementOwner)
        expect(actual.items.at(-1)?.exact.quote?.start).toBe(0)
        expect(first.producers).toHaveLength(2)
        expect(tags(yield* first.terminals)).toEqual([startedType, endedType, startedType, endedType])
        return after
      }))
      const reopened = fixture({ auto: false, filename })
      await run(reopened, Effect.gen(function* () {
        yield* reopened.initialize
        const current = yield* reopened.prompt(scenario.current)
        yield* reopened.runTurn(ordinary("Report choice query settled."))
        expect(reopened.producers).toHaveLength(0)
        expect(reopened.normal).toHaveLength(1)
        const request = reopened.normal[0]
        const marked = (part: { readonly metadata?: Readonly<Record<string, unknown>> }) =>
          part.metadata?.contextMemory === true || part.metadata?.checkpointID !== undefined
        const memory = request.system.filter(marked)
        expect(memory).toHaveLength(1)
        expect(memory[0].metadata).toMatchObject({ contextMemory: true, checkpointID: stored.eventID })
        expect(request.messages.filter(marked)).toHaveLength(0)
        expect(request.messages.flatMap((message) => message.content).filter(marked)).toHaveLength(0)
        const storedLines = stored.render.split("\n")
        const lines = memory[0].text.split("\n")
        expect(lines.some((line) => line.startsWith(`${scenario.id} · `))).toBe(false)
        const expectedLines = new Map<string, string>()
        for (const item of expectedGold) {
          const legacy = storedLines.filter((line) => line.startsWith(`${item.id} · `))
          expect(legacy).toHaveLength(1)
          for (const [field, value] of Object.entries(item.fields)) expect(legacy[0]).toContain(`${field}: ${JSON.stringify(value)}`)
          const fields = item.section === "rules" ? { quote: item.fields.quote } :
            item.section === "decisions" ? { by: item.fields.by, quote: item.fields.quote } : item.fields
          const expected = [item.id, ...Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)).map(([field, value]) =>
            `${field}: ${JSON.stringify(value)}`), legacy[0].split(" · ").at(-1)].join(" · ")
          expect(lines.filter((line) => line.startsWith(`${item.id} · `))).toEqual([expected])
          expectedLines.set(legacy[0], expected)
        }
        expect(memory[0].text).toBe(directedConsumerGolden(storedLines.map((line) => expectedLines.get(line) ?? line), stored.checkpoint.artifact))
        expect(Buffer.byteLength(memory[0].text)).toBeLessThan(Buffer.byteLength(stored.render))
        const allText = JSON.stringify({ system: request.system, messages: request.messages })
        for (const stale of [scenario.oldChoice, scenario.oldQuote, origin, ...(scenario.by === "agreed" ? [proposal] : [])])
          expect(allText).not.toContain(stale)
        expect(request.messages.filter((message) => message.id === current)).toHaveLength(1)
        expect((yield* checkpoint(reopened)).checkpoint).toEqual(stored.checkpoint)
        expect(tags(yield* reopened.terminals)).toEqual([startedType, endedType, startedType, endedType])
      }))
    } finally { await rm(root, { recursive: true, force: true }) }
  }, 30_000)

  test("actual database restart reuses the validated checkpoint and disabled location refuses typed-as-plain", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rivet-native-maintenance-"))
    const filename = path.join(root, "session.sqlite")
    try {
      const first = fixture({ auto: false, filename })
      const stored = await run(first, Effect.gen(function* () {
        yield* first.initialize; yield* first.seed(false)
        expect(yield* first.compact).toBe(true)
        return yield* protect(first)
      }))
      const reopened = fixture({ auto: false, filename })
      await run(reopened, Effect.gen(function* () {
        yield* reopened.initialize
        yield* reopened.runTurn(ordinary("actual reopened native request"))
        expect(reopened.producers).toHaveLength(0)
        expect(reopened.normal).toHaveLength(1)
        expect(reopened.normal[0].system.some((part) => part.metadata?.checkpointID === stored.eventID)).toBe(true)
        expect(JSON.stringify(reopened.normal[0].messages)).not.toContain(covered)
        expect((yield* checkpoint(reopened)).eventID).toBe(stored.eventID)
      }))
      const disabled = fixture({ enabled: false, auto: false, filename })
      await run(disabled, Effect.gen(function* () {
        yield* disabled.initialize
        expect(yield* disabled.compact).toBe(false)
        yield* disabled.runTurn(ordinary("disabled raw fallback"))
        expect(disabled.producers).toHaveLength(0)
        expect(disabled.normal[0].system.some((part) => part.metadata?.contextMemory === true)).toBe(false)
        expect(JSON.stringify(disabled.normal[0].messages)).toContain(covered)
        expect(tags(yield* disabled.terminals)).toEqual([startedType, endedType])
      }))
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  test("genuine disabled location retains the old plain compaction path", () => {
    const f = fixture({ enabled: false, auto: false, keep: 8_000 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(0)
      expect(f.normal).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, "session.next.compaction.ended.1"])
      expect((yield* f.anchor).anchor.kind).toBe("legacy")
    }))
  })


  for (const disabled of ["configuration", "host flag"] as const) {
    test("preventive " + disabled + " stops auto, but actual provider overflow recovery is still explicit", () => {
      const f = fixture({ auto: disabled !== "configuration" })
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed()
        if (disabled === "host flag") process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = "1"
        yield* f.runTurn(ordinary("no preventive pass", 40_001))
        expect(f.producers).toHaveLength(0)
        yield* f.runTurn([LLMEvent.providerError({ message: "context overflow", classification: "context-overflow" })], ordinary("recovered"))
        expect(f.producers).toHaveLength(1)
        expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
        expect(f.normal.at(-1)?.system.some((part) => part.metadata?.contextMemory === true)).toBe(true)
      }))
    })
  }

  for (const order of ["valid then invalid", "invalid then valid"] as const) {
    test(`native mixed ${order} exact delta preserves the prior checkpoint without partial coverage`, async () => {
      const directory = await mkdtemp(path.join(tmpdir(), "rivet-mixed-delta-"))
      const filename = path.join(directory, "subject.sqlite")
      const controls = (["valid-only", "located"] as const).map((mode) => {
        const copy = path.join(directory, mode + ".sqlite")
        return { mode, copy, f: fixture({ auto: false, filename: copy }) }
      })
      const source = "I verified the blue queue. The current reference is REAL-17."
      const finding = "Blue queue verified", unlocated = "GHOST-99"
      const response = (request: Parameters<typeof carrier>[0], mode: "valid-only" | "located" | "unlocated") => {
        const input = carrier(request)
        const owners = input.sources.filter((item) => item.text === source)
        expect(owners).toHaveLength(1)
        const alias = owners[0].alias
        if (!alias) throw new Error("Expected the fresh owner in the actual producer carrier")
        const valid = { op: "add", section: "findings", fields: {
          finding, why: "Owner completed the inspection", status: "confirmed",
        }, src: [alias] }
        const exact = { op: "add", section: "values", fields: { name: "Reference",
          value: mode === "located" ? "REAL-17" : unlocated }, src: [alias] }
        return reply(JSON.stringify({ now: { doing: "Checking the delta", next: "Wait for the owner", src: input.boundary.src },
          ops: mode === "valid-only" ? [valid] : order === "valid then invalid" ? [valid, exact] : [exact, valid] }))
      }
      const snapshot = (f: ReturnType<typeof fixture>) => Effect.gen(function* () {
        const { db } = yield* Database.Service
        const messages = yield* db.all<{ id: string; seq: number; type: string; data: string }>(
          "select id,seq,type,data from session_message where session_id='" + sessionID + "' order by seq")
        const events = yield* db.all<{ id: string; seq: number; type: string; data: string }>(
          "select id,seq,type,data from event where aggregate_id='" + sessionID + "' order by seq")
        return { anchor: yield* checkpoint(f), messages, events }
      })
      try {
        const seed = fixture({ auto: false, filename })
        const before = await run(seed, Effect.gen(function* () {
          yield* seed.initialize; yield* seed.seed(false)
          expect(yield* seed.compact).toBe(true)
          yield* protect(seed)
          yield* seed.prompt(source)
          yield* seed.assistant("Queue inspection recorded.")
          const { db } = yield* Database.Service
          // Independent snapshots of this exact cut: remove the bad op, or repair only its literal.
          for (const control of controls) yield* db.run("VACUUM INTO '" + control.copy.replaceAll("'", "''") + "'")
          return yield* snapshot(seed)
        }))
        for (const { f, mode } of controls) {
          await run(f, Effect.gen(function* () {
            yield* f.initialize
            expect(yield* snapshot(f)).toEqual(before)
            f.respond((request) => response(request, mode))
            expect(yield* f.compact).toBe(true)
            const result = yield* checkpoint(f), baseline = before.anchor.checkpoint.artifact.items
            expect(result.eventID).not.toBe(before.anchor.eventID)
            expect(baseline).toEqual(result.checkpoint.artifact.items.slice(0, baseline.length))
            const added = result.checkpoint.artifact.items.slice(baseline.length)
            const sections = mode === "valid-only" ? ["findings"]
              : order === "valid then invalid" ? ["findings", "values"] : ["values", "findings"]
            expect(sections).toEqual(added.map((item) => item.section))
            expect(added.find((item) => item.section === "findings")?.fields).toEqual({
              finding, why: "Owner completed the inspection", status: "confirmed",
            })
            if (mode === "located") {
              const value = added.find((item) => item.section === "values")
              expect(value?.fields).toEqual({ name: "Reference", value: "REAL-17" })
              expect(value?.exact.value).toMatchObject({ field: "text", start: source.indexOf("REAL-17"),
                end: source.indexOf("REAL-17") + "REAL-17".length, source: { kind: "human", messageID: result.checkpoint.artifact.owner.messageID } })
            }
            expect(f.producers).toHaveLength(1)
          }))
        }
        const subject = fixture({ auto: false, filename })
        const after = await run(subject, Effect.gen(function* () {
          yield* subject.initialize
          expect(yield* snapshot(subject)).toEqual(before)
          subject.respond((request) => response(request, "unlocated"))
          const accepted = yield* subject.compact
          const actual = yield* snapshot(subject)
          expect({ accepted, current: actual.anchor.eventID === before.anchor.eventID,
            hasPartial: actual.anchor.checkpoint.artifact.items.some((item) => item.fields.finding === finding),
            endings: actual.events.filter((event) => event.type === endedType).length,
          }).toEqual({ accepted: false, current: true, hasPartial: false, endings: 1 })
          expect(actual.anchor).toEqual(before.anchor) // pointer, boundary, coverage, protected IDs, literal bytes and render
          expect(actual.messages).toEqual(before.messages)
          expect(actual.events.slice(0, before.events.length)).toEqual(before.events)
          expect(tags(actual.events.slice(before.events.length))).toEqual([startedType, failedType])
          expect(subject.producers).toHaveLength(2)
          expect(subject.normal).toHaveLength(0)
          const [first, retry] = subject.producers
          for (const { f } of controls) expect(carrier(first)).toEqual(carrier(f.producers[0]))
          expect(first.system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT)
          expect(retry.system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT + "\n\n" + workingMemoryCorrectionPrompt("invalid-evidence"))
          expect(first).toEqual({ ...retry, system: retry.system.map((part) => ({ ...part, text: first.system[0].text })) })
          expect(JSON.stringify(retry.messages)).not.toContain(unlocated)
          expect(JSON.stringify(actual.events)).not.toContain(unlocated)
          return actual
        }))
        const reopened = fixture({ auto: false, filename })
        await run(reopened, Effect.gen(function* () {
          yield* reopened.initialize
          expect(yield* snapshot(reopened)).toEqual(after)
          expect(reopened.producers).toHaveLength(0)
        }))
      } finally { await rm(directory, { recursive: true, force: true }) }
    }, 30_000)
  }

  test("native unrelated fresh owner text cannot retire guarded memory", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const before = yield* protect(f)
      const current = yield* f.prompt("Continue the tests.")
      yield* f.runTurn(ordinary("Tests continue."))
      f.respond((request) => {
        const input = carrier(request)
        const source = input.sources.find((row) => row.text === "Continue the tests.")
        expect(source?.alias).toBeDefined()
        return reply(JSON.stringify({ now: { doing: "Tests continue", next: "Verify", src: input.boundary.src },
          ops: [{ op: "retire", id: "m1", reason: "Alleged withdrawal", src: [source!.alias], quote: "Continue the tests." }] }))
      })
      expect(yield* f.compact).toBe(false)
      expect((yield* checkpoint(f)).checkpoint).toEqual(before.checkpoint)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
      expect(f.normal[0].messages.filter((message) => message.id === current)).toHaveLength(1)
      expect(JSON.stringify(f.normal[0].messages)).toContain("Continue the tests.")
    }))
  })
})

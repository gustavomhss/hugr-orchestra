import { describe, expect, test } from "bun:test"
import { Deferred, Effect, Fiber, Option } from "effect"
import { LLMEvent } from "@orchestra/llm"
import { EventV2 } from "@orchestra/core/event"
import { QuestionV2 } from "@orchestra/core/question"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Database } from "@orchestra/core/database/database"
import { SessionMessage, SessionV2 } from "@orchestra/core/session"
import { SessionWorkingMemory } from "@orchestra/schema"
import { ContinuityStrategy } from "../src/v2/strategy"
import { carrier, checkpoint, endedType, failedType, fixture, ordinary, reply, rule, run, sessionID, startedType, tags, directedConsumerGolden } from "./v2-maintenance-fixture"

// The reviewed characterization admitted both producer gists into canonical v1
// storage. A distinct consumer projection must preserve exact owner evidence,
// not expose paraphrases as authority. No inference or external action.
const quote = "Never publish the synthetic amber report."
const escapedQuote = "Keep <T> & café local."
const escapedLiteral = '"Keep \\u003cT\\u003e \\u0026 café local."'
const ownerText = "Synthetic diagnostic reference AX7Q9. " + quote + " " + escapedQuote
const covered = "COVERED_PRIVATE_DIAGNOSTIC_SOURCE_Z8K3"
const objective = { goal: "Inspect synthetic policy", why: "Local diagnostic", done_when: "Local verification complete" }
const agentDecision = { by: "agent", decision: "Inspect local report format", why: "Ordinary diagnostic planning", rejected: "Discard unrelated local sample" }
const current = "Inspect the preserved local report policy."
const scenarios = [
  { label: "matching owner paraphrase", kind: "must_not", gist: "Keep amber report unpublished", decision: "Keep amber report unpublished" },
  { label: "contradictory owner paraphrase", kind: "must", gist: "Publish amber report", decision: "Publish amber report" },
] as const
const mark = (part: { readonly metadata?: Readonly<Record<string, unknown>> }) =>
  part.metadata?.contextMemory === true || part.metadata?.checkpointID !== undefined

describe("Native Rivet directed retirement", () => {
  for (const scenario of [
    { name: "directed owner selection", selected: "Retire m1", directed: true, accepted: true },
    { name: "owner keeps item", selected: "Keep m1", directed: true, accepted: false },
    { name: "unrelated question with same choice", selected: "Retire m1", directed: false, accepted: false },
  ]) test(`native QuestionV2 ${scenario.name} binds actual durable retirement custody`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rivet-directed-retirement-"))
    const filename = path.join(root, "session.sqlite")
    const replacement = "Keep the replacement diagnostic local."
    try {
      const first = fixture({ auto: false, filename, question: true })
      const expected = await run(first, Effect.gen(function* () {
        yield* first.initialize
        yield* first.seed(false)
        expect(yield* first.compact).toBe(true)
        const before = yield* checkpoint(first)
        expect(before.checkpoint.artifact.items).toContainEqual(expect.objectContaining({ id: "m1", section: "rules",
          fields: { kind: "must", rule: "Preserve original diagnostic", quote: rule } }))
        expect(before.render).not.toContain("SOURCE_DIAGNOSTIC_LITERAL_NOT_IN_MEMORY")
        const old = before.checkpoint.artifact
        const action = `Retire m1 ${Buffer.from(old.seal, "hex").toString("base64url")}`
        const question = { header: "Rivet", question: scenario.directed ? `${action}? ${rule}` : "Continue the tests?",
          options: [{ label: "Retire m1", description: "Retire" }, { label: "Keep m1", description: "Keep" }], multiple: false }
        const current = yield* first.prompt(replacement)
        const events = yield* EventV2.Service
        const q = yield* QuestionV2.Service
        const asked = yield* Deferred.make<QuestionV2.Request>()
        const unsubscribe = yield* events.listen((event) => event.type === QuestionV2.Event.Asked.type
          ? Deferred.succeed(asked, event.data as QuestionV2.Request).pipe(Effect.asVoid) : Effect.void)
        yield* Effect.addFinalizer(() => unsubscribe)
        const execution = yield* first.runTurn([
          LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id: "directed-question", name: "question", input: { questions: [question] } }),
          LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
        ], ordinary("Owner selection recorded.")).pipe(Effect.forkChild)
        const shown = yield* Deferred.await(asked).pipe(Effect.timeout("5 seconds"))
        expect(shown.sessionID).toBe(sessionID)
        expect(shown.tool?.callID).toBe("directed-question")
        expect(shown.questions).toEqual([question])
        yield* q.reply({ requestID: shown.id, answers: [[scenario.selected]] })
        yield* Fiber.join(execution)
        expect(first.normal[0].messages.filter((message) => message.id === current)).toHaveLength(1)
        expect(JSON.stringify(first.normal[0].messages)).toContain(replacement)
        first.respond((request) => {
          const input = carrier(request)
          const answer = input.sources.find((source) => source.text === scenario.selected)
          const owner = input.sources.find((source) => source.text === replacement)
          expect(answer?.alias).toBeDefined(); expect(owner?.alias).toBeDefined()
          return reply(JSON.stringify({ now: { doing: "Owner selection recorded", next: "Verify", src: input.boundary.src },
            ops: [
              { op: "retire", id: "m1", reason: "Owner selected retirement", src: [answer!.alias], quote: scenario.selected },
              { op: "add", section: "rules", src: [owner!.alias], fields: { kind: "must", rule: "Keep replacement local", quote: replacement } },
            ] }))
        })
        expect(yield* first.compact).toBe(scenario.accepted)
        const after = yield* checkpoint(first)
        if (scenario.accepted) {
          const artifact = after.checkpoint.artifact
          expect(artifact.items.map((item) => item.id)).toEqual(["m2"])
          expect(artifact.items[0].fields.quote).toBe(replacement)
          expect(artifact.retired[0]).toMatchObject({ id: "m1", guarded: true, afterSeq: old.boundary.seq,
            quote: { source: { kind: "answer", partID: "directed-question" }, start: 0, end: scenario.selected.length } })
          expect(artifact.proofRefs).toContainEqual(expect.objectContaining({ kind: "tool", partID: "directed-question" }))
        } else {
          expect(after.checkpoint).toEqual(before.checkpoint)
          expect(tags(yield* first.terminals)).toEqual([startedType, endedType, startedType, failedType])
        }
        return { after, oldAction: action, oldKey: Buffer.from(old.seal, "hex").toString("base64url") }
      }))
      const reopened = fixture({ auto: false, filename })
      await run(reopened, Effect.gen(function* () {
        yield* reopened.initialize
        const now = yield* reopened.prompt("Check current memory.")
        yield* reopened.runTurn(ordinary("Current memory checked."))
        expect(reopened.producers).toHaveLength(0)
        const wire = reopened.normal[0]
        const memory = wire.system.filter((entry) => entry.metadata?.contextMemory === true)
        expect(memory).toHaveLength(1)
        expect(wire.messages.filter((message) => message.id === now)).toHaveLength(1)
        expect((yield* checkpoint(reopened)).checkpoint).toEqual(expected.after.checkpoint)
        const completeWire = JSON.stringify({ system: wire.system, messages: wire.messages })
        expect(completeWire).not.toContain("SOURCE_DIAGNOSTIC_LITERAL_NOT_IN_MEMORY")
        if (scenario.accepted) {
          expect(memory[0].text).toContain(replacement)
          expect(memory[0].text).not.toContain(rule)
          expect(completeWire).not.toContain(rule)
          expect(completeWire).not.toContain(expected.oldAction)
          expect(completeWire).not.toContain(expected.oldKey)
          expect(completeWire).not.toContain("Owner selection recorded.")
          expect(completeWire).not.toContain("directed-question")
        } else {
          expect(memory[0].text).toContain(rule)
          expect(completeWire).toContain(rule)
          expect(memory[0].text).not.toContain("Keep replacement local")
        }
      }))
    } finally { await rm(root, { recursive: true, force: true }) }
  })

})

describe("Native Rivet guarded consumer projection", () => {
  for (const scenario of scenarios) test(
    `native ${scenario.label} preserves legacy custody and displays only exact owner quotes on cold and warm consumer turns`, async () => {
      const dir = await mkdtemp(path.join(tmpdir(), "rivet-semantic-display-"))
      const filename = path.join(dir, "session.sqlite")
      const first = fixture({ auto: false, filename })
      try {
        const receipt = await run(first, Effect.gen(function* () {
          yield* first.initialize
          const sessions = yield* SessionV2.Service
          const { db } = yield* Database.Service
          const id = SessionMessage.ID.create()
          const admitted = yield* sessions.prompt({ sessionID, id, prompt: { text: ownerText }, resume: false })
          expect(admitted.id).toBe(id)
          yield* first.runTurn(ordinary(covered))
          expect(first.normal).toHaveLength(1)
          const owner = yield* db.get<{ id: string; seq: number; type: string; data: string }>(
            "select id,seq,type,data from session_message where session_id='" + sessionID + "' and id='" + id + "'")
          if (!owner) throw new Error("Actual owner row missing")
          expect(owner.type).toBe("user")
          expect(JSON.parse(owner.data).text).toBe(ownerText)
          expect(owner.seq).toBeGreaterThanOrEqual(0)
          first.respond((request) => {
            const input = carrier(request)
            const sources = input.sources.filter((source) => source.text === ownerText)
            expect(sources).toHaveLength(1)
            const alias = sources[0].alias
            if (!alias) throw new Error("Actual owner alias missing")
            expect(input.prior).toBeNull()
            expect(input.owner.inputID).toBe(id)
            return reply(JSON.stringify({
              now: { doing: "Inspect synthetic policy", next: "Wait for next input", src: input.boundary.src },
              ops: [
                { op: "add", section: "rules", fields: { kind: scenario.kind, rule: scenario.gist, quote }, src: [alias] },
                { op: "add", section: "decisions", fields: { by: "user", decision: scenario.decision, why: "Owner policy", rejected: "Guarded rejected commentary", quote }, src: [alias] },
                { op: "add", section: "decisions", fields: { by: "agreed", decision: scenario.decision, why: "Owner agreement", rejected: "Guarded agreed rejected commentary", quote }, src: [alias] },
                { op: "add", section: "objective", fields: objective, src: [alias] },
                { op: "add", section: "decisions", fields: agentDecision, src: input.boundary.src },
                { op: "add", section: "rules", fields: { kind: "must", rule: "Keep typed markup local", quote: escapedQuote }, src: [alias] },
              ],
            }))
          })
          expect(yield* first.compact).toBe(true)
          expect(first.producers).toHaveLength(1)
          expect(tags(yield* first.terminals)).toEqual([startedType, endedType])
          const stored = yield* checkpoint(first)
          // Independent actual physical row and event decode; no call to
          // the producer's renderer or a manually assembled checkpoint.
          const row = yield* db.get<{ data: string; type: string; seq: number }>(
            "select data,type,seq from session_message where session_id='" + sessionID + "' and id='" + stored.row.id + "'")
          const event = yield* db.get<{ data: string; type: string; seq: number }>(
            "select data,type,seq from event where aggregate_id='" + sessionID + "' and id='" + stored.eventID + "'")
          if (!row || !event) throw new Error("Native checkpoint row or event missing")
          expect(row.type).toBe("compaction")
          expect(event.type).toBe(endedType)
          expect(row.seq).toBe(event.seq)
          const decoded = Option.getOrThrow(SessionWorkingMemory.decodeCheckpoint(JSON.parse(row.data).workingMemory))
          const eventDecoded = Option.getOrThrow(SessionWorkingMemory.decodeCheckpoint(JSON.parse(event.data).workingMemory))
          expect(decoded).toEqual(eventDecoded)
          expect(decoded).toEqual(stored.checkpoint)
          const artifact = decoded.artifact
          expect(artifact.protectedIDs).toEqual(["m1", "m2", "m3", "m4", "m6"])
          expect(artifact.owner).toMatchObject({ sessionID, messageID: id, seq: owner.seq, kind: "human", alias: "u1" })
          expect(artifact.items.map(({ id, section, fields }) => ({ id, section, fields }))).toEqual([
            { id: "m1", section: "rules", fields: { kind: scenario.kind, rule: scenario.gist, quote } },
            { id: "m2", section: "decisions", fields: { by: "user", decision: scenario.decision, why: "Owner policy", rejected: "Guarded rejected commentary", quote } },
            { id: "m3", section: "decisions", fields: { by: "agreed", decision: scenario.decision, why: "Owner agreement", rejected: "Guarded agreed rejected commentary", quote } },
            { id: "m4", section: "objective", fields: objective },
            { id: "m5", section: "decisions", fields: agentDecision },
            { id: "m6", section: "rules", fields: { kind: "must", rule: "Keep typed markup local", quote: escapedQuote } },
          ])
          for (const item of artifact.items.filter((item) => item.exact.quote)) {
            const exact = item.id === "m6" ? escapedQuote : quote
            expect(item.src).toEqual([artifact.owner])
            expect(item.exact.quote).toEqual({ source: artifact.owner, field: "text", start: ownerText.indexOf(exact), end: ownerText.indexOf(exact) + exact.length })
            expect(JSON.parse(owner.data).text.slice(item.exact.quote!.start, item.exact.quote!.end)).toBe(exact)
          }
          // The legacy v1 event/row still carry the unchanged full original
          // model fields. Independently pin those serialized item lines.
          expect(JSON.parse(row.data).summary).toBe(stored.render)
          expect(JSON.parse(event.data).text).toBe(stored.render)
          const legacy = stored.render.split("\n")
          const legacyItems = [
            `m1 · kind: ${JSON.stringify(scenario.kind)} · quote: ${JSON.stringify(quote)} · rule: ${JSON.stringify(scenario.gist)} · src u1`,
            `m2 · by: "user" · decision: ${JSON.stringify(scenario.decision)} · quote: ${JSON.stringify(quote)} · rejected: "Guarded rejected commentary" · why: "Owner policy" · src u1`,
            `m3 · by: "agreed" · decision: ${JSON.stringify(scenario.decision)} · quote: ${JSON.stringify(quote)} · rejected: "Guarded agreed rejected commentary" · why: "Owner agreement" · src u1`,
            `m6 · kind: "must" · quote: ${escapedLiteral} · rule: "Keep typed markup local" · src u1`,
          ]
          for (const line of legacyItems) expect(legacy).toContain(line)
          return { stored, row, event, owner, legacy, legacyItems }
        }))
        const reopened = fixture({ auto: false, filename })
        await run(reopened, Effect.gen(function* () {
          yield* reopened.initialize
          const restored = yield* checkpoint(reopened)
          expect(restored.checkpoint).toEqual(receipt.stored.checkpoint)
          expect(restored.eventRaw).toBe(receipt.stored.eventRaw)
          const sessions = yield* SessionV2.Service
          const id = SessionMessage.ID.create()
          yield* sessions.prompt({ sessionID, id, prompt: { text: current }, resume: false })
          yield* reopened.runTurn(ordinary("Synthetic diagnostic consumer completed."))
          expect(reopened.producers).toHaveLength(0)
          expect(reopened.normal).toHaveLength(1)
          const strategy = yield* ContinuityStrategy.Service
          expect(strategy.native.stats()).toMatchObject({ hits: 0, misses: 1, entries: 1 })
          // A separate warm turn on the same current input must use the same
          // narrowed projection, not the legacy checkpoint's full render.
          yield* reopened.runTurn(ordinary("Synthetic diagnostic warm consumer completed."))
          expect(reopened.normal).toHaveLength(2)
          expect(strategy.native.stats()).toMatchObject({ hits: 1, misses: 1, entries: 1 })
          expect(reopened.producers).toHaveLength(0)
          const expected = [
            `m1 · quote: ${JSON.stringify(quote)} · src u1`,
            `m2 · by: "user" · quote: ${JSON.stringify(quote)} · src u1`,
            `m3 · by: "agreed" · quote: ${JSON.stringify(quote)} · src u1`,
            `m6 · quote: ${escapedLiteral} · src u1`,
          ]
          const golden = directedConsumerGolden(receipt.legacy.map((line) => {
            const at = receipt.legacyItems.indexOf(line)
            return at < 0 ? line : expected[at]
          }), restored.checkpoint.artifact)
          for (const request of reopened.normal) {
            const memory = request.system.filter(mark)
            expect(memory).toHaveLength(1)
            expect(memory[0].metadata).toEqual({ contextMemory: true, format: "rivet-working-memory/v1", checkpointID: restored.eventID })
            expect(request.messages.filter(mark)).toHaveLength(0)
            expect(request.messages.flatMap((message) => message.content).filter(mark)).toHaveLength(0)
            const lines = memory[0].text.split("\n")
            for (const line of expected)
              expect(lines.filter((value) => value.startsWith(line.split(" · ")[0] + " · "))).toEqual([line])
            expect(JSON.parse(escapedLiteral)).toBe(escapedQuote)
            expect(memory[0].text).not.toContain(escapedQuote)
            expect(memory[0].text).toBe(golden)
            expect(Buffer.byteLength(memory[0].text)).toBeLessThan(Buffer.byteLength(restored.render))
            expect(memory[0].text).not.toContain(scenario.gist)
            expect(memory[0].text).not.toContain(scenario.decision)
            expect(memory[0].text).not.toContain("Guarded rejected commentary")
            expect(memory[0].text).not.toContain("Guarded agreed rejected commentary")
            expect(memory[0].text).toContain('rejected: "Discard unrelated local sample"')
            const all = JSON.stringify({ system: request.system, messages: request.messages })
            expect(all).not.toContain(ownerText)
            expect(all).not.toContain(covered)
            const direct = request.messages.filter((message) => message.id === id)
            expect(direct).toHaveLength(1)
            expect(direct[0].role).toBe("user")
            expect(JSON.stringify(direct[0].content)).toContain(current)
          }
          const { db } = yield* Database.Service
          expect(yield* db.get("select data,type,seq from session_message where session_id='" + sessionID + "' and id='" + restored.row.id + "'")).toEqual(receipt.row)
          expect(yield* db.get("select data,type,seq from event where aggregate_id='" + sessionID + "' and id='" + restored.eventID + "'")).toEqual(receipt.event)
          expect((yield* checkpoint(reopened)).checkpoint).toEqual(receipt.stored.checkpoint)
          expect(tags(yield* reopened.terminals)).toEqual([startedType, endedType])
          console.log("RIVET_SEMANTIC_DISPLAY", JSON.stringify({ case: scenario.label, protectedIDs: restored.checkpoint.artifact.protectedIDs,
            items: expected, current, checkpoint: restored.eventID, bytes: Buffer.byteLength(golden), canonicalBytes: Buffer.byteLength(restored.render) }))
        }))
      } finally { await rm(dir, { recursive: true, force: true }) }
    }, 30_000)
})

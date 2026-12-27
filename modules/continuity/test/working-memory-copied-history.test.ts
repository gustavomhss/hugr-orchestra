import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Database } from "@orchestra/core/database/database"
import { Location } from "@orchestra/core/location"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionEvent, SessionMessage, SessionV2, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { MessageTable, PartTable } from "@orchestra/core/session/sql"
import { SessionRunner } from "@orchestra/core/session/runner"
import { sessionID, rule, covered, fixture, run, carrier, reply, startedType, endedType } from "./v2-maintenance-fixture"

type SID = SessionV2.ID
type Row = { sessionID: string; id: string; seq: number; type: string; data: string }
type Part = { id: string; type: string; name?: string; text?: string }
const localRule = "Keep the new report local."
const fmt = "orchestra-working-memory-coverage-v1"
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]"
  if (value !== null && typeof value === "object") return "{" + Object.entries(value).filter(([, v]) => v !== undefined)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([k,v]) => JSON.stringify(k) + ":" + canonical(v)).join(",") + "}"
  return JSON.stringify(value)
}
const sha = (value: unknown) => createHash("sha256").update(canonical(value), "utf8").digest("hex")
const raw = (db: Database.Query, sid: SID) => db.all<Row>(
  "select session_id as sessionID,id,seq,type,data from session_message where session_id='" + sid + "' order by seq")
const events = (db: Database.Query, sid: SID) => db.all<{ id: string; seq: number; type: string; data: string }>(
  "select id,seq,type,data from event where aggregate_id='" + sid + "' order by seq")
const pointer = (db: Database.Query, sid: SID) => db.get<Record<string, unknown>>(
  "select wm_event_id,wm_message_id,wm_cut_seq,wm_owner_message_id,wm_owner_seq from session where id='" + sid + "'")
const noPointer = { wm_event_id: null, wm_message_id: null, wm_cut_seq: null, wm_owner_message_id: null, wm_owner_seq: null }
const capture = (sid: SID) => Effect.gen(function* () {
  const { db } = yield* Database.Service
  return { rows: yield* raw(db, sid), events: yield* events(db, sid), state: yield* Host.anchor(db, sid), pointer: yield* pointer(db, sid) }
})
const legacy = (sid: SID) => Effect.gen(function* () {
  const { db } = yield* Database.Service
  return {
    messages: yield* db.all("select * from message where session_id='" + sid + "' order by id"),
    parts: yield* db.all("select * from part where session_id='" + sid + "' order by id"),
  }
})
const seedLegacy = (sid: SID) => Effect.gen(function* () {
  const { db } = yield* Database.Service
  const messages = [
    { id: "msg_legacy001", role: "user", time: { created: 1000 }, agent: "build", model: { providerID: "p", modelID: "m" } },
    { id: "msg_legacy002", role: "assistant", parentID: "msg_legacy001", time: { created: 2000, completed: 3000 },
      modelID: "m", providerID: "p", mode: "build", agent: "build", path: { cwd: "/project", root: "/project" },
      cost: 0.5, tokens: { input: 10, output: 5, reasoning: 0, cache: { read: 0, write: 0 } }, finish: "stop" },
  ]
  for (const { id, ...data } of messages) yield* db.insert(MessageTable)
    .values({ id: id as never, session_id: sid, time_created: data.time.created, time_updated: 0, data: data as never }).run()
  const parts = [
    { id: "prt_legacy001", message_id: "msg_legacy001", data: { type: "text", text: rule } },
    { id: "prt_legacy002", message_id: "msg_legacy002", data: { type: "text", text: covered } },
    { id: "prt_legacy003", message_id: "msg_legacy002", data: { type: "tool", callID: "legacy_call", tool: "read",
      state: { status: "completed", input: { path: "private-legacy.ts" }, output: "LEGACY_TOOL_RESULT", title: "read",
        metadata: {}, time: { start: 2100, end: 2200 } } } },
  ]
  for (const part of parts) yield* db.insert(PartTable).values({
    id: part.id as never, message_id: part.message_id as never, session_id: sid, time_created: 0, time_updated: 0, data: part.data as never,
  }).run()
})
/** Independent oracle over persisted SQLite row strings and physical part objects.
 * No runtime source selection, native witness, reducer, or digest helper participates. */
function audit(rows: readonly Row[], sid: SID) {
  const high = { u: 0, a: 0, t: 0 }
  let digest = sha([fmt, "seed"]), count = 0
  const refs: Array<Record<string, unknown>> = []
  const visible: Array<Record<string, unknown>> = []
  const next = (k: keyof typeof high) => k + ++high[k]
  const add = (row: Row, body: { kind: string; text: string; alias?: string; reservedAlias?: string; messageRole?: string; partID?: string },
    rawPayload: unknown = row.data) => {
    const coords = { sessionID: sid, messageID: row.id, seq: row.seq, status: "closed",
      custodyDigest: sha(["orchestra-working-memory-custody-v1", sid, row.id, row.seq, row.type, body.partID ?? null, rawPayload]) }
    const hash = sha({ ...coords, ...body })
    const ref = { ...coords, kind: body.kind, ...(body.partID ? { partID: body.partID } : {}),
      ...(body.alias ? { alias: body.alias } : {}), ...(body.reservedAlias ? { reservedAlias: body.reservedAlias } : {}), hash }
    refs.push(ref)
    digest = sha([fmt, "step", digest, ref]); count++
    visible.push(body.alias ? { seq: row.seq, alias: body.alias, kind: body.kind, status: "closed", text: body.text }
      : { seq: row.seq, kind: body.kind, status: "closed", extent: "metadata" })
  }
  for (const row of rows) {
    expect(row.sessionID).toBe(sid)
    expect(Number.isSafeInteger(row.seq)).toBe(true)
    const data = JSON.parse(row.data) as { text?: string; content?: Part[]; time?: { completed?: number } }
    if (row.type === "user") {
      expect(data.text?.trim()).toBeTruthy()
      const alias = next("u")
      add(row, row.seq < 0 ? { kind: "other", text: "", reservedAlias: alias }
        : { kind: "human", text: data.text!, alias })
    } else if (row.type === "assistant") {
      expect(data.time?.completed).toBeDefined()
      const content = data.content!
      const text = content.filter((p) => p.type === "text").map((p) => p.text?.trim()).filter(Boolean).join("\n\n")
      expect(text).toBeTruthy()
      add(row, { kind: "assistant", text, alias: next("a") })
      for (const part of content.filter((p) => p.type !== "text")) {
        expect(part.type).toBe("tool"); expect(row.seq).toBeLessThan(0); expect(part.name).toBe("read")
        add(row, { kind: "other", text: "", messageRole: "assistant", reservedAlias: next("t"), partID: part.id }, part)
      }
    } else if (row.type === "system" || row.type === "synthetic") add(row, { kind: row.type, text: "" })
    else throw new Error("Unexpected physical source type in small oracle: " + row.type)
  }
  return { refs, visible, coverage: { algorithm: "sha256-chain-v1" as const, count, digest, aliasHighWater: high } }
}

describe("Native copied Rivet history", () => {
  for (const origin of ["fork", "legacy import"] as const) test(
    `native ${origin} retains negative local coverage but never copies owner authority into a new checkpoint`, async () => {
      const directory = await mkdtemp(path.join(tmpdir(), "rivet-copied-history-"))
      const filename = path.join(directory, "session.sqlite")
      const f = fixture({ auto: false, filename })
      try {
        const receipt = await run(f, Effect.gen(function* () {
          yield* f.initialize
          const { db } = yield* Database.Service
          const sessions = yield* SessionV2.Service
          if (origin === "fork") {
            yield* f.seed(false)
            expect(yield* f.compact).toBe(true)
          }
          const parent = yield* capture(sessionID)
          if (origin === "fork") expect(parent.state.anchor.kind).toBe("bound")
          const created = origin === "fork" ? yield* sessions.fork({ sessionID })
            : yield* sessions.create({ location: Location.Ref.make({ directory: AbsolutePath.make("/project") }) })
          const sid = created.id
          expect(sid).not.toBe(sessionID)
          const oldLegacy = origin === "legacy import" ? yield* Effect.gen(function* () {
            yield* seedLegacy(sid)
            const before = yield* legacy(sid)
            expect(before.messages).toHaveLength(2); expect(before.parts).toHaveLength(3)
            expect(yield* SessionV2.SessionLegacyImport.run(db)).toBe(1)
            const once = yield* capture(sid)
            expect(yield* SessionV2.SessionLegacyImport.run(db)).toBe(0)
            expect(yield* capture(sid)).toEqual(once)
            expect(yield* legacy(sid)).toEqual(before)
            return before
          }) : undefined
          const copy = yield* capture(sid)
          expect(copy.rows.map((row) => [row.seq, row.type])).toEqual([[-2, "user"], [-1, "assistant"]])
          expect(copy.state.anchor.kind).toBe("none")
          expect(copy.pointer).toEqual(noPointer)
          expect(copy.events.some((event) => event.type === endedType)).toBe(false)
          expect(copy.events[0]).toMatchObject({ seq: 0, type: SessionEvent.Created.type + ".1" })
          expect(JSON.stringify(copy.rows)).toContain(rule)
          expect(JSON.stringify(copy.rows)).toContain(covered)
          if (origin === "fork") {
            expect(copy.rows.every((row) => !parent.rows.some((source) => source.id === row.id))).toBe(true)
            expect(copy.rows.map(({ data, type }) => ({ data: JSON.parse(data), type }))).toEqual(
              parent.rows.filter((row) => row.type !== "compaction").map(({ data, type }) => ({ data: JSON.parse(data), type })))
          } else {
            expect(copy.rows.map((row) => row.id)).toEqual(["msg_legacy001", "msg_legacy002"])
            expect(JSON.stringify(copy.rows)).toContain("LEGACY_TOOL_RESULT")
          }
          const id = SessionMessage.ID.create()
          const admitted = yield* sessions.prompt({ sessionID: sid, id, prompt: { text: localRule }, resume: false })
          expect(admitted.id).toBe(id)
          const runner = yield* SessionRunner.Service
          const ordinary = f.normal.length
          yield* runner.run({ sessionID: sid, force: true })
          expect(f.normal.length - ordinary).toBe(1)
          const before = yield* capture(sid)
          const ownerRow = before.rows.find((row) => row.id === id)
          expect(ownerRow?.seq).toBeGreaterThanOrEqual(0)
          expect(ownerRow?.type).toBe("user")
          expect(JSON.parse(ownerRow!.data).text).toBe(localRule)
          const input = yield* db.get<{ id: string; admitted: number; promoted: number }>(
            "select id,admitted_seq as admitted,promoted_seq as promoted from session_input where session_id='" + sid + "' and id='" + id + "'")
          expect(input).toMatchObject({ id, promoted: ownerRow!.seq })
          expect(input!.admitted).toBeLessThan(input!.promoted)
          const boundary = before.rows.at(-1)!
          expect(boundary.type).toBe("assistant"); expect(boundary.seq).toBeGreaterThan(ownerRow!.seq)
          const expected = audit(before.rows, sid)
          expect(expected.coverage.aliasHighWater).toEqual({ u: 2, a: 2, t: origin === "fork" ? 0 : 1 })
          expect(expected.coverage.count).toBe(origin === "fork" ? 4 : 5)
          const reserved = expected.refs.filter((ref) => ref.reservedAlias !== undefined)
          expect(reserved.map((ref) => ref.reservedAlias)).toEqual(origin === "fork" ? ["u1"] : ["u1", "t1"])
          expect(reserved[0]).toMatchObject({ seq: -2, messageID: copy.rows[0].id, sessionID: sid, kind: "other" })
          const owner = expected.refs.find((ref) => ref.alias === "u2")!
          expect(owner).toMatchObject({ messageID: admitted.id, sessionID: sid, kind: "human", seq: ownerRow!.seq })
          if (origin === "legacy import") {
            const copiedTool = (JSON.parse(copy.rows[1].data).content as Part[]).find((part) => part.type === "tool")!
            expect(reserved[1]).toMatchObject({ sessionID: sid, messageID: copy.rows[1].id, seq: -1, partID: copiedTool.id })
          }
          const dispatches = f.producers.length
          f.respond(() => {
            // The first complete reply deliberately cites the reserved historical owner.
            // Only a fresh, actually citable local owner may support the protected rule.
            const historical = f.producers.length - dispatches === 1
            return reply(JSON.stringify({
              now: { doing: "Recorded local work", next: "Wait for owner", src: ["a2"] },
              ops: [{ op: "add", section: "rules", fields: {
                kind: "must", rule: historical ? "Preserve copied rule" : "Keep report local", quote: historical ? rule : localRule,
              }, src: [historical ? "u1" : "u2"] }],
            }))
          })
          const accepted = yield* sessions.compact({ sessionID: sid })
          // Inspect the actual captured request outside the responder: if a
          // broken carrier made publication refuse, expose that mismatch, not
          // just the resulting false return value.
          for (const request of f.producers.slice(dispatches)) {
            const wire = carrier(request)
            expect(wire.prior).toBeNull()
            expect(wire.owner).toMatchObject({ inputID: admitted.id, outsideCut: false })
            expect(wire.boundary).toEqual({ messageID: boundary.id, seq: boundary.seq, src: ["a2"] })
            expect(wire.sources).toEqual(expected.visible)
            expect(wire.sources.some((source) => source.alias === "u1")).toBe(false)
            expect(JSON.stringify(wire)).not.toContain(rule)
            expect(JSON.stringify(wire)).not.toContain("LEGACY_TOOL_RESULT")
          }
          expect({ accepted, dispatches: f.producers.length - dispatches }).toEqual({ accepted: true, dispatches: 2 })
          const [first, correction] = f.producers.slice(dispatches)
          expect(correction.system[0].text).toBe(first.system[0].text +
            "\n\nRivet working memory correction v1: host rejected the prior reply with invalid-source." +
            " Re-read the same carrier and emit only a corrected JSON object; preserve protected items and exact evidence.")
          expect(first).toEqual({ ...correction, system: correction.system.map((part) => ({ ...part, text: first.system[0].text })) })
          const after = yield* capture(sid)
          expect(after.rows).toHaveLength(before.rows.length + 1)
          expect(before.rows).toEqual(after.rows.slice(0, before.rows.length))
          expect(before.events).toEqual(after.events.slice(0, before.events.length))
          expect(after.events.slice(before.events.length).map((event) => event.type)).toEqual([startedType, endedType])
          const anchor = after.state.anchor
          if (anchor.kind !== "bound") throw new Error("Missing native custody in local target")
          const artifact = anchor.checkpoint.artifact
          expect(artifact.sessionID).toBe(sid); expect(artifact.inputID).toBe(admitted.id)
          expect(artifact.coverage).toEqual(expected.coverage)
          expect(owner).toEqual(artifact.owner)
          expect(artifact.boundary).toEqual({ messageID: boundary.id, seq: boundary.seq })
          expect(artifact.protectedIDs).toEqual(["m1"])
          expect(artifact.items).toEqual([expect.objectContaining({
            id: "m1", section: "rules", fields: { kind: "must", rule: "Keep report local", quote: localRule },
            src: [owner], exact: { quote: { source: owner, field: "text", start: 0, end: localRule.length } },
          })])
          const assistant = expected.refs.find((ref) => ref.alias === "a2")!
          expect([assistant]).toEqual([...artifact.now.src])
          // Proof-only extras are absent: the active item and Now already hold this entire visible closure.
          expect(artifact.proofRefs).toEqual([])
          expect(artifact.retired).toEqual([])
          expect(artifact.inventory).toEqual([])
          const retained = [artifact.owner, ...artifact.now.src, ...artifact.items.flatMap((item) =>
            [...item.src, ...Object.values(item.exact)].map((ref) => "source" in ref ? ref.source : ref))]
          expect(retained.every((ref) => ref.sessionID === sid && ref.seq >= 0 && ["a2", "u2"].includes(ref.alias ?? ""))).toBe(true)
          expect(anchor.render).not.toContain(rule); expect(anchor.render).toContain(localRule)
          expect(after.pointer).toEqual({ wm_event_id: anchor.eventID, wm_message_id: anchor.row.id,
            wm_cut_seq: boundary.seq, wm_owner_message_id: id, wm_owner_seq: ownerRow!.seq })
          expect(yield* capture(sessionID)).toEqual(parent)
          if (oldLegacy) expect(yield* legacy(sid)).toEqual(oldLegacy)
          return { sid, after, parent, oldLegacy }
        }))
        const reopened = fixture({ auto: false, filename })
        await run(reopened, Effect.gen(function* () {
          yield* reopened.initialize
          expect(yield* capture(receipt.sid)).toEqual(receipt.after)
          expect(yield* capture(sessionID)).toEqual(receipt.parent)
          if (receipt.oldLegacy) expect(yield* legacy(receipt.sid)).toEqual(receipt.oldLegacy)
          expect(reopened.producers).toHaveLength(0)
          expect(reopened.normal).toHaveLength(0)
        }))
      } finally { await rm(directory, { recursive: true, force: true }) }
    }, 30_000)
})

import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Context, DateTime, Effect, Layer } from "effect"
import { LLMClient } from "@orchestra/llm"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { PermissionSaved } from "@orchestra/core/permission"
import { SessionCompaction, SessionEvent, SessionMessage, SessionV2, SessionWorkingMemoryHost } from "@orchestra/core/session"
import { SessionContextEpochTable } from "@orchestra/core/session/sql"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { ContinuityStrategy } from "../src/v2/strategy"
import { ContinuityTools } from "../src/v2/tools"
import { prepareNativeWorkingMemory } from "../src/v2/working-memory/native-adapter"
import { NATIVE_CAPS } from "../src/v2/working-memory/native-projection"
import { config, run, store } from "./fixture"

// The observer counts actual raw stored rows returned by SQLite; no mocked SQL result.
type Db = Database.Interface["db"]
type Compiled = { sql: string; params: readonly unknown[] }
function observeRows(db: Db, observe: (result: unknown) => void, observeBuilder: (builder: object) => void): Db {
  const wrap = <T extends object>(target: T): T => new Proxy(target, {
    get(original, key) {
      const method = Reflect.get(original, key, original)
      // SQLite's client is itself callable and owns unsafe(); preserve it for
      // EXPLAIN of the compiled statement rather than wrapping that property.
      if (key === "$client" || typeof method !== "function") return method
      if (key === "transaction") return (body: (tx: Db) => unknown, options?: unknown) =>
        Reflect.apply(method, original, [(tx: Db) => body(wrap(tx)), options])
      return (...args: unknown[]) => {
        const result: unknown = Reflect.apply(method, original, args)
        if (key === "all" || key === "get") {
          observeBuilder(original)
          if (!Effect.isEffect(result)) throw new Error("Expected actual query effect")
          return result.pipe(Effect.tap((value) => Effect.sync(() => observe(value))))
        }
        if (typeof result === "object" && result !== null &&
          ["from", "where", "all", "get", "execute"].some((name) => typeof Reflect.get(result, name) === "function"))
          return wrap(result)
        if (Effect.isEffect(result)) return result.pipe(Effect.tap((value) => Effect.sync(() => observe(value))))
        return result
      }
    },
  })
  return wrap(db)
}
const sid = Harness.sessionID
const id = (suffix: string) => SessionMessage.ID.make("msg_exact_recall_" + suffix)
const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'"
const created = DateTime.makeUnsafe(100)
const source = id("source")
const unrelated = id("unrelated")
const currentUser = SessionMessage.User.make({ id: source, type: "user", text: "EXACT_TARGET café 🐈", time: { created } })
const unrelatedUser = SessionMessage.User.make({ id: unrelated, type: "user", text: "UNREQUESTED", time: { created } })
const fixture = () => {
  let monitoring = false
  let rows: string[] = []
  let capturePlan = false
  let compiled: Compiled | undefined
  const actual = Database.layerFromPath(":memory:").pipe(Layer.flatMap((context) => {
    const db = Context.get(context, Database.Service)
    return Layer.succeed(Database.Service, { ...db, db: observeRows(db.db, (value) => {
      if (!monitoring) return
      for (const item of Array.isArray(value) ? value : [value]) {
        if (item && typeof item === "object" && "id" in item && typeof item.id === "string" &&
            "session_id" in item && "data" in item && "type" in item) rows.push(item.id)
      }
    }, (builder) => {
      if (!monitoring || !capturePlan) return
      const toSQL = Reflect.get(builder, "toSQL", builder)
      if (typeof toSQL !== "function") return
      const query = Reflect.apply(toSQL, builder, []) as Compiled
      if (query.sql.includes("event_aggregate_type_seq_idx") && query.sql.includes("union select")) compiled = query
    }) })
  }))
  const layer = Harness.layer({
    client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
      prepare: () => Effect.die("No provider transport"), generate: () => Effect.die("No auxiliary inference"),
      stream: () => { throw new Error("No provider inference") },
    })),
    models: SessionRunnerModel.layerWith(() => Effect.succeed(Harness.recoveryModel)),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({}))),
    realPermissions: true, config: Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed(config({
      compaction: { auto: false }, tool_output: { lean: { enabled: false } }, continuity: { enabled: true },
    })) })), systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    nodes: [PermissionSaved.node, ContinuityTools.toolsNode, ContinuityStrategy.stateNode, SessionCompaction.node],
    replacements: [[Database.node, actual], [SessionCompaction.node, ContinuityStrategy.node]],
  })
  const setPolicy = (allowed: boolean) => Effect.gen(function* () {
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = true; agent.mode = "primary"
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" },
          { action: ContinuityTools.RECALL, resource: "*", effect: allowed ? "allow" : "deny" }]
      })
      draft.default(AgentV2.defaultID)
    })
  })
  const setup = Effect.gen(function* () { yield* Harness.setup; yield* setPolicy(true) })
  const recall = (input: Record<string, unknown>, sessionID = sid, caller = source) => Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    rows = []
    monitoring = true
    const started = performance.now()
    const exit = yield* materialized.settle({ sessionID, agent: AgentV2.defaultID,
      assistantMessageID: caller, call: { type: "tool-call", id: "exact-recall", name: ContinuityTools.RECALL, input } }).pipe(Effect.exit)
    const elapsedMs = performance.now() - started
    monitoring = false
    if (exit._tag === "Failure") return yield* Effect.failCause(exit.cause)
    return { ...exit.value.result, rows: [...rows], elapsedMs }
  })
  return { run: run(layer), setup, recall, setPolicy, capturePlan: () => { capturePlan = true; compiled = undefined },
    capturedPlan: () => { capturePlan = false; return compiled } }
}

test("exact recall isolates only unrelated non-marker corruption", () => {
  const f = fixture()
  return f.run(Effect.gen(function* () {
    yield* f.setup
    const { db } = yield* Database.Service
    yield* store(currentUser, 1, sid)
    yield* store(unrelatedUser, 2, sid)
    const intact = yield* f.recall({ message_id: source })
    expect(intact.type).toBe("text")
    expect(JSON.parse(String(intact.value))).toMatchObject({ status: "found", source: { message_id: source } })
    expect(intact.rows).toEqual([source])
    yield* db.run(`update session_message set data=json_set(data,'$.text',42) where id=${literal(unrelated)}`)
    const outside = yield* f.recall({ message_id: source })
    expect(outside.type).toBe("text")
    expect(outside.value).toBe(intact.value)
    expect(outside.rows).toEqual([source])
    // Only explicit IDs get this isolation; existing history/alias consumers
    // continue to fail closed on a malformed full-history row.
    for (const input of [{ query: "EXACT_TARGET" }, { reference: "u1" }]) {
      const full = yield* f.recall(input)
      expect(full.type).toBe("error")
      expect(full.value).toBe("The stored history could not be read")
      expect(full.rows).toEqual([source, unrelated])
    }
    yield* db.run(`update session_message set data=json_set(data,'$.text','UNREQUESTED') where id=${literal(unrelated)}`)
    yield* db.run(`update session_message set data=json_set(data,'$.text',42) where id=${literal(source)}`)
    const target = yield* f.recall({ message_id: source })
    expect(target.type).toBe("error")
    expect(target.value).toBe("The stored history could not be read")
    expect(target.rows).toEqual([source])
    yield* db.run(`update session_message set data=json_set(data,'$.text',${literal(currentUser.text)}) where id=${literal(source)}`)
    // Synthetic copied plain marker with schema-valid but host-invalid identity.
    const invalid = SessionMessage.ID.make("msg_" + "x".repeat(157))
    yield* store(SessionMessage.Compaction.make({ id: invalid, type: "compaction", summary: "legacy", recent: "",
      reason: "manual", time: { created: DateTime.makeUnsafe(1) } }), -1, sid)
    const inventory = yield* f.recall({ message_id: source })
    expect(inventory.type).toBe("error")
    expect(inventory.value).toBe("The stored history could not be read")
    expect(inventory.rows).toEqual([source, invalid])
    const noTarget = yield* f.recall({ message_id: id("absent") })
    expect(noTarget.type).toBe("error")
    expect(noTarget.rows).toEqual([invalid])
    yield* db.run(`delete from session_message where id=${literal(invalid)}`)
    const restored = yield* f.recall({ message_id: source })
    expect(restored.value).toBe(intact.value)
    expect(restored.rows).toEqual([source])
    console.log("RIVET_EXACT_CANDIDATE_CORRUPTION", JSON.stringify({ intact: intact.type, unrelated: outside.type, target: target.type,
      inventory: inventory.type, restored: restored.value === intact.value, rows: [intact.rows.length, outside.rows.length, target.rows.length, inventory.rows.length, restored.rows.length] }))
  }))
}, 30000)

const digest = (value: string) => createHash("sha256").update(value).digest("hex")
const assistant = SessionMessage.Assistant.make({ id: id("assistant"), type: "assistant", agent: "build",
  model: { id: ModelV2.ID.make("m"), providerID: ProviderV2.ID.make("fake") }, time: { created },
  content: [{ type: "text", id: "txt_exact", text: "Retained literal résumé" },
    { type: "tool", id: "call_exact", name: "read", time: { created }, state: { status: "completed",
      input: { path: "/synthetic/exact" }, structured: {}, content: [
        { type: "file", mime: "image/png", uri: "data:image/png;base64,AAAA" },
        { type: "text", text: "café 🐈 & <literal>\r\n".repeat(450) + "data: literal remains exact" },
      ] } }] })
const addRows = (db: Db, start: number, end: number, negative = false) => db.run(`WITH RECURSIVE series(n) AS (
  SELECT ${start} UNION ALL SELECT n+1 FROM series WHERE n < ${end})
  INSERT INTO session_message(id,session_id,type,seq,time_created,time_updated,data)
  SELECT 'msg_exact_history_'||n, ${literal(sid)}, 'user', ${negative ? '-n' : 'n'}, 100, 100,
  json_object('text', lower(hex(zeroblob(3270))), 'time', json_object('created',100)) FROM series`)

test("exact message and tool-part retrieval retain pages on long histories", () => {
  const f = fixture()
  return f.run(Effect.gen(function* () {
    yield* f.setup
    const { db } = yield* Database.Service
    yield* store(assistant, 1, sid)
    yield* addRows(db, 2, 100)
    const foreign = SessionV2.ID.make("ses_exact_recall_foreign")
    yield* Harness.insertSession(foreign)
    const foreignID = id("foreign")
    yield* store(SessionMessage.User.make({ id: foreignID, type: "user", text: "FOREIGN_ONLY", time: { created } }), 1, foreign)
    const part = { message_id: assistant.id, part_id: "call_exact", limit: 2400 }
    const pageResult = (input: Record<string, unknown>, expectedRows: number) => Effect.gen(function* () {
      const got = yield* f.recall(input)
      expect(got.type).toBe("text")
      expect(got.rows).toHaveLength(expectedRows)
      expect(got.rows).toContain(assistant.id)
      expect(got.rows).not.toContain(foreignID)
      expect(Buffer.byteLength(String(got.value))).toBeLessThanOrEqual(8000)
      return { raw: String(got.value), page: JSON.parse(String(got.value)), ms: got.elapsedMs, rawRows: got.rows.length }
    })
    const initial = yield* pageResult(part, 1)
    expect(initial.page).toMatchObject({ status: "found", extent: "stored_json_metadata", media_omitted: true, complete: false, offset_unit: "utf16_code_units" })
    let full = initial.page.content as string
    let page = initial.page
    let pageCount = 1
    while (!page.complete) {
      expect(page.next_offset).toBe(full.length)
      expect(pageCount++).toBeLessThan(20)
      page = (yield* pageResult({ ...part, offset: page.next_offset }, 1)).page
      full += page.content
    }
    expect(full.length).toBe(page.total_chars)
    expect(JSON.parse(full).state.content).toEqual([
      { type: "file", mime: "image/png", uri: "[inline media omitted]" },
      { type: "text", text: "café 🐈 & <literal>\r\n".repeat(450) + "data: literal remains exact" },
    ])
    const whole = yield* pageResult({ message_id: assistant.id, limit: 1000 }, 1)
    expect(whole.page).toMatchObject({ status: "found", extent: "stored_json_metadata", media_omitted: true })
    const overflow = yield* pageResult({ ...part, offset: 1000000 }, 1)
    expect(overflow.page).toMatchObject({ status: "unavailable", reason: "offset_out_of_range" })
    const measure = (size: number) => Effect.gen(function* () {
      const warm = yield* pageResult(part, 1)
      expect(warm.raw).toBe(initial.raw)
      const samples: number[] = []
      for (let i = 0; i < 3; i++) {
        const result = yield* pageResult(part, 1)
        expect(result.raw).toBe(initial.raw)
        samples.push(result.ms)
      }
      const physical = yield* db.get<{ rows: number; bytes: number }>(`select count(*) as rows, total(length(cast(data as blob))) as bytes from session_message where session_id=${literal(sid)}`)
      expect(physical?.rows).toBe(size)
      console.log("RIVET_EXACT_SCALE", JSON.stringify({ ...physical, rawRowsPerCall: warm.rawRows, samples, pageSha256: digest(initial.raw),
        reconstructedSha256: digest(full), wholePageSha256: digest(whole.raw), overflowSha256: digest(overflow.raw), pageCount }))
    })
    yield* measure(100)
    yield* addRows(db, 101, 10100)
    yield* measure(10100)
    const plan = yield* db.all<{ detail: string }>(`explain query plan select * from session_message where session_id=${literal(sid)} and id=${literal(assistant.id)}`)
    expect(plan.some((row) => row.detail.includes("SEARCH") && row.detail.includes("id=?"))).toBe(true)
    console.log("RIVET_EXACT_PK_PLAN", JSON.stringify(plan))
    // Observe the generated, parameterized misprojected-marker query from
    // the actual recall (outside timing), then explain that exact SQL.
    f.capturePlan()
    expect((yield* pageResult(part, 1)).raw).toBe(initial.raw)
    const captured = f.capturedPlan()
    if (!captured) return yield* Effect.die("Missing actual physical marker selection SQL")
    const markerPlan = yield* db.$client.unsafe<{ detail: string }>("EXPLAIN QUERY PLAN " + captured.sql, captured.params)
    expect(markerPlan.some((row) => row.detail.includes("event_aggregate_type_seq_idx"))).toBe(true)
    expect(markerPlan.some((row) => row.detail.includes("session_message_session_seq_idx"))).toBe(true)
    expect(markerPlan.some((row) => /SEARCH m USING INDEX .*\(id=\?\)/.test(row.detail))).toBe(true)
    expect(markerPlan.some((row) => row.detail.includes("session_message_session_seq_idx") && row.detail.includes("seq<?"))).toBe(true)
    expect(markerPlan.some((row) => /^SCAN (?:session_message|m|e)(?:\s|$)|^SEARCH (?:session_message|m) .*\(session_id=\?\)$/.test(row.detail))).toBe(false)
    console.log("RIVET_EXACT_PHYSICAL_PLAN", JSON.stringify(markerPlan))
    for (const messageID of [foreignID, id("missing"), "not-a-message-id"]) {
      const missing = yield* f.recall({ message_id: messageID })
      expect(missing.type).toBe("text")
      expect(JSON.parse(String(missing.value))).toEqual({ status: "unavailable", source: { message_id: messageID }, reason: "missing" })
      expect(missing.rows).toHaveLength(0)
      expect(missing.rows).not.toContain(foreignID)
    }
    const badPart = yield* f.recall({ message_id: assistant.id, part_id: "missing-part" })
    expect(JSON.parse(String(badPart.value))).toMatchObject({ status: "unavailable", reason: "missing" })
    expect(badPart.rows).toEqual([assistant.id])
    yield* f.setPolicy(false)
    const revoked = yield* f.recall(part)
    expect(revoked.type).toBe("error")
    expect(revoked.value).toBe("Permission for context_recall was not granted")
    expect(revoked.rows).toEqual([])
    yield* f.setPolicy(true)
    const restored = yield* pageResult(part, 1)
    expect(restored.raw).toBe(initial.raw)
  }))
}, 30000)

test("compaction marker inventory and physical legacy identity remain fail-closed", () => {
  const f = fixture()
  return f.run(Effect.gen(function* () {
    yield* f.setup
    const { db } = yield* Database.Service
    const events = yield* EventV2.Service
    const prompt = { sessionID: sid, messageID: source, timestamp: created, prompt: { text: currentUser.text }, delivery: "steer" as const }
    yield* events.publish(SessionEvent.PromptAdmitted, prompt)
    yield* events.publish(SessionEvent.Prompted, prompt)
    const legacy = id("legacy")
    yield* events.publish(SessionEvent.Compaction.Ended, { sessionID: sid, messageID: legacy, timestamp: created,
      text: "Physical legacy marker", recent: "", reason: "manual" })
    const original = yield* f.recall({ message_id: source })
    const historical = yield* f.recall({ message_id: legacy })
    expect(original.type).toBe("text")
    expect(JSON.parse(String(historical.value))).toMatchObject({ status: "found", extent: "historical_summary" })
    expect(original.rows).toEqual([source, legacy])
    expect(historical.rows).toEqual([legacy])
    // A schema-invalid unrelated marker blocked all old explicit recall. The
    // new non-marker corruption isolation MUST NOT isolate this marker failure.
    yield* db.run(`update session_message set data=json_set(data,'$.summary',42) where id=${literal(legacy)}`)
    const malformed = yield* f.recall({ message_id: source })
    expect(malformed.type).toBe("error")
    expect(malformed.value).toBe("The stored history could not be read")
    expect(malformed.rows).toEqual([source, legacy])
    // A schema-valid but physically mismatched v1 projection is not recall evidence.
    yield* db.run(`update session_message set data=json_set(data,'$.summary','different valid text') where id=${literal(legacy)}`)
    const mismatched = yield* f.recall({ message_id: legacy })
    expect(JSON.parse(String(mismatched.value))).toMatchObject({ status: "unavailable", reason: "missing" })
    yield* db.run(`update session_message set data=json_set(data,'$.summary','Physical legacy marker') where id=${literal(legacy)}`)
    const restored = yield* f.recall({ message_id: legacy })
    expect(restored.value).toBe(historical.value)
    expect(restored.rows).toEqual([legacy])
    const stripped = id("stripped")
    yield* events.publish(SessionEvent.Compaction.EndedV2, { sessionID: sid, messageID: stripped, timestamp: created,
      text: "Typed version cannot be plain evidence", recent: "", reason: "manual" })
    const unavailable = yield* f.recall({ message_id: stripped })
    expect(JSON.parse(String(unavailable.value))).toMatchObject({ status: "unavailable", reason: "missing" })
    const sourceAfter = yield* f.recall({ message_id: source })
    expect(sourceAfter.value).toBe(original.value)
    expect(sourceAfter.rows).toEqual([source, legacy, stripped])
    expect(unavailable.rows).toEqual([stripped, legacy])
    console.log("RIVET_EXACT_PHYSICAL_MARKERS", JSON.stringify({ malformed: malformed.type, mismatch: JSON.parse(String(mismatched.value)).status,
      stripped: JSON.parse(String(unavailable.value)).status, restored: restored.value === historical.value, sourceStable: sourceAfter.value === original.value,
      rawRows: [original.rows.length, historical.rows.length, malformed.rows.length, mismatched.rows.length, restored.rows.length, unavailable.rows.length, sourceAfter.rows.length] }))
  }))
}, 30000)

test("an unrelated corrupt native typed checkpoint still refuses direct recall", () => {
  const f = fixture()
  return f.run(Effect.gen(function* () {
    yield* f.setup
    const database = yield* Database.Service
    const { db } = database
    const events = yield* EventV2.Service
    yield* db.insert(SessionContextEpochTable).values({ session_id: sid, baseline: "Native baseline", baseline_seq: 0, snapshot: {} }).run()
    const prompt = { sessionID: sid, messageID: source, timestamp: created, prompt: { text: currentUser.text }, delivery: "steer" as const }
    yield* events.publish(SessionEvent.PromptAdmitted, prompt)
    yield* events.publish(SessionEvent.Prompted, prompt)
    const messageID = id("typed_source")
    const start = yield* events.publish(SessionEvent.Step.Started, { sessionID: sid, assistantMessageID: messageID,
      timestamp: created, agent: AgentV2.defaultID, model: { id: ModelV2.ID.make("m"), providerID: ProviderV2.ID.make("fake") } })
    yield* events.publish(SessionEvent.Text.Started, { sessionID: sid, assistantMessageID: messageID, timestamp: created, textID: "visible" })
    yield* events.publish(SessionEvent.Text.Ended, { sessionID: sid, assistantMessageID: messageID, timestamp: created, textID: "visible", text: "Observed synthetic diagnostic" })
    yield* events.publish(SessionEvent.Step.Ended, { sessionID: sid, assistantMessageID: messageID, timestamp: created, finish: "stop", cost: 0,
      tokens: { input: 12, output: 3, reasoning: 0, cache: { read: 0, write: 0 } } })
    const prepared = yield* prepareNativeWorkingMemory(db, { sessionID: sid, resolvedAgentID: AgentV2.defaultID,
      boundary: { messageID, seq: start.durable!.seq }, caps: NATIVE_CAPS })
    const applied = prepared.apply(JSON.stringify({ now: { doing: "Inspect observed work", next: "Verify status", src: ["a1"] },
      ops: [{ op: "add", section: "findings", fields: { finding: "Diagnostic hypothesis", why: "Assistant reported an observation",
        status: "hypothesis", check: "Independently inspect the underlying diagnostic source" }, src: ["a1"] }] }))
    if (!applied.ok) return yield* Effect.die("Actual working-memory reducer refused: " + applied.reason)
    const result = yield* SessionWorkingMemoryHost.commit(database, events, applied.commitInput("manual"))
    if (result.anchor.kind !== "bound") return yield* Effect.die("Expected actual bound .2 checkpoint")
    const typed = result.anchor.pointer.messageID
    const old = yield* db.get<{ data: string; seq: number }>(`select data,seq from session_message where id=${literal(typed)}`)
    if (!old || typeof old.data !== "string" || !Number.isSafeInteger(old.seq)) return yield* Effect.die("Missing physical checkpoint row")
    expect(JSON.parse(old.data).workingMemory).toBeDefined()
    const original = yield* f.recall({ message_id: messageID })
    expect(original.type).toBe("text")
    expect(JSON.parse(String(original.value))).toMatchObject({ status: "found", source: { message_id: messageID } })
    expect(original.rows).toEqual([messageID, typed])
    const hidden = yield* f.recall({ message_id: typed })
    expect(JSON.parse(String(hidden.value))).toMatchObject({ status: "unavailable", reason: "missing" })
    expect(hidden.rows).toEqual([typed])
    yield* db.run(`update session_message set data=json_set(data,'$.workingMemory',42) where id=${literal(typed)}`)
    const unrelatedTyped = yield* f.recall({ message_id: messageID })
    expect(unrelatedTyped.type).toBe("error")
    expect(unrelatedTyped.value).toBe("The stored history could not be read")
    expect(unrelatedTyped.rows).toEqual([messageID, typed])
    const corruptTarget = yield* f.recall({ message_id: typed })
    expect(corruptTarget.type).toBe("error")
    expect(corruptTarget.value).toBe("The stored history could not be read")
    expect(corruptTarget.rows).toEqual([typed])
    yield* db.run(`update session_message set data=${literal(old.data)} where id=${literal(typed)}`)
    const restored = yield* f.recall({ message_id: messageID })
    expect(restored.value).toBe(original.value)
    expect(restored.rows).toEqual([messageID, typed])
    expect((yield* f.recall({ message_id: typed })).value).toBe(hidden.value)
    // Physical .2 custody remains a marker for this integrity check even if
    // the projected type was corrupted into an ordinary message type.
    yield* db.run(`update session_message set type='user' where id=${literal(typed)}`)
    const retyped = yield* f.recall({ message_id: messageID })
    expect(retyped.type).toBe("error")
    expect(retyped.value).toBe("The stored history could not be read")
    expect(retyped.rows).toEqual([messageID, typed])
    // Even if the projected seq is also altered, the durable event's exact
    // messageID still associates this raw row with a physical marker.
    yield* db.run(`update session_message set seq=1000000 where id=${literal(typed)}`)
    const retypedMoved = yield* f.recall({ message_id: messageID })
    expect(retypedMoved.type).toBe("error")
    expect(retypedMoved.value).toBe("The stored history could not be read")
    expect(retypedMoved.rows).toEqual([messageID, typed])
    yield* db.run(`update session_message set type='compaction',seq=${old.seq} where id=${literal(typed)}`)
    expect((yield* f.recall({ message_id: messageID })).value).toBe(original.value)
    console.log("RIVET_EXACT_TYPED_CORRUPTION", JSON.stringify({ physicalVersion: 2, sourceStable: restored.value === original.value,
      unrelatedTyped: unrelatedTyped.type, corruptTarget: corruptTarget.type, retyped: retyped.type, retypedMoved: retypedMoved.type,
      rawRows: [original.rows.length, hidden.rows.length, unrelatedTyped.rows.length, corruptTarget.rows.length, restored.rows.length] }))
  }))
}, 30000)

// Native fork/import deliberately regenerate or retain negative physical rows
// without local Ended events. No synthetic positive-sequence event stands in
// for that custody in this test.
const importedMarker = (db: Db, sessionID: SessionV2.ID) => Effect.gen(function* () {
  const asked = (name: string, created: number) => ({ id: id(name), role: "user", time: { created },
    agent: "build", model: { providerID: "p", modelID: "m" } })
  const target = asked("import_target", 1000), marker = asked("import_marker", 2000), other = asked("import_other", 4000)
  const answer = { id: id("import_answer"), role: "assistant", parentID: marker.id, time: { created: 3000, completed: 3500 },
    modelID: "m", providerID: "p", mode: "build", agent: "build", path: { cwd: "/project", root: "/project" }, summary: true,
    cost: 0, tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } }, finish: "stop" }
  for (const { id: messageID, ...data } of [target, marker, answer, other]) yield* db.run(`insert into message(id,session_id,time_created,time_updated,data)
    values(${literal(messageID)},${literal(sessionID)},${data.time.created},0,${literal(JSON.stringify(data))})`)
  const parts = [
    { id: "prt_import_target", messageID: target.id, data: { type: "text", text: currentUser.text } },
    { id: "prt_import_marker", messageID: marker.id, data: { type: "compaction", auto: false } },
    { id: "prt_import_answer", messageID: answer.id, data: { type: "text", text: "Copied compaction summary" } },
    { id: "prt_import_other", messageID: other.id, data: { type: "text", text: "UNREQUESTED" } },
  ]
  for (const part of parts) yield* db.run(`insert into part(id,session_id,message_id,time_created,time_updated,data)
    values(${literal(part.id)},${literal(sessionID)},${literal(part.messageID)},0,0,${literal(JSON.stringify(part.data))})`)
  expect(yield* SessionV2.SessionLegacyImport.run(db)).toBe(1)
})
for (const origin of ["fork", "import"] as const) test("exact recall refuses a physically copied retyped legacy marker: " + origin, () => {
  const f = fixture()
  return f.run(Effect.gen(function* () {
    yield* f.setup
    const { db } = yield* Database.Service
    let copied: SessionV2.ID
    if (origin === "fork") {
      const events = yield* EventV2.Service
      const prompt = { sessionID: sid, messageID: source, timestamp: created, prompt: { text: currentUser.text }, delivery: "steer" as const }
      yield* events.publish(SessionEvent.PromptAdmitted, prompt)
      yield* events.publish(SessionEvent.Prompted, prompt)
      yield* events.publish(SessionEvent.Compaction.Ended, { sessionID: sid, messageID: id("fork_marker"), timestamp: created,
        text: "Copied compaction summary", recent: "", reason: "manual" })
      const later = { ...prompt, messageID: unrelated, timestamp: DateTime.makeUnsafe(200), prompt: { text: "UNREQUESTED" } }
      yield* events.publish(SessionEvent.PromptAdmitted, later)
      yield* events.publish(SessionEvent.Prompted, later)
      copied = (yield* (yield* SessionV2.Service).fork({ sessionID: sid })).id
    } else {
      copied = SessionV2.ID.make("ses_exact_imported")
      yield* Harness.insertSession(copied)
      yield* importedMarker(db, copied)
    }
    const raw = yield* db.all<{ id: string; seq: number; type: string; data: string }>(`select id,seq,type,data from session_message where session_id=${literal(copied)} order by seq`)
    expect(raw.map((row) => [row.seq, row.type])).toEqual([[-3, "user"], [-2, "compaction"], [-1, "user"]])
    const target = raw[0]!, marker = raw[1]!, other = raw[2]!
    if (origin === "fork") expect(raw.every((row) => ![source, id("fork_marker"), unrelated].includes(row.id as SessionMessage.ID))).toBe(true)
    const ended = yield* db.get<{ count: number }>(`select count(*) as count from event where aggregate_id=${literal(copied)} and type glob 'session.next.compaction.ended.*'`)
    expect(ended?.count).toBe(0)
    expect(JSON.parse(marker.data)).toMatchObject({ summary: "Copied compaction summary", reason: "manual" })
    const recall = (messageID: string) => f.recall({ message_id: messageID }, copied, SessionMessage.ID.make(target.id))
    const intact = yield* recall(target.id)
    expect(intact.type).toBe("text")
    expect(JSON.parse(String(intact.value))).toMatchObject({ status: "found", source: { message_id: target.id } })
    expect(intact.rows).toEqual([target.id, marker.id])
    const historical = yield* recall(marker.id)
    expect(JSON.parse(String(historical.value))).toMatchObject({ status: "found", extent: "historical_summary" })
    expect(historical.rows).toEqual([marker.id])
    // Valid ordinary copied row may have marker words in nested metadata.
    // Corrupt its text after adding those words: ordinary corruption isolation
    // must still apply, and only genuine top-level marker shapes are candidates.
    yield* db.run(`update session_message set data=json_set(data,'$.metadata',json_object('summary','ordinary metadata','recent','ordinary metadata','reason','ordinary metadata','workingMemory','ordinary metadata')) where id=${literal(other.id)}`)
    const nestedValid = yield* recall(target.id)
    expect(nestedValid.value).toBe(intact.value)
    expect(nestedValid.rows).toEqual([target.id, marker.id])
    yield* db.run(`update session_message set data=json_set(data,'$.text',42) where id=${literal(other.id)}`)
    const nestedCorrupt = yield* recall(target.id)
    expect(nestedCorrupt.value).toBe(intact.value)
    expect(nestedCorrupt.rows).toEqual([target.id, marker.id])
    // Top-level marker-like schema field plus invalid ordinary text is an
    // ambiguous copied record, unlike the proven nested-metadata case.
    yield* db.run(`update session_message set data=json_set(data,'$.summary','ambiguous marker signature') where id=${literal(other.id)}`)
    const ambiguous = yield* recall(target.id)
    expect(ambiguous.type).toBe("error")
    expect(ambiguous.value).toBe("The stored history could not be read")
    expect(ambiguous.rows).toEqual([target.id, marker.id, other.id])
    // A syntactically unparseable negative payload cannot establish that it is
    // an ordinary non-marker. Preserve the old refusal; no bytes are invented.
    yield* db.run(`update session_message set data='{' where id=${literal(other.id)}`)
    const unparseable = yield* recall(target.id).pipe(Effect.exit)
    if (unparseable._tag === "Success") expect(unparseable.value.type).toBe("error")
    else expect(unparseable._tag).toBe("Failure")
    yield* db.run(`update session_message set data=${literal(other.data)} where id=${literal(other.id)}`)
    // Cold A/B: syntactically valid JSON that is not an object, and an
    // unknown projected discriminator, are not known ordinary copied objects.
    // Check the unchanged full-history query and the addressed corrupt row
    // alongside the unrelated ID, then restore the source before each case.
    const ambiguities = [
      { name: "null", type: "user", data: "null" },
      { name: "array", type: "user", data: "[]" },
      { name: "number", type: "user", data: "42" },
      { name: "string", type: "user", data: JSON.stringify("ordinary-looking scalar") },
      { name: "boolean", type: "user", data: "true" },
      { name: "unknown-type", type: "damaged_type", data: other.data },
    ]
    const observations = []
    for (const entry of ambiguities) {
      yield* db.run(`update session_message set type=${literal(entry.type)},data=${literal(entry.data)} where id=${literal(other.id)}`)
      const reference = yield* f.recall({ query: "EXACT_TARGET" }, copied, SessionMessage.ID.make(target.id))
      expect(reference.type).toBe("error")
      expect(reference.value).toBe("The stored history could not be read")
      const damagedTarget = yield* recall(other.id)
      expect(damagedTarget.type).toBe("error")
      expect(damagedTarget.value).toBe("The stored history could not be read")
      const validTarget = yield* recall(target.id)
      observations.push({ name: entry.name, reference: reference.type, damagedTarget: damagedTarget.type,
        validTarget: validTarget.type, sameRefusal: validTarget.value === reference.value, rows: validTarget.rows })
      yield* db.run(`update session_message set type='user',data=${literal(other.data)} where id=${literal(other.id)}`)
      expect((yield* recall(target.id)).value).toBe(intact.value)
    }
    console.log("RIVET_EXACT_COPY_AMBIGUITIES", JSON.stringify({ origin, observations }))
    expect(observations).toEqual(ambiguities.map(({ name }) => ({ name, reference: "error", damagedTarget: "error",
      validTarget: "error", sameRefusal: true, rows: [target.id, marker.id, other.id] })))
    // Cold counterexample: only the copied marker's projected type changed.
    yield* db.run(`update session_message set type='user' where id=${literal(marker.id)}`)
    const retyped = yield* recall(target.id)
    expect(retyped.type).toBe("error")
    expect(retyped.value).toBe("The stored history could not be read")
    expect(retyped.rows).toEqual([target.id, marker.id])
    const retypedTarget = yield* recall(marker.id)
    expect(retypedTarget.type).toBe("error")
    expect(retypedTarget.rows).toEqual([marker.id])
    // Partial marker-payload damage still leaves evidence of its copied shape.
    yield* db.run(`update session_message set data=json_remove(data,'$.summary','$.recent') where id=${literal(marker.id)}`)
    const partial = yield* recall(target.id)
    expect(partial.type).toBe("error")
    expect(partial.rows).toEqual([target.id, marker.id])
    yield* db.run(`update session_message set type='compaction',data=${literal(marker.data)} where id=${literal(marker.id)}`)
    expect((yield* recall(target.id)).value).toBe(intact.value)
    expect((yield* recall(marker.id)).value).toBe(historical.value)
    console.log("RIVET_EXACT_COPIED_MARKER", JSON.stringify({ origin, negativeRows: raw.length, localEnded: ended?.count,
      nestedOrdinaryCorrupt: nestedCorrupt.type, ambiguous: ambiguous.type, unparseable: unparseable._tag, retyped: retyped.type, partial: partial.type, historical: JSON.parse(String(historical.value)).extent }))
  }))
}, 30000)

test("large synthetic copied range scans scalar shape without materializing unrelated payloads", () => {
  const f = fixture()
  return f.run(Effect.gen(function* () {
    yield* f.setup
    const { db } = yield* Database.Service
    yield* store(assistant, -1, sid)
    yield* addRows(db, 2, 100, true)
    const input = { message_id: assistant.id, part_id: "call_exact", limit: 2400 }
    const original = yield* f.recall(input)
    expect(original.type).toBe("text")
    expect(original.rows).toEqual([assistant.id])
    expect(JSON.parse(String(original.value))).toMatchObject({ status: "found", extent: "stored_json_metadata", complete: false })
    const sample = (size: number) => Effect.gen(function* () {
      const physical = yield* db.get<{ rows: number; bytes: number }>(`select count(*) as rows,total(length(cast(data as blob))) as bytes from session_message where session_id=${literal(sid)} and seq<0`)
      expect(physical?.rows).toBe(size)
      const warm = yield* f.recall(input)
      expect(warm.value).toBe(original.value)
      expect(warm.rows).toEqual([assistant.id])
      const samples: number[] = []
      for (let i = 0; i < 3; i++) {
        const read = yield* f.recall(input)
        expect(read.rows).toEqual([assistant.id])
        expect(read.value).toBe(original.value)
        samples.push(read.elapsedMs)
      }
      console.log("RIVET_EXACT_NEGATIVE_SCALE", JSON.stringify({ ...physical, rawRowsPerCall: warm.rows.length, samples,
        pageSha256: digest(String(original.value)), note: "negative indexed range examines JSON payload shape in SQLite; raw rows are separate" }))
    })
    yield* sample(100)
    yield* addRows(db, 101, 10100, true)
    yield* sample(10100)
  }))
}, 30000)

import { expect, test } from "bun:test"
import path from "node:path"
import { DateTime, Effect } from "effect"
import { eq, sql } from "drizzle-orm"
import { Database } from "@orchestra/core/database/database"
import { migrations } from "@orchestra/core/database/migration.gen"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { workingMemoryProgressIndex, workingMemoryProgressKey, workingMemoryProgressPredicate } from "@orchestra/core/event/sql"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionWorkingMemoryHost } from "@orchestra/core/session"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionProjector } from "@orchestra/core/session/projector"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionContextEpochTable, SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { tmpdir } from "./fixture/tmpdir"
import { workingMemoryMalformedSequenceIndex, workingMemoryMalformedSequencePredicate } from "../src/session/working-memory-fence"

const sessionID = SessionSchema.ID.make("ses_wm_reopen")
const messageID = SessionMessage.ID.make("msg_wm_reopen_input")
const pointerFields = ["wm_event_id", "wm_message_id", "wm_cut_seq", "wm_owner_message_id", "wm_owner_seq"] as const
const allFields = [...pointerFields, "wm_revision"]
const layer = (filename: string) => AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node, SessionProjector.node]),
  [[Database.node, Database.layerFromPath(filename)]])
const run = <A, E>(filename: string, body: Effect.Effect<A, E, Database.Service | EventV2.Service>) =>
  Effect.runPromise(body.pipe(Effect.provide(layer(filename)), Effect.scoped))
type Db = Database.Interface["db"]
type Scratch = import("bun:sqlite").Database
// The production Effect scope must fully close before deliberately changing
// its schema. Mutate only this exact owned scratch database on an independent
// connection, and close it before exercising the real production reopen.
async function scratch<A>(filename: string, use: (db: Scratch) => A): Promise<A> {
  const sqlite = await import("bun:sqlite")
  const db = new sqlite.Database(filename, { create: false, readwrite: true })
  try { return use(db) }
  finally { db.close(true) }
}
const triggerDefinitions = (db: Db) => db.all<{ name: string; sql: string }>(sql`
  select name, sql from sqlite_master where type = 'trigger' and name glob 'rivet_wm_*' order by name`)
const columns = (db: Db) => db.all<{ name: string }>(sql`select name from pragma_table_info('session') where name glob 'wm_*' order by name`)
const queryPlan = (db: Db, depth: 1 | 2 | 3) => db.all<{ detail: string }>(sql`
  explain query plan select p.id from event p indexed by ${sql.raw(workingMemoryProgressIndex)}
    where p.aggregate_id = ${sessionID} and ${sql.raw(workingMemoryProgressPredicate("p"))}
      ${sql.join([
        sql`and (${sql.raw(workingMemoryProgressKey("p","child"))}) = 'ses_child'`,
        sql`and (${sql.raw(workingMemoryProgressKey("p","assistant"))}) = 'msg_parent'`,
        sql`and (${sql.raw(workingMemoryProgressKey("p","call"))}) = 'call_parent'`,
      ].slice(0, depth), sql` `)}`)
const assertSelective = (plan: readonly { detail: string }[], expressions: number) => {
  const lookup = plan.find((row) => row.detail.includes(workingMemoryProgressIndex))
  expect(lookup?.detail).toContain("SEARCH")
  expect(lookup?.detail).toContain("aggregate_id=?")
  expect((lookup?.detail.match(/<expr>=\?/g) ?? []).length).toBe(expressions)
}
const integrityPlan = (db: Db) => db.all<{ detail: string }>(sql`
  explain query plan select 1 from session_message m indexed by ${sql.raw(workingMemoryMalformedSequenceIndex)}
    where m.session_id = ${sessionID} and ${sql.raw(workingMemoryMalformedSequencePredicate("m"))}`)
const deltaPlan = (db: Db) => db.all<{ detail: string }>(sql`
  explain query plan select m.id from session_message m indexed by session_message_session_seq_idx
    where m.session_id = ${sessionID} and m.seq > 10 and m.seq <= 20 order by m.seq`)
const assertIntegrityAndDeltaPlans = (integrity: readonly { detail: string }[], delta: readonly { detail: string }[]) => {
  const check = integrity.find((row) => row.detail.includes(workingMemoryMalformedSequenceIndex))
  expect(check?.detail).toContain("SEARCH")
  expect(check?.detail).toContain("session_id=?")
  const range = delta.find((row) => row.detail.includes("session_message_session_seq_idx"))
  expect(range?.detail).toContain("SEARCH")
  expect(range?.detail).toContain("session_id=?")
  expect(range?.detail).toMatch(/seq\s*>\s*=?\s*\?/)
  expect(range?.detail).toMatch(/seq\s*<\s*=?\s*\?/)
}
const assertIntegrityAndDelta = Effect.fnUntraced(function* (db: Db) {
  const integrity = yield* integrityPlan(db)
  const delta = yield* deltaPlan(db)
  assertIntegrityAndDeltaPlans(integrity, delta)
})
const scratchProgressPlan = (db: Scratch, depth: 1 | 2 | 3) => db.query<{ detail: string }, [string]>(`
  explain query plan select p.id from event p indexed by ${workingMemoryProgressIndex}
    where p.aggregate_id = ? and ${workingMemoryProgressPredicate("p")}
    ${[
      `and (${workingMemoryProgressKey("p", "child")}) = 'ses_child'`,
      `and (${workingMemoryProgressKey("p", "assistant")}) = 'msg_parent'`,
      `and (${workingMemoryProgressKey("p", "call")}) = 'call_parent'`,
    ].slice(0, depth).join(" ")}`).all(sessionID)
const scratchIntegrityAndDelta = (db: Scratch) => assertIntegrityAndDeltaPlans(
  db.query<{ detail: string }, [string]>(`explain query plan select 1 from session_message m indexed by ${workingMemoryMalformedSequenceIndex}
    where m.session_id = ? and ${workingMemoryMalformedSequencePredicate("m")}`).all(sessionID),
  db.query<{ detail: string }, [string]>(`explain query plan select m.id from session_message m indexed by session_message_session_seq_idx
    where m.session_id = ? and m.seq > 10 and m.seq <= 20 order by m.seq`).all(sessionID),
)
const layoutSQL = `select name, cid, "desc" as descending, coll from pragma_index_xinfo('${workingMemoryProgressIndex}') where "key" = 1 order by seqno`
type LayoutRow = { name: string | null; cid: number; descending: number; coll: string }
const local = (db: Db) => db.get<Record<string, unknown>>(sql`select ${sql.join(allFields.map((name) => sql.raw(name)), sql`,`)}
  from session where id = ${sessionID}`)

const seed = Effect.gen(function* () {
  const database = yield* Database.Service
  const { db } = database
  const events = yield* EventV2.Service
  yield* db.insert(ProjectTable).values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] }).run()
  yield* db.insert(SessionTable).values({ id: sessionID, project_id: Project.ID.global, agent: "backend", slug: "reopen",
    directory: "/project", title: "Keep me", version: "test", metadata: { original: "private fixture" } }).run()
  yield* db.insert(SessionContextEpochTable).values({ session_id: sessionID, baseline: "", baseline_seq: 0, snapshot: {} }).run()
  const timestamp = DateTime.makeUnsafe(10)
  const prompt = { sessionID, messageID, timestamp, prompt: { text: "Original bytes" }, delivery: "steer" as const }
  yield* events.publish(SessionEvent.PromptAdmitted, prompt)
  yield* events.publish(SessionEvent.Prompted, prompt)
  return { database, db, events }
})
const bind = Effect.gen(function* () {
  const f = yield* seed
  const capture = yield* SessionWorkingMemoryHost.scope(f.db, sessionID)
  const limits = { rows: 10, bytes: 65536 }
  const range = { after: null, through: capture.current.seq, limits }
  const rows = yield* SessionWorkingMemoryHost.range(f.db, sessionID, range)
  const owner = { alias: "u1", sessionID, messageID, seq: capture.current.seq, kind: "human", status: "closed",
    hash: "a".repeat(64), custodyDigest: "b".repeat(64) } as const
  // Synthetic shape fixture: the test proves physical custody, never a valid semantic compaction.
  const result = yield* SessionWorkingMemoryHost.commit(f.database, f.events, {
    capture, fresh: { range, rows }, retained: { locators: [], rows: [], limits }, owners: [], tools: [], delegations: [],
    checkpoint: { scope: capture.scope, artifact: {
      version: 1, sessionID, inputID: messageID, ownerKind: "human", owner,
      boundary: { messageID, seq: capture.current.seq },
      coverage: { algorithm: "sha256-chain-v1", count: 1, aliasHighWater: { u: 1, a: 0, t: 0 }, digest: "c".repeat(64) },
      next: 1, items: [], now: { doing: "Check reopen", next: "Verify fence", src: [owner] },
      protectedIDs: [], inventory: [], retired: [], proofRefs: [], seal: "d".repeat(64),
    } }, render: "Reopen fixture", reason: "manual",
  })
  expect(result.anchor.kind).toBe("bound")
  return { result, triggers: yield* triggerDefinitions(f.db) }
})

test("opening a fresh or unchanged database verifies the exact fence and preserves a bound local pointer", async () => {
  await using dir = await tmpdir()
  const filename = path.join(dir.path, "wm-valid.db")
  const initial = await run(filename, bind)
  expect(initial.triggers.length).toBeGreaterThan(10)
  const reopened = await run(filename, Effect.gen(function* () {
    const { db } = yield* Database.Service
    expect((yield* columns(db)).map((row) => row.name)).toEqual([...allFields].sort())
    // Verify selective access on the officially generated SQLite layout, not a hand-authored test index.
    for (const depth of [1, 2, 3] as const) assertSelective(yield* queryPlan(db, depth), depth)
    yield* assertIntegrityAndDelta(db)
    return { result: yield* SessionWorkingMemoryHost.anchor(db, sessionID), triggers: yield* triggerDefinitions(db) }
  }))
  expect(reopened).toEqual(initial)
})

test("concurrent production opens serialize fresh and repaired working-memory fences", async () => {
  await using dir = await tmpdir()
  const filename = path.join(dir.path, "wm-concurrent.db")
  const open = () => Effect.gen(function* () {
    const { db } = yield* Database.Service
    expect((yield* columns(db)).map((row) => row.name)).toEqual([...allFields].sort())
    for (const depth of [1, 2, 3] as const) assertSelective(yield* queryPlan(db, depth), depth)
    yield* assertIntegrityAndDelta(db)
    const row = yield* local(db)
    return { db, receipt: {
      row, triggers: yield* triggerDefinitions(db),
      indexes: yield* db.all<{ name: string; sql: string }>(sql`select name, sql from sqlite_master where type = 'index'
        and name in (${workingMemoryProgressIndex}, ${workingMemoryMalformedSequenceIndex}) order by name`),
      anchor: row ? yield* SessionWorkingMemoryHost.anchor(db, sessionID) : undefined,
      physical: yield* db.get<{ data: string }>(sql`select data from session_message where id = ${messageID}`),
    } }
  }).pipe(Effect.provide(Database.layerFromPath(filename)), Effect.scoped)
  const openBoth = async () => {
    // Separate production layers/connections, started concurrently. Neither can
    // report a ready store until its real migration and fence checks complete.
    const [first, second] = await Effect.runPromise(Effect.all([open(), open()], { concurrency: "unbounded" }))
    expect(first.db).not.toBe(second.db)
    expect(first.receipt).toEqual(second.receipt)
    return first.receipt
  }
  const fresh = await openBoth()
  expect(fresh.triggers.length).toBeGreaterThan(10)
  expect(fresh.indexes).toHaveLength(2)
  expect(fresh.row).toBeUndefined()
  const initial = await run(filename, bind)
  expect(initial.triggers).toEqual(fresh.triggers)
  const intact = await openBoth()
  expect(intact.triggers).toEqual(fresh.triggers)
  expect(intact.indexes).toEqual(fresh.indexes)
  expect(intact.anchor).toEqual(initial.result)
  expect(intact.row?.wm_revision).toBe(initial.result.revision)
  const changed = await scratch(filename, (db) => db.transaction(() => {
    db.run("DROP TRIGGER rivet_wm_session_message_update")
    db.run("CREATE TRIGGER rivet_wm_session_message_update AFTER UPDATE ON session_message BEGIN SELECT 1; END")
    expect(db.query("update session_message set data = json_set(data,'$.text','Concurrent reopen gap') where id = ?").run(messageID).changes).toBe(1)
    const row = db.query<Record<string, unknown>, [string]>(`select ${allFields.join(",")} from session where id = ?`).get(sessionID)
    expect(row?.wm_event_id).not.toBeNull()
    expect(row?.wm_revision).toBe(initial.result.revision)
    return db.query<{ data: string }, [string]>("select data from session_message where id = ?").get(messageID)
  })())
  expect(changed).not.toBeNull()
  const repaired = await openBoth()
  expect(repaired.triggers).toEqual(fresh.triggers)
  expect(repaired.indexes).toEqual(fresh.indexes)
  for (const field of pointerFields) expect(repaired.row?.[field]).toBeNull()
  expect(repaired.row?.wm_revision).toBe(initial.result.revision + 1)
  expect(repaired.anchor?.anchor.kind).toBe("inactive")
  expect(repaired.physical).toEqual(changed!)
  // A subsequent concurrent open verifies rather than invalidating a second time.
  expect(await openBoth()).toEqual(repaired)
})

for (const mode of ["missing", "mismatched"] as const) {
  test("reopen clears custody after a " + mode + " fence, even if a covered physical row changed while unprotected", async () => {
    await using dir = await tmpdir()
    const filename = path.join(dir.path, "wm-" + mode + ".db")
    const initial = await run(filename, bind)
    const original = initial.triggers.find((trigger) => trigger.name === "rivet_wm_session_message_update")
    expect(original).toBeDefined()
    const changed = await scratch(filename, (db) => db.transaction(() => {
      db.run("DROP TRIGGER rivet_wm_session_message_update")
      if (mode === "mismatched") db.run("CREATE TRIGGER rivet_wm_session_message_update AFTER UPDATE ON session_message BEGIN SELECT 1; END")
      expect(db.query("update session_message set data = json_set(data,'$.text','Changed during gap') where id = ?").run(messageID).changes).toBe(1)
      // The missing/incorrect trigger really did leave the local pointer apparently bound.
      const row = db.query<Record<string, unknown>, [string]>(`select ${allFields.join(",")} from session where id = ?`).get(sessionID)
      expect(row?.wm_event_id).not.toBeNull()
      expect(row?.wm_revision).toBe(initial.result.revision)
      const physical = db.query<{ data: string }, [string]>("select data from session_message where id = ?").get(messageID)
      expect(physical).not.toBeNull()
      expect(JSON.parse(physical!.data).text).toBe("Changed during gap")
      return physical!.data
    })())
    await run(filename, Effect.gen(function* () {
      const { db } = yield* Database.Service
      expect(yield* triggerDefinitions(db)).toEqual(initial.triggers)
      const row = yield* local(db)
      for (const field of pointerFields) expect(row?.[field]).toBeNull()
      expect(row?.wm_revision).toBe(initial.result.revision + 1)
      expect((yield* SessionWorkingMemoryHost.anchor(db, sessionID)).anchor.kind).toBe("inactive")
      expect(yield* db.select({ data: SessionMessageTable.data }).from(SessionMessageTable).where(eq(SessionMessageTable.id, messageID)).get()).toEqual({ data: JSON.parse(changed) })
      expect(yield* db.get<{ data: string }>(sql`select data from session_message where id = ${messageID}`)).toEqual({ data: changed })
    }))
  })
}

test("the generated additive migration upgrades the pre-custody layout and preserves real preexisting data", async () => {
  await using dir = await tmpdir()
  const filename = path.join(dir.path, "wm-upgrade.db")
  const migration = migrations.filter((item) => item.id.endsWith("_working_memory_custody"))
  // Run the actual named repository generator; this fixture cannot silently test a hand-written migration.
  expect(migration).toHaveLength(1)
  const original = await run(filename, Effect.gen(function* () {
    const { db } = yield* seed
    const row = yield* db.select({ title: SessionTable.title, metadata: SessionTable.metadata }).from(SessionTable)
      .where(eq(SessionTable.id, sessionID)).get()
    const messages = yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id, sessionID)).all()
    const triggers = yield* triggerDefinitions(db)
    expect((yield* columns(db)).map((column) => column.name)).toEqual([...allFields].sort())
    return { row, messages, triggers }
  }))
  // Reverse only the six additive columns, two indexes, triggers and exact
  // migration journal row in one transaction after production has closed.
  // The next real Database.open must apply the shipped migration, not recreate existing rows.
  await scratch(filename, (db) => {
    db.transaction(() => {
      for (const trigger of original.triggers) {
        expect(trigger.name).toMatch(/^rivet_wm_[a-z_]+$/)
        db.run("DROP TRIGGER " + trigger.name)
      }
      for (const field of allFields) db.run("ALTER TABLE session DROP COLUMN " + field)
      db.run("DROP INDEX " + workingMemoryProgressIndex)
      db.run("DROP INDEX " + workingMemoryMalformedSequenceIndex)
      expect(db.query("delete from migration where id = ?").run(migration[0].id).changes).toBe(1)
    })()
    expect(db.query("select name from pragma_table_info('session') where name glob 'wm_*' order by name").all()).toEqual([])
    expect(db.query("select name, sql from sqlite_master where type = 'trigger' and name glob 'rivet_wm_*' order by name").all()).toEqual([])
    expect(db.query("select name from sqlite_master where type='index' and name in (?, ?)").all(workingMemoryProgressIndex, workingMemoryMalformedSequenceIndex)).toEqual([])
    expect(db.query("select id from migration where id = ?").get(migration[0].id)).toBeNull()
  })
  await run(filename, Effect.gen(function* () {
    const { db } = yield* Database.Service
    expect((yield* columns(db)).map((column) => column.name)).toEqual([...allFields].sort())
    expect(yield* triggerDefinitions(db)).toEqual(original.triggers)
    for (const depth of [1, 2, 3] as const) assertSelective(yield* queryPlan(db, depth), depth)
    yield* assertIntegrityAndDelta(db)
    expect(yield* db.get(sql`select id from migration where id = ${migration[0].id}`)).toEqual({ id: migration[0].id })
    expect(yield* db.select({ title: SessionTable.title, metadata: SessionTable.metadata }).from(SessionTable)
      .where(eq(SessionTable.id, sessionID)).get()).toEqual(original.row)
    expect(yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id, sessionID)).all()).toEqual(original.messages)
    expect((yield* SessionWorkingMemoryHost.anchor(db, sessionID)).anchor.kind).toBe("none")
  }))
})

for (const name of [workingMemoryProgressIndex, workingMemoryMalformedSequenceIndex]) {
  for (const mode of ["missing", "mismatched"] as const) {
    test("database refuses reopening with " + mode + " generated index " + name, async () => {
      await using dir = await tmpdir()
      const filename = path.join(dir.path, "wm-index-" + name + "-" + mode + ".db")
      const bound = await run(filename, bind)
      expect(bound.result.anchor.kind).toBe("bound")
      await scratch(filename, (db) => db.transaction(() => {
        const definition = () => db.query<{ sql: string }, [string]>("select sql from sqlite_master where type='index' and name = ?").get(name)
        const original = definition()
        expect(original).not.toBeNull()
        db.run("DROP INDEX " + name)
        if (mode === "mismatched") {
          // Deliberate same-name corruption only in this scratch fixture. The production
          // schema remains generator-owned; its guard must not repair this or silently scan.
          if (name === workingMemoryProgressIndex)
            db.run("CREATE INDEX " + name + " ON event(aggregate_id,type,seq) WHERE type GLOB 'session.next.tool.progress.*'")
          else db.run("CREATE INDEX " + name + " ON session_message(session_id) WHERE seq < 0")
          expect(definition()).not.toBeNull()
          expect(definition()).not.toEqual(original)
        } else expect(definition()).toBeNull()
      })())
      await expect(run(filename, Effect.gen(function* () {
        yield* Database.Service
      }))).rejects.toThrow(/Working-memory generated index/)
    })
  }
}

// Each wrong ordering retains the correct name, partial predicate, column layout
// (three expression keys) and full tuple plan. Only the narrower actual lookups
// reveal that it would scan part of the parent's historical progress.
for (const fixture of [
  { keys: ["assistant", "child", "call"] as const, narrow: [0, 2] as const },
  { keys: ["child", "call", "assistant"] as const, narrow: [1, 1] as const },
]) {
  test("database refuses reordered generated progress keys " + fixture.keys.join("-"), async () => {
    await using dir = await tmpdir()
    const filename = path.join(dir.path, "wm-index-reordered-" + fixture.keys.join("-") + ".db")
    const bound = await run(filename, bind)
    expect(bound.result.anchor.kind).toBe("bound")
    const original = await run(filename, Effect.gen(function* () {
      const { db } = yield* Database.Service
      const layout = yield* db.all<LayoutRow>(layoutSQL)
      for (const depth of [1, 2, 3] as const) assertSelective(yield* queryPlan(db, depth), depth)
      return layout
    }))
    await scratch(filename, (db) => {
      db.transaction(() => {
        db.run("DROP INDEX " + workingMemoryProgressIndex)
        // Same-name corruption in this scratch database only, never a shipped index.
        db.run(`CREATE INDEX ${workingMemoryProgressIndex} ON event(aggregate_id,
          ${fixture.keys.map((key) => workingMemoryProgressKey("", key)).join(",")},type,seq)
          WHERE ${workingMemoryProgressPredicate()}`)
      })()
      expect(db.query<LayoutRow, []>(layoutSQL).all()).toEqual(original)
      assertSelective(scratchProgressPlan(db, 3), 3)
      assertSelective(scratchProgressPlan(db, 1), fixture.narrow[0])
      assertSelective(scratchProgressPlan(db, 2), fixture.narrow[1])
      scratchIntegrityAndDelta(db)
    })
    await expect(run(filename, Effect.gen(function* () {
      yield* Database.Service
    }))).rejects.toThrow(/Working-memory generated indexes are not selective/)
  })
}

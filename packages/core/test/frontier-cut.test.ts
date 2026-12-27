import { describe, expect, test } from "bun:test"
import { EffectDrizzleSqlite, EffectLogger } from "@orchestra/effect-drizzle-sqlite"
import { and, desc, eq, gt, gte, isNotNull, lt, sql } from "drizzle-orm"
import { EffectCache } from "drizzle-orm/cache/core/cache-effect"
import { Effect } from "effect"
import { SqlClient } from "effect/unstable/sql/SqlClient"
import { Database } from "../src/database/database"
import { EventV2 } from "../src/event"
import { SessionEvent } from "../src/session/event"
import { FrontierCut } from "../src/session/frontier-cut"
import { SessionInput } from "../src/session/input"
import { SessionExecutionAttemptTable } from "../src/session/recovery.sql"
import { SessionContextEpochTable, SessionInputTable, SessionMessageTable } from "../src/session/sql"
import { SessionSchema } from "../src/session/schema"

const sessionID = SessionSchema.ID.make("ses_shadow_budget")
const attemptID = "shadow-budget-attempt", inputID = "msg_shadow_owner"
type Db = Database.Interface["db"]
const expected = { inputID, inputSeq: 2, epochSeq: 1, attemptID, through: 2048 }
const seed = Effect.fnUntraced(function* (db: Db) {
  yield* db.run(sql`insert into project(id,worktree,sandboxes,time_created,time_updated)
    values ('shadow_project','/fixture','[]',1,1)`)
  yield* db.run(sql`insert into session(id,project_id,slug,directory,title,version,agent,time_created,time_updated)
    values (${sessionID},'shadow_project','fixture','/fixture','fixture','1','maestro',1,1)`)
  yield* db.run(sql`insert into session_input(id,session_id,prompt,delivery,admitted_seq,promoted_seq,time_created)
    values (${inputID},${sessionID},'{"text":"fixture"}','queue',1,2,1)`)
  yield* db.run(sql`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
    values (${inputID},${sessionID},'user',2,1,1,'{}')`)
  yield* db.run(sql`insert into session_context_epoch(session_id,baseline,snapshot,baseline_seq)
    values (${sessionID},'baseline','{}',1)`)
  yield* db.run(sql`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at,dispatched_at)
    values (${attemptID},${sessionID},'dispatching',1,0,2,2)`)
  yield* db.run(sql`insert into event_sequence(aggregate_id,seq) values (${sessionID},2048)`)
  yield* db.run(sql`with recursive fixture(seq) as (select 1 union all select seq+1 from fixture where seq < 2048)
    insert into event(id,aggregate_id,seq,type,data)
      select 'ev_inert_' || seq,${sessionID},seq,'fixture.event.1','{}' from fixture`)
})

/** Frozen pre-optimization query schedule from runner/frontier.ts and frontier-residency.ts.
 * This is a cost comparator for the successful snapshot path, not the correctness oracle. */
const previous = Effect.fnUntraced(function* (db: Db, live: boolean) {
  const owner = yield* db.select({ id: SessionInputTable.id, seq: SessionInputTable.promoted_seq })
    .from(SessionInputTable).where(and(eq(SessionInputTable.session_id, sessionID), isNotNull(SessionInputTable.promoted_seq)))
    .orderBy(desc(SessionInputTable.promoted_seq)).limit(1).get().pipe(Effect.orDie)
  yield* db.select({ id: SessionMessageTable.id, seq: SessionMessageTable.seq }).from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "user")))
    .orderBy(desc(SessionMessageTable.seq)).limit(1).get().pipe(Effect.orDie)
  yield* db.select({ seq: SessionContextEpochTable.baseline_seq }).from(SessionContextEpochTable)
    .where(eq(SessionContextEpochTable.session_id, sessionID)).get().pipe(Effect.orDie)
  yield* db.select({ id: SessionExecutionAttemptTable.id, terminal: SessionExecutionAttemptTable.terminal })
    .from(SessionExecutionAttemptTable).where(and(eq(SessionExecutionAttemptTable.session_id, sessionID),
      eq(SessionExecutionAttemptTable.phase, "dispatching"))).get().pipe(Effect.orDie)
  yield* SessionInput.hasPending(db, sessionID, "steer")
  if (live) for (const type of [SessionEvent.Moved.type, SessionEvent.AgentSwitched.type, SessionEvent.ModelSwitched.type]) {
    yield* db.select({ exists: sql<number>`1` }).from(EventV2.EventTable).where(and(
      eq(EventV2.EventTable.aggregate_id, sessionID), gt(EventV2.EventTable.seq, owner!.seq!),
      gte(EventV2.EventTable.type, type), lt(EventV2.EventTable.type, type + "/"),
    )).limit(1).get()
  }
  yield* EventV2.latestSequence(db, sessionID)
})
function fixture<A, E>(fn: (db: Db, counts: () => number) => Effect.Effect<A, E>) {
  return Effect.runPromise(Effect.gen(function* () {
    const { db: original } = yield* Database.Service
    yield* seed(original)
    let queries = 0
    const db = yield* EffectDrizzleSqlite.make().pipe(
      Effect.provide(EffectCache.Default),
      Effect.provideService(EffectLogger, { logQuery: () => Effect.sync(() => { queries++ }) }),
      Effect.provideService(SqlClient, original.$client),
    )
    return yield* fn(db, () => queries)
  }).pipe(Effect.provide(Database.layerFromPath(":memory:"))))
}

describe("Rivet cut snapshot", () => {
  test("successful snapshot schedule: measured SQL calls and local timing, not model or full-turn latency", () =>
    fixture((db, counts) => Effect.gen(function* () {
      const baseline = Effect.gen(function* () {
        yield* previous(db, false)
        for (let i = 0; i < 4; i++) yield* previous(db, true)
      })
      expect(yield* FrontierCut.read(db, sessionID, 1, attemptID)).toEqual(expected)
      const treatment = Effect.gen(function* () {
        for (let i = 0; i < 5; i++) yield* FrontierCut.read(db, sessionID, 1, attemptID)
      })
      for (let i = 0; i < 3; i++) { yield* baseline; yield* treatment }
      const before: number[] = [], after: number[] = []
      const measure = (effect: typeof baseline, output: number[], calls: number) =>
        Effect.gen(function* () {
          const start = counts(), time = performance.now()
          yield* effect
          output.push(performance.now() - time)
          expect(counts() - start).toBe(calls)
        })
      for (let i = 0; i < 32; i++) {
        if (i % 2 === 0) { yield* measure(baseline, before, 42); yield* measure(treatment, after, 5) }
        else { yield* measure(treatment, after, 5); yield* measure(baseline, before, 42) }
      }
      const stats = (values: number[]) => {
        const ordered = values.toSorted((a, b) => a - b)
        return { p50_ms: ordered[Math.ceil(values.length * .50) - 1], p95_ms: ordered[Math.ceil(values.length * .95) - 1] }
      }
      console.log("rivet-shadow-snapshot-budget", JSON.stringify({
        pairedSamples: before.length, eventHeaders: 2048,
        baseline: { sql: 42, ...stats(before) }, treatment: { sql: 5, ...stats(after) },
      }))
    })), 30_000)

  test("each fresh cut rejects drift, while an unrelated event advances through", () =>
    fixture((db) => Effect.gen(function* () {
      const read = () => FrontierCut.read(db, sessionID, 1, attemptID)
      expect(yield* read()).toEqual(expected)
      yield* db.run(sql`update event_sequence set seq=2049 where aggregate_id=${sessionID}`)
      expect(yield* read()).toEqual({ ...expected, through: 2049 })
      yield* db.run(sql`insert into session_input(id,session_id,prompt,delivery,admitted_seq,time_created)
        values ('msg_later',${sessionID},'{"text":"later"}','queue',2049,1)`)
      expect(yield* read()).toBeDefined()
      yield* db.run(sql`update session_input set delivery='steer' where id='msg_later'`)
      expect(yield* read()).toBeUndefined()
      yield* db.run(sql`update session_input set delivery='queue' where id='msg_later'`)
      yield* db.run(sql`update session_execution_attempt set terminal=1 where id=${attemptID}`)
      expect(yield* read()).toBeUndefined()
      yield* db.run(sql`update session_execution_attempt set terminal=0 where id=${attemptID}`)
      yield* db.run(sql`update session_context_epoch set baseline_seq=2 where session_id=${sessionID}`)
      expect(yield* read()).toBeUndefined()
      yield* db.run(sql`update session_context_epoch set baseline_seq=1 where session_id=${sessionID}`)
      yield* db.run(sql`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
        values ('msg_foreign_user',${sessionID},'user',2049,1,1,'{}')`)
      expect(yield* read()).toBeUndefined()
      yield* db.run(sql`delete from session_message where id='msg_foreign_user'`)
      expect(yield* read()).toBeDefined()
      for (const type of [SessionEvent.Moved.type, SessionEvent.AgentSwitched.type, SessionEvent.ModelSwitched.type]) {
        yield* db.run(sql`insert into event(id,aggregate_id,seq,type,data)
          values ('ev_owner_drift',${sessionID},2049,${EventV2.versionedType(type, 99)},'{}')`)
        expect(yield* read()).toBeUndefined()
        yield* db.run(sql`delete from event where id='ev_owner_drift'`)
      }
    })), 30_000)
})

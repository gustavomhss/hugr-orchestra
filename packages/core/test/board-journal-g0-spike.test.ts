import { expect } from "bun:test"
import { asc, eq } from "drizzle-orm"
import { Deferred, Effect, Exit, Stream } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { EventTable } from "@orchestra/core/event/sql"
import { Database } from "@orchestra/core/database/database"
import { ResearchEvent } from "@orchestra/schema/research-event"
import { Session } from "@orchestra/schema/session"
import { testEffect } from "./lib/effect"

const it = testEffect(AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node])))
const def = ResearchEvent.AllowanceCharged
// Manifest-known transport fixture only. sessionID stands for project, operation encodes card label; no research projectors are installed.
const input = (project: Session.ID, n: number, cards = 100) => ({ sessionID: project, dispatchCallID: `g0_${n}`, operation: `card_${n % cards}`, kind: "tool" as const, amount: 1 })
const seq = (n: number) => Array.from({ length: n }, (_, i) => i)
const quantile = (xs: number[], q: number) => [...xs].sort((a,b)=>a-b)[Math.min(xs.length-1, Math.floor(q*xs.length))]!

it.live("G0 project aggregate: real native EventV2 concurrent commits, cursor pages, seal, rollback and replay", () => Effect.gen(function* () {
  const events = yield* EventV2.Service
  const { db } = yield* Database.Service
  const projects = [Session.ID.create(), Session.ID.create()]
  const n = 300
  const rssBefore = process.memoryUsage().rss
  const t0 = performance.now()
  const elapsed = yield* Effect.forEach(Array.from({length: 2*n}, (_,i)=>i), i => Effect.gen(function* () {
    const started = performance.now()
    yield* events.publish(def, input(projects[i%2]!, Math.floor(i/2)))
    return performance.now()-started
  }), { concurrency: 16 })
  const wall = performance.now()-t0
  console.log(JSON.stringify({ fixture: "g0-layout-a-not-benchmark", events:2*n, cardsPerProject:100, concurrency:16, wallMs:wall, eventsPerSecond:(2*n)*1000/wall, publishP50Ms:quantile(elapsed,0.50), publishP95Ms:quantile(elapsed,0.95), publishP99Ms:quantile(elapsed,0.99), rssDelta:process.memoryUsage().rss-rssBefore }))
  const snapshots: EventV2.SerializedEvent[][] = []
  for (const project of projects) {
    const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id, project)).orderBy(asc(EventTable.seq)).all().pipe(Effect.orDie)
    expect(rows.map(r=>r.seq)).toEqual(seq(n))
    expect(new Set(rows.map(r=>r.id)).size).toBe(n)
    const read = yield* events.durable({aggregateID:project}).pipe(Stream.take(n),Stream.runCollect,Effect.timeout("10 seconds"))
    expect(read.map(e=>e.durable?.seq)).toEqual(seq(n))
    expect(new Set(read.map(e=>(e.data as ReturnType<typeof input>).dispatchCallID)).size).toBe(n)
    expect(new Set(read.map(e=>(e.data as ReturnType<typeof input>).operation)).size).toBe(100)
    expect((yield* events.verifySealWindow({aggregateID:project,fromSeq:0,toSeq:n-1})).status).toBe("VERIFIED_WINDOW")
    const after = yield* events.durable({aggregateID:project,after:127}).pipe(Stream.take(n-128),Stream.runCollect,Effect.timeout("10 seconds"))
    expect(after.map(e=>e.durable?.seq)).toEqual(seq(n).slice(128))
    snapshots.push(rows.map(r=>({id:r.id,aggregateID:r.aggregate_id,seq:r.seq,type:r.type,data:r.data})))
  }
  const p = projects[0]!
  const rollback = yield* Effect.exit(events.transact(Effect.gen(function* () {
    yield* events.publish(def,input(p,n)); yield* events.publish(def,input(p,n+1)); yield* Effect.fail("g0 expected rollback")
  })))
  expect(Exit.isFailure(rollback)).toBe(true)
  const beforeReplay = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id,p)).orderBy(asc(EventTable.seq)).all().pipe(Effect.orDie)
  expect(beforeReplay.map(r=>r.seq)).toEqual(seq(n))
  // Scratch-memory synthetic project only; remove and replay native serialized events. NOT production migration.
  yield* events.remove(p)
  let notifications = 0
  const unlisten = yield* events.listen(()=>Effect.sync(()=>{notifications++}))
  yield* Effect.gen(function* () {
    yield* events.replayAll(snapshots[0]!,{publish:false})
    yield* events.replayAll(snapshots[0]!,{publish:false})
    const replayed = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id,p)).orderBy(asc(EventTable.seq)).all().pipe(Effect.orDie)
    expect(replayed.map(r=>({id:r.id,aggregateID:r.aggregate_id,seq:r.seq,type:r.type,data:r.data}))).toEqual(snapshots[0])
    expect(notifications).toBe(0)
    expect((yield* events.verifySealWindow({aggregateID:p,fromSeq:0,toSeq:n-1})).status).toBe("VERIFIED_WINDOW")
  }).pipe(Effect.ensuring(unlisten))
}), 60000)

it.live("G0 same-project cards: deferred commit progresses while notification listener is blocked", () => Effect.gen(function* () {
  const events = yield* EventV2.Service
  const {db} = yield* Database.Service
  const p = Session.ID.create(), q = Session.ID.create()
  const entered = yield* Deferred.make<void>(), release = yield* Deferred.make<void>()
  const unlisten = yield* events.listen(e => {
    if (e.type !== def.type) return Effect.void
    const d = e.data as ReturnType<typeof input>
    return d.sessionID === p && d.dispatchCallID === "g0_0" ? Deferred.succeed(entered,undefined).pipe(Effect.andThen(Deferred.await(release))) : Effect.void
  })
  yield* Effect.gen(function* () {
    yield* EventV2.deferNotifications(events.publish(def,input(p,0)))
    yield* Deferred.await(entered).pipe(Effect.timeout("5 seconds"))
    const t0 = performance.now()
    yield* EventV2.deferNotifications(events.transact(Effect.gen(function* () {
      yield* events.publish(def,input(p,1)); yield* events.publish(def,input(p,2))
    }))).pipe(Effect.timeout("5 seconds"))
    yield* events.publish(def,input(q,0)).pipe(Effect.timeout("5 seconds"))
    const rows = yield* db.select().from(EventTable).where(eq(EventTable.aggregate_id,p)).orderBy(asc(EventTable.seq)).all().pipe(Effect.orDie)
    expect(rows.map(r=>r.seq)).toEqual([0,1,2])
    const read = yield* events.durable({aggregateID:p}).pipe(Stream.take(3),Stream.runCollect,Effect.timeout("5 seconds"))
    expect(read.map(e=>e.durable?.seq)).toEqual([0,1,2])
    console.log(JSON.stringify({fixture:"g0-blocked-listener-commit-and-fresh-cursor",elapsedMs:performance.now()-t0,committedWhileBlocked:rows.length}))
  }).pipe(Effect.ensuring(Deferred.succeed(release,undefined)),Effect.ensuring(unlisten))
}),30000)

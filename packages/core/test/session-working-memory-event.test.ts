import { expect } from "bun:test"
import { asc, eq } from "drizzle-orm"
import { DateTime, Effect, Schema } from "effect"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { EventTable } from "@orchestra/core/event/sql"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionProjector } from "@orchestra/core/session/projector"
import { SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { SessionDurable } from "@orchestra/schema/durable-event-manifest"
import { EventManifest } from "@orchestra/schema/event-manifest"
import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"
import { testEffect } from "./lib/effect"

const it = testEffect(AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node, SessionProjector.node])))
const sessionID = SessionV2.ID.make("ses_working_memory_codec")
const v1ID = EventV2.ID.make("evt_plain")
const v2ID = EventV2.ID.make("evt_typed")
const v1 = { sessionID, messageID: SessionMessage.ID.make("msg_plain"), reason: "auto", text: "old summary", recent: "old tail" } as const
const v2 = { sessionID, messageID: SessionMessage.ID.make("msg_typed"), reason: "manual", text: "compatibility text", recent: "" } as const

// Intentionally synthetic receipts: this test qualifies storage shape, never source custody or admission to model context.
const digest = "f".repeat(64)
const owner = { alias: "u1", messageID: "msg_owner", seq: 7, sessionID, kind: "human", status: "closed", hash: digest, custodyDigest: digest } as const
const checkpoint = {
  scope: { agentID: "backend", projectID: "global", location: { directory: "/project" } },
  artifact: {
    version: 1, sessionID, inputID: owner.messageID, ownerKind: "human", owner,
    boundary: { messageID: owner.messageID, seq: owner.seq },
    coverage: { algorithm: "sha256-chain-v1", count: 1, digest, aliasHighWater: { u: 1, a: 0, t: 0 } },
    next: 2, items: [{ id: "m1", section: "rules", fields: { kind: "must", rule: "Keep scope", quote: "Keep scope" },
      src: [owner], exact: { quote: { source: owner, field: "text", start: 0, end: 10 } } }],
    now: { doing: "Check format", next: "Verify storage", src: [owner] },
    protectedIDs: ["m1"], inventory: [], retired: [], proofRefs: [], seal: digest,
  },
} as const satisfies typeof SessionWorkingMemory.Checkpoint.Encoded
const workingMemory = Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)(checkpoint)
const durableType = "session.next.compaction.ended"
const publicCodec = Schema.Union(EventManifest.ServerDefinitions, { mode: "oneOf" })
const publicWire = Schema.encodeUnknownSync(publicCodec)
const v1Wire = { ...v1, timestamp: 10 }
const v2Wire = { ...v2, timestamp: 20, workingMemory: checkpoint }
const stored = [
  { id: v1ID, type: durableType + ".1", aggregateID: sessionID, seq: 0, data: v1Wire },
  { id: v2ID, type: durableType + ".2", aggregateID: sessionID, seq: 1, data: v2Wire },
]
type ProjectedCompaction = { id: SessionMessage.ID; type: "compaction"; seq: number; timeCreated: number;
  data: Omit<typeof SessionMessage.Compaction.Encoded, "id" | "type"> }
const projected: ProjectedCompaction[] = [
  { id: v1.messageID, type: "compaction", seq: 0, timeCreated: 10,
    data: { reason: "auto", summary: "old summary", recent: "old tail", time: { created: 10 } } },
  { id: v2.messageID, type: "compaction", seq: 1, timeCreated: 20,
    data: { reason: "manual", summary: "compatibility text", recent: "", time: { created: 20 }, workingMemory: checkpoint } },
]
const envelopes: (typeof SessionEvent.Compaction.EndedV2.Encoded)[] = [
  { id: v1ID, type: durableType, durable: { aggregateID: sessionID, seq: 0, version: 1 }, data: v1Wire },
  { id: v2ID, type: durableType, durable: { aggregateID: sessionID, seq: 1, version: 2 }, data: v2Wire },
]

const fixture = Effect.gen(function* () {
  const { db } = yield* Database.Service
  const events = yield* EventV2.Service
  yield* db.insert(ProjectTable).values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] }).run()
  yield* db.insert(SessionTable).values({ id: sessionID, project_id: Project.ID.global, slug: "test", directory: "/project", title: "test", version: "test" }).run()
  return {
    db, events,
    eventRows: db.select({ id: EventTable.id, type: EventTable.type, aggregateID: EventTable.aggregate_id, seq: EventTable.seq, data: EventTable.data })
      .from(EventTable).where(eq(EventTable.aggregate_id, sessionID)).orderBy(asc(EventTable.seq)).all(),
    messages: db.select({ id: SessionMessageTable.id, type: SessionMessageTable.type, seq: SessionMessageTable.seq,
      timeCreated: SessionMessageTable.time_created, data: SessionMessageTable.data })
      .from(SessionMessageTable).where(eq(SessionMessageTable.session_id, sessionID)).orderBy(asc(SessionMessageTable.seq)).all(),
    page: EventV2.readAggregate(db, { aggregateID: sessionID, limit: 10, manifest: SessionDurable }).pipe(
      Effect.map((page) => ({ hasMore: page.hasMore, events: page.events.map((event) => Schema.encodeSync(SessionEvent.Durable)(event)) })),
    ),
  }
})

it.effect("persists and replays a plain v1 row and a scoped v2 row through the same SQLite projector", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const live: EventV2.Payload[] = []
    const unsubscribe = yield* f.events.listen((event) => Effect.sync(() => { live.push(event) }))
    yield* Effect.addFinalizer(() => unsubscribe)
    const plain = yield* f.events.publish(SessionEvent.Compaction.Ended, { ...v1, timestamp: DateTime.makeUnsafe(10) }, { id: v1ID })
    const typedData = { ...v2, timestamp: DateTime.makeUnsafe(20), workingMemory }
    const typed = yield* f.events.publish(SessionEvent.Compaction.EndedV2, typedData, { id: v2ID })
    expect(typed.data).toBe(typedData)
    expect([plain, typed].map((event) => publicWire(event))).toEqual(envelopes)
    expect(live.map((event) => publicWire(event))).toEqual(envelopes)
    const rows = yield* f.eventRows
    expect(rows).toEqual(stored)
    expect(yield* f.messages).toEqual(projected)
    expect(yield* f.page).toEqual({ hasMore: false, events: envelopes })

    yield* f.events.remove(sessionID)
    yield* f.db.delete(SessionMessageTable).where(eq(SessionMessageTable.session_id, sessionID)).run()
    expect(yield* f.eventRows).toEqual([])
    expect(yield* f.messages).toEqual([])
    yield* f.events.replayAll(rows)
    expect(yield* f.eventRows).toEqual(stored)
    expect(yield* f.messages).toEqual(projected)
    expect(yield* f.page).toEqual({ hasMore: false, events: envelopes })
  }),
)

it.effect("never elevates a v1 extension; invalid typed replay cannot create an event or message", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const live: EventV2.Payload[] = []
    const unsubscribe = yield* f.events.listen((event) => Effect.sync(() => { live.push(event) }))
    yield* Effect.addFinalizer(() => unsubscribe)
    // A real publisher can pass a variable with extra fields despite the historical schema's TypeScript shape.
    const extended = { ...v1, timestamp: DateTime.makeUnsafe(10), workingMemory }
    const returned = yield* f.events.publish(SessionEvent.Compaction.Ended, extended, { id: v1ID })
    expect(returned.data).not.toHaveProperty("workingMemory")
    expect(live).toEqual([returned])
    expect(live[0].data).not.toHaveProperty("workingMemory")
    expect(publicWire(returned)).toEqual(envelopes[0])
    expect(live.map((event) => publicWire(event))).toEqual([envelopes[0]])
    expect(yield* f.eventRows).toEqual([stored[0]])
    expect(yield* f.messages).toEqual([projected[0]])
    expect(yield* f.page).toEqual({ hasMore: false, events: [envelopes[0]] })
    // Deliberately model an untrusted historical raw record. This checks finite decoding, not seal validation.
    yield* f.db.update(EventTable).set({ data: { ...v1Wire, workingMemory: checkpoint } }).where(eq(EventTable.id, v1ID)).run()
    expect(yield* f.page).toEqual({ hasMore: false, events: [envelopes[0]] })
    const contaminated = yield* f.eventRows
    expect(contaminated).toEqual([{ ...stored[0], data: { ...v1Wire, workingMemory: checkpoint } }])
    yield* f.events.remove(sessionID)
    yield* f.db.delete(SessionMessageTable).where(eq(SessionMessageTable.session_id, sessionID)).run()
    expect(yield* f.eventRows).toEqual([])
    expect(yield* f.messages).toEqual([])
    yield* f.events.replayAll(contaminated, { publish: true })
    expect(yield* f.eventRows).toEqual([stored[0]])
    expect(yield* f.messages).toEqual([projected[0]])
    expect(yield* f.page).toEqual({ hasMore: false, events: [envelopes[0]] })
    expect(live.map((event) => publicWire(event))).toEqual([envelopes[0], envelopes[0]])

    const row = { id: v2ID, type: durableType + ".2", aggregateID: sessionID, seq: 1, data: v2Wire }
    for (const invalid of [
      { ...row, type: durableType + ".3" },
      { ...row, data: { ...v2Wire, workingMemory: { ...checkpoint, artifact: { ...checkpoint.artifact, version: 9 } } } },
      { ...row, data: { ...v2Wire, workingMemory: { ...checkpoint, raw: "unapproved field" } } },
    ]) {
      expect((yield* f.events.replay(invalid).pipe(Effect.exit))._tag).toBe("Failure")
      expect(yield* f.eventRows).toEqual([stored[0]])
      expect(yield* f.messages).toEqual([projected[0]])
    }
    // Same available ID and sequence: fixing only the malformed version/shape must succeed.
    yield* f.events.replay(row, { publish: true })
    expect(live.map((event) => publicWire(event))).toEqual([envelopes[0], ...envelopes])
    expect(yield* f.eventRows).toEqual(stored)
    expect(yield* f.messages).toEqual(projected)
    expect(yield* f.page).toEqual({ hasMore: false, events: envelopes })
  }),
)

it.effect("normalizes historical persist:false delivery without changing its metadata, location, or local-only semantics", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const live: EventV2.Payload[] = []
    const unsubscribe = yield* f.events.listen((event) => Effect.sync(() => { live.push(event) }))
    yield* Effect.addFinalizer(() => unsubscribe)
    const metadata = { control: "local only" }
    const location = workingMemory.scope.location
    const data = { ...v1, timestamp: DateTime.makeUnsafe(10), workingMemory }
    const returned = yield* f.events.publish(SessionEvent.Compaction.Ended, data, { id: v1ID, metadata, location, persist: false })
    const expected: typeof SessionEvent.Compaction.EndedV2.Encoded = { id: v1ID, type: durableType, data: v1Wire, metadata, location: checkpoint.scope.location }
    expect(returned).not.toHaveProperty("durable")
    expect(returned.data).not.toHaveProperty("workingMemory")
    expect(returned.metadata).toBe(metadata)
    expect(returned.location).toBe(location)
    expect(live).toEqual([returned])
    expect(live[0].data).not.toHaveProperty("workingMemory")
    expect(publicWire(returned)).toEqual(expected)
    expect(live.map((event) => publicWire(event))).toEqual([expected])
    expect(yield* f.eventRows).toEqual([])
    expect(yield* f.page).toEqual({ hasMore: false, events: [] })
    expect(yield* f.messages).toEqual([{ ...projected[0], seq: -1, data: { ...projected[0].data, metadata } }])

    // Dynamic/unregistered durable definitions and non-durable events keep the existing input object.
    const dynamic = EventV2.define({ type: "test.working.memory.dynamic", durable: { aggregate: "sessionID", version: 1 },
      schema: { sessionID: Schema.String } })
    const local = EventV2.define({ type: "test.working.memory.local", schema: { sessionID: Schema.String } })
    const control = { sessionID, extra: "not normalized" }
    const unregistered = yield* f.events.publish(dynamic, control, { persist: false })
    const ephemeral = yield* f.events.publish(local, control)
    expect(unregistered.data).toBe(control)
    expect(ephemeral.data).toBe(control)
    expect(live.slice(1).map((event) => event.data)).toEqual([control, control])
  }),
)

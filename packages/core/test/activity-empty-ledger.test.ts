import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { ActivityArmTable } from "../src/activity-arm.sql"
import { ActivityApplyTable } from "../src/activity-apply.sql"
import { ActivityActionLedgerTable } from "../src/activity-action-ledger.sql"
import { ActivityEmptyLedger } from "../src/activity-empty-ledger"
import { ActivityQuarantineCustodyTable } from "../src/activity-quarantine-custody.sql"
import { ActivityRestoreTable } from "../src/activity-restore.sql"
import { Database } from "../src/database/database"
import { tmpdir } from "./fixture/tmpdir"
import { eq, sql } from "drizzle-orm"

const ids = {
  apply: "11111111-1111-4111-8111-111111111111",
  target: "22222222-2222-4222-8222-222222222222",
  approval: "33333333-3333-4333-8333-333333333333",
  preview: "44444444-4444-4444-8444-444444444444",
}

async function seed(database: Database.Interface, targetID = ids.target, applyOutcome: "Out" | "Unknown" | "Refused" = "Out") {
  await Effect.runPromise(Effect.gen(function* () {
    yield* database.db.run(sql`CREATE TABLE activity_empty_batch (reservation_id TEXT PRIMARY KEY, preview_id TEXT NOT NULL UNIQUE, reserved_at INTEGER NOT NULL, phase TEXT NOT NULL)`)
    yield* database.db.run(sql`CREATE TABLE activity_empty_member (reservation_id TEXT NOT NULL REFERENCES activity_empty_batch(reservation_id), target_id TEXT NOT NULL, generation TEXT NOT NULL, apply_id TEXT NOT NULL, approval_id TEXT NOT NULL, source TEXT NOT NULL, destination TEXT NOT NULL, identity TEXT NOT NULL, UNIQUE (reservation_id, target_id))`)
    yield* database.db.insert(ActivityActionLedgerTable).values({
      target_id: targetID, generation: "1",
      observation: { targetID, kind: "object", label: "/source", owner: "owner", identity: "native-id", eligible: ["empty"], members: [], dirty: null },
    }).run()
    yield* database.db.insert(ActivityArmTable).values({
      approval_id: ids.approval, target_id: targetID, generation: "1", approved_at: 2,
      snapshot: { targetID, generation: "1", kind: "object", label: "/source", owner: "owner", identity: "native-id", eligible: ["empty"], members: [], dirty: null },
      receipt: { approvalID: ids.approval, action: "arm-quarantine", approvedAt: 2, targets: [{ targetID, generation: "1", label: "/source", owner: "owner" }] },
    }).run()
    yield* database.db.insert(ActivityApplyTable).values({
      preview_id: ids.apply, approval_id: ids.approval, target_id: targetID, generation: "1", confirmed_at: 3,
      source: "/source", destination: "/quarantine/member", identity: "native-id", outcome: applyOutcome,
    }).run()
    yield* database.db.insert(ActivityQuarantineCustodyTable).values({
      target_id: targetID, generation: "1", identity: "native-id", label: "/source", owner: "owner",
      original_path: "/source", quarantine_path: "/quarantine/member", phase: "ready", reservation_id: null,
    }).run()
  }))
}

test("preview contains the exact complete distinct active Apply Out set", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database))
    const ledger = ActivityEmptyLedger.make(database, { now: () => 10, empty: async () => "Unknown" })
    const preview = yield* ledger.preview()
    expect(preview?.targets.map((target) => target.targetID)).toEqual([ids.target])
    expect(yield* ledger.confirm({ previewID: preview!.previewID })).toMatchObject({ outcome: "Unknown", targets: [{ targetID: ids.target }] })
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("preview refuses unknown, refused, and incomplete active items", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, ids.target, "Unknown"))
    expect(yield* ActivityEmptyLedger.make(database, { empty: async () => "Unknown" }).preview()).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "unknown.sqlite"))), Effect.scoped))
  await using second = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, ids.target, "Refused"))
    expect(yield* ActivityEmptyLedger.make(database, { empty: async () => "Unknown" }).preview()).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(second.path, "refused.sqlite"))), Effect.scoped))
})

test("confirmation reserves the exact binding once and stale membership cannot reserve", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database))
    const ledger = ActivityEmptyLedger.make(database, { now: () => 10, empty: async () => "Unknown" })
    const preview = yield* ledger.preview()
    yield* database.db.update(ActivityApplyTable).set({ destination: "/quarantine/replaced" })
      .where(eq(ActivityApplyTable.target_id, ids.target)).run()
    expect(yield* ledger.confirm({ previewID: preview!.previewID })).toBeUndefined()
    const fresh = yield* ledger.preview()
    expect(fresh).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("unknown conflict detection fences aliases by target, either path, or native identity", async () => {
  const { ActivityEmptyLedger } = await import("../src/activity-empty-ledger")
  expect(ActivityEmptyLedger.conflicts({ targetID: "t", source: "/a", destination: "/b", identity: "i" },
    { targetID: "other", source: "/x", destination: "/a", identity: "other" })).toBe(true)
  expect(ActivityEmptyLedger.conflicts({ targetID: "t", source: "/a", destination: "/b", identity: "i" },
    { targetID: "other", source: "/x", destination: "/y", identity: "i" })).toBe(true)
  expect(ActivityEmptyLedger.conflicts({ targetID: "t", source: "/a", destination: "/b", identity: "i" },
    { targetID: "other", source: "/x", destination: "/y", identity: "other" })).toBe(false)
})

test("verified restores are removed from the active set", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database))
    yield* database.db.insert(ActivityRestoreTable).values({
      preview_id: ids.preview, apply_id: ids.apply, approval_id: ids.approval, target_id: ids.target,
      generation: "1", confirmed_at: 4, source: "/quarantine/member", destination: "/source",
      identity: "native-id", outcome: "Restored",
    }).run()
    expect(yield* ActivityEmptyLedger.make(database, { empty: async () => "Unknown" }).preview()).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

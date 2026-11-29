import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { ActivityArmTable } from "../src/activity-arm.sql"
import { ActivityApplyTable } from "../src/activity-apply.sql"
import { ActivityEmptyLedger } from "../src/activity-empty-ledger"
import { ActivityRestoreService } from "../src/activity-restore"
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

async function seed(database: Database.Interface, root: string, targetID = ids.target, applyOutcome: "Out" | "Unknown" | "Refused" = "Out") {
  // Restore validates persisted paths using the host's normalization rules.
  const source = path.join(root, "source")
  const destination = path.join(root, "quarantine", "member")
  await Effect.runPromise(Effect.gen(function* () {
    yield* database.db.insert(ActivityArmTable).values({
      approval_id: ids.approval, target_id: targetID, generation: "1", approved_at: 2,
      snapshot: { targetID, generation: "1", kind: "object", label: source, owner: "owner", identity: "native-id", eligible: ["empty"], members: [], dirty: null },
      receipt: { approvalID: ids.approval, action: "arm-quarantine", approvedAt: 2, targets: [{ targetID, generation: "1", label: source, owner: "owner" }] },
    }).run()
    yield* database.db.insert(ActivityApplyTable).values({
      preview_id: ids.apply, approval_id: ids.approval, target_id: targetID, generation: "1", confirmed_at: 3,
      source, destination, identity: "native-id", outcome: applyOutcome,
    }).run()
  }))
}

test("preview contains the exact complete distinct active Apply Out set", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, directory.path))
    const request = { approvalID: ids.approval, targetID: ids.target, generation: "1" }
    const restore = ActivityRestoreService.make(database, { authority: {
      inspect: () => Effect.succeed("absent"), prepare: () => Effect.die("must be fenced"),
    } })
    expect((yield* restore.state()).rows).toMatchObject([{ targetID: ids.target, outcome: "Out" }])
    expect(yield* restore.preview(request)).toMatchObject(request)
    const ledger = ActivityEmptyLedger.make(database, { now: () => 10, empty: async () => "Unknown" })
    const preview = yield* ledger.preview()
    expect(preview?.targets.map((target) => target.targetID)).toEqual([ids.target])
    expect(yield* ledger.confirm({ previewID: preview!.previewID })).toMatchObject({ outcome: "Unknown", targets: [{ targetID: ids.target }] })
    expect((yield* restore.state()).rows).toMatchObject([{ targetID: ids.target, outcome: "Unknown" }])
    expect(yield* restore.preview(request)).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("preview refuses unknown, refused, and incomplete active items", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, directory.path, ids.target, "Unknown"))
    const ledger = ActivityEmptyLedger.make(database, { empty: async () => "Unknown" })
    expect(yield* ledger.state()).toMatchObject({ canEmpty: false, rows: [{ phase: "unknown" }] })
    expect(yield* ledger.preview()).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "unknown.sqlite"))), Effect.scoped))
  await using second = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, second.path, ids.target, "Refused"))
    const ledger = ActivityEmptyLedger.make(database, { empty: async () => "Unknown" })
    expect(yield* ledger.preview()).toBeUndefined()
    expect(yield* ledger.state()).toMatchObject({ rows: [{ targetID: ids.target, phase: "unknown" }], canEmpty: false })
  }).pipe(Effect.provide(Database.layerFromPath(path.join(second.path, "refused.sqlite"))), Effect.scoped))
})

test("confirmation reserves the exact binding once and stale membership cannot reserve", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, directory.path))
    const ledger = ActivityEmptyLedger.make(database, { now: () => 10, empty: async () => "Unknown" })
    const preview = yield* ledger.preview()
    yield* database.db.update(ActivityApplyTable).set({ source: path.join(directory.path, "source", "replaced") })
      .where(eq(ActivityApplyTable.target_id, ids.target)).run()
    expect(yield* ledger.confirm({ previewID: preview!.previewID })).toBeUndefined()
    const fresh = yield* ledger.preview()
    expect(fresh).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("unknown conflict detection fences aliases by target, either path, or native identity", async () => {
  const { ActivityEmptyLedger } = await import("../src/activity-empty-ledger")
  const first = { target: { targetID: "t", generation: "1", label: "", owner: "", originalPath: "/a" }, source: "/a", destination: "/b", identity: "i" }
  expect(ActivityEmptyLedger.conflicts(first, { ...first, target: { ...first.target, targetID: "other" }, source: "/x", destination: "/a", identity: "other" })).toBe(true)
  expect(ActivityEmptyLedger.conflicts(first, { ...first, target: { ...first.target, targetID: "other" }, source: "/x", destination: "/y" })).toBe(true)
  expect(ActivityEmptyLedger.conflicts(first, { ...first, target: { ...first.target, targetID: "other" }, source: "/x", destination: "/y", identity: "other" })).toBe(false)
})

test("verified restores are removed from the active set", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, directory.path))
    yield* database.db.insert(ActivityRestoreTable).values({
      preview_id: ids.preview, apply_id: ids.apply, approval_id: ids.approval, target_id: ids.target,
      generation: "1", confirmed_at: 4, source: path.join(directory.path, "source"), destination: path.join(directory.path, "quarantine", "member"),
      identity: "native-id", outcome: "Restored",
    }).run()
    const ledger = ActivityEmptyLedger.make(database, { empty: async () => "Unknown" })
    expect(yield* ledger.preview()).toBeUndefined()
    expect(yield* ledger.state()).toEqual({ rows: [], canEmpty: false, partial: false })
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("an effect without durable settlement remains Unknown", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* Effect.promise(() => seed(database, directory.path))
    yield* database.db.run(sql`CREATE TRIGGER refuse_empty_settlement BEFORE UPDATE OF phase ON activity_empty_batch
      BEGIN SELECT RAISE(ABORT, 'fixture refused the update'); END`)
    const ledger = ActivityEmptyLedger.make(database, { empty: async () => "Verified" })
    const preview = yield* ledger.preview()
    expect(preview).toBeDefined()
    expect(yield* ledger.confirm({ previewID: preview!.previewID })).toMatchObject({ outcome: "Unknown" })
    expect(yield* ledger.state()).toMatchObject({ canEmpty: false, rows: [{ phase: "unknown" }] })
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

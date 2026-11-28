import { expect, test } from "bun:test"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ActivityRestore } from "@orchestra/schema/activity-restore"
import { ActivityApplyTable } from "../src/activity-apply.sql"
import { ActivityRestoreTable } from "../src/activity-restore.sql"
import { ActivityRestoreService } from "../src/activity-restore"
import { tmpdir } from "./fixture/tmpdir"
import path from "node:path"

test("restore reserves before mutation, verifies both paths, and survives restart", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "activity.sqlite")
  const source = path.join(directory.path, "source")
  const destination = path.join(directory.path, "custody")
  const request = { approvalID: "approval", targetID: "target", generation: "1" }
  let moved = false
  let calls = 0
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* database.db.insert(ActivityApplyTable).values({ preview_id: "apply", approval_id: request.approvalID,
      target_id: request.targetID, generation: request.generation, confirmed_at: 1, source, destination, identity: "1:2", outcome: "Out" }).run()
    const authority: ActivityRestoreService.Authority = { prepare: () => Effect.sync(() => ({
      prepare: async () => ({ facts: { original: { state: "absent" as const }, quarantine: { state: "present" as const, identity: "1:2" } },
        claimant: "absent" as const, mutation: async () => {
          expect(await Effect.runPromise(database.db.select().from(ActivityRestoreTable).get())).toMatchObject({
            apply_id: "apply", source, destination, identity: "1:2", outcome: "Unknown",
          })
          calls++
          moved = true
          return "accepted" as const
        } }),
      reread: async () => {
        expect(moved).toBe(true)
        expect((await Effect.runPromise(database.db.select().from(ActivityRestoreTable).get()))?.outcome).toBe("Unknown")
        return { original: { state: "present" as const, identity: "1:2" }, quarantine: { state: "absent" as const } }
      },
    })) }
    const service = ActivityRestoreService.make(database, { authority })
    const preview = yield* service.preview(request)
    const competing = yield* service.preview(request)
    if (!preview || !competing) throw new Error("missing preview")
    expect(moved).toBe(false)
    yield* database.db.transaction(() => Effect.gen(function* () {
      expect(yield* service.confirm({ previewID: preview.previewID })).toBeUndefined()
    }))
    expect((yield* service.confirm({ previewID: preview.previewID }))?.outcome).toBe("Restored")
    expect(yield* service.confirm({ previewID: competing.previewID })).toBeUndefined()
    expect((yield* ActivityRestoreService.make(database, { authority }).confirm({ previewID: preview.previewID }))?.outcome).toBe("Restored")
    expect((yield* service.state()).rows).toMatchObject([{ ...request, source, destination, outcome: "Restored" }])
    expect(calls).toBe(1)
    const reapplied = { ...request, approvalID: "approval-again", generation: "2" }
    yield* database.db.insert(ActivityApplyTable).values({ preview_id: "apply-again", approval_id: reapplied.approvalID,
      target_id: reapplied.targetID, generation: reapplied.generation, confirmed_at: 2, source,
      destination: path.join(directory.path, "custody-again"), identity: "1:2", outcome: "Out" }).run()
    expect(yield* service.preview(reapplied)).toMatchObject(reapplied)
  }).pipe(Effect.provide(Database.layerFromPath(filename)), Effect.scoped))
})

test("restore state prioritizes ongoing custody and reads exact receipts outside the bounded list", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const receipts = custodyReceipts(directory.path)
    yield* database.db.insert(ActivityApplyTable).values(receipts).run()
    yield* database.db.insert(ActivityRestoreTable).values(receipts.slice(1).map((row) => ({
      ...row, preview_id: `restore-${row.preview_id}`, apply_id: row.preview_id, outcome: "Restored" as const,
    }))).run()

    const service = ActivityRestoreService.make(database, { authority: { inspect: () => Effect.succeed("absent"), prepare: () => Effect.succeed(undefined) } })
    const snapshot = yield* service.state()
    expect(snapshot.partial).toBe(true)
    expect(snapshot.rows).toHaveLength(ActivityRestore.maxResults)
    expect(snapshot.rows[0]).toMatchObject({ approvalID: "approval-0", targetID: "target-0", generation: "1", outcome: "Out" })
    const oldestRestored = { approvalID: "approval-1", targetID: "target-1", generation: "1" }
    expect(snapshot.rows.some((row) => row.targetID === oldestRestored.targetID)).toBe(false)
    expect(yield* service.state(oldestRestored)).toEqual({ rows: [{ ...oldestRestored,
      source: path.join(directory.path, "source-1"), destination: path.join(directory.path, "custody-1"), outcome: "Restored" }], partial: false })
    expect(yield* service.state({ ...oldestRestored, approvalID: "approval-0" })).toEqual({ rows: [], partial: false })
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test.each(["apply", "restore"] as const)("restore state prioritizes actionable custody over unresolved %s attempts", async (attempt) => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const receipts = custodyReceipts(directory.path)
    yield* database.db.insert(ActivityApplyTable).values(receipts).run()
    const blocked = receipts.slice(1).map((row) => ({
      ...row, preview_id: `unknown-${row.preview_id}`, target_id: `unknown-${row.target_id}`, outcome: "Unknown" as const,
      source: attempt === "apply" ? row.destination : `${row.source}-alias`, destination: `${row.destination}-alias`,
    }))
    if (attempt === "apply") yield* database.db.insert(ActivityApplyTable).values(blocked.map((row) => ({ ...row, identity: null }))).run()
    if (attempt === "restore") yield* database.db.insert(ActivityRestoreTable).values(blocked.map((row) => ({
      ...row, apply_id: row.preview_id,
    }))).run()

    const service = ActivityRestoreService.make(database, { authority: { inspect: () => Effect.succeed("absent"), prepare: () => Effect.succeed(undefined) } })
    const snapshot = yield* service.state()
    expect(snapshot.partial).toBe(true)
    expect(snapshot.rows).toHaveLength(ActivityRestore.maxResults)
    expect(snapshot.rows[0]).toMatchObject({ approvalID: "approval-0", targetID: "target-0", outcome: "Out" })
    expect(snapshot.rows.slice(1).every((row) => row.outcome === "Unknown")).toBe(true)
    expect((yield* service.state({ approvalID: "approval-1", targetID: "target-1", generation: "1" })).rows[0]?.outcome).toBe("Unknown")
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test.each(["refused", "unknown"] as const)("%s permits only safe retries after restart", async (scenario) => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "activity.sqlite")
  const source = path.join(directory.path, "source")
  const destination = path.join(directory.path, "custody")
  const request = { approvalID: "approval", targetID: "target", generation: "1" }
  const authority: ActivityRestoreService.Authority = { inspect: () => Effect.succeed(scenario === "refused" ? "present" : "absent"), prepare: () => Effect.succeed({
    prepare: async () => ({ facts: { original: scenario === "refused" ? { state: "present" as const, identity: "occupied" } : { state: "absent" as const },
      quarantine: { state: "present" as const, identity: "1:2" } }, claimant: "absent" as const,
      mutation: async () => "accepted" as const }),
    reread: async () => ({ original: { state: "unavailable" as const }, quarantine: { state: "unavailable" as const } }),
  }) }
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    yield* database.db.insert(ActivityApplyTable).values({ preview_id: "apply", approval_id: request.approvalID,
      target_id: request.targetID, generation: request.generation, confirmed_at: 1, source, destination, identity: "1:2", outcome: "Out" }).run()
    const service = ActivityRestoreService.make(database, { authority })
    const preview = yield* service.preview(request)
    if (!preview) throw new Error("missing preview")
    expect((yield* service.confirm({ previewID: preview.previewID }))?.outcome).toBe(scenario === "refused" ? "Refused" : "Unknown")
  }).pipe(Effect.provide(Database.layerFromPath(filename)), Effect.scoped))
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const restarted = ActivityRestoreService.make(database, { authority })
    expect(!!(yield* restarted.preview(request))).toBe(scenario === "refused")
    expect((yield* restarted.state()).rows[0]?.outcome).toBe(scenario === "refused" ? "Occupied" : "Unknown")
  }).pipe(Effect.provide(Database.layerFromPath(filename)), Effect.scoped))
})

function custodyReceipts(root: string) {
  return Array.from({ length: ActivityRestore.maxResults + 2 }, (_, index) => ({
    preview_id: `apply-${index}`, approval_id: `approval-${index}`, target_id: `target-${index}`, generation: "1",
    confirmed_at: index, source: path.join(root, `source-${index}`), destination: path.join(root, `custody-${index}`),
    identity: `1:${index + 1}`, outcome: "Out" as const,
  }))
}

test("persisted unresolved apply or restore fences aliases across generations", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const source = path.join(directory.path, "source")
    const destination = path.join(directory.path, "custody")
    const request = { approvalID: "approval", targetID: "target", generation: "1" }
    yield* database.db.insert(ActivityApplyTable).values({ preview_id: "apply", approval_id: request.approvalID,
      target_id: request.targetID, generation: request.generation, confirmed_at: 1, source, destination, identity: "1:2", outcome: "Out" }).run()
    const authority: ActivityRestoreService.Authority = { prepare: () => Effect.die("must not prepare") }
    const service = ActivityRestoreService.make(database, { authority })
    const preview = yield* service.preview(request)
    if (!preview) throw new Error("missing preview")
    yield* database.db.insert(ActivityApplyTable).values({ preview_id: "unresolved", approval_id: "other", target_id: "other",
      generation: "2", confirmed_at: 2, source: destination, destination: path.join(directory.path, "other"), identity: "3:4", outcome: "Unknown" }).run()
    expect(yield* service.confirm({ previewID: preview.previewID })).toBeUndefined()
    expect(yield* database.db.select().from(ActivityRestoreTable).all()).toEqual([])
    yield* database.db.insert(ActivityRestoreTable).values({ preview_id: "unknown", apply_id: "older", approval_id: "other",
      target_id: "other", generation: "3", confirmed_at: 3, source: path.join(directory.path, "older"),
      destination: path.join(directory.path, "older-custody"), identity: "1:2", outcome: "Unknown" }).run()
    expect(yield* ActivityRestoreService.make(database, { authority }).preview(request)).toBeUndefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

test("restore state reads the current original path and fails closed when unavailable", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const row = custodyReceipts(directory.path)[0]!
    yield* database.db.insert(ActivityApplyTable).values(row).run()
    const request = { approvalID: row.approval_id, targetID: row.target_id, generation: row.generation }
    const authority: ActivityRestoreService.Authority = {
      inspect: ({ source }) => Effect.succeed(source === row.source ? "present" : "unavailable"),
      prepare: () => Effect.succeed(undefined),
    }
    const service = ActivityRestoreService.make(database, { authority })
    expect((yield* service.state(request)).rows[0]?.outcome).toBe("Occupied")
    expect(ActivityRestore.decodeState(yield* service.state(request))._tag).toBe("Some")
    const unavailable = ActivityRestoreService.make(database, { authority: { ...authority, inspect: () => Effect.succeed("unavailable") } })
    expect((yield* unavailable.state(request)).rows[0]?.outcome).toBe("Unknown")
    const absent = ActivityRestoreService.make(database, { authority: { ...authority, inspect: () => Effect.succeed("absent") } })
    expect((yield* absent.state(request)).rows[0]?.outcome).toBe("Out")
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "activity.sqlite"))), Effect.scoped))
})

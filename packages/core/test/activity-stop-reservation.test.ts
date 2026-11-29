import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ActivityActionLedger } from "../src/activity-action-ledger"
import { ActivityStopReservation } from "../src/activity-stop-reservation"
import { ActivitySuspensionLedger } from "../src/activity-suspension-ledger"
import { tmpdir } from "./fixture/tmpdir"

const scope = { ownerID: "owner", instanceID: "instance-1" }
const observation = (id: string, member: string) => ({ targetID: id, kind: "tree" as const, label: id, owner: "server",
  identity: `native-${id}`, members: [member], dirty: null, eligible: ["stop-query", "suspend", "resume"] as const })
const entry = (id: string, member: string, generation: string) => ({ recordID: id, treeID: `native-${id}`, generation, members: [member] })

test("atomically fences overlaps across instances, survives restart, and only releases pending not-dispatched", async () => {
  await using directory = await tmpdir()
  const file = path.join(directory.path, "stop.sqlite")
  const layer = () => Database.layerFromPath(file)
  const reservation = await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const first = yield* actions.record(observation("tree-a", "1:1"))
    const second = yield* actions.record(observation("tree-b", "2:2"))
    const left = ActivityStopReservation.make(database)
    const right = ActivityStopReservation.make(database)
    const request = { scope, humanID: "human", targets: [entry("tree-a", "1:1", first.generation)] }
    const race = yield* Effect.promise(() => Promise.all([left.reserve(request), right.reserve({ ...request, scope: { ...scope, instanceID: "instance-2" } })]))
    expect(race.filter(Boolean)).toHaveLength(1)
    const free = yield* Effect.promise(() => right.reserve({ ...request, targets: [entry("tree-b", "2:2", second.generation)] }))
    expect(free).toBeDefined()
    yield* Effect.promise(() => right.finish(free!, "not-dispatched"))
    return race.find((id) => id !== undefined)!
  }).pipe(Effect.provide(layer()), Effect.scoped))
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const ledger = ActivityStopReservation.make(database)
    const request = { scope: { ...scope, instanceID: "restarted" }, humanID: "human", targets: [entry("tree-a", "1:1", "1")] }
    expect(yield* Effect.promise(() => ledger.reserve(request))).toBeUndefined()
    yield* Effect.promise(() => ledger.finish(reservation, "unknown"))
    expect(yield* Effect.promise(() => ledger.finish(reservation, "not-dispatched").then(() => false, () => true))).toBe(true)
    expect(yield* Effect.promise(() => ledger.reserve(request))).toBeUndefined()
  }).pipe(Effect.provide(layer()), Effect.scoped))
})

test("validates the complete batch and the durable partial complement within the reservation transaction", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const target = yield* actions.record({ ...observation("tree-a", "1:1"), members: ["1:1", "2:2"] })
    const other = yield* actions.record(observation("tree-b", "3:3"))
    const marks = ActivitySuspensionLedger.make(database, "seat")
    const scopeMark = { treeID: "tree-a", generation: target.generation }
    const attempt = yield* marks.beginSuspend({ scope: scopeMark, members: target.members })
    yield* marks.settle({ scope: scopeMark, markID: attempt!.markID, attemptID: attempt!.pending!.id,
      outcomes: [{ memberID: "1:1", effect: "changed" }, { memberID: "2:2", effect: "unchanged" }] })
    const ledger = ActivityStopReservation.make(database)
    const request = { scope, humanID: "human", targets: [entry("tree-a", "2:2", target.generation)] }
    const bad = { ...request, targets: [...request.targets, entry("tree-b", "3:3", "999")] }
    expect(yield* Effect.promise(() => ledger.reserve(bad))).toBeUndefined()
    expect(yield* Effect.promise(() => ledger.reserve({ ...request, targets: [entry("tree-a", "1:1", target.generation)] }))).toBeUndefined()
    expect(yield* Effect.promise(() => ledger.reserve({ ...request, targets: [{ ...request.targets[0]!, treeID: "wrong" }] }))).toBeUndefined()
    const reserved = yield* Effect.promise(() => ledger.reserve({ ...request, targets: [...request.targets, entry("tree-b", "3:3", other.generation)] }))
    expect(reserved).toBeDefined()
    expect(yield* Effect.promise(() => ledger.reserve(request))).toBeUndefined()
    yield* Effect.promise(() => ledger.finish(reserved!, "not-dispatched"))
    const retry = yield* Effect.promise(() => ledger.reserve(request))
    expect(retry).toBeDefined()
    yield* Effect.promise(() => ledger.finish(reserved!, "not-dispatched"))
    expect(yield* Effect.promise(() => ledger.reserve(request))).toBeUndefined()
    yield* Effect.promise(() => ledger.finish(retry!, "submitted"))
    expect(yield* Effect.promise(() => ledger.finish(retry!, "not-dispatched").then(() => false, () => true))).toBe(true)
    expect(yield* Effect.promise(() => ledger.reserve(request))).toBeUndefined()
    expect(yield* Effect.promise(() => ledger.finish(retry!, "invalid" as "unknown").then(() => false, () => true))).toBe(true)
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
})

test("rejects noncanonical, unauthorized, and inconsistent inputs without reserving other targets", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const a = yield* actions.record(observation("tree-a", "1:1"))
    const b = yield* actions.record({ ...observation("tree-b", "2:2"), eligible: ["suspend"] })
    const ledger = ActivityStopReservation.make(database)
    const item = entry("tree-a", "1:1", a.generation)
    const request = { scope, humanID: "human", targets: [item] }
    for (const invalid of [
      { ...request, humanID: " " },
      { ...request, targets: [{ ...item, generation: "2" }] },
      { ...request, targets: [{ ...item, members: ["1:1", "1:1"] }] },
      { ...request, targets: [{ ...item, members: ["9:9"] }] },
      { ...request, targets: [entry("tree-b", "2:2", b.generation), item] },
      { ...request, targets: [item, entry("tree-b", "2:2", b.generation)] },
      { ...request, targets: [item, item] },
    ]) expect(yield* Effect.promise(() => ledger.reserve(invalid))).toBeUndefined()
    expect(yield* Effect.promise(() => ledger.reserve(request))).toBeDefined()
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
})

test("propagates storage errors instead of claiming a reservation or settlement", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const target = yield* actions.record(observation("tree-a", "1:1"))
    const ledger = ActivityStopReservation.make(database)
    yield* database.db.run("DROP TABLE activity_stop_reservation_target")
    const request = { scope, humanID: "human", targets: [entry("tree-a", "1:1", target.generation)] }
    expect(yield* Effect.promise(() => ledger.reserve(request).then(() => false, () => true))).toBe(true)
    yield* database.db.run("DROP TABLE activity_stop_reservation")
    expect(yield* Effect.promise(() => ledger.finish("missing", "not-dispatched").then(() => false, () => true))).toBe(true)
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
})

test("fences native members across changed record and tree aliases and snapshots caller input", async () => {
  await using directory = await tmpdir()
  await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const old = yield* actions.record(observation("old", "1:1"))
    const fresh = yield* actions.record(observation("new", "1:1"))
    const ledger = ActivityStopReservation.make(database)
    const request = { scope, humanID: "human", targets: [entry("old", "1:1", old.generation)] }
    const pending = ledger.reserve(request)
    request.targets[0]!.members[0] = "9:9"
    const reservation = yield* Effect.promise(() => pending)
    expect(reservation).toBeDefined()
    expect(yield* Effect.promise(() => ledger.reserve({ scope: { ...scope, instanceID: "restart" }, humanID: "human",
      targets: [entry("new", "1:1", fresh.generation)] }))).toBeUndefined()
    expect(yield* Effect.promise(() => ledger.finish("missing", "not-dispatched").then(() => false, () => true))).toBe(true)
    yield* Effect.promise(() => ledger.finish(reservation!, "unknown"))
    yield* Effect.promise(() => ledger.finish(reservation!, "unknown"))
    expect(yield* Effect.promise(() => ledger.finish(reservation!, "submitted").then(() => false, () => true))).toBe(true)
  }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
})

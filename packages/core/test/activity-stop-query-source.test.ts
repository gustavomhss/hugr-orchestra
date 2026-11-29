import { describe, expect, test } from "bun:test"
import { ActivityStopQuerySource } from "../src/activity-stop-query-source"
import type { ActivityMonitor } from "../src/activity-monitor"
import { Database } from "@orchestra/core/database/database"
import { ActivityActionLedger } from "../src/activity-action-ledger"
import { ActivitySuspensionLedger } from "../src/activity-suspension-ledger"
import { Effect } from "effect"
import path from "node:path"
import { tmpdir } from "./fixture/tmpdir"

const scope = { ownerID: "owner", instanceID: "instance" }
const records = [{ recordID: "one", treeID: "tree", generation: "1", state: "alive" as const,
  inspectionFailed: false, executable: "worker", owner: "backend", pid: 1, stoppedMembers: [] }]
const inventory: ActivityMonitor.InventorySnapshot = { recordID: "one", treeID: "tree", observedAt: 1, platform: "linux",
  complete: true, proof: "stable-control-membership", observations: [{ id: "1:2", pid: 1, parentPid: null, name: "worker" }] }

describe("stop query source", () => {
  test("uses a scoped live lease and the named native inventory", async () => {
    await using directory = await tmpdir()
    await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    const target = yield* actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
      members: ["1:2"], dirty: null, eligible: ["stop-query"] })
    let released = false
    const read = ActivityStopQuerySource.make({
      database,
      acquire: async () => ({ scope, records, complete: true, valid: async () => true, release: async () => { released = true } }),
      inventory: async () => inventory,
    })
    const snapshot = yield* Effect.promise(() => read(scope))
    expect(snapshot?.records[0].members).toEqual([{ id: "1:2", name: "worker" }])
    expect(snapshot?.complete).toBe(true)
    expect(released).toBe(true)
    expect(target.generation).toBe("1")
    }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
  })
  test("reads two inventories without overlapping supervisor requests and releases on failure", async () => {
    await using directory = await tmpdir()
    await Effect.runPromise(Effect.gen(function* () {
      const database = yield* Database.Service
      const actions = yield* ActivityActionLedger.make
      yield* actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
        members: ["1:2"], dirty: null, eligible: ["stop-query"] })
      yield* actions.record({ targetID: "two", kind: "tree", label: "worker", owner: "backend", identity: "tree-two",
        members: ["3:4"], dirty: null, eligible: ["stop-query"] })
      const leased = [...records, { ...records[0]!, recordID: "two", treeID: "tree-two", pid: 3 }]
      let busy = false
      let overlap = false
      let released = 0
      let fail = false
      const read = ActivityStopQuerySource.make({ database,
        acquire: async () => ({ scope, records: leased, complete: true, valid: async () => true, release: async () => { released++ } }),
        inventory: async (id) => {
          if (busy) overlap = true
          busy = true
          await Promise.resolve()
          busy = false
          if (fail && id === "two") throw new Error("unavailable")
          return id === "one" ? inventory : { ...inventory, recordID: "two", treeID: "tree-two",
            observations: [{ id: "3:4", pid: 3, parentPid: null, name: "worker" }] }
        },
      })
      expect((yield* Effect.promise(() => read(scope)))?.records).toHaveLength(2)
      expect(overlap).toBe(false)
      fail = true
      expect(yield* Effect.promise(() => read(scope))).toBeUndefined()
      expect(released).toBe(2)
    }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
  })
  test("refuses wrong scope, incomplete inventory and lease loss", async () => {
    await using directory = await tmpdir()
    await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    yield* actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
      members: ["1:2"], dirty: null, eligible: ["stop-query"] })
    let validCalls = 0
    let released = 0
    let current = inventory
    let leaseScope = scope
    let valid = true
    let loseLease = true
    const read = ActivityStopQuerySource.make({
      database,
      acquire: async () => ({ scope: leaseScope, records, complete: true, valid: async () => { validCalls++; return valid },
        release: async () => { released++ } }),
      inventory: async () => { if (loseLease) valid = false; return current },
    })
    expect(yield* Effect.promise(() => read(scope))).toBeUndefined()
    valid = true
    loseLease = false
    current = { ...inventory, complete: false, proof: "unavailable" }
    expect(yield* Effect.promise(() => read(scope))).toBeUndefined()
    leaseScope = { ...scope, instanceID: "other" }
    valid = true
    expect(yield* Effect.promise(() => read(scope))).toBeUndefined()
    expect(validCalls).toBeGreaterThan(0)
    expect(released).toBe(3)
    }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
  })
  test("refuses the whole batch when any tree inventory does not match", async () => {
    await using directory = await tmpdir()
    await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    yield* actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
      members: ["1:2"], dirty: null, eligible: ["stop-query"] })
    yield* actions.record({ targetID: "two", kind: "tree", label: "worker", owner: "backend", identity: "tree-two",
      members: ["1:2"], dirty: null, eligible: ["stop-query"] })
    const read = ActivityStopQuerySource.make({
      database,
      acquire: async () => ({ scope, records: [...records, { ...records[0], recordID: "two", treeID: "tree-two" }],
        complete: true, valid: async () => true, release: async () => {} }),
      inventory: async (recordID) => recordID === "one" ? inventory : { ...inventory, recordID: "two" },
    })
    expect(yield* Effect.promise(() => read(scope))).toBeUndefined()
    }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
  })
  test("refuses unavailable leases, missing names and suspended records", async () => {
    await using directory = await tmpdir()
    await Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const actions = yield* ActivityActionLedger.make
    yield* actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
      members: ["1:2"], dirty: null, eligible: ["stop-query"] })
    const unavailable = ActivityStopQuerySource.make({ database, acquire: async () => undefined, inventory: async () => inventory })
    expect(yield* Effect.promise(() => unavailable(scope))).toBeUndefined()
    const badName = ActivityStopQuerySource.make({
      database,
      acquire: async () => ({ scope, records, complete: true, valid: async () => true, release: async () => {} }),
      inventory: async () => ({ ...inventory, observations: [{ ...inventory.observations[0], name: " " }] }),
    })
    expect(yield* Effect.promise(() => badName(scope))).toBeUndefined()
    const suspended = ActivityStopQuerySource.make({
      database,
      acquire: async () => ({ scope, records: [{ ...records[0], state: "suspended" as const }], complete: true,
        valid: async () => true, release: async () => {} }), inventory: async () => inventory,
    })
    expect(yield* Effect.promise(() => suspended(scope))).toBeUndefined()
    }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
  })
  test("selects a ledger-marked partial tree from exact native membership and keeps a second tree alive", async () => {
    await using directory = await tmpdir()
    await Effect.runPromise(Effect.gen(function* () {
      const database = yield* Database.Service
      const actions = yield* ActivityActionLedger.make
      const marks = ActivitySuspensionLedger.make(database, "seat")
      const first = yield* actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
        members: ["1:2", "2:3"], dirty: null, eligible: ["stop-query", "stop-tree", "suspend", "resume"] })
      const second = yield* actions.record({ targetID: "two", kind: "tree", label: "worker", owner: "backend", identity: "tree-two",
        members: ["3:4"], dirty: null, eligible: ["stop-query"] })
      const started = yield* marks.beginSuspend({ scope: { treeID: "one", generation: first.generation }, members: ["1:2", "2:3"] })
      yield* marks.settle({ scope: { treeID: "one", generation: first.generation }, markID: started!.markID,
        attemptID: started!.pending!.id, outcomes: [
          { memberID: "1:2", effect: "changed" }, { memberID: "2:3", effect: "unchanged" },
        ] })
      expect(yield* marks.read("one")).toMatchObject({ phase: "partial", suspended: ["1:2"], uncertain: [] })
      const leasedRecords = [
        { ...records[0]!, recordID: "one", treeID: "tree", generation: first.generation },
        { ...records[0]!, recordID: "two", treeID: "tree-two", generation: second.generation },
      ]
      const read = ActivityStopQuerySource.make({ database,
        acquire: async () => ({ scope, records: leasedRecords, complete: true, valid: async () => true, release: async () => {} }),
        inventory: async (recordID) => recordID === "one"
          ? { ...inventory, recordID: "one", treeID: "tree", observations: [
            { id: "1:2", pid: 1, parentPid: null, name: "worker" }, { id: "2:3", pid: 2, parentPid: 1, name: "child" },
          ] }
          : { ...inventory, recordID: "two", treeID: "tree-two", observations: [
            { id: "3:4", pid: 3, parentPid: null, name: "worker" },
          ] },
      })
      const snapshot = yield* Effect.promise(() => read(scope))
      expect(snapshot?.records.map((record) => [record.recordID, record.state, record.stoppedMembers])).toEqual([
        ["one", "partial", ["1:2"]], ["two", "alive", []],
      ])
    }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
  })
  test("refuses an epoch change between the two SQLite ledger reads", async () => {
    await using directory = await tmpdir()
    await Effect.runPromise(Effect.gen(function* () {
      const database = yield* Database.Service
      const actions = yield* ActivityActionLedger.make
      yield* actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
        members: ["1:2"], dirty: null, eligible: ["stop-query"] })
      let changed = false
      const read = ActivityStopQuerySource.make({ database,
        acquire: async () => ({ scope, records, complete: true, valid: async () => true, release: async () => {} }),
        inventory: async () => {
          if (!changed) {
            changed = true
            await Effect.runPromise(actions.record({ targetID: "one", kind: "tree", label: "worker", owner: "backend", identity: "tree",
              members: ["1:2", "2:3"], dirty: null, eligible: ["stop-query"] }))
          }
          return inventory
        },
      })
      expect(yield* Effect.promise(() => read(scope))).toBeUndefined()
    }).pipe(Effect.provide(Database.layerFromPath(path.join(directory.path, "stop.sqlite"))), Effect.scoped))
  })
})

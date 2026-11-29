import { describe, expect, test } from "bun:test"
import { ActivityStopQuerySource } from "../src/activity-stop-query-source"
import type { ActivityMonitor } from "../src/activity-monitor"

const scope = { ownerID: "owner", instanceID: "instance" }
const records = [{ recordID: "one", treeID: "tree", generation: "gen", state: "alive" as const,
  inspectionFailed: false, executable: "worker", owner: "backend", pid: 1, stoppedMembers: [] }]
const inventory: ActivityMonitor.InventorySnapshot = { recordID: "one", treeID: "tree", observedAt: 1, platform: "linux",
  complete: true, proof: "stable-control-membership", observations: [{ id: "1:2", pid: 1, parentPid: null, name: "worker" }] }

describe("stop query source", () => {
  test("uses a scoped live lease and the named native inventory", async () => {
    let released = false
    const read = ActivityStopQuerySource.make({
      acquire: async () => ({ scope, records, complete: true, valid: async () => true, release: async () => { released = true } }),
      inventory: async () => inventory,
    })
    const snapshot = await read(scope)
    expect(snapshot?.records[0].members).toEqual([{ id: "1:2", name: "worker" }])
    expect(snapshot?.complete).toBe(true)
    expect(released).toBe(true)
  })
  test("refuses wrong scope, incomplete inventory and lease loss", async () => {
    let validCalls = 0
    let released = 0
    let current = inventory
    let leaseScope = scope
    let valid = true
    let loseLease = true
    const read = ActivityStopQuerySource.make({
      acquire: async () => ({ scope: leaseScope, records, complete: true, valid: async () => { validCalls++; return valid },
        release: async () => { released++ } }),
      inventory: async () => { if (loseLease) valid = false; return current },
    })
    expect(await read(scope)).toBeUndefined()
    valid = true
    loseLease = false
    current = { ...inventory, complete: false, proof: "unavailable" }
    expect(await read(scope)).toBeUndefined()
    leaseScope = { ...scope, instanceID: "other" }
    valid = true
    expect(await read(scope)).toBeUndefined()
    expect(validCalls).toBeGreaterThan(0)
    expect(released).toBe(3)
  })
  test("refuses the whole batch when any tree inventory does not match", async () => {
    const read = ActivityStopQuerySource.make({
      acquire: async () => ({ scope, records: [...records, { ...records[0], recordID: "two", treeID: "tree-two" }],
        complete: true, valid: async () => true, release: async () => {} }),
      inventory: async (recordID) => recordID === "one" ? inventory : { ...inventory, recordID: "two" },
    })
    expect(await read(scope)).toBeUndefined()
  })
  test("refuses unavailable leases, missing names and suspended records", async () => {
    const unavailable = ActivityStopQuerySource.make({ acquire: async () => undefined, inventory: async () => inventory })
    expect(await unavailable(scope)).toBeUndefined()
    const badName = ActivityStopQuerySource.make({
      acquire: async () => ({ scope, records, complete: true, valid: async () => true, release: async () => {} }),
      inventory: async () => ({ ...inventory, observations: [{ ...inventory.observations[0], name: " " }] }),
    })
    expect(await badName(scope)).toBeUndefined()
    const suspended = ActivityStopQuerySource.make({
      acquire: async () => ({ scope, records: [{ ...records[0], state: "suspended" as const }], complete: true,
        valid: async () => true, release: async () => {} }), inventory: async () => inventory,
    })
    expect(await suspended(scope)).toBeUndefined()
  })
})

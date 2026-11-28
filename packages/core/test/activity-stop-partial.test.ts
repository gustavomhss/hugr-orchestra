import { describe, expect, test } from "bun:test"
import { ActivityStopPartial } from "../src/activity-stop-partial"
import type { ActivityActionLedger } from "../src/activity-action-ledger"
import type { ActivitySuspensionLedger } from "../src/activity-suspension-ledger"

const target: ActivityActionLedger.Target = {
  targetID: "tree", kind: "tree", label: "tree", owner: "owner", identity: "native-tree", generation: "2",
  members: ["1:1", "2:2"], dirty: null, eligible: ["stop-tree"],
}
const mark: ActivitySuspensionLedger.Record = {
  markID: "mark", scope: { treeID: "tree", generation: "2" }, phase: "partial", suspended: ["1:1"], uncertain: [],
}
const inventory = { treeID: "tree", identity: "native-tree", generation: "2", complete: true, members: ["1:1", "2:2", "3:3"] }

describe("partial stop selection", () => {
  test("excludes marked members and includes native members absent from the sample", () => {
    expect(ActivityStopPartial.select({ target, mark, inventory })).toEqual(["2:2", "3:3"])
  })

  test("refuses incomplete, stale, inconsistent or ambiguous evidence", () => {
    const cases = [
      { target, mark, inventory: { ...inventory, complete: false } },
      { target, mark, inventory: { ...inventory, treeID: "other" } },
      { target, mark, inventory: { ...inventory, identity: "other" } },
      { target, mark, inventory: { ...inventory, generation: "3" } },
      { target, mark: { ...mark, scope: { treeID: "other", generation: "2" } }, inventory },
      { target, mark: { ...mark, scope: { treeID: "tree", generation: "3" } }, inventory },
      { target, mark: { ...mark, pending: { id: "attempt", action: "suspend" as const, members: ["2:2"] } }, inventory },
      { target, mark: { ...mark, uncertain: ["2:2"] }, inventory },
      { target, mark: { ...mark, phase: "unknown" as const }, inventory },
      { target, mark: { ...mark, suspended: ["9:9"] }, inventory },
      { target, mark: { ...mark, suspended: ["1:1", "1:1"] }, inventory },
      { target, mark, inventory: { ...inventory, members: ["1:1", "2:2", "2:2"] } },
      { target: { ...target, members: ["1:1", "1:1"] }, mark, inventory },
      { target: { ...target, members: ["1:1", "9:9"] }, mark, inventory },
      { target, mark, inventory: { ...inventory, members: ["1:1", "2:2", "invalid"] } },
      { target, mark: { ...mark, suspended: inventory.members }, inventory },
      { target, mark: { ...mark, suspended: [] }, inventory },
      { target: { ...target, kind: "object" as const }, mark, inventory },
      { target: { ...target, eligible: [] }, mark, inventory },
    ]
    for (const input of cases) expect(ActivityStopPartial.select(input)).toBeUndefined()
  })
})

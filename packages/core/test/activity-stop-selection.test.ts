import { describe, expect, test } from "bun:test"
import { ActivityStopSelection } from "../src/activity-stop-selection"

const input = {
  query: "luna",
  selectedObservationIDs: ["obs-a", "obs-b"],
  observations: [
    { observationID: "obs-a", treeID: "tree-a", members: ["member-1", "member-2"] },
    { observationID: "obs-b", treeID: "tree-a", members: ["member-2"] },
  ],
  trees: [{ treeID: "tree-a", generation: "4", supervisorID: "supervisor-a", owned: true,
    members: ["member-1", "member-2"], stoppedMembers: ["member-2"] }],
}

describe("ActivityStopSelection", () => {
  test("prepares an immutable exact target and explicitly keeps stopped members", () => {
    const preview = ActivityStopSelection.prepare(input)
    expect(preview).toEqual({
      query: "luna",
      selectedObservationIDs: ["obs-a", "obs-b"],
      targets: [{ treeID: "tree-a", generation: "4", supervisorID: "supervisor-a", members: ["member-1"] }],
      kept: [
        { observationID: "obs-a", treeID: "tree-a", members: ["member-2"], reason: "already-stopped" },
        { observationID: "obs-b", treeID: "tree-a", members: ["member-2"], reason: "already-stopped" },
      ],
    })
    expect(Object.isFrozen(preview)).toBe(true)
    expect(Object.isFrozen(preview?.targets[0]?.members)).toBe(true)
  })

  test("confirms only when the full recalculated classifications are identical", () => {
    const preview = ActivityStopSelection.prepare(input)
    expect(ActivityStopSelection.confirm(preview!, input).ok).toBe(true)
    expect(ActivityStopSelection.confirm(preview!, { ...input, query: "other" })).toEqual({ ok: false, reason: "stale" })
    expect(ActivityStopSelection.confirm(preview!, { ...input, trees: [] })).toEqual({ ok: false, reason: "stale" })
    expect(ActivityStopSelection.confirm(preview!, { ...input, selectedObservationIDs: ["obs-a"] })).toEqual({ ok: false, reason: "stale" })
  })

  test("keeps unauthorized and missing observations visible instead of dropping them", () => {
    const preview = ActivityStopSelection.prepare({ ...input, selectedObservationIDs: ["obs-a", "missing"],
      trees: [{ ...input.trees[0], owned: false }] })
    expect(preview?.targets).toEqual([])
    expect(preview?.kept.map((item) => item.reason)).toEqual(["not-owned", "observation-missing"])
  })

  test("rejects unbounded, duplicate, and empty selection inputs", () => {
    expect(ActivityStopSelection.prepare({ ...input, selectedObservationIDs: [] })).toBeUndefined()
    expect(ActivityStopSelection.prepare({ ...input, selectedObservationIDs: ["obs-a", "obs-a"] })).toBeUndefined()
    expect(ActivityStopSelection.prepare({ ...input, selectedObservationIDs: Array(257).fill("obs-a") })).toBeUndefined()
  })
})

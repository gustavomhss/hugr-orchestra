import { describe, expect, test } from "bun:test"
import { ActivityStopQueryPreview } from "../src/activity-stop-query-preview"

const record: ActivityStopQueryPreview.Record = {
  recordID: "record-b", treeID: "supervisor-b", generation: "gen-1", state: "partial", inspectionFailed: false,
  executable: "Bun", owner: "seat", pid: 123, members: [{ id: "native-2", name: "Worker" }, { id: "native-1" }], stoppedMembers: ["native-2"], durableStopMark: true,
}
const snapshot: ActivityStopQueryPreview.Snapshot = {
  complete: true, ownerID: "owner-1", instanceID: "instance-1", records: [record,
    { ...record, recordID: "record-a", treeID: "supervisor-a", state: "alive", executable: "Node", pid: 124,
      members: [{ id: "native-3" }], stoppedMembers: [] }],
}

describe("stop query preview", () => {
  test("names selected and kept members using the tree filter and stable order", () => {
    expect(ActivityStopQueryPreview.prepare({ snapshot, query: "  WoRkEr " })).toEqual({
      ownerID: "owner-1", instanceID: "instance-1", query: "worker",
      selected: [{ recordID: "record-b", treeID: "supervisor-b", generation: "gen-1", members: ["native-1"] }],
      kept: [
        { recordID: "record-a", treeID: "supervisor-a", generation: "gen-1", members: ["native-3"], reason: "filter-miss" },
        { recordID: "record-b", treeID: "supervisor-b", generation: "gen-1", members: ["native-2"], reason: "already-stopped" },
      ],
    })
    expect(ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, records: [...snapshot.records].reverse() }, query: "worker" }))
      .toEqual(ActivityStopQueryPreview.prepare({ snapshot, query: "worker" }))
  })
  test("keeps unsafe states and inspection failures visible", () => {
    const result = ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, records: [
      { ...snapshot.records[1], state: "unknown" }, { ...record, state: "alive", stoppedMembers: [], inspectionFailed: true },
      { ...snapshot.records[1], recordID: "record-c", treeID: "supervisor-c", members: [{ id: "native-4" }], state: "suspended" },
    ] }, query: "seat" })
    expect(result?.kept.map((item) => item.reason)).toEqual(["ineligible-state", "inspection-failed"])
    expect(result?.selected[0].treeID).toBe("supervisor-c")
  })
  test("rejects incomplete, ambiguous, unexpected and empty selection", () => {
    expect(ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, complete: false } as unknown as ActivityStopQueryPreview.Snapshot, query: "seat" })).toBeUndefined()
    expect(ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, records: [record, record] }, query: "seat" })).toBeUndefined()
    expect(ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, records: [{ ...record, state: "surprise" } as unknown as ActivityStopQueryPreview.Record] }, query: "seat" })).toBeUndefined()
    expect(ActivityStopQueryPreview.prepare({ snapshot, query: "not present" })).toBeUndefined()
    expect(ActivityStopQueryPreview.prepare({ snapshot, query: "  " })).toBeUndefined()
    expect(ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, records: [{ ...record, stoppedMembers: [] }] }, query: "seat" })).toBeUndefined()
    expect(ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, records: [{ ...record, durableStopMark: false }] }, query: "seat" })).toBeUndefined()
    expect(ActivityStopQueryPreview.prepare({ snapshot: { ...snapshot, records: [{ ...record, stoppedMembers: ["missing"] }] }, query: "seat" })).toBeUndefined()
  })
})

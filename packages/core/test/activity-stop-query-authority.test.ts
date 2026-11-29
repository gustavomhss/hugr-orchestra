import { describe, expect, test } from "bun:test"
import { ActivityStopQueryAuthority } from "../src/activity-stop-query-authority"
import type { ActivityStopQueryPreview } from "../src/activity-stop-query-preview"

const source: ActivityStopQueryPreview.Snapshot = {
  complete: true, ownerID: "owner", instanceID: "instance", records: [
    { recordID: "one", treeID: "tree-one", generation: "g1", state: "alive", inspectionFailed: false,
      executable: "Bun", owner: "backend", pid: 42, members: [{ id: "42:123", name: "worker" }], stoppedMembers: [] },
    { recordID: "two", treeID: "tree-two", generation: "g2", state: "alive", inspectionFailed: false,
      executable: "Node", owner: "backend", pid: 43, members: [{ id: "43:124", name: "other" }], stoppedMembers: [] },
  ],
}
const scope = { ownerID: "owner", instanceID: "instance", query: "worker" }

function fixture() {
  let current = structuredClone(source)
  let clock = 1000
  let authorized = true
  let calls = 0
  const batches: string[][] = []
  const service = ActivityStopQueryAuthority.make({
    read: async () => structuredClone(current),
    authorizeHuman: async ({ humanID, proof }) => authorized && humanID === "human" && proof === "verified",
    reserve: async () => "reservation",
    finish: async () => {},
    stopBatch: async ({ selected }) => { calls++; batches.push(selected.flatMap((target) => [...target.members])) },
    now: () => clock,
  })
  return { service, setSnapshot: (next: ActivityStopQueryPreview.Snapshot) => { current = next },
    setTime: (next: number) => { clock = next }, deny: () => { authorized = false }, calls: () => calls, batches }
}

function confirmation(preview: ActivityStopQueryAuthority.Preview) {
  return { token: preview.token, humanID: "human", proof: "verified", selected: preview.selected, kept: preview.kept }
}

describe("stop query authority", () => {
  test("confirms the specific nominal preview once as one validated batch", async () => {
    const item = fixture()
    const preview = (await item.service.preview(scope))!
    expect(preview.selected[0].treeID).toBe("tree-one")
    expect(preview.kept[0].treeID).toBe("tree-two")
    expect(preview.selected[0]).toMatchObject({ executable: "Bun", owner: "backend", memberNames: [{ id: "42:123", name: "worker" }] })
    expect(preview.kept[0]).toMatchObject({ executable: "Node", owner: "backend", memberNames: [{ id: "43:124", name: "other" }] })
    expect(await item.service.confirm(confirmation(preview))).toBe("submitted")
    expect(item.batches).toEqual([["42:123"]])
    expect(await item.service.confirm(confirmation(preview))).toBe("refused")
    expect(item.calls()).toBe(1)
  })
  test("refuses changed confirmation, unverified human, expiration and whitespace", async () => {
    const item = fixture()
    expect(await item.service.preview({ ...scope, query: " " })).toBeUndefined()
    const first = (await item.service.preview(scope))!
    expect(await item.service.confirm({ ...confirmation(first), kept: [] })).toBe("refused")
    const second = (await item.service.preview(scope))!
    item.deny()
    expect(await item.service.confirm(confirmation(second))).toBe("refused")
    const third = (await item.service.preview(scope))!
    item.setTime(third.expiresAt)
    expect(await item.service.confirm(confirmation(third))).toBe("refused")
    expect(item.calls()).toBe(0)
  })
  test("refuses drift, unknown, incompleteness and wrong owner before any batch", async () => {
    const item = fixture()
    const first = (await item.service.preview(scope))!
    item.setSnapshot({ ...source, records: [source.records[0], { ...source.records[1], generation: "changed" }] })
    expect(await item.service.confirm(confirmation(first))).toBe("refused")
    item.setSnapshot({ ...source, records: [source.records[0], { ...source.records[1], state: "unknown" }] })
    expect(await item.service.preview(scope)).toBeUndefined()
    item.setSnapshot({ ...source, complete: false } as unknown as ActivityStopQueryPreview.Snapshot)
    expect(await item.service.preview(scope)).toBeUndefined()
    item.setSnapshot({ ...source, records: [{ ...source.records[0], members: [{ id: "42", name: "worker" }] }] })
    expect(await item.service.preview(scope)).toBeUndefined()
    item.setSnapshot({ ...source, records: [{ ...source.records[0], members: [{ id: "42:123" }] }] })
    expect(await item.service.preview(scope)).toBeUndefined()
    item.setSnapshot({ ...source, ownerID: "other" })
    expect(await item.service.preview(scope)).toBeUndefined()
    expect(item.calls()).toBe(0)
  })
  test("concurrent confirmation is serialized and an uncertain effect is never replayed", async () => {
    let release: (() => void) | undefined
    let calls = 0
    const service = ActivityStopQueryAuthority.make({ read: async () => structuredClone(source), authorizeHuman: async () => true,
      reserve: async () => "reservation", finish: async () => {},
      stopBatch: async () => { calls++; await new Promise<void>((resolve) => { release = resolve }); throw new Error("uncertain") } })
    const first = (await service.preview(scope))!
    const second = (await service.preview(scope))!
    const running = service.confirm(confirmation(first))
    await Promise.resolve()
    await Promise.resolve()
    expect(await service.confirm(confirmation(second))).toBe("refused")
    // Wait until the injected effect is reached, without relying on wall-clock timing.
    while (!release) await Promise.resolve()
    release()
    expect(await running).toBe("outcome-unknown")
    expect(await service.confirm(confirmation(first))).toBe("refused")
    expect(await service.preview(scope)).toBeUndefined()
    expect(calls).toBe(1)
  })
  test("durable reservation prevents a second authority from dispatching after restart", async () => {
    let reserved = false
    let calls = 0
    const outcomes: string[] = []
    const dependencies = {
      read: async () => structuredClone(source), authorizeHuman: async () => true,
      reserve: async () => { if (reserved) return; reserved = true; return "durable" },
      finish: async (_id: string, outcome: "not-dispatched" | "submitted" | "unknown") => {
        outcomes.push(outcome)
        if (outcome === "not-dispatched") reserved = false
      },
      stopBatch: async () => { calls++ },
    }
    const first = ActivityStopQueryAuthority.make(dependencies)
    const second = ActivityStopQueryAuthority.make(dependencies)
    const previewA = (await first.preview(scope))!
    const previewB = (await second.preview(scope))!
    const results = await Promise.all([first.confirm(confirmation(previewA)), second.confirm(confirmation(previewB))])
    expect(results.sort()).toEqual(["refused", "submitted"])
    const restarted = ActivityStopQueryAuthority.make(dependencies)
    const previewC = (await restarted.preview(scope))!
    expect(await restarted.confirm(confirmation(previewC))).toBe("refused")
    expect(outcomes).toEqual(["submitted"])
    expect(calls).toBe(1)
  })
  test("expiry after reservation settles without dispatch", async () => {
    let clock = 1
    const outcomes: string[] = []
    let calls = 0
    const service = ActivityStopQueryAuthority.make({ read: async () => structuredClone(source), authorizeHuman: async () => true,
      reserve: async () => { clock = 60_001; return "durable" },
      finish: async (_id, outcome) => { outcomes.push(outcome) }, stopBatch: async () => { calls++ }, now: () => clock })
    const preview = (await service.preview(scope))!
    expect(await service.confirm(confirmation(preview))).toBe("refused")
    expect(outcomes).toEqual(["not-dispatched"])
    expect(calls).toBe(0)
  })

})

import { expect, test } from "bun:test"
import { ActivityMoveExecutor } from "../src/activity-move-executor"

const target = { id: "one", generation: "1", identity: "inode" }
const before = { source: { state: "present" as const, identity: "inode" }, destination: { state: "absent" as const } }
const after = { source: { state: "absent" as const }, destination: { state: "present" as const, identity: "inode" } }

function fixture() {
  const calls: string[] = []
  const adapter: ActivityMoveExecutor.Adapter = {
    reserve: async () => { calls.push("reserve"); return true },
    prepare: async () => ({ facts: before, claimant: "absent", sameVolume: true,
      mutation: async () => { calls.push("move"); return "accepted" },
      release: async () => { calls.push("release") } }),
    reread: async () => { calls.push("read"); return after },
    commit: async () => { calls.push("commit"); return true },
    refuse: async () => { calls.push("refuse") },
  }
  return { calls, adapter }
}

test("move reserves first, rechecks the filesystem, then atomically commits the reference and receipt", async () => {
  const { calls, adapter } = fixture()
  expect(await ActivityMoveExecutor.execute(adapter, target, "move")).toEqual({ outcome: "Moved", bytes: 0 })
  expect(calls).toEqual(["reserve", "move", "read", "commit", "release"])
})

test.each(["move", "undo"] as const)("%s refuses claimant, unreadable evidence and cross-volume before mutation", async (direction) => {
  for (const override of [{ claimant: "present" as const }, { claimant: "unknown" as const }, { sameVolume: false },
    { facts: { ...before, destination: { state: "unavailable" as const } } },
    { facts: { ...before, source: { state: "present" as const, identity: "other" } } }]) {
    const { calls, adapter } = fixture()
    const prepare = adapter.prepare
    adapter.prepare = async (...args) => ({ ...await prepare(...args), ...override })
    expect(await ActivityMoveExecutor.execute(adapter, target, direction)).toEqual({ outcome: "Refused" })
    expect(calls).toEqual(["reserve", "refuse", "release"])
  }
})

test("uncertainty remains fenced and never becomes a successful receipt", async () => {
  for (const scenario of ["mutation", "reread", "commit"] as const) {
    const { calls, adapter } = fixture()
    const prepare = adapter.prepare
    if (scenario === "mutation") adapter.prepare = async (...args) => ({ ...await prepare(...args), mutation: async () => "unknown" })
    if (scenario === "reread") adapter.reread = async () => before
    if (scenario === "commit") adapter.commit = async () => false
    expect(await ActivityMoveExecutor.execute(adapter, target, "move")).toEqual({ outcome: "Unknown" })
    expect(calls).not.toContain("refuse")
    expect(calls).toContain("release")
  }
  const { calls, adapter } = fixture()
  adapter.reserve = async () => false
  expect(await ActivityMoveExecutor.execute(adapter, target, "move")).toEqual({ outcome: "Refused" })
  expect(calls).toEqual([])
})

test("undo uses the same directional checks and commits the reversed reference", async () => {
  const { calls, adapter } = fixture()
  const prepare = adapter.prepare
  adapter.prepare = async (item, direction) => {
    expect(direction).toBe("undo")
    return prepare(item, direction)
  }
  const commit = adapter.commit
  adapter.commit = async (item, direction) => {
    expect(direction).toBe("undo")
    return commit(item, direction)
  }
  expect(await ActivityMoveExecutor.execute(adapter, target, "undo")).toEqual({ outcome: "Restored", bytes: 0 })
  expect(calls).toEqual(["reserve", "move", "read", "commit", "release"])
})

test("failed preparation or settlement never clears the durable uncertainty", async () => {
  const { calls, adapter } = fixture()
  adapter.prepare = async () => { throw new Error("prepare unavailable") }
  expect(await ActivityMoveExecutor.execute(adapter, target, "move")).toEqual({ outcome: "Unknown" })
  expect(calls).toEqual(["reserve"])
})

test("refuses move and undo when no artifact owner supplies an authority", async () => {
  expect(await ActivityMoveExecutor.execute(undefined, target, "move")).toEqual({ outcome: "Refused" })
  expect(await ActivityMoveExecutor.execute(undefined, target, "undo")).toEqual({ outcome: "Refused" })
})

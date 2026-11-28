import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { make } from "../src/activity-monitor"
import type { Child } from "../src/omni"

function fixture() {
  let settle: (result: unknown) => void = () => undefined
  const childState = {
    treeId: "11:22",
    pid: 123,
    wait: () => new Promise<unknown>((resolve) => { settle = resolve }),
    observeProcesses: async () => [],
  }
  const child = childState as unknown as Child
  const monitor = make()
  const recordID = monitor.observe(child, "runtime", "test")
  return { child, monitor, recordID, settle: (result: unknown) => settle(result), changeTreeId: () => { childState.treeId = "11:23" } }
}

describe("activity watchdog memory-limit evidence", () => {
  test("publishes only a validated sample from the matching memory-exceeded tree", async () => {
    const value = fixture()
    value.settle({ reason: "memory_exceeded", memoryLimit: { treeId: "11:22", rssBytes: 1_000_001, limitBytes: 1_000_000, sampledAt: 1234 } })
    await Promise.resolve()
    const snapshot = Schema.decodeUnknownSync(ActivityMonitor.Snapshot)(value.monitor.snapshot())
    expect(snapshot.records.find((record) => record.recordID === value.recordID)?.memoryLimit).toEqual({
      treeId: "11:22", rssBytes: 1_000_001, limitBytes: 1_000_000, sampledAt: 1234,
    })
  })

  test("does not synthesize evidence when the sample is absent or invalid", async () => {
    for (const result of [
      { reason: "exited", memoryLimit: { treeId: "11:22", rssBytes: 20, limitBytes: 10, sampledAt: 1 } },
      { reason: "memory_exceeded" },
      { reason: "memory_exceeded", memoryLimit: { treeId: "11:23", rssBytes: 20, limitBytes: 10, sampledAt: 1 } },
      { reason: "memory_exceeded", memoryLimit: { treeId: "11:22", rssBytes: 10, limitBytes: 10, sampledAt: 1 } },
      { reason: "memory_exceeded", memoryLimit: { treeId: "11:22", rssBytes: Number.MAX_SAFE_INTEGER + 1, limitBytes: 10, sampledAt: 1 } },
    ]) {
      const value = fixture()
      value.settle(result)
      await Promise.resolve()
      expect(value.monitor.snapshot().records.find((record) => record.recordID === value.recordID)?.memoryLimit).toBeUndefined()
    }
  })

  test("ignores a late result after the observed tree identity changes", async () => {
    const value = fixture()
    value.changeTreeId()
    value.settle({ reason: "memory_exceeded", memoryLimit: { treeId: "11:22", rssBytes: 20, limitBytes: 10, sampledAt: 1 } })
    await Promise.resolve()
    expect(value.monitor.snapshot().records.find((record) => record.recordID === value.recordID)?.memoryLimit).toBeUndefined()
  })
})

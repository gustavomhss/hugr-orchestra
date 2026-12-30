import assert from "node:assert/strict"
import test from "node:test"
import { repairQueue, validateReport } from "./own-ci.mjs"

const report = {
  version: 1, base: "a", head: "b", members: { cli: ["cli/new"], desktop: ["desktop/main"] },
  affected: ["cli", "desktop"], removed: ["old"], dependents: ["desktop"],
  missing: [], extra: [], unanchored: ["cli/new"], orphaned: [],
}

test("new unanchored paths and stale sources feed one stable queue including surviving consumers", () => {
  const source = { units: [{ unit: "old", stale: ["old/gone"] }, { unit: "cli", stale: ["cli/changed", "cli/new"] }] }
  const expected = {
    head: "b",
    units: [
      { unit: "cli", stale: ["cli/changed", "cli/new"] },
      { unit: "desktop", stale: ["cli/changed", "cli/new"] },
    ],
  }
  assert.deepEqual(repairQueue(report, source), expected)
  assert.deepEqual(repairQueue(report, { units: source.units.toReversed() }), expected)
})

test("an already refreshed merge or a new unit without authority cannot enqueue an automatic repair", () => {
  assert.deepEqual(repairQueue({ ...report, unanchored: [] }, { units: [] }).units, [])
  assert.deepEqual(repairQueue({ ...report, missing: ["cli"] }, { units: [] }).units, [])
})

test("a missing list or a queue for a different comparison cannot pass", () => {
  assert.throws(() => validateReport(report, "a", "c"))
  assert.throws(() => validateReport({ ...report, affected: undefined }, "a", "b"))
  validateReport(report, "a", "b")
})

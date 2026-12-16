import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import test from "node:test"
import { parseTrace } from "./parse.mts"
import { replay } from "./v1.mts"

const file = name => readFileSync(new URL("./fixtures/" + name, import.meta.url))
const failure = () => parseTrace(file("windows-failure.json").toString())

test("an exit is distinct from cleanup and the reference resolves to the exact bytes", () => {
  const trace = failure()
  assert.deepEqual(replay(trace, 2).events.map(e => e.type), ["root-exited", "tree-stopped", "artifact"])
  assert.equal(trace.events[2].outcome.exitCode, 1)
  assert.equal(trace.events[1].resources.cpuMs, undefined)
  const report = file("report.txt")
  assert.deepEqual(trace.events[4].artifact, {
    id: "report", bytes: report.length, sha256: createHash("sha256").update(report).digest("hex"),
  })
})

test("resume after a gap without manufacturing an outcome or duplicating delivery", () => {
  const trace = parseTrace(file("linux-reconnect.json").toString())
  const page = replay(trace, 1)
  assert.deepEqual(page, { cursor: 4, missing: 2, events: [trace.events[1]] })
  assert.deepEqual(replay(trace, page.cursor), { events: [], cursor: 4, missing: 0 })
  assert.throws(() => replay(trace, 5), RangeError)
  assert.throws(() => replay(trace, -1), RangeError)
})

test("the reader rejects incompatible or ambiguous evidence", () => {
  for (const change of [
    t => t.execution.version++,
    t => t.execution.target.capabilities.cpu = true,
    t => t.events[0].env = "private",
    t => t.events[1].resources = {},
    t => t.events[1].resources.rssBytes = -1,
    t => t.events[1].executionId = "other",
    t => t.events[1].seq = 1,
    t => t.events[2].outcome.exitCode = null,
    t => t.events[2] = { ...t.events[3], seq: 3 },
    t => t.events[4].artifact.sha256 = "wrong",
    t => t.events[4].type = "future",
  ]) {
    const trace = failure()
    change(trace)
    assert.throws(() => parseTrace(JSON.stringify(trace)), TypeError, String(change))
  }
})

test("session names require paired surrogates and count UTF-16 units", () => {
  const withName = name => {
    const trace = failure()
    trace.execution.session.name = name
    return JSON.stringify(trace)
  }
  for (const name of ["\ud800", "\udfff", "a\ud800b", "\udfff\ud800", "😀".repeat(65)]) {
    assert.throws(() => parseTrace(withName(name)), TypeError)
  }
  for (const name of ["\ud800\udc00", "\udbff\udfff", "😀".repeat(64), "á".repeat(128)]) {
    assert.equal(parseTrace(withName(name)).execution.session.name, name)
  }
})

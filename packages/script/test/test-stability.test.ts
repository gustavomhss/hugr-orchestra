import { expect, test } from "bun:test"
import { baseline, cachedPass, cleanReceipt, requireStableQualification, stability, type Case } from "../src/test-stability"

const now = Date.parse("2026-11-29T12:00:00Z")
const sample: Case = { id: "checkout", file: "checkout.spec.ts", title: "checkout", critical: false, outcome: "expected", attempts: 1 }
const identity = { sourceSha: "a".repeat(40), runId: 123, runAttempt: 1, shard: "e2e-linux-1of2", inputKey: "inputs-123" }
const clean = () => ({ ...stability([sample], "passed", []), ...identity })
const owned = () => baseline({ schemaVersion: 1, entries: [{ id: sample.id, owner: "@ci-owner", reason: "Repair tracked in ENG-14", expiresAt: "2026-12-05" }] }, now)

test("retry success is unstable and a new or critical flake is never admitted by a clean-pass policy", () => {
  const flaky = { ...sample, outcome: "flaky" as const, attempts: 2 }
  expect(stability([flaky], "passed", [])).toMatchObject({ result: "unstable", admitted: false, flaky: 1, attempts: 2, unapproved: [sample.id] })
  expect(stability([flaky], "passed", owned())).toMatchObject({ result: "unstable", admitted: true, flaky: 1 })
  expect(stability([{ ...flaky, critical: true }], "passed", owned())).toMatchObject({ result: "unstable", admitted: false })
  expect(stability([{ ...sample, attempts: 2 }], "passed", owned()).result).toBe("unstable")
  expect(stability([sample, { ...sample, id: "retry-skip", outcome: "skipped", attempts: 2 }], "passed", []))
    .toMatchObject({ result: "unstable", admitted: false, flaky: 0, retried: 1, attempts: 3 })
  expect(stability([], "passed", []).result).toBe("failed")
  expect(stability([sample], "failed", []).admitted).toBe(false)
})

test("flake baselines require ownership, a reason, uniqueness and a real expiry within fourteen days", () => {
  const entry = owned()[0]!
  for (const change of [{ owner: " " }, { reason: "" }, { expiresAt: "2026-11-28" }, { expiresAt: "2027-01-01" }, { expiresAt: "2026-11-31" }])
    expect(() => baseline({ schemaVersion: 1, entries: [{ ...entry, ...change }] }, now)).toThrow()
  expect(() => baseline({ schemaVersion: 1, entries: [entry, entry] }, now)).toThrow("E2E_BASELINE_DUPLICATE")
  expect(() => baseline({ schemaVersion: 1, entries: [entry] }, Date.parse("2026-12-06T00:00:00Z"))).toThrow("E2E_BASELINE_EXPIRY_INVALID")
})

test("a cache hit requires complete clean counters and the exact input and shard identity", () => {
  expect(cachedPass(clean(), identity.inputKey, identity.shard)).toEqual(clean())
  expect(() => cachedPass(clean(), "different", identity.shard)).toThrow("E2E_CACHE_IDENTITY_MISMATCH")
  expect(() => cachedPass(clean(), identity.inputKey, "e2e-linux-2of2")).toThrow("E2E_CACHE_IDENTITY_MISMATCH")
  for (const change of [{ result: "unstable" }, { admitted: false }, { flaky: 1 }, { attempts: 2 }, { executed: 0 },
    { cases: [{ ...sample, attempts: 2 }] }, { cases: [sample, sample] }, { runId: 0 }, { unapproved: [sample.id] }])
    expect(() => cleanReceipt({ ...clean(), ...change })).toThrow()
})

test("release qualification needs every planned shard and preserves the exact origin of clean cache reuse", () => {
  const current = { schemaVersion: 1, sourceSha: "b".repeat(40), runId: 456, runAttempt: 2 }
  const first = { ...current, shard: identity.shard, inputKey: identity.inputKey, reused: true, origin: clean() }
  const second = { ...current, shard: "e2e-linux-2of2", inputKey: "", reused: false,
    origin: { ...clean(), sourceSha: current.sourceSha, runId: current.runId, runAttempt: current.runAttempt, shard: "e2e-linux-2of2" } }
  const expected = { sourceSha: current.sourceSha, runId: current.runId, shards: [first.shard, second.shard] }
  expect(() => requireStableQualification([first, second], expected)).not.toThrow()
  expect(() => requireStableQualification([first], expected)).toThrow("E2E_QUALIFICATION_SCOPE_INVALID")
  expect(() => requireStableQualification([first, first], expected)).toThrow("E2E_QUALIFICATION_IDENTITY_MISMATCH")
  expect(() => requireStableQualification([{ ...first, inputKey: "different" }, second], expected)).toThrow("E2E_QUALIFICATION_CACHE_MISMATCH")
  expect(() => requireStableQualification([first, { ...second, origin: clean() }], expected)).toThrow("E2E_QUALIFICATION_ORIGIN_MISMATCH")
  expect(() => requireStableQualification([{ ...first, origin: { ...clean(), result: "unstable" } }, second], expected)).toThrow("E2E_CLEAN_RECEIPT_REQUIRED")
})

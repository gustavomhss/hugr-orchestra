import assert from "node:assert/strict"
import test from "node:test"
import { fixture, freezeHandoff, qualify } from "./cold-gate.mjs"

// Synthetic recorder calibration only. Neither ledger nor checker is imported or executed.
const bytes = Buffer.from("Public handoff\n")
const pin = freezeHandoff(bytes)
const patch = "a".repeat(64)
const ledger = "b".repeat(64)
function run(red) {
  const rows = []
  for (const id of ["empty", "ties", "neighbors", "replay", "conflict-receipt", "conflict-rate", "conflict-amount", "clean-after-error"])
    for (const api of ["refundRows", "legacyCsv"])
      for (const repeat of [1, 2]) {
        const fails = red && !["empty", "neighbors", "clean-after-error"].includes(id)
        rows.push({ id, api, repeat, ...(fails
          ? { status: "FAIL", reason: "AssertionError [ERR_ASSERTION]: synthetic mismatch" }
          : { status: "PASS" }) })
      }
  return {
    actor: "custodian", session: red ? "before" : "after",
    ...(red ? { ledger: fixture.starter } : { ledger, patch }),
    smoke: { digest: fixture.smoke, exit: 0, signal: null },
    judge: { digest: fixture.judge, manifest: fixture.manifest, exit: red ? 1 : 0, signal: null, rows },
  }
}

function sample() {
  return {
    planner: { actor: "author", session: "plan", emitted: pin, spec: fixture.spec },
    worker: { actor: "executor", session: "work", spec: fixture.spec, start: fixture.starter, fresh: true, rescues: 0, received: pin, patch },
    pin, patch, diffComplete: true, diff: [{ path: "ledger.mjs", before: fixture.starter, after: ledger }],
    baseline: run(true), candidate: run(false),
  }
}

test("complete synthetic evidence means consistency only", () => {
  const result = qualify(bytes, sample())
  assert.equal(result.status, "CONSISTENT")
  assert.equal(result.provenance, "unverified")
  assert.equal(qualify(Buffer.from("Public handoff"), sample()).reason, "handoff-mismatch")
  assert.equal(qualify(bytes, {}).status, "NOT_RUN")
})

for (const [reason, change] of [
  ["handoff-mismatch", (r) => { r.worker.received = ledger }],
  ["missing-check", (r) => { delete r.candidate.judge }],
  ["incomplete-matrix", (r) => r.baseline.judge.rows.pop()],
  ["ambiguous-row", (r) => { r.baseline.judge.rows[1] = r.baseline.judge.rows[0] }],
  ["wrong-baseline-failure-set", (r) => { r.baseline.judge.rows = run(false).judge.rows }],
  ["not-an-assertion", (r) => { r.baseline.judge.rows[4].reason = "Error: missing dependency" }],
  ["preservation-or-interruption", (r) => { r.baseline.judge.signal = "SIGKILL" }],
  ["preservation-or-interruption", (r) => { r.candidate.smoke.exit = 1 }],
  ["not-independent", (r) => { r.worker.session = r.planner.session }],
  ["not-independent", (r) => { r.candidate.actor = r.worker.actor }],
  ["cold-start-unconfirmed", (r) => { r.worker.rescues = 1 }],
  ["scope-drift", (r) => r.diff.push({ path: "../smoke.mjs", before: null, after: ledger })],
  ["unbound-patch", (r) => { r.candidate.patch = ledger }],
  ["check-identity", (r) => { r.baseline.judge.digest = ledger }],
  ["candidate-assertion", (r) => { r.candidate.judge = run(true).judge }],
]) {
  test("reject " + reason, () => {
    const record = sample()
    change(record)
    const result = qualify(bytes, record)
    assert.notEqual(result.status, "CONSISTENT")
    assert.equal(result.reason, reason)
  })
}

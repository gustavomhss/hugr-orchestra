// Public FX rehearsal, lane D only. Import in the adjudicator, never in the executor.
// This compares supplied records, not signatures. No submitted path is opened or code run.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex")
const read = (path) => readFileSync(new URL(path, import.meta.url))
const manifest = read("./manifest.json")
const failureIds = new Set(["ties", "replay", "conflict-receipt", "conflict-rate", "conflict-amount"])
const expected = new Map()
for (const { id } of JSON.parse(manifest).vectors)
  for (const api of ["refundRows", "legacyCsv"])
    for (const repeat of [1, 2]) expected.set(JSON.stringify([id, api, repeat]), failureIds.has(id))

export const fixture = Object.freeze({
  spec: hash(read("../inputs/accepted.md")),
  starter: hash(read("../starter/ledger.mjs")),
  smoke: hash(read("../starter/smoke.mjs")),
  judge: hash(read("./check.mjs")),
  manifest: hash(manifest),
})

// Retain the bytes and pin separately before the worker starts. Do not trim or reserialize.
export function freezeHandoff(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw new TypeError("Expected nonempty handoff bytes")
  return hash(bytes)
}

const digest = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value)
const identity = (value) => typeof value === "string" && /^[A-Za-z0-9_.:-]{1,160}$/.test(value)
const result = (status, reason) => ({ status, reason, scope: "public-rehearsal-records-only", provenance: "unverified" })
const unknown = (reason) => result("UNKNOWN", reason)
const fail = (reason) => result("FAIL", reason)

// The starter passes preservation and fails precisely the designated assertions on BOTH APIs.
// A crash, a missing vector, or a runner error is not the required negative control.
function assess(run, baseline) {
  if (!run.smoke || !run.judge) return result("NOT_RUN", "missing-check")
  if (run.smoke.digest !== fixture.smoke || run.judge.digest !== fixture.judge || run.judge.manifest !== fixture.manifest)
    return unknown("check-identity")
  if (run.smoke.exit !== 0 || run.smoke.signal !== null || run.judge.signal !== null)
    return unknown("preservation-or-interruption")
  const rows = run.judge.rows
  if (!Array.isArray(rows) || rows.length !== expected.size) return unknown("incomplete-matrix")
  const seen = new Set()
  let failures = 0
  for (const row of rows) {
    const key = JSON.stringify([row?.id, row?.api, row?.repeat])
    if (seen.has(key) || !expected.has(key)) return unknown("ambiguous-row")
    seen.add(key)
    const failed = row.status === "FAIL"
    if (failed) {
      if (typeof row.reason !== "string" || !row.reason.startsWith("AssertionError [ERR_ASSERTION]:"))
        return unknown("not-an-assertion")
      failures++
    } else if (row.status !== "PASS" || row.reason !== undefined) return unknown("invalid-row")
    if (baseline && failed !== expected.get(key)) return unknown("wrong-baseline-failure-set")
  }
  if (run.judge.exit !== (failures ? 1 : 0)) return unknown("inconsistent-exit")
  if (!baseline && failures) return fail("candidate-assertion")
}

// Input: a plain data record as illustrated in cold-gate.test.mjs, not a path or a patch to run.
export function qualify(bytes, record) {
  if (!record?.planner || !record.worker || !record.baseline || !record.candidate)
    return result("NOT_RUN", "missing-run")
  const { planner, worker, baseline, candidate, diff } = record
  if (!(bytes instanceof Uint8Array) || !bytes.length || !digest(record.pin)) return unknown("missing-pin")
  if (!digest(planner.emitted) || !digest(worker.received)) return unknown("missing-handoff")
  if (record.pin !== freezeHandoff(bytes) || planner.emitted !== record.pin || worker.received !== record.pin) return fail("handoff-mismatch")
  if (planner.spec !== fixture.spec || worker.spec !== fixture.spec || worker.start !== fixture.starter)
    return unknown("fixture-mismatch")
  const sessions = [planner.session, worker.session, baseline.session, candidate.session]
  if (!sessions.every(identity) || ![planner.actor, worker.actor, baseline.actor, candidate.actor].every(identity))
    return unknown("missing-identity")
  if (new Set(sessions).size !== sessions.length || planner.actor === worker.actor ||
    [baseline.actor, candidate.actor].some((actor) => actor === planner.actor || actor === worker.actor))
    return fail("not-independent")
  if (worker.fresh !== true || worker.rescues !== 0) return unknown("cold-start-unconfirmed")
  if (!Array.isArray(diff) || record.diffComplete !== true || !digest(record.patch)) return unknown("missing-diff")
  const paths = new Set()
  for (const change of diff) {
    if (!change || paths.has(change.path) || !digest(change.after)) return unknown("ambiguous-diff")
    paths.add(change.path)
    if (change.path === "ledger.mjs") {
      if (change.before !== fixture.starter || change.after !== candidate.ledger || change.before === change.after)
        return unknown("ledger-mismatch")
    } else if (change.path !== "regression.mjs" || change.before !== null) return fail("scope-drift")
  }
  if (!paths.has("ledger.mjs") || baseline.ledger !== fixture.starter ||
    candidate.patch !== record.patch || worker.patch !== record.patch) return unknown("unbound-patch")
  return assess(baseline, true) ?? assess(candidate, false) ??
    result("CONSISTENT", "inspect-originals-and-judge-manually")
}

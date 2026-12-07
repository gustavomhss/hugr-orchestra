import assert from "node:assert/strict"
import { appendFile } from "node:fs/promises"
import type { CandidateIdentity, Target } from "./package.manifest"
import type { SigningMode } from "./platforms"
import { cellById, cells, platforms, required, requireCI, targetById } from "./platforms"

export type SigningPolicy = "functional" | "signed" | "macos-signed"
export type FrozenIdentity = Omit<CandidateIdentity, "signingMode">
export type CellResult = {
  cellId: string; source: string; tree: string; modelsSnapshotSha256: string; runId: string; runAttempt: string
  target: Target; candidate: CandidateIdentity | null; functional: string; trust: string; independentReview: string
}
type Observation = Pick<CellResult, "cellId" | "functional" | "trust"> & {
  candidate?: Pick<CandidateIdentity, "signingMode"> | null
}

export function readSigningPolicy(value: string): SigningPolicy {
  assert.ok(value === "functional" || value === "signed" || value === "macos-signed", `Unknown signing policy: ${value}`)
  return value
}

export function signingModeFor(policy: SigningPolicy, target: string): SigningMode {
  readSigningPolicy(policy)
  const platform = targetById(target).platform
  if (platform === "linux") return "functional"
  return policy === "signed" || policy === "macos-signed" && platform === "darwin" ? "signed" : "functional"
}

export function signingPlan(ref: string) {
  assert.ok(["refs/heads/atlas-platform-delivery", "refs/heads/atlas-apple-signing", "refs/heads/dev"].includes(ref),
    `Unsupported candidate branch: ${ref}`)
  const policy = readSigningPolicy(ref === "refs/heads/dev" ? "macos-signed" : "functional")
  return { policy, targets: Object.fromEntries(platforms.map((target) => [target.id, signingModeFor(policy, target.id)])) }
}

export function validateResultIdentity(result: CellResult, expected: FrozenIdentity, cellId: string) {
  const cell = cellById(cellId)
  assert.equal(result.cellId, cell.id)
  assert.deepEqual(result.target, { platform: cell.platform, arch: cell.arch, format: cell.format })
  for (const field of ["source", "tree", "modelsSnapshotSha256", "runId", "runAttempt"] as const)
    assert.equal(result[field], expected[field], `Cell ${cellId} ${field} does not match the frozen run`)
  assert.equal(result.independentReview, "pending", "CI must not authorize its own independent qualification")
  if (!result.candidate) {
    assert.notEqual(result.functional, "pass", "A functional pass requires its original candidate identity")
    return
  }
  for (const field of ["source", "tree", "version", "channel", "modelsSnapshotSha256", "runId", "runAttempt"] as const)
    assert.equal(result.candidate[field], expected[field], `Candidate ${cellId} ${field} does not match the frozen run`)
}

export function evaluateSigningPolicy(policy: SigningPolicy, results: readonly Observation[]) {
  readSigningPolicy(policy)
  assert.equal(new Set(results.map((result) => result.cellId)).size, results.length, "Duplicate native result")
  for (const result of results) cellById(result.cellId)
  const requirements = cells.map((cell) => {
    const result = results.find((result) => result.cellId === cell.id)
    const mode = signingModeFor(policy, cell.target)
    const trust = cell.platform === "linux" ? "not-applicable" : mode === "signed" ? "verified" : "unsigned"
    return { cellId: cell.id, expectedSigningMode: mode, expectedTrust: trust,
      observedSigningMode: result?.candidate?.signingMode ?? null, observedTrust: result?.trust ?? "not-observed",
      passed: result?.candidate?.signingMode === mode && result.trust === trust }
  })
  const complete = results.length === cells.length
  return {
    functionalGates: complete && results.every((result) => result.functional === "pass") ? "pass" : "incomplete-or-failed",
    signingPolicyGates: complete && requirements.every((check) => check.passed) ? "pass" : "incomplete-or-failed",
    platformTrustGates: complete && results.every((result) =>
      result.trust === (cellById(result.cellId).platform === "linux" ? "not-applicable" : "verified"))
      ? "pass" : "incomplete-or-limited",
    signingRequirements: requirements,
  }
}

if (import.meta.main) {
  requireCI()
  const plan = signingPlan(required("GITHUB_REF"))
  await appendFile(required("GITHUB_OUTPUT"), `signing_mode=${plan.policy}\nsigning_modes=${JSON.stringify(plan.targets)}\n`)
  console.log(JSON.stringify(plan))
}

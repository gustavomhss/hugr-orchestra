export * as ModernizationAssessment from "./assessment"

import { createHash } from "node:crypto"
import { isUtf8 } from "node:buffer"
import { ModernizationSchema } from "./schema"
import { ModernizationTestReport } from "./test-report"

export type CapturedFile = { readonly bytes: Uint8Array } | { readonly reason: string }
export type Source = { readonly commit: string; readonly files: ReadonlyMap<string, Uint8Array> }
export type Captured = { readonly baseline: Source; readonly target: Source;
  readonly artifacts: ReadonlyMap<string, CapturedFile>; readonly manifestSHA256: string }
export type Finding = { readonly severity: "incomplete" | "contradictory"; readonly item: string; readonly reason: string }
export const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex")

/** This assesses imported evidence, not the authenticity of its producer or correctness on unobserved inputs. */
export function assess(manifest: ModernizationSchema.Manifest, captured: Captured) {
  const findings: Finding[] = []
  const add = (severity: Finding["severity"], item: string, reason: string) => findings.push({ severity, item, reason })
  const duplicate = (items: readonly string[], item: string) => {
    if (new Set(items).size !== items.length) add("contradictory", item, "duplicate-identity")
  }
  duplicate(manifest.rules.map((item) => item.id), "rules")
  duplicate(manifest.suites.map((item) => item.id), "suites")
  duplicate(manifest.suites.map((item) => item.report.path), "suite-reports")
  duplicate(manifest.cases.map((item) => item.id), "cases")
  duplicate(manifest.assertions.map((item) => item.id), "assertions")
  duplicate(manifest.canaries.map((item) => item.id), "canaries")
  duplicate(manifest.canaries.map((item) => item.report.path), "canary-reports")
  const source = (side: "baseline" | "target") => {
    if (manifest[side].commit !== captured[side].commit) add("contradictory", side, "source-sha-mismatch")
    duplicate(manifest[side].files.map((file) => file.path), `${side}-files`)
    for (const file of manifest[side].files) {
      const actual = captured[side].files.get(file.path)
      if (actual === undefined) add("incomplete", `${side}:${file.path}`, "source-missing")
      if (actual !== undefined && hash(actual) !== file.sha256) add("contradictory", `${side}:${file.path}`, "source-content-mismatch")
    }
  }
  source("baseline")
  source("target")
  const requests = ModernizationSchema.artifacts(manifest)
  const declared = new Map<string, ModernizationSchema.Artifact>()
  for (const file of requests) {
    const prior = declared.get(file.path)
    if (prior && (prior.sha256 !== file.sha256 || prior.bytes !== file.bytes)) add("contradictory", file.path, "artifact-declaration-conflict")
    declared.set(file.path, file)
  }
  if (declared.size > ModernizationSchema.limits.files) add("contradictory", "artifacts", "artifact-count-limit")
  if ([...declared.values()].reduce((sum, file) => sum + file.bytes, 0) > ModernizationSchema.limits.total)
    add("contradictory", "artifacts", "artifact-byte-limit")
  const files = new Map<string, Uint8Array>()
  for (const file of declared.values()) {
    const actual = captured.artifacts.get(file.path)
    if (!actual || "reason" in actual) {
      const reason = actual && "reason" in actual ? actual.reason : "missing"
      add(["missing", "unreadable", "nofollow-unavailable"].includes(reason) ? "incomplete" : "contradictory", file.path, `artifact-${reason}`)
      continue
    }
    if (actual.bytes.length !== file.bytes || hash(actual.bytes) !== file.sha256) {
      add("contradictory", file.path, "artifact-hash-or-size-mismatch")
      continue
    }
    files.set(file.path, actual.bytes)
  }
  const tests = new Map<string, readonly ModernizationTestReport.Test[]>()
  for (const suite of manifest.suites) {
    if (suite.sourceSHA !== manifest.target.commit) add("contradictory", suite.id, "suite-source-sha-mismatch")
    const bytes = files.get(suite.report.path)
    if (!bytes) continue
    const report = ModernizationTestReport.read(bytes, suite.format)
    if ("reason" in report) { add("incomplete", suite.id, report.reason); continue }
    for (const issue of report.issues ?? []) add(reportSeverity(issue), suite.id, issue)
    tests.set(suite.id, report.tests)
    if (report.tests.some((test) => test.status === "failed")) add("contradictory", suite.id, "tests-failed")
    if (report.tests.some((test) => test.status === "skipped")) add("incomplete", suite.id, "tests-skipped")
  }
  if (!manifest.suites.length) add("incomplete", "suites", "suite-missing")
  const comparisons = new Map<string, "same" | "different" | "missing">()
  for (const item of manifest.cases) {
    if (item.legacy.path === item.modern.path) add("contradictory", item.id, "comparison-reuses-one-output")
    const input = files.get(item.input.path)
    if (!input?.length) add("incomplete", item.id, "input-missing-or-empty")
    const legacy = files.get(item.legacy.path)
    const modern = files.get(item.modern.path)
    const status = !input?.length || !legacy || !modern ? "missing" : equal(legacy, modern) ? "same" : "different"
    comparisons.set(item.id, status)
    if (status === "different") add("contradictory", item.id, "outputs-differ")
  }
  if (!manifest.cases.some((item) => item.phase === "development")) add("incomplete", "cases", "development-cases-missing")
  const priorInputs = new Set(manifest.cases.filter((item) => item.phase === "development").map((item) => item.input.sha256))
  const fresh = manifest.cases.filter((item) => item.phase === "fresh" && comparisons.get(item.id) === "same" && files.get(item.input.path)?.length)
  const freshInputs = new Set(fresh.filter((item) => !priorInputs.has(item.input.sha256)).map((item) => item.input.sha256))
  for (const item of fresh) if (priorInputs.has(item.input.sha256)) add("incomplete", item.id, "fresh-input-reuses-development")
  if (freshInputs.size < ModernizationSchema.limits.fresh) add("incomplete", "fresh-cases", `fewer-than-${ModernizationSchema.limits.fresh}-distinct-inputs`)
  const ruleIDs = new Set(manifest.rules.map((rule) => rule.id))
  const linked = new Set<string>()
  const citation = (side: "baseline" | "target", id: string, region: typeof ModernizationSchema.Citation.Type) => {
    const file = manifest[side].files.find((item) => item.path === region.path)
    const bytes = captured[side].files.get(region.path)
    if (!file || !bytes) { add("incomplete", id, "citation-source-missing"); return false }
    if (region.sha256 !== file.sha256 || hash(bytes) !== region.sha256) { add("contradictory", id, "citation-source-mismatch"); return false }
    if (!isUtf8(bytes) || bytes.includes(0)) { add("contradictory", id, "citation-source-not-text"); return false }
    const text = new TextDecoder().decode(bytes)
    const lines = text.split("\n")
    if (text.endsWith("\n")) lines.pop()
    if (region.endLine > lines.length || !lines.slice(region.startLine - 1, region.endLine).some((line) => line.trim())) {
      add("contradictory", id, "citation-range-invalid"); return false
    }
    return true
  }
  for (const assertion of manifest.assertions) {
    duplicate(assertion.cases, assertion.id)
    if (!ruleIDs.has(assertion.ruleID)) add("contradictory", assertion.id, "unknown-rule")
    const cited = citation("target", assertion.id, assertion.source)
    const test = tests.get(assertion.suiteID)?.find((item) => item.id === assertion.testID)
    if (!test) add("incomplete", assertion.id, "assertion-test-missing")
    if (test && test.status !== "passed") add(test.status === "failed" ? "contradictory" : "incomplete", assertion.id, "assertion-test-not-passing")
    for (const id of assertion.cases) if (!comparisons.has(id)) add("incomplete", assertion.id, `assertion-case-missing:${id}`)
    if (cited && ruleIDs.has(assertion.ruleID) && test?.status === "passed" && assertion.cases.every((id) => comparisons.get(id) === "same")) linked.add(assertion.id)
  }
  const rules = manifest.rules.map((rule) => {
    const before = findings.length
    for (const region of rule.citations) citation("baseline", rule.id, region)
    const assertions = manifest.assertions.filter((item) => item.ruleID === rule.id)
    if (rule.priority === "P0" && (!assertions.length || assertions.some((item) => !linked.has(item.id))))
      add("incomplete", rule.id, "critical-rule-assertions-incomplete")
    if (rule.priority === "P0" && !assertions.some((item) => item.cases.some((id) => fresh.some((entry) => entry.id === id && !priorInputs.has(entry.input.sha256)))))
      add("incomplete", rule.id, "critical-rule-fresh-case-missing")
    return { id: rule.id, priority: rule.priority, assertions: assertions.map((item) => item.id),
      linked: assertions.length > 0 && assertions.every((item) => linked.has(item.id)) && findings.length === before }
  })
  const detected = new Set<string>()
  for (const canary of manifest.canaries) {
    const assertion = manifest.assertions.find((item) => item.id === canary.assertionID)
    if (!assertion || !linked.has(assertion.id)) { add("incomplete", canary.id, "canary-assertion-not-passing-in-clean-run"); continue }
    if (canary.sourceSHA !== manifest.target.commit) { add("contradictory", canary.id, "canary-source-sha-mismatch"); continue }
    const sourceFile = manifest.target.files.find((item) => item.path === canary.source.path)
    const original = captured.target.files.get(canary.source.path)
    const mutated = files.get(canary.mutated.path)
    if (!sourceFile || !original || sourceFile.sha256 !== canary.source.sha256 || hash(original) !== canary.source.sha256) {
      add("contradictory", canary.id, "canary-source-mismatch"); continue
    }
    if (!mutated) { add("incomplete", canary.id, "canary-mutation-missing"); continue }
    if (original && equal(original, mutated)) { add("contradictory", canary.id, "canary-did-not-change-source"); continue }
    const bytes = files.get(canary.report.path)
    if (!bytes) continue
    const report = ModernizationTestReport.read(bytes, canary.format)
    if ("reason" in report) { add("incomplete", canary.id, report.reason); continue }
    for (const issue of report.issues ?? []) add(reportSeverity(issue), canary.id, issue)
    const test = report.tests.find((item) => item.id === assertion.testID)
    if (test?.status === "failed") detected.add(canary.id)
    if (!test || test.status === "skipped") add("incomplete", canary.id, "canary-test-not-executed")
    if (test?.status === "passed") add("contradictory", canary.id, "canary-undetected")
  }
  if (!detected.size) add("incomplete", "canaries", "no-detected-canary")
  const allTests = [...tests.values()].flat()
  return { schema: "modernization-assessment-v1" as const, module: manifest.module,
    status: findings.some((item) => item.severity === "contradictory") ? "contradictory" as const : findings.length ? "incomplete" as const : "consistent" as const,
    scope: "retained-evidence-only" as const, executionProvenance: "unverified" as const,
    behavioralVerdict: "not-issued" as const, releaseApproval: false as const,
    manifestSHA256: captured.manifestSHA256, baselineSHA: captured.baseline.commit, targetSHA: captured.target.commit,
    counts: { tests: allTests.length, passed: allTests.filter((item) => item.status === "passed").length,
      skipped: allTests.filter((item) => item.status === "skipped").length, comparisons: comparisons.size,
      matching: [...comparisons.values()].filter((item) => item === "same").length, freshInputs: freshInputs.size,
      detectedCanaries: detected.size, linkedAssertions: linked.size },
    rules, findings, artifacts: [...declared.values()],
    limits: ["Retained files can be forged; hashes bind bytes, not the claimed execution or its independence.",
      "Named assertions and source citations require semantic review; their linkage is not proof of their meaning.",
      "Exact byte comparisons cover only the supplied cases; no field masking or numerical tolerance is applied.",
      "Performance, concurrency, security, deployment and business approval require their own checks."] }
}

function equal(left: Uint8Array, right: Uint8Array) {
  return left.length === right.length && left.every((byte, index) => byte === right[index])
}

function reportSeverity(issue: string): Finding["severity"] {
  return issue === "test-summary-mismatch" || issue === "run-summary-failed" ? "contradictory" : "incomplete"
}

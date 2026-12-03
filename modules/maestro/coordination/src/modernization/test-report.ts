export * as ModernizationTestReport from "./test-report"

import { XMLParser, XMLValidator } from "fast-xml-parser"
import { isUtf8 } from "node:buffer"
import { ModernizationSchema } from "./schema"

export type Test = { readonly id: string; readonly status: "passed" | "failed" | "skipped" }
export type Result = { readonly tests: readonly Test[]; readonly issues?: readonly string[] } | { readonly reason: string }

/** Read individual outcomes. A summary count, a named test, or an empty suite is never execution evidence. */
export function read(bytes: Uint8Array, format: "junit" | "trx"): Result {
  if (!isUtf8(bytes)) return { reason: "invalid-encoding" }
  const text = new TextDecoder().decode(bytes)
  if (bytes.length > ModernizationSchema.limits.file || /<!DOCTYPE|<!ENTITY/i.test(text)) return { reason: "unsafe-xml" }
  const parsed = xml(text)
  if (parsed === undefined) return { reason: "invalid-xml" }
  const document = object(parsed)
  if (!document) return { reason: "invalid-report" }
  const result = format === "junit" ? junit(document) : trx(document)
  if ("reason" in result) return result
  if (result.tests.length === 0) return { reason: "no-test-results" }
  if (result.tests.length > ModernizationSchema.limits.tests) return { reason: "test-limit" }
  if (new Set(result.tests.map((item) => item.id)).size !== result.tests.length) return { reason: "duplicate-test-id" }
  return result
}

// The foreign XML parser can throw on malformed or excessively nested input.
function xml(text: string): unknown {
  try {
    if (XMLValidator.validate(text) !== true) return undefined
    return new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true,
      processEntities: false, parseTagValue: false, parseAttributeValue: false }).parse(text)
  } catch {
    return undefined
  }
}

function junit(document: Record<string, unknown>): Result {
  const root = object(document.testsuites)
  if (!root && !document.testsuite) return { reason: "invalid-junit-root" }
  const result = suites(root?.testsuite ?? document.testsuite, 0)
  if ("reason" in result || !root) return result
  return report(result.tests, [...(result.issues ?? []), ...junitSummary(root, result.tests)])
}

function suites(value: unknown, depth: number): Result {
  if (depth > 16) return { reason: "report-depth" }
  const tests: Test[] = []
  const issues: string[] = []
  for (const entry of list(value)) {
    const suite = object(entry)
    if (!suite) return { reason: "invalid-suite" }
    const start = tests.length
    for (const item of list(suite.testcase)) {
      const test = object(item)
      if (!test || typeof test["@name"] !== "string" || !test["@name"].trim()) return { reason: "unnamed-test" }
      const classname = typeof test["@classname"] === "string" ? test["@classname"] : ""
      const status = junitStatus(test)
      if (!status) return { reason: "unknown-test-outcome" }
      tests.push({ id: `${classname}::${test["@name"]}`, status })
      if (tests.length > ModernizationSchema.limits.tests) return { reason: "test-limit" }
    }
    if (suite.testsuite !== undefined) {
      const nested = suites(suite.testsuite, depth + 1)
      if ("reason" in nested) return nested
      tests.push(...nested.tests)
      issues.push(...(nested.issues ?? []))
    }
    if (tests.length > ModernizationSchema.limits.tests) return { reason: "test-limit" }
    issues.push(...junitSummary(suite, tests.slice(start)))
  }
  return report(tests, issues)
}

function junitSummary(summary: Record<string, unknown>, tests: readonly Test[]) {
  const issues = countIssue(summary["@tests"], tests.length)
  const failed = tests.filter((test) => test.status === "failed").length
  // Some dialects omit errors or failures. A supplied count still cannot exceed all failed individuals.
  for (const key of ["@failures", "@errors", "@skipped", "@disabled"]) {
    if (summary[key] === undefined) continue
    const value = count(summary[key])
    if (value === undefined) issues.push("test-summary-invalid")
    else if (value > (["@skipped", "@disabled"].includes(key) ? tests.filter((test) => test.status === "skipped").length : failed))
      issues.push("test-summary-mismatch")
  }
  const failures = count(summary["@failures"])
  const errors = count(summary["@errors"])
  if (failures !== undefined && errors !== undefined && failures + errors !== failed) issues.push("test-summary-mismatch")
  return issues
}

function junitStatus(test: Record<string, unknown>): Test["status"] | undefined {
  const status = String(test["@status"] ?? "").toLowerCase()
  const result = String(test["@result"] ?? "").toLowerCase()
  if (!["", "run", "passed", "failed", "error", "notrun", "skipped", "disabled"].includes(status) ||
    !["", "completed", "passed", "failed", "error", "suppressed", "skipped"].includes(result)) return undefined
  if ("failure" in test || "error" in test || [status, result].some((value) => value === "failed" || value === "error")) return "failed"
  if ("skipped" in test || [status, result].some((value) => ["notrun", "skipped", "disabled", "suppressed"].includes(value))) return "skipped"
  return "passed"
}

function trx(document: Record<string, unknown>): Result {
  const run = object(document.TestRun)
  const results = object(run?.Results)
  if (!run || !results) return { reason: "invalid-trx-root" }
  const tests: Test[] = []
  const outcomes = new Map<string, number>()
  for (const entry of list(results.UnitTestResult)) {
    const test = object(entry)
    if (!test || typeof test["@testId"] !== "string" || !test["@testId"].trim()) return { reason: "unnamed-test" }
    const outcome = test["@outcome"]
    if (!["Passed", "Failed", "Error", "Timeout", "Aborted", "NotExecuted", "Inconclusive", "Pending"].includes(String(outcome)))
      return { reason: "unknown-test-outcome" }
    // executionId changes on every run; it cannot identify the same canary assertion.
    const name = typeof test["@testName"] === "string" && test["@testName"].trim() ? `::${test["@testName"]}` : ""
    tests.push({ id: `${test["@testId"]}${name}`,
      status: outcome === "Passed" ? "passed" : ["NotExecuted", "Inconclusive", "Pending"].includes(String(outcome)) ? "skipped" : "failed" })
    outcomes.set(String(outcome), (outcomes.get(String(outcome)) ?? 0) + 1)
    if (tests.length > ModernizationSchema.limits.tests) return { reason: "test-limit" }
  }
  if (run.ResultSummary === undefined) return { tests }
  const summary = object(run.ResultSummary)
  if (!summary) return report(tests, ["test-summary-invalid"])
  const issues: string[] = []
  const outcome = summary["@outcome"]
  if (["Error", "Timeout", "Aborted"].includes(String(outcome)) ||
    (outcome === "Failed" && !tests.some((test) => test.status === "failed"))) issues.push("run-summary-failed")
  else if (["NotExecuted", "Inconclusive", "Pending"].includes(String(outcome))) issues.push("run-summary-incomplete")
  else if (outcome !== undefined && outcome !== "Completed" && outcome !== "Passed" && outcome !== "Failed") issues.push("unknown-run-outcome")
  if (outcome === "Passed" && tests.some((test) => test.status === "failed")) issues.push("test-summary-mismatch")
  if (summary.Counters !== undefined) {
    const counters = object(summary.Counters)
    if (!counters) issues.push("test-summary-invalid")
    if (counters) {
      issues.push(...countIssue(counters["@total"], tests.length))
      issues.push(...countIssue(counters["@executed"], tests.length - (outcomes.get("NotExecuted") ?? 0) - (outcomes.get("Pending") ?? 0)))
      for (const [key, outcome] of [["passed", "Passed"], ["failed", "Failed"], ["error", "Error"], ["timeout", "Timeout"],
        ["aborted", "Aborted"], ["notExecuted", "NotExecuted"], ["inconclusive", "Inconclusive"], ["pending", "Pending"]])
        issues.push(...countIssue(counters[`@${key}`], outcomes.get(outcome) ?? 0))
      for (const key of ["passedButRunAborted", "notRunnable", "disconnected", "warning", "completed", "inProgress"])
        issues.push(...countIssue(counters[`@${key}`], 0))
    }
  }
  return report(tests, issues)
}

function report(tests: readonly Test[], issues: readonly string[]): Result {
  return { tests, ...(issues.length ? { issues: [...new Set(issues)] } : {}) }
}

function count(value: unknown) {
  return typeof value === "string" && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : undefined
}

function countIssue(value: unknown, expected: number) {
  if (value === undefined) return []
  const parsed = count(value)
  return parsed === undefined ? ["test-summary-invalid"] : parsed === expected ? [] : ["test-summary-mismatch"]
}

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function list(value: unknown): readonly unknown[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value]
}

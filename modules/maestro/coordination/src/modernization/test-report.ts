export * as ModernizationTestReport from "./test-report"

import { XMLParser, XMLValidator } from "fast-xml-parser"
import { isUtf8 } from "node:buffer"
import { ModernizationSchema } from "./schema"

export type Test = { readonly id: string; readonly status: "passed" | "failed" | "skipped" }
export type Result = { readonly tests: readonly Test[] } | { readonly reason: string }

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
  return suites(root?.testsuite ?? document.testsuite, 0)
}

function suites(value: unknown, depth: number): Result {
  if (depth > 16) return { reason: "report-depth" }
  const tests: Test[] = []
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
    }
    if (tests.length > ModernizationSchema.limits.tests) return { reason: "test-limit" }
    if (suite["@tests"] !== undefined && (!/^\d+$/.test(String(suite["@tests"])) || Number(suite["@tests"]) !== tests.length - start))
      return { reason: "test-summary-mismatch" }
  }
  return { tests }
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
    if (tests.length > ModernizationSchema.limits.tests) return { reason: "test-limit" }
  }
  return { tests }
}

function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function list(value: unknown): readonly unknown[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value]
}

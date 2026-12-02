import { ModernizationAssessment } from "../../src/modernization/assessment"
import type { ModernizationSchema } from "../../src/modernization/schema"

export function modernization() {
  const artifacts = new Map<string, ModernizationAssessment.CapturedFile>()
  const add = (path: string, text: string): ModernizationSchema.Artifact => {
    const bytes = new TextEncoder().encode(text)
    artifacts.set(path, { bytes })
    return { path, sha256: ModernizationAssessment.hash(bytes), bytes: bytes.length }
  }
  const baseline = new Map([ ["legacy.ts", new TextEncoder().encode("export const total = (n: number) => n * 2\n")] ])
  const target = new Map([
    ["modern.ts", new TextEncoder().encode("export const total = (n: number) => 2 * n\n")],
    ["total.test.ts", new TextEncoder().encode("test('doubles', () => expect(total(4)).toBe(8))\n")],
  ])
  const baselineSHA = "a".repeat(40)
  const targetSHA = "b".repeat(40)
  const source = (files: Map<string, Uint8Array>) => [...files].map(([path, bytes]) => ({ path, sha256: ModernizationAssessment.hash(bytes) }))
  const cases = Array.from({ length: 11 }, (_, index) => ({ id: `case-${index}`,
    phase: index === 0 ? "development" as const : "fresh" as const,
    input: add(`evidence/input-${index}.json`, JSON.stringify({ value: index })),
    legacy: add(`evidence/legacy-${index}.json`, JSON.stringify({ total: index * 2 })),
    modern: add(`evidence/modern-${index}.json`, JSON.stringify({ total: index * 2 })),
  }))
  const manifest = {
    schema: "modernization-evidence-v1" as const, module: "total",
    baseline: { commit: baselineSHA, files: source(baseline) },
    target: { commit: targetSHA, files: source(target) },
    rules: [{ id: "RULE-001", priority: "P0" as const, given: "An integer input", when: "Calculating total", then: "Return twice the input",
      citations: [{ ...source(baseline)[0]!, startLine: 1, endLine: 1 }] }],
    suites: [{ id: "unit", sourceSHA: targetSHA, format: "junit" as const,
      report: add("evidence/clean.xml", '<testsuite tests="1"><testcase classname="Total" name="doubles"/></testsuite>') }],
    cases,
    assertions: [{ id: "ASSERT-001", ruleID: "RULE-001", description: "The result is exactly twice the input", suiteID: "unit", testID: "Total::doubles",
      source: { ...source(target)[1]!, startLine: 1, endLine: 1 }, cases: cases.map((item) => item.id) }],
    canaries: [{ id: "CANARY-001", assertionID: "ASSERT-001", sourceSHA: targetSHA, source: source(target)[0]!,
      mutated: add("evidence/mutant.ts", "export const total = (n: number) => 3 * n\n"), format: "junit" as const,
      report: add("evidence/canary.xml", '<testsuite tests="1"><testcase classname="Total" name="doubles"><failure message="8 expected"/></testcase></testsuite>') }],
  } satisfies ModernizationSchema.Manifest
  return { manifest, add, artifacts, captured: {
    baseline: { commit: baselineSHA, files: baseline }, target: { commit: targetSHA, files: target }, artifacts,
    manifestSHA256: ModernizationAssessment.hash(JSON.stringify(manifest)),
  } }
}

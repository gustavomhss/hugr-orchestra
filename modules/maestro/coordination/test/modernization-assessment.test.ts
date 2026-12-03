import { expect, test } from "bun:test"
import { Option, Schema } from "effect"
import { ModernizationAssessment } from "../src/modernization/assessment"
import { ModernizationSchema } from "../src/modernization/schema"
import { ModernizationTestReport } from "../src/modernization/test-report"
import { modernization } from "./fixture/modernization"

test("a fully linked retained bundle is consistent while execution and approval stay unverified", () => {
  const fixture = modernization()
  expect(Option.isSome(Schema.decodeUnknownOption(ModernizationSchema.Manifest)(fixture.manifest))).toBe(true)
  const result = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
  expect(result).toMatchObject({ status: "consistent", scope: "retained-evidence-only", executionProvenance: "unverified",
    behavioralVerdict: "not-issued", releaseApproval: false, findings: [],
    counts: { tests: 1, passed: 1, skipped: 0, comparisons: 11, matching: 11, freshInputs: 10, detectedCanaries: 1, linkedAssertions: 1 },
    rules: [{ id: "RULE-001", linked: true }],
  })
})

test("source identity, citation and target test-source substitution are contradictions", () => {
  for (const change of [
    (fixture: ReturnType<typeof modernization>) => { fixture.captured.target.commit = "c".repeat(40) },
    (fixture: ReturnType<typeof modernization>) => { fixture.manifest.suites[0]!.sourceSHA = "c".repeat(40) },
    (fixture: ReturnType<typeof modernization>) => { fixture.captured.baseline.files.set("legacy.ts", new TextEncoder().encode("changed\n")) },
    (fixture: ReturnType<typeof modernization>) => { fixture.manifest.rules[0]!.citations[0]!.endLine = 40 },
    (fixture: ReturnType<typeof modernization>) => { fixture.manifest.assertions[0]!.source.sha256 = "c".repeat(64) },
  ]) {
    const fixture = modernization()
    change(fixture)
    expect(ModernizationAssessment.assess(fixture.manifest, fixture.captured).status).toBe("contradictory")
  }
})

test("actual output differences are not hidden by passing tests or declared hashes", () => {
  const fixture = modernization()
  fixture.manifest.cases[1]!.modern = fixture.add("evidence/modern-1.json", '{"total":999}')
  const result = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
  expect(result.status).toBe("contradictory")
  expect(result.findings).toContainEqual({ item: "case-1", reason: "outputs-differ", severity: "contradictory" })
  expect(result.counts.linkedAssertions).toBe(0)
})

test("digest tampering, conflicting path declarations and duplicate identities cannot pass", () => {
  const changes = [
    (fixture: ReturnType<typeof modernization>) => { fixture.artifacts.set("evidence/clean.xml", { bytes: new TextEncoder().encode("forged") }) },
    (fixture: ReturnType<typeof modernization>) => { fixture.manifest.cases[1]!.legacy = { ...fixture.manifest.cases[0]!.legacy, sha256: "f".repeat(64) } },
    (fixture: ReturnType<typeof modernization>) => { fixture.manifest.rules.push(fixture.manifest.rules[0]!) },
    (fixture: ReturnType<typeof modernization>) => { fixture.manifest.assertions.push(fixture.manifest.assertions[0]!) },
    (fixture: ReturnType<typeof modernization>) => { fixture.manifest.cases[1]!.modern = fixture.manifest.cases[1]!.legacy },
  ]
  for (const change of changes) {
    const fixture = modernization()
    change(fixture)
    expect(ModernizationAssessment.assess(fixture.manifest, fixture.captured).status).toBe("contradictory")
  }
})

test("skipped, absent and summary-only tests do not satisfy a named assertion", () => {
  for (const report of [
    '<testsuite><testcase classname="Total" name="doubles"><skipped/></testcase></testsuite>',
    '<testsuite tests="42" failures="0"/>',
    '<testsuite><testcase classname="Other" name="different"/></testsuite>',
  ]) {
    const fixture = modernization()
    fixture.manifest.suites[0]!.report = fixture.add("evidence/clean.xml", report)
    const result = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
    expect(result.status).toBe("incomplete")
    expect(result.counts.linkedAssertions).toBe(0)
    expect(result.rules[0]!.linked).toBe(false)
  }
})

test("fresh coverage needs ten distinct inputs disjoint from development and a linked critical case", () => {
  const fixture = modernization()
  fixture.manifest.cases[1]!.input = fixture.manifest.cases[0]!.input
  const reused = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
  expect(reused.status).toBe("incomplete")
  expect(reused.counts.freshInputs).toBe(9)
  fixture.manifest.assertions[0]!.cases = [fixture.manifest.cases[0]!.id]
  const uncovered = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
  expect(uncovered.findings).toContainEqual({ severity: "incomplete", item: "RULE-001", reason: "critical-rule-fresh-case-missing" })
})

test("a canary needs changed target source and the same named assertion failing", () => {
  for (const mutation of ["unchanged", "passing", "different-test", "wrong-source"] as const) {
    const fixture = modernization()
    if (mutation === "unchanged") fixture.manifest.canaries[0]!.mutated = fixture.add("evidence/mutant.ts", new TextDecoder().decode(fixture.captured.target.files.get("modern.ts")!))
    if (mutation === "passing") fixture.manifest.canaries[0]!.report = fixture.add("evidence/canary.xml", '<testsuite><testcase classname="Total" name="doubles"/></testsuite>')
    if (mutation === "different-test") fixture.manifest.canaries[0]!.report = fixture.add("evidence/canary.xml", '<testsuite><testcase classname="Other" name="test"><failure/></testcase></testsuite>')
    if (mutation === "wrong-source") fixture.manifest.canaries[0]!.sourceSHA = "c".repeat(40)
    const result = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
    expect(result.status).not.toBe("consistent")
    expect(result.counts.detectedCanaries).toBe(0)
  }
})

test("a missing input or a refused filesystem read cannot satisfy an assertion", () => {
  for (const reason of ["missing", "symlink", "path-outside", "changed", "too-large", "nofollow-unavailable"]) {
    const fixture = modernization()
    fixture.artifacts.set("evidence/input-1.json", { reason })
    const result = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
    expect(result.status).toBe(["missing", "nofollow-unavailable"].includes(reason) ? "incomplete" : "contradictory")
    expect(result.counts.linkedAssertions).toBe(0)
  }
})

test("strict input rejects traversal, unsafe platform paths, extra fields and empty descriptions", () => {
  for (const manifest of ["../manifest.json", "/manifest.json", "evidence/../manifest.json", "evidence\\manifest.json", "C:/manifest.json", ".git/config", "a:stream", "evidence//manifest.json"])
    expect(Option.isNone(Schema.decodeUnknownOption(ModernizationSchema.Input)({ manifest }))).toBe(true)
  const fixture = modernization()
  expect(Option.isNone(Schema.decodeUnknownOption(ModernizationSchema.Manifest)({ ...fixture.manifest, proven: true }))).toBe(true)
  fixture.manifest.assertions[0]!.description = "   "
  expect(Option.isNone(Schema.decodeUnknownOption(ModernizationSchema.Manifest)(fixture.manifest))).toBe(true)
})

test("JUnit and TRX parse individual outcomes and reject ambiguous or hostile reports", () => {
  const read = (xml: string, format: "junit" | "trx" = "junit") => ModernizationTestReport.read(new TextEncoder().encode(xml), format)
  expect(read('<testsuites><testsuite><testcase classname="C" name="a"/><testcase classname="C" name="b"><error/></testcase><testsuite><testcase classname="C" name="c"><skipped/></testcase></testsuite></testsuite></testsuites>')).toEqual({ tests: [
    { id: "C::a", status: "passed" }, { id: "C::b", status: "failed" }, { id: "C::c", status: "skipped" },
  ] })
  expect(read('<TestRun xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010"><Results><UnitTestResult testId="a" testName="doubles" executionId="1" outcome="Passed"/><UnitTestResult testId="b" outcome="NotExecuted"/></Results></TestRun>', "trx")).toEqual({ tests: [
    { id: "a::doubles", status: "passed" }, { id: "b", status: "skipped" },
  ] })
  expect(read('<testsuite><testcase name="a"/><testcase name="a"/></testsuite>')).toEqual({ reason: "duplicate-test-id" })
  expect(read('<testsuite tests="1"><testcase name="a" status="notrun" result="suppressed"/></testsuite>')).toEqual({ tests: [{ id: "::a", status: "skipped" }] })
  expect(read('<testsuite tests="2"><testcase name="a"/></testsuite>')).toEqual({ tests: [{ id: "::a", status: "passed" }], issues: ["test-summary-mismatch"] })
  expect(read('<!DOCTYPE x [<!ENTITY leak SYSTEM "file:///etc/passwd">]><testsuite/>')).toEqual({ reason: "unsafe-xml" })
  expect(read('<testsuite>')).toEqual({ reason: "invalid-xml" })
  expect(read('<TestRun><Results><UnitTestResult testId="a" outcome="Maybe"/></Results></TestRun>', "trx")).toEqual({ reason: "unknown-test-outcome" })
  expect(ModernizationTestReport.read(new Uint8Array([0xff]), "junit")).toEqual({ reason: "invalid-encoding" })
})

test("root JUnit and TRX summaries cannot hide omitted results or run failures", () => {
  const read = (xml: string, format: "junit" | "trx" = "junit") => ModernizationTestReport.read(new TextEncoder().encode(xml), format)
  expect(read('<testsuites tests="2"><testsuite tests="1"><testcase name="a"/></testsuite></testsuites>'))
    .toEqual({ tests: [{ id: "::a", status: "passed" }], issues: ["test-summary-mismatch"] })
  expect(read('<testsuite tests="1" errors="1"><testcase name="a"/></testsuite>'))
    .toEqual({ tests: [{ id: "::a", status: "passed" }], issues: ["test-summary-mismatch"] })
  expect(read('<testsuite tests="1" disabled="1"><testcase name="a"/></testsuite>'))
    .toEqual({ tests: [{ id: "::a", status: "passed" }], issues: ["test-summary-mismatch"] })
  expect(read('<TestRun><Results><UnitTestResult testId="a" outcome="Passed"/></Results><ResultSummary outcome="Completed"><Counters total="2" passed="1" failed="1"/></ResultSummary></TestRun>', "trx"))
    .toEqual({ tests: [{ id: "a", status: "passed" }], issues: ["test-summary-mismatch"] })
  expect(read('<TestRun><Results><UnitTestResult testId="a" outcome="Passed"/></Results><ResultSummary outcome="Aborted"><Counters total="1" passed="1"/></ResultSummary></TestRun>', "trx"))
    .toEqual({ tests: [{ id: "a", status: "passed" }], issues: ["run-summary-failed"] })
  expect(read('<TestRun><Results><UnitTestResult testId="a" outcome="Error"/><UnitTestResult testId="b" outcome="NotExecuted"/></Results><ResultSummary outcome="Failed"><Counters total="2" passed="0" failed="0" error="1" notExecuted="1"/></ResultSummary></TestRun>', "trx"))
    .toEqual({ tests: [{ id: "a", status: "failed" }, { id: "b", status: "skipped" }] })
})

test("contradictory summaries retain individual failure evidence in the assessment", () => {
  const fixture = modernization()
  fixture.manifest.suites[0]!.report = fixture.add("evidence/clean.xml",
    '<testsuites tests="2"><testsuite><testcase classname="Total" name="doubles"><failure/></testcase></testsuite></testsuites>')
  const result = ModernizationAssessment.assess(fixture.manifest, fixture.captured)
  expect(result.status).toBe("contradictory")
  expect(result.counts.tests).toBe(1)
  expect(result.counts.passed).toBe(0)
  expect(result.findings).toContainEqual({ severity: "contradictory", item: "unit", reason: "test-summary-mismatch" })
  expect(result.findings).toContainEqual({ severity: "contradictory", item: "unit", reason: "tests-failed" })
})

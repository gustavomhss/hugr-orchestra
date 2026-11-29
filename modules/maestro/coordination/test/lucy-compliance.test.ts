import { expect, test } from "bun:test"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { SessionTable } from "@orchestra/core/session/sql"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { ReviewResultV2 } from "../src/v2/governance/review-result"
import { ReviewFanoutSupportV2 } from "../src/v2/workflow/review-fanout-support"
import { fence, reply, run, sourcePath, sourceText, stage, text, type Controls } from "./fixture/lucy-engagement"
import { decoded, receipt, request } from "./fixture/lucy-engagement-artifacts"
import { commit } from "./fixture/lucy-engagement-artifact-limits"
import { decodedFix, fixedText, fixRequest, fixScript } from "./fixture/lucy-fix-review"
import { completed, native } from "./fixture/lucy-history"
import { nativeCalls } from "./fixture/lucy-variants"
import { fixReceipt } from "./fixture/lucy-fix-review-evidence"
import { reviewRows } from "./fixture/lucy-pr-entry"

const decision = { status: "pending", question: "Who owns approval of the written control?",
  reason: "The captured repository does not establish ownership." }
type Body = Record<string, unknown>
function script(change: (card: Body) => Body = (card) => card): NonNullable<Controls["stream"]> {
  const entered = new Set<string>()
  return (log, modelRequest) => {
    if (stage(log.text) === "entry" && !entered.has(log.sessionID)) {
      entered.add(log.sessionID)
      return nativeCalls([
        { id: "compliance_skill", name: "skill", input: { name: "lucy-audit-compliance" } },
        { id: "forensics_skill", name: "skill", input: { name: "lucy-audit-forensics" } },
        { id: "compliance_code", name: "code_search", input: { pattern: "sharedValue" } },
        { id: "compliance_history", name: "review_history", input: { op: "show", path: sourcePath, rev: "HEAD" } },
      ])
    }
    const value = reply(log, modelRequest, { quote: true })
    if (stage(log.text) !== "finish") return text(value)
    const raw = ReviewFanoutSupportV2.block(value, ReviewResultV2.TAG)
    if (!raw || typeof raw !== "object") throw new Error("fixture report did not decode")
    const finding = Reflect.get(raw, "findings")?.[0]
    if (!finding?.id) throw new Error("fixture report requires a verified finding")
    return text(fence(ReviewResultV2.TAG, change({ ...raw, humanDecisions: [{ ...decision, findingID: finding.id }] })))
  }
}

test("C01 registered compliance retains evidence and pending decisions and replays exact bytes", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(run((root) => Effect.gen(function* () {
    const input = request("compliance-public", "compliance")
    const original = yield* root.open((host) => Effect.gen(function* () {
      const before = yield* reviewRows().pipe(Effect.provideService(Database.Service, host.database))
      const output = yield* host.invoke(input)
      const report = decoded(output)
      expect(report.status).toBe("completed")
      expect(report.source?.commit).toBe(root.head)
      expect(report.report?.profile).toBe("compliance")
      expect(report.report?.tier).toBe("deep")
      expect(report.report?.findings).toHaveLength(1)
      const finding = report.report?.findings[0]
      expect(finding).toMatchObject({ path: sourcePath, confidence: "high", evidence: { kind: "quote" } })
      expect(JSON.parse(output.text).report.humanDecisions).toEqual([{ ...decision, findingID: finding?.id }])
      expect(report.report).not.toHaveProperty("verdict")
      expect((yield* completed(host, report.sessionID, "compliance_skill")).text).toContain('name="lucy-audit-compliance"')
      expect((yield* completed(host, report.sessionID, "compliance_code")).text).toContain("ENGAGEMENT-IN-SCOPE")
      const calls = yield* native(host, report.sessionID)
      for (const id of ["forensics_skill", "compliance_history"])
        expect(calls.find((call) => call.toolCallID === id)?.state.status).toBe("error")
      expect(report.citations).toContainEqual(expect.objectContaining({ path: sourcePath, text: sourceText.trimEnd() }))
      expect(report.budget.deadlineAt - report.budget.startedAt).toBe(300_000)
      expect(report.notExamined).toContainEqual({ item: "engagement:history", reason: "profile-not-applicable" })
      expect(report.notExamined).toContainEqual({ item: "compliance:OPA", reason: "not-built" })
      const evidence = yield* receipt(host, report)
      if (evidence.value.schema !== "review-engagement-evidence-v2") return yield* Effect.die("variant receipt is missing")
      expect(evidence.value.variants).toMatchObject({ limit: 0, generations: [] })
      expect(root.requests.some((turn) => turn.text.includes("Stage: variant"))).toBe(false)
      expect(yield* reviewRows().pipe(Effect.provideService(Database.Service, host.database))).toEqual(before)
      return { output, turns: root.requests.length }
    }), { stream: script() })
    yield* commit(root, { [sourcePath]: fixedText })
    yield* root.open((host) => Effect.gen(function* () {
      expect((yield* host.invoke(input)).text).toBe(original.output.text)
      expect(root.requests.length).toBe(original.turns)
    }))
  })))
}, 180_000)

test("C01 rejects certification, governed verdicts, developer scores and invalid human decisions", () => {
  expectSpawn(import.meta.path)
  const mutations = [
    (card: Body) => ({ ...card, certification: "compliant" }),
    (card: Body) => ({ ...card, verdict: "APPROVE" }),
    (card: Body) => ({ ...card, developerScores: [100] }),
    (card: Body) => ({ ...card, humanDecisions: undefined }),
    (card: Body) => ({ ...card, humanDecisions: [{ ...decision, status: "approved" }] }),
    (card: Body) => ({ ...card, humanDecisions: [{ ...decision, findingID: "unverified" }] }),
    (card: Body) => ({ ...card, humanDecisions: Array.from({ length: 17 }, () => decision) }),
  ]
  return Effect.runPromise(run((root) => Effect.forEach(mutations, (change, i) => root.open((host) => Effect.gen(function* () {
    const input = request("compliance-reject-" + i, "compliance")
    const start = root.requests.length
    const rejected = yield* host.invoke(input)
    expect(root.requests.slice(start).some((turn) => stage(turn.text) === "finish")).toBe(true)
    expect(rejected.type).toBe("error")
    expect(rejected.text).toContain("engagement-report-invalid")
    const terminal = decoded(yield* host.invoke(input))
    expect(terminal.status).toBe("failed")
    expect(terminal.report).toBeUndefined()
    expect(terminal.citations).toEqual([])
  }), { stream: script(change) }), { discard: true })))
}, 240_000)

test("C01 same-profile fix independently verifies a selected finding and retains the original pending decisions", () => {
  expectSpawn(import.meta.path)
  const provider = fixScript({ prior: script() })
  return Effect.runPromise(run((root) => root.open((host) => Effect.gen(function* () {
    const input = request("compliance-fix-prior", "compliance")
    const before = yield* host.db.select().from(SessionTable).all().pipe(Effect.orDie)
    expect((yield* host.invoke(input, "backend")).type).toBe("error")
    expect(yield* host.db.select().from(SessionTable).all().pipe(Effect.orDie)).toEqual(before)
    const output = yield* host.invoke(input)
    const prior = decoded(output)
    const revision = yield* commit(root, { [sourcePath]: fixedText })
    const fix = fixRequest(prior, "compliance-fix", revision)
    const turns = root.requests.length
    const other = yield* host.invoke({ ...fix, requestID: "wrong-fix-profile", profile: "audit" })
    expect(other.type).toBe("error")
    expect(other.text).toContain("engagement-fix-profile-mismatch")
    expect(root.requests.length).toBe(turns)

    const fixed = yield* host.invoke(fix)
    const result = decodedFix(fixed)
    expect(result.status).toBe("completed")
    expect(result.profile).toBe("compliance")
    expect(result.dispositions.map((entry) => entry.disposition)).toEqual(["resolved"])
    expect(provider.turns.filter((turn) => turn.index === 0)).toHaveLength(1)
    expect((yield* fixReceipt(host, result)).priorOutput).toBe(output.text)
    const afterFix = root.requests.length
    expect((yield* host.invoke(fix)).text).toBe(fixed.text)
    expect((yield* host.invoke(input)).text).toBe(output.text)
    expect(root.requests.length).toBe(afterFix)
  }), { stream: provider.stream })))
}, 180_000)

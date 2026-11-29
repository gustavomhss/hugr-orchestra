import { expect, test } from "bun:test"
import { Effect } from "effect"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { ReviewResultV2 } from "../src/v2/governance/review-result"
import { ReviewFanoutSupportV2 } from "../src/v2/workflow/review-fanout-support"
import { fence, reply, run, stage, text, type Controls } from "./fixture/lucy-engagement"
import { decoded, request } from "./fixture/lucy-engagement-artifacts"
import { completed, native } from "./fixture/lucy-history"
import { nativeCalls } from "./fixture/lucy-variants"

const prefix = "lucy-audit-compliance-"
const guidance = {
  cyber: ["CRA SBOM wording", "disclosure contact", "NIS2 reporting clock", "DORA", "Data Act", "DSA"],
  "ai-act": ["amending regulation", "Article 50 paragraph dates", "Article 19 retention"],
  "accessibility-law": ["EN 301 549", "keyboard", "axe-core"],
  licensing: ["Conftest", "ScanCode", "REUSE", "pinned version"],
  evidence: ["SSDF practice tables", "Scorecard", "inferred", "humanDecisions"],
} as const
const groups = [
  [prefix + "cyber", prefix + "ai-act", prefix + "accessibility-law"],
  [prefix + "licensing", prefix + "evidence", prefix + "privacy", "lucy-audit-controls"],
]
const requested = Object.keys(guidance).map((leaf) => prefix + leaf)
const tool = (name: string) => ({ id: name, name: "skill", input: { name } })

function stream(profile: string, entries: readonly string[], children = false): NonNullable<Controls["stream"]> {
  const visited = new Set<string>()
  return (log, modelRequest) => {
    const kind = stage(log.text)
    if (!visited.has(log.sessionID)) {
      if (kind === "entry") {
        visited.add(log.sessionID)
        return nativeCalls(entries.map(tool))
      }
      if (children && (kind === "verify" || (kind === "lens" && log.text.includes("lens correctness-logic,")))) {
        visited.add(log.sessionID)
        return nativeCalls([tool(prefix + "evidence")])
      }
    }
    const answer = reply(log, modelRequest, { quote: children })
    if (kind !== "finish" || profile !== "compliance") return text(answer)
    const card = ReviewFanoutSupportV2.block(answer, ReviewResultV2.TAG)
    if (!card || typeof card !== "object") throw new Error("missing C02 report card")
    return text(fence(ReviewResultV2.TAG, { ...card, humanDecisions: [] }))
  }
}

for (const [index, leaves] of groups.entries()) {
  test(`C02 compliance lead loads exact authored knowledge with its original scope budget (group ${index + 1})`, () => {
    expectSpawn(import.meta.path)
    return Effect.runPromise(run((root) => root.open((host) => Effect.gen(function* () {
      const report = decoded(yield* host.invoke(request("c02-positive-" + index, "compliance")))
      expect(report.status).toBe("completed")
      const scope = yield* host.store.scope(report.sessionID)
      expect(scope?.scope.budgets.loads).toBe(4)
      for (const leaf of leaves) {
        const call = yield* completed(host, report.sessionID, leaf)
        expect(call.text).toContain(`name="${leaf}"`)
        const markers = Object.entries(guidance).find(([id]) => prefix + id === leaf)?.[1] ?? []
        for (const marker of markers) expect(call.text).toContain(marker)
      }
      if (index === 0) {
        const lenses = new Set(root.requests.filter((turn) => stage(turn.text) === "lens" &&
          turn.text.includes("lens correctness-logic,")).map((turn) => turn.sessionID))
        const verifiers = new Set(root.requests.filter((turn) => stage(turn.text) === "verify").map((turn) => turn.sessionID))
        expect(lenses.size).toBeGreaterThan(0)
        expect(verifiers.size).toBeGreaterThan(0)
        for (const child of [...lenses, ...verifiers]) expect((yield* native(host, child))
          .find((call) => call.toolCallID === prefix + "evidence")?.state.status).toBe("error")
      }
    }), { stream: stream("compliance", leaves, index === 0) })))
  }, 120_000)
}

for (const profile of ["audit", "diligence", "artifact"]) {
  test(`C02 scoped ${profile} lead cannot load C02 compliance-only knowledge`, () => {
    expectSpawn(import.meta.path)
    return Effect.runPromise(run((root) => root.open((host) => Effect.gen(function* () {
      const report = decoded(yield* host.invoke(request("c02-negative-" + profile, profile)))
      expect(report.status).toBe("completed")
      const calls = yield* native(host, report.sessionID)
      for (const leaf of requested) {
        expect(calls.find((call) => call.toolCallID === leaf)?.state.status, leaf).toBe("error")
        expect((yield* host.store.scope(report.sessionID))?.scope.skills.allow).not.toContain(leaf)
      }
    }), { stream: stream(profile, requested) })))
  }, 120_000)
}

import { expect, test } from "bun:test"
import { Effect } from "effect"
import { ReviewResultV2 } from "../src/v2/governance/review-result"
import { ReviewFanoutV2 } from "../src/v2/workflow/review-fanout"
import { brief, harness, run } from "./fixture/lucy-fanout"

test("Quick delivers decodable entry alternatives and exact finish scope", () =>
  run((directory) => Effect.gen(function* () {
    const h = yield* harness(directory, "stage_contract")
    const input = h.input("quick", { completion: "card-only" })
    yield* ReviewFanoutV2.run(input, h.port)
    const entry = brief(h.briefs, "lead:entry")
    for (const [label, status] of [["Eligible", "eligible"], ["Blocked", "blocked"]] as const) {
      const prefix = label + " shape: "
      const example = entry.split("\n").find((line) => line.startsWith(prefix))
      if (!example) throw new Error("missing entry shape " + label)
      expect(ReviewResultV2.parseEntry(JSON.parse(example.slice(prefix.length)))?.status).toBe(status)
    }
    const finish = brief(h.briefs, "lead:finish")
    expect(finish).toContain("Scope: " + JSON.stringify(input.facts.scope))
    expect(finish).toContain("verdict key entirely")
    expect(finish).not.toContain("maestro_record_review")
  })))

test("an invalid entry requires a blocked card with no verdict field", () =>
  run((directory) => Effect.gen(function* () {
    const h = yield* harness(directory, "invalid_entry")
    const input = h.input("quick", { completion: "card-only" })
    yield* ReviewFanoutV2.run(input, {
      ...h.port,
      run: (id, text, turn) => turn.key === "entry"
        ? Effect.succeed('```review-entry\n{"eligible":true,"slicePlan":{}}\n```')
        : h.port.run(id, text, turn),
    })
    const finish = brief(h.briefs, "lead:finish")
    expect(finish).toContain("the entry record did not decode")
    expect(finish).toContain('Return "outcome":"blocked"')
    expect(finish).toContain("Omit the verdict key entirely")
    expect(finish).toContain("Scope: " + JSON.stringify(input.facts.scope))
    expect(finish).not.toContain("maestro_record_review")
  })))

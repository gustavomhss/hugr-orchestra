import { expect, test } from "bun:test"
import { Effect } from "effect"
import { ReviewResultV2 } from "../src/v2/governance/review-result"
import { ReviewFanoutV2 } from "../src/v2/workflow/review-fanout"
import { brief, harness, run } from "./fixture/lucy-fanout"

const entry = {
  status: "eligible" as const,
  context: {
    intent: [{ text: "Update the label", line: "pr text:1" }],
    acceptance: [{ text: "Keep the public API", line: "AGENTS.md:2" }],
    invariants: "Only edit the implementation and its test.",
    assumptions: "nothing found" as const,
  },
  overlays: { confirmed: [], declined: [], added: [] },
  slices: [],
}
const cited = {
  ...entry,
  context: { ...entry.context, invariants: [{ text: entry.context.invariants, line: "AGENTS.md:3" }] },
}
const fence = (value: unknown) => ["```review-entry", JSON.stringify(value), "```"].join("\n")

function exercise(first: unknown, next: unknown, repair: boolean, hunt: boolean, mode: "native" | "governed" | "spent" = "native") {
  return run((directory) => Effect.gen(function* () {
    const h = yield* harness(directory, "entry_citations")
    const input = h.input("quick", mode !== "governed" ? {
      completion: "card-only", request: { stage: "code", profile: "pr", tier: "quick", settings: { acceptedUnavailable: [] } },
    } : {})
    const turns: string[] = []
    const result = yield* ReviewFanoutV2.run(input, {
      ...h.port,
      run: (id, text, turn) => Effect.gen(function* () {
        turns.push(turn.key)
        const reply = yield* h.port.run(id, text, turn)
        if (turn.key === "entry" && mode === "spent") {
          const state = yield* input.store.scope(id)
          if (!state?.scope.quickPR) throw new Error("missing scoped entry")
          for (let i = 0; i < state.scope.quickPR.entryTools; i++) {
            expect((yield* input.store.charge(id, { type: "tool", name: "read" })).admitted).toBe(true)
          }
        }
        if (turn.key === "entry") return fence(first)
        if (turn.key === "entry-citations") return fence(next)
        return reply
      }),
    })
    expect(turns).toEqual(repair ? ["entry", "entry-citations", "finish"] : ["entry", "finish"])
    if (mode !== "governed") {
      const opening = brief(h.briefs, "lead:entry")
      expect(opening).toContain('"assumptions":[]')
      expect(opening).toContain("1 | BASE RULE")
    }
    if (repair) {
      const prompt = brief(h.briefs, "lead:entry-citations")
      expect(prompt).toContain("Affected fields: context.")
      expect(prompt).not.toContain(entry.context.invariants)
      expect(h.turns[1]?.finish).toBe(false)
    }
    expect(brief(h.briefs, "lead:finish")).toContain(hunt ? "Stage: hunt and finish" : "write a blocked card")
    if (result.status !== "ran") throw new Error("missing run")
    if (!hunt) expect(result.checkFacts.blockers.length).toBeGreaterThan(0)
  }))
}

test("the strict decoder rejects uncited prose and only the same PR lead can supply the missing citation", () => {
  expect(ReviewResultV2.parseEntry(entry)).toBeUndefined()
  return exercise(entry, cited, true, true)
})

test("a second malformed entry blocks without another turn", () => exercise(entry, entry, true, false))
test("a correction cannot silently drop the invariant", () =>
  exercise(entry, { ...entry, context: { ...entry.context, invariants: "nothing found" } }, true, false))
test("a correction cannot change the proposed route", () =>
  exercise(entry, { ...cited, raise: { tier: "standard", quote: "new" } }, true, false))
test("an explicit blocker needs no repair", () =>
  exercise({ status: "blocked", blocker: { kind: "intent", reason: "missing" } }, cited, false, false))
test("a mixed invalid record stays blocked", () => exercise({ ...entry, extra: true }, cited, false, false))
test("a valid entry proceeds immediately", () => exercise(cited, entry, false, true))
test("governed reviews keep their original protocol", () => exercise(entry, cited, false, false, "governed"))
test("the spent entry allowance cannot be reopened", () => exercise(entry, cited, false, false, "spent"))
test("a correction cannot invent a different statement", () =>
  exercise(entry, { ...cited, context: { ...cited.context, invariants: [{ text: "Changed", line: "AGENTS.md:3" }] } }, true, false))
test("the lead can decline to cite an unsupported claim", () =>
  exercise(entry, { status: "blocked", blocker: { kind: "source", reason: "unsupported" } }, true, false))

test("the correction covers all missing fields together and keeps previously cited evidence intact", () => {
  const raw = { ...entry, context: { ...entry.context, assumptions: "An offline fixture." } }
  const repair = ReviewResultV2.missingCitations(raw)
  expect(repair?.fields).toEqual(["invariants", "assumptions"])
  const complete = { ...cited, context: { ...cited.context, assumptions: [{ text: raw.context.assumptions, line: "AGENTS.md:1" }] } }
  expect(repair?.accept(complete)).toEqual(complete)
  expect(repair?.accept(cited)).toBeUndefined()
  expect(repair?.accept({ ...complete, context: { ...complete.context, intent: "nothing found" } })).toBeUndefined()
  expect(repair?.accept({ ...complete, context: { ...complete.context, assumptions: [{ text: raw.context.assumptions, line: "AGENTS.md:0" }] } })).toBeUndefined()
})

const wrapped = { ...cited, context: { ...cited.context, assumptions: [{ text: "nothing found" }] } }
test("a wrapped absence is rejected until Lucy returns an empty field", () => {
  expect(ReviewResultV2.parseEntry(wrapped)).toBeUndefined()
  return exercise(wrapped, { ...cited, context: { ...cited.context, assumptions: [] } }, true, true)
})
test("a misplaced absence marker cannot gain a fabricated source", () => {
  const repair = ReviewResultV2.missingCitations(wrapped)
  expect(repair?.fields).toEqual(["assumptions"])
  expect(repair?.accept({ ...cited, context: { ...cited.context, assumptions: [{ text: "nothing found", line: "pr text:1" }] } })).toBeUndefined()
  expect(ReviewResultV2.missingCitations({ ...cited, context: { ...cited.context, assumptions: [{ text: "nothing found", extra: 1 }] } })).toBeUndefined()
})
test("uncited statement objects require the original claim and a numbered source", () => {
  const draft = { ...entry, context: { ...entry.context, invariants: [{ text: entry.context.invariants }] } }
  const repair = ReviewResultV2.missingCitations(draft)
  expect(repair?.accept(cited)).toEqual(cited)
  expect(repair?.accept({ ...cited, context: { ...cited.context, invariants: [] } })).toBeUndefined()
})

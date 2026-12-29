import { expect, test } from "bun:test"
import { groupNativeOverview, type Card, type Snapshot } from "./native-model"

function card(id: string, kind: Card["kind"], native?: Partial<NonNullable<Card["native"]>>): Card {
  return {
    kind,
    issue: {
      id, number: 1, ref: id, title: id, body: "", epic: null, type: "feature", stage: "backlog",
      position: 0, estimate: null, seat: null, sessionID: null, branch: null, prNumber: null,
      holdBeforeMerge: false, paused: false, stageEnteredAt: 0, githubNumber: null, steps: [], dependsOn: [],
    },
    native: kind === "native" ? {
      column: "archie-plan", revision: 0, seat: null, decisionID: null, planRef: null,
      candidateRef: null, planReviewRef: null, backendRef: null, reviewedRef: null, integrationRef: null,
      closureRef: null, mandateWaiting: false, ...native,
    } : null,
  }
}

function question(id: string, status: Snapshot["questions"][number]["status"]): Snapshot["questions"][number] {
  return {
    id, status, issue: null, epic: null, text: id, options: [], recommended: "", costOfWaiting: null,
    blocking: true, answerOption: null, answerText: null, answeredAt: null, timeCreated: 0,
  }
}

test("Overview prioritizes only explicit open owner decisions and recorded closure", () => {
  const input = [
    card("old-work", "legacy"),
    card("entry-a", "entry"),
    card("answered", "native", { decisionID: "answered" }),
    card("needs-a", "native", { decisionID: "active" }),
    card("missing", "native", { decisionID: "missing" }),
    card("withdrawn", "native", { decisionID: "withdrawn" }),
    card("finished-unverified", "native", { column: "finished" }),
    card("receipt-early", "native", { closureRef: "receipt" }),
    card("finished", "native", { column: "finished", closureRef: "receipt", decisionID: "active" }),
    card("entry-b", "entry"),
    card("needs-b", "native", { decisionID: "active-b" }),
  ]
  const result = groupNativeOverview(input, [
    question("active", "open"), question("active-b", "open"),
    question("answered", "answered"), question("withdrawn", "withdrawn"), question("foreign", "open"),
  ])
  const ids = (group: readonly Card[]) => group.map(value => value.issue.id)
  expect(ids(result.needsYou)).toEqual(["needs-a", "needs-b"])
  expect(ids(result.entry)).toEqual(["entry-a", "entry-b"])
  expect(ids(result.flow)).toEqual(["answered", "missing", "withdrawn", "finished-unverified", "receipt-early"])
  expect(ids(result.closed)).toEqual(["finished"])
  expect(ids(result.legacy)).toEqual(["old-work"])
  expect(Object.values(result).flat().map(value => value.issue.id).sort()).toEqual(ids(input).sort())
})

test("Overview only groups its already scoped cards, never foreign question records", () => {
  const scoped = [card("scoped", "entry"), card("shared", "native", { decisionID: "shared-decision" })]
  const result = groupNativeOverview(scoped, [question("foreign", "open"), question("shared-decision", "open")])
  expect(result.entry).toEqual([scoped[0]])
  expect(result.needsYou).toEqual([scoped[1]])
  expect(result.flow).toEqual([])
  expect(result.closed).toEqual([])
  expect(result.legacy).toEqual([])
})

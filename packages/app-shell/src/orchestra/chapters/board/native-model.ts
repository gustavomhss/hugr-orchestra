import type { ServerBoardNativeProjectOutput, ServerBoardNativeJournalOutput, ServerBoardNativePlanningOutput, ServerBoardNativePlanOutput } from "@orchestra/client"

export type VerifiedPlan = Extract<ServerBoardNativePlanOutput, { kind: "verified" }>
export type Snapshot = Extract<ServerBoardNativeProjectOutput, { kind: "bound" }>
export type Card = Snapshot["cards"][number]
export type Journal = ServerBoardNativeJournalOutput
export type Entry = Journal["entries"][number]
export type Preparation=NonNullable<ServerBoardNativePlanningOutput["preparation"]>
export const lanes = [
  "entry",
  "archie-plan",
  "jimmy-discovery",
  "lucy-plan",
  "backend",
  "lucy-code",
  "integration",
  "finished",
] as const
export type Lane = (typeof lanes)[number]
export const views = ["overview", "backlog", "execution", "decisions", "insights"] as const
export type View = (typeof views)[number]
export const laneOf = (card: Card): Lane | undefined =>
  card.kind === "entry" ? "entry" : card.kind === "native" ? card.native?.column : undefined
export const ringStage = (lane: Lane) =>
  lane === "finished"
    ? "shipped"
    : lane === "entry"
      ? "backlog"
      : lane === "lucy-code" || lane === "lucy-plan"
        ? "review"
        : lane === "backend"
          ? "building"
          : "ready"
export const isClosed = (card: Card) =>
  card.kind === "native" && card.native?.column === "finished" && !!card.native.closureRef
export const hasOpenOwnerDecision = (card: Card, questions: Snapshot["questions"]) =>
  card.kind === "native" && !isClosed(card) && questions.some((question) =>
    question.status === "open" && question.id === card.native?.decisionID,
  )

/** Group the already scoped WPs by their next visible action, not inferred execution or acceptance. */
export function groupNativeOverview(cards: readonly Card[], questions: Snapshot["questions"]) {
  const groups = { needsYou: [] as Card[], entry: [] as Card[], flow: [] as Card[], closed: [] as Card[], legacy: [] as Card[] }
  for (const card of cards) {
    if (card.kind === "legacy") groups.legacy.push(card)
    else if (isClosed(card)) groups.closed.push(card)
    else if (hasOpenOwnerDecision(card, questions)) groups.needsYou.push(card)
    else if (card.kind === "entry") groups.entry.push(card)
    else groups.flow.push(card)
  }
  return groups
}

export const showRefs = (card: Card) => {
    const n = card.native
    return n
      ? ([
          { label: "plan", ref: n.planRef },
          { label: "planReview", ref: n.planReviewRef },
          { label: "candidate", ref: n.candidateRef },
          { label: "backend", ref: n.backendRef },
          { label: "review", ref: n.reviewedRef },
          { label: "integration", ref: n.integrationRef },
          { label: "closure", ref: n.closureRef },
        ] as const)
      : []
  }

import type { ServerBoardNativeProjectOutput, ServerBoardNativeJournalOutput, ServerBoardNativePlanningOutput, ServerBoardNativePlanOutput, ServerBoardNativeTaskReviewStartOutput } from "@orchestra/client"

export type VerifiedPlan = Extract<ServerBoardNativePlanOutput, { kind: "verified" }>
export type NativeTask = NonNullable<VerifiedPlan["tasks"]>[number]

/** Only the verified checkpoint's current Task phase may determine its visible status.
 *  Retained historical receipts (e.g. after revocation) are evidence, not progress. */
type TaskStatusFacts = Pick<NativeTask, "definitionStatus" | "taskMandateStatus"> & {
  taskAcceptance?: Pick<NonNullable<NativeTask["taskAcceptance"]>, "eventID">
  taskReviewBlocked?: Pick<NonNullable<NativeTask["taskReviewBlocked"]>, "eventID">
  taskReviewResult?: Pick<NonNullable<NativeTask["taskReviewResult"]>, "verdict">
  taskGradeResult?: { proof: { evaluation: Pick<NonNullable<NativeTask["taskGradeResult"]>["proof"]["evaluation"], "outcome"> } }
}

export function nativeTaskStatus(task: TaskStatusFacts) {
  const phase = task.taskMandateStatus
  if (phase === "accepted" && task.taskAcceptance)
    return { label: "orchestra.board.native.taskDefinition.accepted", tone: "accepted" } as const
  if (phase === "review-bound" && task.taskReviewBlocked)
    return { label: "orchestra.board.native.taskReviewBlocked", tone: "blocked" } as const
  if (phase === "review-recorded" && task.taskReviewResult)
    return {
      label: `orchestra.board.native.taskReviewVerdict.${task.taskReviewResult.verdict}` as const,
      tone: task.taskReviewResult.verdict === "APPROVE" ? "review" : "blocked",
    } as const
  if (phase === "grade-recorded" && task.taskGradeResult)
    return {
      label: `orchestra.board.native.taskGradeOutcome.${task.taskGradeResult.proof.evaluation.outcome}` as const,
      tone: task.taskGradeResult.proof.evaluation.outcome === "complete" ? "review" : "blocked",
    } as const
  if (phase && phase !== "accepted")
    return {
      label: `orchestra.board.native.taskMandate.${phase}` as const,
      tone: phase === "turn-held" || phase === "revoked" ? "blocked" : phase === "review-bound" || phase === "candidate-recorded" ? "review" : "quiet",
    } as const
  return { label: `orchestra.board.native.taskDefinition.${task.definitionStatus}` as const, tone: "quiet" } as const
}
export const activeTaskReviewBlockers = (task: Pick<NativeTask, "taskMandateStatus"> & {
  taskReviewBlocked?: { receipt: Pick<NonNullable<NativeTask["taskReviewBlocked"]>["receipt"], "blockers"> }
}) =>
  task.taskMandateStatus === "review-bound" ? task.taskReviewBlocked?.receipt.blockers : undefined

// Findings are actionable only for this current independently reviewed but
// unaccepted generation; a revoked/accepted/approved Task cannot inherit them.
export const activeTaskReviewFindings = (task: Pick<NativeTask, "taskMandateStatus"> & { taskReviewResult?: Pick<NonNullable<NativeTask["taskReviewResult"]>, "verdict" | "findings"> }) =>
  task.taskMandateStatus === "review-recorded" && task.taskReviewResult?.verdict !== "APPROVE"
    ? task.taskReviewResult?.findings
    : undefined

export type Snapshot = Extract<ServerBoardNativeProjectOutput, { kind: "bound" }>
export type Card = Snapshot["cards"][number]
export type Journal = ServerBoardNativeJournalOutput
export type Entry = Journal["entries"][number]
export type Preparation=NonNullable<ServerBoardNativePlanningOutput["preparation"]>

// The same server-issued checkpoint selector drives both the action and its
// initial disclosure. Opening a row never grants or starts anything.
type TaskActionFacts = Pick<NativeTask, "id" | "taskPrepareCheckpoint" | "taskStartCheckpoint" | "taskReviewPrepareCheckpoint" | "taskReviewStartCheckpoint" | "taskRepairPrepareCheckpoint" | "taskGradeStartCheckpoint" | "taskAcceptCheckpoint" | "taskMandateStatus"> & {
  taskReviewResult?: Pick<NonNullable<NativeTask["taskReviewResult"]>, "eventID" | "verdict">
  taskCandidate?: Pick<NonNullable<NativeTask["taskCandidate"]>, "eventID">
  taskReview?: Pick<NonNullable<NativeTask["taskReview"]>, "eventID" | "candidateEventID" | "reviewerSessionID">
}
export function nativeTaskActionStep(task: TaskActionFacts) {
  if (task.taskPrepareCheckpoint) return { kind: "prepare" as const, checkpoint: task.taskPrepareCheckpoint, label: "taskPrepareAction", hint: "taskPrepareHint" }
  if (task.taskStartCheckpoint) return { kind: "start" as const, checkpoint: task.taskStartCheckpoint, label: task.taskStartCheckpoint.status === "promoted" ? "taskRecoverAction" : "taskStartAction", hint: task.taskStartCheckpoint.status === "promoted" ? "taskRecoverHint" : "taskStartHint" }
  if (task.taskReviewPrepareCheckpoint) return { kind: "review-prepare" as const, checkpoint: task.taskReviewPrepareCheckpoint, label: "taskReviewPrepareAction", hint: "taskReviewPrepareHint" }
  if (task.taskReviewStartCheckpoint) {
    const review = task.taskReview, candidate = task.taskCandidate
    if (!review?.eventID || !candidate?.eventID || review.eventID !== task.taskReviewStartCheckpoint.reviewBindEventID || review.candidateEventID !== candidate.eventID || !review.reviewerSessionID) return
    return { kind: "review-start" as const, checkpoint: task.taskReviewStartCheckpoint, candidateEventID: candidate.eventID, reviewerSessionID: review.reviewerSessionID, label: "taskReviewStartAction", hint: "taskReviewStartHint" }
  }
  if (task.taskRepairPrepareCheckpoint) {
    const checkpoint = task.taskRepairPrepareCheckpoint
    // A failed review alone is evidence, not permission to retry. The exact
    // server checkpoint (or a retained partial preparation) is required.
    if (task.taskMandateStatus === "review-recorded") {
      if (task.taskReviewResult?.verdict !== "FIX_FIRST" || task.taskReviewResult.eventID !== checkpoint.reviewEventID) return
    } else if (task.taskMandateStatus !== "repair-prepared" || task.taskReviewResult) return
    return { kind: "repair-prepare" as const, checkpoint, label: "taskRepairPrepareAction", hint: "taskRepairPrepareHint" }
  }
  if (task.taskGradeStartCheckpoint) return { kind: "grade" as const, checkpoint: task.taskGradeStartCheckpoint, label: "taskGradeStartAction", hint: "taskGradeStartHint" }
  if (task.taskAcceptCheckpoint) return { kind: "accept" as const, checkpoint: task.taskAcceptCheckpoint, label: "taskAcceptAction", hint: "taskAcceptHint" }
}

/** The generated HTTP client returns JSON, not a verified receipt. Match the
 * response to the candidate and reviewer captured before the request. */
export function nativeTaskReviewReceiptMatches(
  step: Extract<NonNullable<ReturnType<typeof nativeTaskActionStep>>, { kind: "review-start" }>,
  receipt: ServerBoardNativeTaskReviewStartOutput,
) {
  if (receipt.reviewBindEventID !== step.checkpoint.reviewBindEventID || receipt.candidateEventID !== step.candidateEventID || receipt.reviewerSessionID !== step.reviewerSessionID || typeof receipt.eventID !== "string" || !receipt.eventID) return false
  return receipt.kind === "task-review-recorded"
    ? receipt.status === "review-recorded-ungraded" && typeof receipt.receiptID === "string" && !!receipt.receiptID && ["APPROVE", "FIX_FIRST", "REJECT"].includes(receipt.verdict)
    : receipt.kind === "task-review-blocked" && receipt.status === "review-blocked" && typeof receipt.sourceReplyID === "string" && !!receipt.sourceReplyID
}

export const nativeTaskActionCurrent = (board: Pick<Snapshot, "through">, card: Card, plan: Pick<VerifiedPlan, "through" | "planRef"> & { review: Pick<VerifiedPlan["review"], "status"> }) =>
  plan.through === board.through && card.native?.column === "backend" && card.native.planRef === plan.planRef && !card.issue.paused && !card.issue.holdBeforeMerge && plan.review.status === "recorded-approval"

/** Preserve the user's choice across projection refreshes. Only an unambiguous
 * current action may open automatically; null is an explicit user collapse. */
export function nativeExpandedTask(tasks: readonly TaskActionFacts[], requested: string | null | undefined, revealAction: boolean) {
  if (requested === null) return undefined
  if (requested !== undefined && tasks.some(task => task.id === requested)) return requested
  if (!revealAction) return undefined
  const actionable = tasks.filter(task => nativeTaskActionStep(task))
  return actionable.length === 1 ? actionable[0]!.id : undefined
}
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
/** A corrupt/incomplete finished projection must not receive the official-closure icon. */
export const cardDisplayLane = (card: Card): Lane | undefined =>
  laneOf(card) === "finished" && !isClosed(card) ? undefined : laneOf(card)

/** Visual macrocolumns only; the eight native state identities remain authoritative. */
export const flowColumns = ["entry", "planning", "execution", "integration", "done"] as const
export type FlowColumn = (typeof flowColumns)[number]
export const laneToFlow = {
  entry: "entry",
  "archie-plan": "planning",
  "jimmy-discovery": "planning",
  "lucy-plan": "planning",
  backend: "execution",
  "lucy-code": "execution",
  integration: "integration",
  finished: "done",
} as const satisfies Record<Lane, FlowColumn>

export const flowTitleLane = {
  entry: "entry",
  planning: "archie-plan",
  execution: "backend",
  integration: "integration",
  done: "finished",
} as const satisfies Record<FlowColumn, Lane>

export const flowColumnOf = (card: Card): FlowColumn | undefined => {
  const lane = laneOf(card)
  return lane ? laneToFlow[lane] : undefined
}

/** In a macrocolumn, only show the subphase when it adds information. Outside
 * the flow, a card still needs its full native stage label. */
export function cardSubstatus(card: Card, column?: FlowColumn): Lane | undefined {
  const lane = laneOf(card)
  if (card.kind !== "native" || !lane || lane === "finished") return undefined
  return column && flowTitleLane[column] === lane ? undefined : lane
}

export function groupFlowCards(cards: readonly Card[]) {
  const groups: Record<FlowColumn, Card[]> = { entry: [], planning: [], execution: [], integration: [], done: [] }
  for (const card of cards) {
    const column = flowColumnOf(card)
    if (column) groups[column].push(card)
  }
  return groups
}

export const flowCount = (column: FlowColumn, cards: readonly Card[]) =>
  column === "done" ? cards.filter(isClosed).length : cards.length

export const flowGap = 12
const flowMin = 180
const flowMax = 280
const flowMobile = 520

export function flowLayout(width: number) {
  const available = Math.max(0, Math.floor(width))
  const visible = available < flowMobile
    ? 1
    : Math.max(1, Math.min(flowColumns.length, Math.floor((available + flowGap) / (flowMin + flowGap))))
  const laneWidth = available < flowMobile ? available : Math.min(flowMax, (available - flowGap * (visible - 1)) / visible)
  return { visible, laneWidth, windowWidth: laneWidth * visible + flowGap * (visible - 1) }
}

export const flowWindowStart = (index: number, visible: number) =>
  Math.max(0, Math.min(flowColumns.length - visible, index))

export const flowScrollStart = (offset: number, laneWidth: number, visible: number) =>
  flowWindowStart(Math.round(Math.abs(offset) / (laneWidth + flowGap)), visible)

/** The journal owns the blocking pointer. An already-recorded owner answer
 * may still need to be applied; it is not an official native resolution. */
export const pendingNativeOwnerQuestion = (card: Card, questions: Snapshot["questions"]) =>
  card.kind === "native" && !isClosed(card)
    ? questions.find(question => question.blocking && question.id === card.native?.decisionID && (question.status === "open" || question.status === "answered"))
    : undefined

export const hasOpenOwnerDecision = (card: Card, questions: Snapshot["questions"]) =>
  pendingNativeOwnerQuestion(card, questions)?.status === "open"

export function nativeOwnerDecisionAnswerable(board: Pick<Snapshot, "questions"> & { project: Pick<Snapshot["project"], "status" | "githubRepo"> }, card: Card, question: Snapshot["questions"][number]) {
  const current = pendingNativeOwnerQuestion(card, board.questions)
  return !!current && current.id === question.id && current.status === question.status && current.issue === card.issue.number &&
    board.project.status === "active" && board.project.githubRepo === null && !card.issue.paused && !card.issue.holdBeforeMerge &&
    !["intake", "queue", "shipped", "cut"].includes(card.issue.stage) &&
    (current.status === "open" || (current.answerOption !== null && current.options.some(option => option.id === current.answerOption) && (current.answerText === null || !!current.answerText.trim())))
}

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

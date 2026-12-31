import { expect, test } from "bun:test"
import { BOARD_COPY } from "@/i18n/orchestra-chapters/board-en"
import { BOARD_COPY_BR } from "@/i18n/orchestra-chapters/board-br"
import { groupNativeOverview, cardDisplayLane, cardSubstatus, hasOpenOwnerDecision, lanes, flowLayout, flowWindowStart, flowScrollStart, flowGap, flowColumns, laneToFlow, groupFlowCards, flowCount, flowColumnOf, nativeTaskStatus, activeTaskReviewBlockers, activeTaskReviewFindings, nativeTaskActionStep, nativeTaskActionCurrent, nativeExpandedTask, nativeTaskReviewReceiptMatches, pendingNativeOwnerQuestion, nativeOwnerDecisionAnswerable, type NativeTask, type Card, type Snapshot } from "./native-model"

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

test("Flow fits equal lane widths in a complete logical window", () => {
  for (const width of [180, 228, 280, 390, 467, 468, 519, 520, 740, 956, 1024, 2048, 4000]) {
    const layout = flowLayout(width)
    expect(layout.visible).toBeGreaterThanOrEqual(1)
    expect(layout.visible).toBeLessThanOrEqual(5)
    expect(layout.laneWidth).toBeGreaterThanOrEqual(Math.min(width, 180))
    if (width < 520) expect(layout.laneWidth).toBe(width)
    else expect(layout.laneWidth).toBeLessThanOrEqual(280)
    expect(layout.windowWidth).toBeLessThanOrEqual(width)
    expect(layout.windowWidth).toBe(layout.visible * layout.laneWidth + (layout.visible - 1) * flowGap)
  }
  expect(flowLayout(956).visible).toBe(5)
  expect(flowLayout(956).laneWidth).toBe(181.6)
  expect(flowLayout(947).visible).toBe(4)
  expect(flowLayout(390).visible).toBe(1)
  expect(flowLayout(4000).visible).toBe(5)
  expect(lanes).toEqual(["entry", "archie-plan", "jimmy-discovery", "lucy-plan", "backend", "lucy-code", "integration", "finished"])
})

test("Flow jump and either scroll direction clamp the last complete window", () => {
  for (let visible = 1; visible <= flowColumns.length; visible++) {
    expect(flowWindowStart(0, visible)).toBe(0)
    expect(flowWindowStart(4, visible)).toBe(5 - visible)
    for (let index = 0; index < flowColumns.length; index++) {
      const first = flowWindowStart(index, visible)
      expect(first).toBeLessThanOrEqual(index)
      expect(index).toBeLessThan(first + visible)
      const offset = first * (240 + flowGap)
      expect(flowScrollStart(offset, 240, visible)).toBe(first)
      expect(flowScrollStart(-offset, 240, visible)).toBe(first)
    }
    expect(flowScrollStart(10000, 240, visible)).toBe(5 - visible)
  }
})

test("A finished column without a closure receipt has no accepted ring; only matched open owner questions are pending", () => {
  const incomplete = card("incomplete", "native", { column: "finished", decisionID: "waiting" })
  const accepted = card("accepted", "native", { column: "finished", closureRef: "official", decisionID: "waiting" })
  const active = card("active", "native", { column: "backend", closureRef: "early", decisionID: "waiting" })
  expect(cardDisplayLane(incomplete)).toBeUndefined()
  expect(cardDisplayLane(accepted)).toBe("finished")
  expect(cardDisplayLane(active)).toBe("backend")
  expect(cardDisplayLane(card("legacy", "legacy"))).toBeUndefined()
  expect(hasOpenOwnerDecision(active, [question("waiting", "open")])).toBe(true)
  expect(hasOpenOwnerDecision(active, [question("waiting", "answered")])).toBe(false)
  expect(hasOpenOwnerDecision(active, [question("waiting", "withdrawn"), question("other", "open")])).toBe(false)
  expect(hasOpenOwnerDecision(accepted, [question("waiting", "open")])).toBe(false)
})

test("Five visual macrocolumns exhaust the eight states without duplicating native WPs", () => {
  expect(flowColumns).toEqual(["entry", "planning", "execution", "integration", "done"])
  expect(lanes.map(lane => laneToFlow[lane])).toEqual(["entry", "planning", "planning", "planning", "execution", "execution", "integration", "done"])
  const input = [
    card("entry", "entry"),
    ...lanes.filter(lane => lane !== "entry").map(lane => card(lane, "native", { column: lane })),
    card("closed", "native", { column: "finished", closureRef: "receipt" }),
    card("historical", "legacy"),
  ]
  const groups = groupFlowCards(input)
  expect(groups.entry.map(wp => wp.issue.id)).toEqual(["entry"])
  expect(groups.planning.map(wp => wp.issue.id)).toEqual(["archie-plan", "jimmy-discovery", "lucy-plan"])
  expect(groups.execution.map(wp => wp.issue.id)).toEqual(["backend", "lucy-code"])
  expect(groups.integration.map(wp => wp.issue.id)).toEqual(["integration"])
  expect(groups.done.map(wp => wp.issue.id)).toEqual(["finished", "closed"])
  expect(flowCount("done", groups.done)).toBe(1)
  expect(flowCount("planning", groups.planning)).toBe(3)
  expect(flowColumnOf(input.at(-1)!)).toBeUndefined()
  expect(Object.values(groups).flat().map(wp => wp.issue.id).sort()).toEqual(input.slice(0, -1).map(wp => wp.issue.id).sort())
})

test("Flow hides only redundant macro labels while preserving native review and discovery subphases", () => {
  for (const lane of lanes) {
    const wp = lane === "entry" ? card(lane, "entry") : card(lane, "native", { column: lane })
    const expected = lane === "entry" || lane === "finished" ? undefined : lane
    expect(cardSubstatus(wp)).toBe(expected)
    expect(cardSubstatus(wp, laneToFlow[lane])).toBe(lane === "jimmy-discovery" || lane === "lucy-plan" || lane === "lucy-code" ? lane : undefined)
    expect(flowColumnOf(wp)).toBe(laneToFlow[lane])
  }
  expect(cardSubstatus(card("legacy", "legacy"))).toBeUndefined()
})

test("Task presentation reports only the current verified proof phase, never past receipts as current", () => {
  const base = { definitionStatus: "plan-approved" } as const
  const phases = ["proposed", "placement-reserved", "placed", "authorized", "bound", "queued", "turn-recorded", "turn-held", "candidate-recorded", "review-bound", "review-recorded", "grade-recorded", "revoked"] as const satisfies readonly NativeTask["taskMandateStatus"][]
  for (const phase of phases) {
    expect(nativeTaskStatus({ ...base, taskMandateStatus: phase }).label).toBe(`orchestra.board.native.taskMandate.${phase}` as const)
  }
  expect(nativeTaskStatus({ definitionStatus: "proposed" })).toEqual({ label: "orchestra.board.native.taskDefinition.proposed", tone: "quiet" })
  expect(nativeTaskStatus({ ...base, taskMandateStatus: "accepted" })).toEqual({ label: "orchestra.board.native.taskDefinition.plan-approved", tone: "quiet" })
  const blocked = { taskReviewBlocked: { eventID: "blocked-event" } }
  expect(nativeTaskStatus({ ...base, ...blocked, taskMandateStatus: "review-bound" })).toEqual({ label: "orchestra.board.native.taskReviewBlocked", tone: "blocked" })
  const acceptance = { taskAcceptance: { eventID: "acceptance-event" } }
  expect(nativeTaskStatus({ ...base, ...acceptance, taskMandateStatus: "accepted" })).toEqual({ label: "orchestra.board.native.taskDefinition.accepted", tone: "accepted" })
  expect(nativeTaskStatus({ ...base, ...acceptance, taskMandateStatus: "review-bound" }).tone).toBe("review")
  for (const verdict of ["APPROVE", "FIX_FIRST", "REJECT"] as const) {
    const historical = { ...blocked, ...acceptance, taskReviewResult: { verdict } }
    expect(nativeTaskStatus({ ...base, ...historical, taskMandateStatus: "review-recorded" })).toEqual({
      label: `orchestra.board.native.taskReviewVerdict.${verdict}` as const,
      tone: verdict === "APPROVE" ? "review" : "blocked",
    })
    expect(nativeTaskStatus({ ...base, ...historical, taskMandateStatus: "revoked" }).label).toBe("orchestra.board.native.taskMandate.revoked")
  }
  for (const outcome of ["complete", "gate-fail"] as const) {
    const grade = { taskGradeResult: { proof: { evaluation: { outcome } } } }
    expect(nativeTaskStatus({ ...base, ...grade, taskMandateStatus: "grade-recorded" })).toEqual({
      label: `orchestra.board.native.taskGradeOutcome.${outcome}` as const,
      tone: outcome === "complete" ? "review" : "blocked",
    })
    expect(nativeTaskStatus({ ...base, ...grade, taskMandateStatus: "revoked" }).label).toBe("orchestra.board.native.taskMandate.revoked")
  }
})

test("Native Task checkpoint copy distinguishes review, verification, official acceptance and WP closure in both locales", () => {
  const base = { definitionStatus: "plan-approved" } as const
  const hasCopy = (key: string): key is keyof typeof BOARD_COPY => Object.hasOwn(BOARD_COPY, key)
  const check = (task: Parameters<typeof nativeTaskStatus>[0], en: string, br: string) => {
    const label = nativeTaskStatus(task).label
    // The generated Relay outcome type is wider than native Board's admitted
    // complete/gate-fail grade proofs. Assert that every tested checkpoint has copy.
    if (!hasCopy(label)) throw Error("Missing Board checkpoint copy: " + label)
    expect(BOARD_COPY[label]).toBe(en)
    expect(BOARD_COPY_BR[label]).toBe(br)
  }
  check({ ...base, taskMandateStatus: "review-recorded" }, "Review recorded", "Parecer registrado")
  check({ ...base, taskMandateStatus: "review-recorded", taskReviewResult: { verdict: "APPROVE" } }, "Review approved; verification pending", "Revisão aprovada; verificação pendente")
  check({ ...base, taskMandateStatus: "review-recorded", taskReviewResult: { verdict: "FIX_FIRST" } }, "Changes requested; correction pending", "Ajustes solicitados; correção pendente")
  check({ ...base, taskMandateStatus: "review-recorded", taskReviewResult: { verdict: "REJECT" } }, "Review rejected; not accepted", "Revisão rejeitada; sem aceite")
  check({ ...base, taskMandateStatus: "grade-recorded" }, "Verification recorded", "Verificação registrada")
  check({ ...base, taskMandateStatus: "grade-recorded", taskGradeResult: { proof: { evaluation: { outcome: "complete" } } } }, "Verification passed; official acceptance pending", "Verificação aprovada; aceitação oficial pendente")
  check({ ...base, taskMandateStatus: "grade-recorded", taskGradeResult: { proof: { evaluation: { outcome: "gate-fail" } } } }, "Verification failed; correction pending", "Verificação falhou; correção pendente")
  check({ ...base, taskMandateStatus: "accepted", taskAcceptance: { eventID: "receipt" } }, "Accepted", "Aceita")
  expect(BOARD_COPY["orchestra.board.native.wpAction.close"]).toBe("Register verified closure")
  expect(BOARD_COPY_BR["orchestra.board.native.wpAction.close"]).toBe("Registrar fechamento verificado")
})

test("A retained blocked review reason is visible only while that Task is review-bound", () => {
  const blockers = [{ kind: "check-unavailable", reason: "required scanner unavailable", ref: "scanner" }]
  const taskReviewBlocked = { receipt: { blockers } }
  expect(activeTaskReviewBlockers({ taskMandateStatus: "review-bound", taskReviewBlocked })).toEqual(blockers)
  expect(activeTaskReviewBlockers({ taskMandateStatus: "review-bound" })).toBeUndefined()
  expect(activeTaskReviewBlockers({ taskMandateStatus: "revoked", taskReviewBlocked })).toBeUndefined()
  expect(activeTaskReviewBlockers({ taskMandateStatus: "review-recorded", taskReviewBlocked })).toBeUndefined()
  expect(activeTaskReviewBlockers({ taskMandateStatus: "accepted", taskReviewBlocked })).toBeUndefined()
})


test("Workroom continuity reveals only one actual checkpoint and respects explicit disclosure", () => {
  const review = { id: "review", taskReviewStartCheckpoint: { reviewBindEventID: "bind", expectedTaskRevision: 2 }, taskCandidate: { eventID: "candidate" }, taskReview: { eventID: "bind", candidateEventID: "candidate", reviewerSessionID: "independent" } }
  const grade = { id: "review", taskGradeStartCheckpoint: { reviewEventID: "review", expectedTaskRevision: 3 } }
  const dependent = { id: "dependent" }
  expect(nativeTaskActionStep(review)?.kind).toBe("review-start")
  expect(nativeTaskActionStep(grade)?.kind).toBe("grade")
  expect(nativeTaskActionStep({ id: "task", taskPrepareCheckpoint: { planReviewEventID: "approval", expectedTaskRevision: 1 } })?.kind).toBe("prepare")
  expect(nativeTaskActionStep({ id: "task", taskStartCheckpoint: { queueEventID: "queue", expectedTaskRevision: 2, status: "queued" } })?.label).toBe("taskStartAction")
  expect(nativeTaskActionStep({ id: "task", taskStartCheckpoint: { queueEventID: "queue", expectedTaskRevision: 2, status: "promoted" } })?.label).toBe("taskRecoverAction")
  expect(nativeTaskActionStep({ id: "task", taskReviewPrepareCheckpoint: { turnEventID: "turn", expectedTaskRevision: 2 } })?.kind).toBe("review-prepare")
  expect(nativeTaskActionStep({ id: "task", taskAcceptCheckpoint: { gradeEventID: "grade", expectedTaskRevision: 4 } })?.kind).toBe("accept")
  expect(nativeTaskActionStep(dependent)).toBeUndefined()
  expect(nativeExpandedTask([review, dependent], undefined, true)).toBe("review")
  expect(nativeExpandedTask([grade, dependent], undefined, true)).toBe("review")
  expect(nativeExpandedTask([grade, dependent], "review", false)).toBe("review")
  expect(nativeExpandedTask([grade, dependent], "dependent", true)).toBe("dependent")
  expect(nativeExpandedTask([grade, dependent], null, true)).toBeUndefined()
  expect(nativeExpandedTask([grade, dependent], undefined, false)).toBeUndefined()
  expect(nativeExpandedTask([dependent], undefined, true)).toBeUndefined()
  expect(nativeExpandedTask([grade, { ...review, id: "another" }], undefined, true)).toBeUndefined()
  expect(nativeExpandedTask([grade, dependent], "removed", true)).toBe("review")
})

test("Workroom continuity uses the unchanged exact Task action context", () => {
  const wp = card("wp", "native", { column: "backend", planRef: "plan" })
  const board = { through: 12 }
  const plan = { through: 12, planRef: "plan", review: { status: "recorded-approval" as const } }
  expect(nativeTaskActionCurrent(board, wp, plan)).toBe(true)
  expect(nativeTaskActionCurrent({ through: 13 }, wp, plan)).toBe(false)
  expect(nativeTaskActionCurrent(board, wp, { ...plan, planRef: "other" })).toBe(false)
  expect(nativeTaskActionCurrent(board, wp, { ...plan, review: { status: "pending" } })).toBe(false)
  expect(nativeTaskActionCurrent(board, { ...wp, issue: { ...wp.issue, paused: true } }, plan)).toBe(false)
  expect(nativeTaskActionCurrent(board, { ...wp, issue: { ...wp.issue, holdBeforeMerge: true } }, plan)).toBe(false)
  expect(nativeTaskActionCurrent(board, card("wp", "native", { column: "lucy-plan", planRef: "plan" }), plan)).toBe(false)
})


test("Task review dispatch requires the verified frozen candidate and independent reviewer binding", () => {
  const checkpoint = { reviewBindEventID: "binding", expectedTaskRevision: 4 }
  const candidate = { eventID: "frozen" }
  const reviewer = { eventID: "binding", candidateEventID: "frozen", reviewerSessionID: "lucy" }
  const task = { id: "task", taskReviewStartCheckpoint: checkpoint, taskCandidate: candidate, taskReview: reviewer }
  expect(nativeTaskActionStep(task)).toEqual({ kind: "review-start", checkpoint, candidateEventID: "frozen", reviewerSessionID: "lucy", label: "taskReviewStartAction", hint: "taskReviewStartHint" })
  expect(nativeTaskActionStep({ ...task, taskReview: undefined })).toBeUndefined()
  expect(nativeTaskActionStep({ ...task, taskCandidate: undefined })).toBeUndefined()
  expect(nativeTaskActionStep({ ...task, taskReview: { ...reviewer, eventID: "foreign-binding" } })).toBeUndefined()
  expect(nativeTaskActionStep({ ...task, taskCandidate: { eventID: "foreign-candidate" } })).toBeUndefined()
  expect(nativeTaskActionStep({ ...task, taskReview: { ...reviewer, reviewerSessionID: "" } })).toBeUndefined()
})


test("Task review dispatch acknowledges only the same frozen candidate, reviewer and genuine outcome", () => {
  const task = { id: "task", taskReviewStartCheckpoint: { reviewBindEventID: "bind", expectedTaskRevision: 4 }, taskCandidate: { eventID: "candidate" }, taskReview: { eventID: "bind", candidateEventID: "candidate", reviewerSessionID: "independent" } }
  const step = nativeTaskActionStep(task)
  if (step?.kind !== "review-start") throw Error("Missing verified review checkpoint")
  const scope = { coreProjectID: "core", projectID: "board", issueID: "wp", taskID: task.id, reviewBindEventID: "bind", expectedTaskRevision: 4, mandateID: "mandate", sessionID: "backend", reviewerSessionID: "independent", candidateEventID: "candidate", eventID: "receipt-event" }
  const approved = { ...scope, kind: "task-review-recorded", status: "review-recorded-ungraded", receiptID: "receipt", verdict: "APPROVE" } as const
  const blocked = { ...scope, kind: "task-review-blocked", status: "review-blocked", sourceReplyID: "reply" } as const
  expect(nativeTaskReviewReceiptMatches(step, approved)).toBe(true)
  expect(nativeTaskReviewReceiptMatches(step, { ...approved, verdict: "FIX_FIRST" })).toBe(true)
  expect(nativeTaskReviewReceiptMatches(step, { ...approved, verdict: "REJECT" })).toBe(true)
  expect(nativeTaskReviewReceiptMatches(step, blocked)).toBe(true)
  expect(nativeTaskReviewReceiptMatches(step, { ...approved, candidateEventID: "foreign" })).toBe(false)
  expect(nativeTaskReviewReceiptMatches(step, { ...blocked, reviewerSessionID: "foreign" })).toBe(false)
  expect(nativeTaskReviewReceiptMatches(step, { ...approved, reviewBindEventID: "foreign" })).toBe(false)
  expect(nativeTaskReviewReceiptMatches(step, { ...approved, eventID: "" })).toBe(false)
  expect(nativeTaskReviewReceiptMatches(step, { ...approved, receiptID: "" })).toBe(false)
  expect(nativeTaskReviewReceiptMatches(step, { ...blocked, sourceReplyID: "" })).toBe(false)
})


test("native owner decision remains pending until the exact journal pointer is resolved", () => {
  const wp = card("wp", "native", { decisionID: "question" })
  const open = { ...question("question", "open"), issue: wp.issue.number, options: [{ id: "a", label: "A", consequence: "" }, { id: "b", label: "B", consequence: "" }], recommended: "a" }
  const answered = { ...open, status: "answered" as const, answerOption: "b", answerText: "Owner choice" }
  const board = { project: { status: "active" as const, githubRepo: null }, questions: [open] }
  expect(pendingNativeOwnerQuestion(wp, [open])).toBe(open)
  expect(pendingNativeOwnerQuestion(wp, [answered])).toBe(answered)
  expect(hasOpenOwnerDecision(wp, [answered])).toBe(false)
  expect(groupNativeOverview([wp], [answered]).flow).toEqual([wp])
  expect(pendingNativeOwnerQuestion(card("wp", "native"), [answered])).toBeUndefined()
  expect(pendingNativeOwnerQuestion(wp, [{ ...open, status: "withdrawn" }])).toBeUndefined()
  expect(nativeOwnerDecisionAnswerable(board, wp, open)).toBe(true)
  expect(nativeOwnerDecisionAnswerable({ ...board, questions: [answered] }, wp, answered)).toBe(true)
  expect(nativeOwnerDecisionAnswerable({ ...board, project: { ...board.project, status: "paused" } }, wp, open)).toBe(false)
  expect(nativeOwnerDecisionAnswerable({ ...board, project: { ...board.project, githubRepo: "org/repo" } }, wp, open)).toBe(false)
  expect(nativeOwnerDecisionAnswerable(board, { ...wp, issue: { ...wp.issue, paused: true } }, open)).toBe(false)
  expect(nativeOwnerDecisionAnswerable(board, { ...wp, issue: { ...wp.issue, holdBeforeMerge: true } }, open)).toBe(false)
  const foreign = { ...open, issue: 99 }
  expect(nativeOwnerDecisionAnswerable({ ...board, questions: [foreign] }, wp, foreign)).toBe(false)
  const invalid = { ...answered, answerOption: "unoffered" }
  expect(nativeOwnerDecisionAnswerable({ ...board, questions: [invalid] }, wp, invalid)).toBe(false)
})


test("only the current independent unaccepted Task review exposes correction findings", () => {
  const findings = [{path:"src/export.ts",line:5,message:"Column order differs",severity:"P1" as const},{path:"test/export.test.ts",line:12,message:"Regression missing",severity:null}]
  const reviewed = {verdict:"FIX_FIRST" as const,findings}
  expect(activeTaskReviewFindings({taskMandateStatus:"review-recorded",taskReviewResult:reviewed})).toEqual(findings)
  expect(activeTaskReviewFindings({taskMandateStatus:"review-recorded",taskReviewResult:{...reviewed,verdict:"REJECT"}})).toEqual(findings)
  expect(activeTaskReviewFindings({taskMandateStatus:"review-recorded",taskReviewResult:{...reviewed,verdict:"APPROVE"}})).toBeUndefined()
  expect(activeTaskReviewFindings({taskMandateStatus:"revoked",taskReviewResult:reviewed})).toBeUndefined()
  expect(activeTaskReviewFindings({taskMandateStatus:"accepted",taskReviewResult:reviewed})).toBeUndefined()
  expect(activeTaskReviewFindings({taskMandateStatus:"review-recorded"})).toBeUndefined()
})


test("Task FIX_FIRST preparation uses only its exact current repair checkpoint", () => {
  const checkpoint = { reviewEventID: "fix-review", expectedTaskRevision: 12 }
  const current = { id: "task", taskMandateStatus: "review-recorded" as const, taskReviewResult: { eventID: "fix-review", verdict: "FIX_FIRST" as const } }
  expect(nativeTaskActionStep(current)).toBeUndefined()
  expect(nativeTaskActionStep({ ...current, taskRepairPrepareCheckpoint: checkpoint })).toEqual({ kind: "repair-prepare", checkpoint, label: "taskRepairPrepareAction", hint: "taskRepairPrepareHint" })
  expect(nativeTaskActionStep({ ...current, taskRepairPrepareCheckpoint: { ...checkpoint, reviewEventID: "foreign-review" } })).toBeUndefined()
  expect(nativeTaskActionStep({ ...current, taskReviewResult: { ...current.taskReviewResult, verdict: "REJECT" }, taskRepairPrepareCheckpoint: checkpoint })).toBeUndefined()
  expect(nativeTaskActionStep({ ...current, taskReviewResult: { ...current.taskReviewResult, verdict: "APPROVE" }, taskRepairPrepareCheckpoint: checkpoint })).toBeUndefined()
  expect(nativeTaskActionStep({ id: "task", taskMandateStatus: "repair-prepared", taskRepairPrepareCheckpoint: checkpoint })?.kind).toBe("repair-prepare")
  expect(nativeTaskActionStep({ id: "task", taskMandateStatus: "queued", taskRepairPrepareCheckpoint: checkpoint })).toBeUndefined()
  expect(nativeTaskActionStep({ id: "task", taskMandateStatus: "queued", taskStartCheckpoint: { queueEventID: "repair-queue", expectedTaskRevision: 14, status: "queued" } })?.kind).toBe("start")
})

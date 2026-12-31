import { createHash } from "node:crypto"
import { and, eq, isNull } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import { Project } from "@orchestra/schema/project"
import type { Database } from "../database/database"
import type { EventV2 } from "../event"
import { BoardNative } from "./native"
import { BoardDecisionTable, BoardIssueTable, BoardProjectTable, BoardQuestionTable } from "./sql"
import type { Interface } from "./service-contract"
import { RefusedError } from "./shared"
import { equal } from "./native-contracts"

const owner: Board.Writer = { kind: "owner", seat: null, sessionID: null, messageID: null, callID: null, model: null }
const refused = (message: string) => new RefusedError({ message })

/** One owner choice, one canonical Board decision, one native journal event.
 * The existing event transaction also postpones notifications until both writes commit.
 * The adapter rejects every result; no execution, review, grade or closure is exposed. */
export function makeNativeOwnerAnswer(db: Database.Interface["db"], events: EventV2.Interface, answer: Interface["answer"]): Interface["nativeAnswer"] {
  const command = BoardNative.make(db, events, () => Effect.fail(refused("Owner decision cannot settle work results."))).command
  return Effect.fnUntraced(function* (coreProjectID, issueID, input) {
    const decoded = Schema.decodeUnknownOption(Board.NativeDecisionAnswerInput)(input)
    if (Option.isNone(decoded) || !coreProjectID || coreProjectID === Project.ID.global) return yield* refused("Exact selected owner decision required.")
    const x = decoded.value
    if (!Number.isSafeInteger(x.expectedRevision + 1) || (x.text !== undefined && !x.text.trim())) return yield* refused("Invalid owner answer or revision.")
    const commandID = "owner-decision-" + createHash("sha256").update(JSON.stringify([x.projectID, issueID, x.questionID, x.expectedRevision])).digest("hex")
    return yield* events.transact(Effect.gen(function* () {
      const projects = yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id, Project.ID.make(coreProjectID))).limit(2).all().pipe(Effect.orDie)
      const project = projects[0]
      if (projects.length !== 1 || !project || project.id !== x.projectID) return yield* refused("Selected Board association changed.")
      const issue = yield* db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.project_id, project.id), eq(BoardIssueTable.id, Board.IssueID.make(issueID)))).get().pipe(Effect.orDie)
      if (!issue) return yield* refused("Work package is outside the selected Board.")
      const question = yield* db.select().from(BoardQuestionTable).where(and(eq(BoardQuestionTable.project_id, project.id), eq(BoardQuestionTable.issue_id, issue.id), eq(BoardQuestionTable.id, x.questionID))).get().pipe(Effect.orDie)
      if (!question?.blocking || !question.options.some(option => option.id === x.option)) return yield* refused("Exact blocking question and offered choice required.")
      const history = yield* BoardNative.readProjectJournalEntries(db, project.id)
      const prior = history.find(row => row.event.commandID === commandID)
      const standingDecision = () => db.select().from(BoardDecisionTable).where(and(eq(BoardDecisionTable.project_id, project.id), eq(BoardDecisionTable.issue_id, issue.id), eq(BoardDecisionTable.question_id, question.id), isNull(BoardDecisionTable.overturned_by_id))).limit(2).all().pipe(Effect.orDie)
      const sameAnswer = (decision: typeof BoardDecisionTable.$inferSelect) => decision.answered_by === "owner" && decision.chosen === x.option && decision.chosen_text === (x.text ?? null)
      const receipt = (eventID: string, through: number, decisionID: Board.DecisionID): Board.NativeDecisionAnswerReceipt => ({ kind: "decision-resolved", coreProjectID, projectID: project.id, issueID: issue.id, questionID: question.id, decisionID, eventID, revision: x.expectedRevision + 1, through })
      if (prior) {
        const decisions = yield* standingDecision(), decision = decisions[0]
        if (prior.kind !== "card" || prior.event.issueID !== issue.id || prior.event.revision !== x.expectedRevision + 1 || prior.event.from !== prior.event.to || !equal(prior.event.actor, owner) || prior.event.action.kind !== "decision-resolve" || prior.event.action.questionID !== question.id || decisions.length !== 1 || !decision || !sameAnswer(decision) || prior.event.action.decisionID !== decision.id || prior.event.action.text !== (decision.chosen_text ?? decision.chosen) || question.status !== "answered" || question.answer_option !== x.option || question.answer_text !== (x.text ?? null)) return yield* refused("Conflicting or superseded owner decision receipt.")
        return receipt(prior.id, prior.seq, decision.id)
      }
      const current = BoardNative.projectedProject(history).cards.get(issue.id)
      if (!current || current.column === "finished" || current.revision !== x.expectedRevision || current.decisionID !== question.id || project.status !== "active" || project.github_repo !== null || issue.paused || issue.hold_before_merge) return yield* refused("Current native blocking decision changed or work package is held.")
      if (question.status === "open") {
        if ((yield* standingDecision()).length) return yield* refused("Open question already has a standing decision.")
        yield* answer(project.key, question.id, { option: x.option, ...(x.text !== undefined ? { text: x.text } : {}) })
      } else if (question.status !== "answered" || question.answer_option !== x.option || question.answer_text !== (x.text ?? null)) {
        return yield* refused("That owner answer is already different or unavailable.")
      }
      const decisions = yield* standingDecision(), decision = decisions[0]
      if (decisions.length !== 1 || !decision || !sameAnswer(decision)) return yield* refused("Exact standing owner answer required.")
      const action = { kind: "decision-resolve", questionID: question.id, decisionID: decision.id, text: decision.chosen_text ?? decision.chosen } as const
      const next = yield* command({ project: project.key, number: issue.number, commandID, expectedRevision: x.expectedRevision, action }, owner)
      const committed = (yield* BoardNative.readProjectJournalEntries(db, project.id)).at(-1)
      if (!committed || committed.kind !== "card" || committed.event.commandID !== commandID || committed.seq !== (history.at(-1)?.seq ?? -1) + 1 || !equal(committed.event.action, action) || next.column !== current.column || next.decisionID || next.resolvedDecisionID !== decision.id || next.revision !== x.expectedRevision + 1) return yield* refused("Owner answer and native journal receipt differ.")
      return receipt(committed.id, committed.seq, decision.id)
    }))
  })
}

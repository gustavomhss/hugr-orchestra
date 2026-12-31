import { createHash } from "node:crypto"

import path from "node:path"

import { and, asc, desc, eq, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm"

import { Clock, DateTime, Effect, Option, Schema } from "effect"

import { Board } from "@orchestra/schema/board"

import {SessionEvent} from "@orchestra/schema/session-event"

import { MaestroEvent } from "@orchestra/schema/maestro-event"

import type { Database } from "../database/database"

import { EventV2 } from "../event"

import { Prompt } from "../session/prompt"

import { SessionSchema } from "../session/schema"

import { SessionTable, SessionMessageTable, SessionInputTable } from "../session/sql"

import { BoardActivityTable, BoardAttemptTable, BoardIssueTable, BoardProjectTable, BoardDependencyTable, BoardQuestionTable, BoardDecisionTable } from "./sql"

import { NotFoundError, RefusedError } from "./shared"

import { refused, isTaskAction, isWPChainAction, requiresTaskVerifier, current, executionColumn, activeMandate, authoritative, equal, planningMethod, isPlanningSession, ownerWPAcceptancePolicy, wpIntegrationSessionID, wpChainArtifactMatches, wpChainPrompt, wpPromptID, isOwnerWPPolicyRef, readPackageObservation, packageObservationScope, boardPlanGateCheckIDs, wpAcceptanceValidationMatches, taskGraphFromWorkCard, taskWorkflowBinding, planningSessionID, isWPIntegrationSession, isTaskReviewSession, knownSeats, seats, reviewTarget, admissionReceiptID } from "./native-contracts"

import type { NativeVerifier, NativeClosureVerifier, NativeMandateVerifier, PlanningStageFence, NativeTaskVerifier, NativeHostPorts, NativeState, NativeInput } from "./native-contracts"

import { readJournal, readProjectJournalEntries, fold, cardJournalEntries, projectedProject, resultDestination, wpClosureOrigins, wpClosureAction, wpChainRef, wpChainSkeleton, planningDispatches, readJournalEntries } from "./native-state"

import { currentWPChain, verifyWPIntegrationModel, wpIntegrationAssessmentProof, ownerWPPolicyPinMatches, activeOwnerWPPolicyPin } from "./native-proof"

import { validateTaskCommand } from "./native-task-command"
import { validateAdmissionClarification } from "./native-admission-clarification"

import { makeScopeCommands } from "./native-scope"



export function make(
  db: Database.Interface["db"],
  events: EventV2.Interface,
  verify?: NativeVerifier,
  verifyClose?: NativeClosureVerifier,
  verifyMandate?: NativeMandateVerifier,
  planningStage?: PlanningStageFence,
  verifyTask?: NativeTaskVerifier,
  taskGradeWitness?:object,
  taskAcceptanceWitness?:object,
  wpChainWitness?:object,
  verifyWPChain?:NativeHostPorts['verifyWPChain'],
  verifyRecordedPlanReview?:NativeHostPorts['verifyRecordedPlanReview'],
  verifyAdmissionClarification?:NativeHostPorts['verifyAdmissionClarification'],
) {
  const journal = (projectID: Board.ProjectID) => readJournal(db, projectID)
  const hasProject = (projectID: Board.ProjectID) =>
    readProjectJournalEntries(db,projectID).pipe(Effect.map(history=>history.length>0))
  const forIssue = Effect.fnUntraced(function* (projectID: Board.ProjectID, issueID: Board.IssueID) {
    const history = yield* journal(projectID)
    return history.filter((e) => e.issueID === issueID).reduce<NativeState | undefined>(fold, undefined)
  })
  const load = Effect.fnUntraced(function* (projectKey: string, number: number) {
    const project = yield* db
      .select()
      .from(BoardProjectTable)
      .where(eq(BoardProjectTable.key, projectKey))
      .get()
      .pipe(Effect.orDie)
    if (!project) return yield* new NotFoundError({ message: `There is no board project ${projectKey}.` })
    const issue = yield* db
      .select()
      .from(BoardIssueTable)
      .where(and(eq(BoardIssueTable.project_id, project.id), eq(BoardIssueTable.number, number)))
      .get()
      .pipe(Effect.orDie)
    if (!issue) return yield* new NotFoundError({ message: `${projectKey}-${number} does not exist.` })
    const aggregateID = `board-native:${project.id}`
    const projectHistory=yield* readProjectJournalEntries(db,project.id)
    const history=cardJournalEntries(projectHistory).map(r=>r.event)
    const cardHistory = history.filter((e) => e.issueID === issue.id)
    const projection=projectedProject(projectHistory)
    const state=projection.cards.get(issue.id)
    return { project, issue, aggregateID, projectHistory, projection, history, cardHistory, state }
  })
  const ownsIssue=Effect.fnUntraced(function*(projectID:Board.ProjectID,issueID:Board.IssueID){const p=projectedProject(yield* readProjectJournalEntries(db,projectID));return p.cards.has(issueID)||p.claims.has(issueID)||!!p.wpPolicies.get(issueID)?.selection})
  const ownsNumber=Effect.fnUntraced(function*(key:string,number:number){const {projection,issue}=yield* load(key,number);return projection.cards.has(issue.id)||projection.claims.has(issue.id)||!!projection.wpPolicies.get(issue.id)?.selection})
  const state = Effect.fnUntraced(function* (project: string, number: number) {
    return (yield* load(project, number)).state
  })
  const session = Effect.fnUntraced(function* (id: string) {
    return yield* db
      .select()
      .from(SessionTable)
      .where(eq(SessionTable.id, id as (typeof SessionTable.$inferSelect)["id"]))
      .get()
      .pipe(Effect.orDie)
  })
  const command = Effect.fnUntraced(function* (input: NativeInput, writer: Board.Writer) {
    if (!verify) return yield* refused("Board-native host's verified-result adapter is not installed")
    if(input.action.kind==='admission-clarified'&&!verifyAdmissionClarification)return yield* refused('Dedicated owner clarification adapter required')
    if(isTaskAction(input.action)&&!verifyTask)return yield* refused("Task-specific command adapter not installed")
    // Immutable host evidence is checked outside the write lock; current preconditions are checked again in the commit.
    const previous = yield* load(input.project, input.number)
    if(previous.projectHistory.some(r=>r.kind==="scope"&&r.event.commandID===input.commandID))return yield* refused("Conflicting native project command id")
    const oldEvent = previous.history.find((e) => e.commandID === input.commandID)
    if(isWPChainAction(input.action)&&!verifyWPChain)return yield* refused("WP chain host adapter required");
    const verifiedChain=isWPChainAction(input.action)&&!oldEvent&&previous.state&&verifyWPChain?yield* verifyWPChain(input,writer,previous.state):undefined
    const verifiedTask=requiresTaskVerifier(input.action)&&!oldEvent&&previous.state&&verifyTask?yield* verifyTask(input,writer,previous.state):undefined
    if (
      input.action.kind === "result" &&
      !oldEvent &&
      (!previous.state ||
        previous.state.revision !== input.expectedRevision ||
        !current(previous.state, writer) ||
        (executionColumn(previous.state) && !activeMandate(previous.state)) ||
        !resultDestination(previous.state, input.action))
    )
      return yield* refused("Stale or unauthorized result")
    const verified = input.action.kind === "result" && !oldEvent ? yield* verify(input, writer) : undefined
    const verifiedMandate =
      input.action.kind === "mandate-authorize" && !oldEvent
        ? yield* Effect.gen(function* () {
            const s = previous.state
            if (
              !verifyMandate ||
              !s ||
              s.revision !== input.expectedRevision ||
              !authoritative(s, writer) ||
              s.column !== "backend" ||
              !s.mandate ||
              s.mandate.revoked ||
              s.mandate.authorizationID ||
              input.action.kind !== "mandate-authorize" ||
              input.action.mandateID !== s.mandate.id
            )
              return yield* refused("Missing current mandate authorization")
            return yield* verifyMandate(input, writer, s)
          })
        : undefined
    const closure =
      input.action.kind === "close" && !oldEvent
        ? yield* Effect.gen(function* () {
            const s = previous.state
            const a = input.action
            if (
              a.kind !== "close" ||
              !verifyClose ||
              !s ||
              s.revision !== input.expectedRevision ||
              !authoritative(s, writer) ||
              s.column !== "integration" ||
              !activeMandate(s) ||
              !s.integrationRef ||
              a.receiptRef !== s.integrationRef ||
              a.candidateRef !== s.candidateRef
            )
              return yield* refused("No current applicable closure proof")
            return yield* verifyClose(input, writer, s)
          })
        : undefined
    const committed = yield* events.transact(
      Effect.gen(function* () {
        const { project, issue, aggregateID, projectHistory, projection, history, cardHistory, state: s } = yield* load(input.project, input.number)
        if(projectHistory.some(r=>r.kind==="scope"&&r.event.commandID===input.commandID))return yield* refused("Conflicting native project command id")
        const a = input.action
        const campaignID=projection.claims.get(issue.id),campaign=campaignID?projection.campaigns.get(campaignID):undefined
        if(campaign&&(a.kind==="adopt"||(planningStage&&(a.kind==="reserve-seat"||a.kind==="bind")))&&(writer.sessionID!==campaign.authoritySessionID||campaign.budgetUsd!==null))return yield* refused("Active campaign authority or resource gate refuses this start")
        if(planningStage){
          if((campaignID??null)!==planningStage.campaignID||(campaign&&(campaign.authoritySessionID!==writer.sessionID||campaign.budgetUsd!==null)))return yield* refused("Campaign planning stage scope changed")
          if(!project.repo_project_id||project.repo_project_id!==planningStage.coreProjectID||project.budget_usd!==null||!["adopt","reserve-seat","bind"].includes(a.kind))return yield* refused("Experimental planning stage scope or resource policy changed")
          const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie)
          if(associations.length!==1||associations[0]!.id!==project.id)return yield* refused("Selected Board association changed")
          const initial=cardHistory.find(e=>e.action.kind==="adopt")
          if(s&&(!initial||initial.actor.sessionID!==writer.sessionID||!equal(initial.actor.model,writer.model)))return yield* refused("Original Maestro authority model changed")
          const capture=yield* db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,planningStage.captureActivityID)).get().pipe(Effect.orDie);const m=capture?.after?.nativeIntent
          if(!capture||capture.project_id!==project.id||capture.issue_id!==issue.id||capture.actor!=="owner"||capture.action!=="issue.create"||capture.undone_by!==null||typeof capture.after?.title!=="string"||typeof capture.after.body!=="string"||capture.after.title!==issue.title||capture.after.body!==issue.body||typeof m!=="object"||m===null||!("commandID" in m)||typeof m.commandID!=="string")return yield* refused("Native captured intention changed")
          if(a.kind==="reserve-seat"&&(a.captureActivityID!==capture.id||!planningMethod(capture.after.title,capture.after.body,a.prompt)))return yield* refused("Reservation capture mismatch")
          if(a.kind==="bind"&&(a.seat!=="archie"||s?.reservedSeats.archie?.captureActivityID!==capture.id||!planningMethod(capture.after.title,capture.after.body,s.reservedSeats.archie.prompt)))return yield* refused("Planning binding capture mismatch")
        }
        const prior = history.find((e) => e.commandID === input.commandID)
        if (prior) {
          if (
            prior.issueID !== issue.id ||
            (!isTaskAction(a)&&prior.revision !== input.expectedRevision + 1) ||
            !equal(prior.actor, writer) ||
            !equal(prior.action, a)
          )
            return yield* refused("Conflicting native command id")
          const through = cardHistory.slice(0, cardHistory.indexOf(prior) + 1)
          const original = through.reduce<NativeState | undefined>(fold, undefined)
          if (!original) throw new Error("Invalid prior native receipt")
          return { state: original, activity: undefined }
        }
        if (!input.commandID.trim()) return yield* refused("Empty native command id")
        if (a.kind!=="task-revoke"&&(
          project.status !== "active" ||
          project.github_repo !== null ||
          issue.paused ||
          issue.hold_before_merge ||
          ["intake", "queue", "shipped", "cut"].includes(issue.stage)
        ))
          return yield* refused("Board project/card is not eligible for native execution")
        if (
          a.kind === "adopt" ||
          a.kind === "reserve-seat" || a.kind === "admission-clarified" ||
          (a.kind === "bind" && isPlanningSession(a.sessionID)) ||
          a.kind === "result" ||
          a.kind === "close" ||
          a.kind === "mandate" ||
          a.kind === "mandate-authorize" || isWPChainAction(a) || requiresTaskVerifier(a)
        ) {
          const blocking = yield* db
            .select()
            .from(BoardQuestionTable)
            .where(
              and(
                eq(BoardQuestionTable.issue_id, issue.id),
                eq(BoardQuestionTable.project_id, project.id),
                eq(BoardQuestionTable.status, "open"),
                eq(BoardQuestionTable.blocking, true),
              ),
            )
            .get()
            .pipe(Effect.orDie)
          if (blocking) return yield* refused("Owner decision is pending")
        }
        if (!isTaskAction(a)&&input.expectedRevision !== (s?.revision ?? -1)) return yield* refused("Native revision changed")
        if (writer.kind === "seat") {
          const actor = writer.sessionID ? yield* session(writer.sessionID) : undefined
          if (
            !actor ||
            actor.agent !== writer.seat ||
            actor.time_archived !== null ||
            (writer.model !== null && !equal(actor.model, writer.model))
          )
            return yield* refused("Writer does not match an active real seat Session")
        } else if (writer.kind !== "owner")
          return yield* refused("External observations do not authorize native commands")
        if(verifyRecordedPlanReview){
          if(!s||s.column!=='lucy-plan'||!s.planRef||s.reviewCandidate!==s.planRef||!s.bindings.archie||!isPlanningSession(s.bindings.archie)||!current(s,writer)||writer.seat!=='lucy'||!((a.kind==='result'&&(a.outcome==='review-pass'||a.outcome==='review-fix')&&a.candidateRef===s.planRef)||(a.kind==='message'&&a.toSeat==='maestro'&&(input.commandID.startsWith('board-review-blocked-')||input.commandID.startsWith('board-review-reject-')))))return yield* refused('Exact recorded plan review settlement scope required')
          if(project.budget_usd!==null||(campaignID&&!campaign)||(campaign&&(campaign.authoritySessionID!==s.authoritySessionID||campaign.budgetUsd!==null)))return yield* refused('Recorded plan review resource or campaign authority changed')
          yield* verifyRecordedPlanReview(input,writer)
        }
        let to: Board.NativeColumn | undefined = s?.column
        if (a.kind === "adopt") {
          if (
            s ||
            issue.stage !== "backlog" ||
            issue.session_id !== null ||
            issue.pr_number !== null ||
            issue.branch !== null ||
            issue.attempts > 0 ||
            writer.kind !== "seat" ||
            writer.seat !== "maestro" ||
            !writer.sessionID
          )
            return yield* refused("Adoption requires authenticated Maestro and an untouched eligible card")
          const authoritySession = yield* session(writer.sessionID)
          if (
            !authoritySession ||
            (project.repo_project_id !== null && authoritySession.project_id !== project.repo_project_id)
          )
            return yield* refused("Maestro mandate does not match board repository")
          if(a.template==="report-test-only"&&ownerWPAcceptancePolicy(projection,issue.id))return yield* refused("Owner WP policy requires standard Task planning")
          if (a.template === "report-test-only") {
            const policy = a.policyDecisionID
              ? yield* db
                  .select()
                  .from(BoardDecisionTable)
                  .where(eq(BoardDecisionTable.id, a.policyDecisionID))
                  .get()
                  .pipe(Effect.orDie)
              : undefined
            if (
              project.repo_project_id !== null ||
              issue.type !== "chore" ||
              !policy ||
              policy.project_id !== project.id ||
              policy.issue_id !== issue.id ||
              policy.answered_by !== "owner" ||
              policy.chosen !== "report-test-only" ||
              policy.question !== "Authorize report-test-only G1 template" ||
              policy.overturned_by_id !== null
            )
              return yield* refused("Owner did not authorize the bounded report template")
          } else if (a.policyDecisionID)
            return yield* refused("Report-only policy cannot authorize a standard template")
          const deps = yield* db
            .select()
            .from(BoardDependencyTable)
            .where(eq(BoardDependencyTable.issue_id, issue.id))
            .all()
            .pipe(Effect.orDie)
          for (const dep of deps) {
            const upstream = yield* db
              .select()
              .from(BoardIssueTable)
              .where(eq(BoardIssueTable.id, dep.depends_on_id))
              .get()
              .pipe(Effect.orDie)
            if (!upstream || (yield* forIssue(upstream.project_id, upstream.id))?.column !== "finished")
              return yield* refused("Required native dependency not officially closed")
          }
          to = "archie-plan"
        } else {
          if (!s || s.column === "finished") return yield* refused("Native card is not active")
          const authority = authoritative(s, writer)
          if (s.policyDecisionID) {
            const policy = yield* db
              .select()
              .from(BoardDecisionTable)
              .where(eq(BoardDecisionTable.id, s.policyDecisionID))
              .get()
              .pipe(Effect.orDie)
            if (
              !policy ||
              policy.project_id !== project.id ||
              policy.issue_id !== issue.id ||
              policy.overturned_by_id !== null
            )
              return yield* refused("Report policy no longer current")
          }
          if (s.resolvedDecisionID && (a.kind === "result" || a.kind === "close" || isWPChainAction(a) || requiresTaskVerifier(a))) {
            const decision = yield* db
              .select()
              .from(BoardDecisionTable)
              .where(eq(BoardDecisionTable.id, s.resolvedDecisionID))
              .get()
              .pipe(Effect.orDie)
            if (!decision || decision.overturned_by_id !== null)
              return yield* refused("Owner decision has been superseded")
          }
          if (s.decisionID && a.kind !== "decision-resolve" && a.kind !== "message" && a.kind !== "mandate-revoke" && a.kind!=="task-revoke")
            return yield* refused("Native decision is pending")
          switch (a.kind) {
            case 'wp-chain-bind':{
              const x=yield* currentWPChain(db,{boardProjectID:project.id,issueID:issue.id,chainRef:a.chainRef});if(writer.kind!=='seat'||writer.seat!=='maestro'||writer.sessionID!==x.parent.id||!equal(writer.model,x.parent.model)||!verifiedChain||!equal(verifiedChain,a)||s.wpChainGeneral||s.bindings.general||a.chainEventID!==x.chainRow.id||a.sessionID!==wpIntegrationSessionID(a.chainRef,a.model)||input.commandID!=='wp-chain-bind-'+a.chainRef||a.workCard!==x.validation.workCard||a.terminalGradeAnchor!==x.leaf.gradeResult!.proof.anchor||!wpChainArtifactMatches(wpChainWitness,x.artifactScope))return yield* refused('Exact WP integration binding authority required');yield* Effect.try({try:()=>wpChainPrompt(x.chain.proof,a),catch:()=>refused('Exact WP integration brief differs')});
              const child=yield* session(a.sessionID);if(!child||child.parent_id!==x.parent.id||child.project_id!==x.parent.project_id||child.directory!==x.parent.directory||child.workspace_id!==x.parent.workspace_id||child.agent!=='general'||child.time_archived!==null||child.revert!==null||!equal(child.model,a.model))return yield* refused('Actual dedicated General Session required');
 const pin=yield* verifyWPIntegrationModel(db,a.chainRef,x.parent,a.model)
if(!pin||pin.row.id!==child.id)return yield* refused('Exact unique General child required')
const creates=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,child.id),eq(EventV2.EventTable.type,EventV2.versionedType(SessionEvent.Created.type,SessionEvent.Created.durable!.version)))).limit(2).all().pipe(Effect.orDie)
if(creates.length!==1)return yield* refused('Exact durable General creation missing')
const created=Schema.decodeUnknownSync(SessionEvent.Created.data)(creates[0]!.data)
if(created.sessionID!==child.id||created.parentID!==x.parent.id||created.projectID!==x.parent.project_id||created.location.directory!==x.parent.directory||created.location.workspaceID!==(x.parent.workspace_id??undefined)||created.agent!=='general'||!equal(created.model,a.model))return yield* refused('Durable General creation differs')
 const pending=yield* db.select({id:SessionInputTable.id}).from(SessionInputTable).where(eq(SessionInputTable.session_id,child.id)).limit(1).get().pipe(Effect.orDie),message=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,child.id)).limit(1).get().pipe(Effect.orDie);if(pending||message)return yield* refused('General Session not pristine');
              const {BoardTaskWorkflowMandate}=yield* Effect.promise(()=>import('./task-workflow-mandate'));const bound=yield* BoardTaskWorkflowMandate.readTaskBound(db,x.leaf.sessionID!).pipe(Effect.mapError(()=>refused('Terminal Task binding missing')));const {RelayWorkflowEvaluator}=yield* Effect.promise(()=>import('../relay-workflow-evaluator'));
              yield* BoardTaskWorkflowMandate.verifyAcceptedWPLeaf(db,x,bound).pipe(Effect.mapError(()=>refused('Exact accepted terminal Task reservation differs')));
              if(!RelayWorkflowEvaluator.receiptMatches(taskGradeWitness,{token:bound.token,binding:bound.binding,settlement:x.leaf.gradeResult!.settlement,worktree:x.leaf.placement!.directory,proof:x.leaf.gradeResult!.proof}))return yield* refused('Actual signed final Task grade witness required');
              break;
            }
            case 'wp-chain-queued':{
              const x=yield* currentWPChain(db,{boardProjectID:project.id,issueID:issue.id,chainRef:a.chainRef}),g=s.wpChainGeneral,bind=cardJournalEntries(x.history).find(r=>r.id===a.bindEventID&&r.event.issueID===issue.id&&r.event.action.kind==='wp-chain-bind');
              if(!g||g.queued||!bind||bind.event.revision!==s.revision||!equal(bind.event.action,g.action)||g.action.sessionID!==a.sessionID||g.action.chainRef!==a.chainRef||a.promptID!==wpPromptID(a.bindEventID,a.sessionID)||writer.kind!=='seat'||writer.seat!=='maestro'||writer.sessionID!==x.parent.id||!equal(writer.model,x.parent.model)||!verifiedChain||!equal(verifiedChain,a)||input.commandID!=='wp-chain-queued-'+a.chainRef||!wpChainArtifactMatches(wpChainWitness,x.artifactScope))return yield* refused('Exact WP integration queue authority required')
              const child=yield* session(a.sessionID);if(!child||child.parent_id!==x.parent.id||child.project_id!==x.parent.project_id||child.directory!==x.parent.directory||child.workspace_id!==x.parent.workspace_id||child.agent!=='general'||child.time_archived!==null||child.revert!==null||!equal(child.model,g.action.model))return yield* refused('General queue child changed');
              const id=SessionSchema.ID.make(a.sessionID),rows=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,id)).limit(2).all().pipe(Effect.orDie),q=rows[0],encoded=Schema.encodeSync(Prompt)(Prompt.make({text:wpChainPrompt(x.chain.proof,g.action)}));
              if(rows.length!==1||!q||q.id!==a.promptID||q.admitted_seq!==a.admittedSeq||q.promoted_seq!==null||q.delivery!=='queue'||q.wake_requested||q.prompt_context!==null||!equal(q.prompt,encoded))return yield* refused('Exact General queued input missing')
              const admitted=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,id),eq(EventV2.EventTable.seq,q.admitted_seq))).get().pipe(Effect.orDie),msg=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,id)).limit(1).get().pipe(Effect.orDie)
              if(msg||!admitted||admitted.type!==EventV2.versionedType(SessionEvent.PromptAdmitted.type,SessionEvent.PromptAdmitted.durable!.version))return yield* refused('Exact durable General queued input missing')
              const d=Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(admitted.data);if(d.sessionID!==id||d.messageID!==a.promptID||d.delivery!=='queue'||d.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(d.prompt),encoded))return yield* refused('Durable General queued input differs')
              break
            }
            case 'wp-chain-assessment':{
              const x=yield* currentWPChain(db,{boardProjectID:project.id,issueID:issue.id,chainRef:a.chainRef}),g=s.wpChainGeneral,q=g?.queued;
              if(!g||!q||g.assessment||q.revision!==s.revision||q.action.sessionID!==a.sessionID||q.action.bindEventID!==a.bindEventID||q.action.promptID!==a.receipt.turn.promptID||q.action.admittedSeq!==a.receipt.turn.admittedSeq||a.receipt.turn.continuations!==undefined||!current(s,writer)||writer.seat!=='general'||writer.sessionID!==a.sessionID||writer.messageID!==a.receipt.turn.replyID||writer.callID!==null||!equal(writer.model,g.action.model)||!verifiedChain||!equal(verifiedChain,a)||input.commandID!=='wp-chain-assessment-'+a.chainRef||!wpChainArtifactMatches(wpChainWitness,x.artifactScope))return yield* refused('Exact current General advisory assessment required');
              const queue=cardJournalEntries(x.history).filter(r=>r.id===a.queueEventID&&r.event.issueID===issue.id&&r.event.revision===q.revision&&equal(r.event.action,q.action));if(queue.length!==1)return yield* refused('Exact General queue checkpoint absent');const child=yield* session(a.sessionID);if(!child||child.agent!=='general'||child.parent_id!==x.parent.id||child.project_id!==x.parent.project_id||child.directory!==x.parent.directory||child.workspace_id!==x.parent.workspace_id||child.time_archived!==null||child.revert!==null||!equal(child.model,g.action.model))return yield* refused('General assessment Session changed');
              const actual=yield* wpIntegrationAssessmentProof(db,{sessionID:a.sessionID,promptID:q.action.promptID,admittedSeq:q.action.admittedSeq,prompt:wpChainPrompt(x.chain.proof,g.action),model:g.action.model,chainRef:a.chainRef,chain:x.chain.proof});if(!equal(actual,a.receipt))return yield* refused('Exact General native assessment differs');
              const {BoardTaskWorkflowMandate}=yield* Effect.promise(()=>import('./task-workflow-mandate'));const bound=yield* BoardTaskWorkflowMandate.readTaskBound(db,x.leaf.sessionID!).pipe(Effect.mapError(()=>refused('Terminal Task binding missing')));yield* BoardTaskWorkflowMandate.verifyAcceptedWPLeaf(db,x,bound).pipe(Effect.mapError(()=>refused('Exact accepted terminal Task reservation differs')));const {RelayWorkflowEvaluator}=yield* Effect.promise(()=>import('../relay-workflow-evaluator'));if(!RelayWorkflowEvaluator.receiptMatches(taskGradeWitness,{token:bound.token,binding:bound.binding,settlement:x.leaf.gradeResult!.settlement,worktree:x.leaf.placement!.directory,proof:x.leaf.gradeResult!.proof}))return yield* refused('Current signed terminal Task coverage witness required');break;
            }
            case 'wp-chain-close':{
              const x=yield* currentWPChain(db,{boardProjectID:project.id,issueID:issue.id,chainRef:a.chainRef});
              const pin=x.plan.wpAcceptancePin;if(!pin||!equal(pin.policy,a.proof.policy)||pin.policyHash!==a.proof.policyHash)return yield* refused('Official closure requires exact reviewed WP acceptance policy pin');
              if(!isOwnerWPPolicyRef(pin.policy.policyRef)||!ownerWPPolicyPinMatches(projection,issue.id,pin))return yield* refused('Exact active owner WP acceptance policy revision required');
              if(writer.kind!=='seat'||writer.seat!=='maestro'||writer.sessionID!==x.parent.id||writer.messageID!==null||writer.callID!==null||!equal(writer.model,x.parent.model)||!verifiedChain||!equal(verifiedChain,a)||input.commandID!==a.receiptRef||!wpChainArtifactMatches(wpChainWitness,x.artifactScope))return yield* refused('Exact current Maestro WP closure authority required');
              const origins=yield* Effect.try({try:()=>wpClosureOrigins(s,x.history,issue.id),catch:()=>refused('Exact ready General and named terminal evidence required')});const {g,q,leaf,grade}=origins;
              const child=yield* session(g.action.sessionID);if(!child||child.agent!=='general'||child.parent_id!==x.parent.id||child.project_id!==x.parent.project_id||child.directory!==x.parent.directory||child.workspace_id!==x.parent.workspace_id||child.time_archived!==null||child.revert!==null||!equal(child.model,g.action.model))return yield* refused('General assessment Session changed');
              const general=yield* wpIntegrationAssessmentProof(db,{sessionID:g.action.sessionID,promptID:q.action.promptID,admittedSeq:q.action.admittedSeq,prompt:wpChainPrompt(x.chain.proof,g.action),model:g.action.model,chainRef:a.chainRef,chain:x.chain.proof});if(!equal(general,origins.x.action.receipt))return yield* refused('Exact General assessment evidence differs');
              const {BoardTaskWorkflowMandate}=yield* Effect.promise(()=>import('./task-workflow-mandate'));const bound=yield* BoardTaskWorkflowMandate.readTaskBound(db,leaf.sessionID!).pipe(Effect.mapError(()=>refused('Terminal Task binding missing')));yield* BoardTaskWorkflowMandate.verifyAcceptedWPLeaf(db,x,bound).pipe(Effect.mapError(()=>refused('Accepted terminal Task qualification differs')));
              const {RelayWorkflowEvaluator}=yield* Effect.promise(()=>import('../relay-workflow-evaluator'));if(!RelayWorkflowEvaluator.receiptMatches(taskGradeWitness,{token:bound.token,binding:bound.binding,settlement:grade.settlement,worktree:leaf.placement!.directory,proof:grade.proof}))return yield* refused('Actual signed terminal grade witness required');
              const packageProof=yield* readPackageObservation(db,origins.packageObservationID,packageObservationScope(bound,grade.candidateEventID,leaf.candidate!.receipt,grade.reviewReceiptID,grade.settlement));
              const expected=yield* Effect.try({try:()=>wpClosureAction(s,x.history,issue.id,a.proof.policy,packageProof),catch:()=>refused('Exact explicit named coverage required')});if(!equal(expected,a))return yield* refused('WP closure evidence differs');to='finished';break;
            }
            case 'wp-chain-ready':{
              const p=a.proof,maestro=yield* session(s.authoritySessionID),initial=cardHistory.find(e=>e.action.kind==='adopt');
              if(s.column!=='backend'||s.wpChain||writer.kind!=='seat'||writer.seat!=='maestro'||writer.sessionID!==s.authoritySessionID||!writer.model||!maestro||maestro.parent_id!==null||maestro.workspace_id!==null||maestro.project_id!==project.repo_project_id||!initial||!equal(initial.actor.model,writer.model)||!verifiedChain||!equal(verifiedChain,a)||project.budget_usd!==null||!project.repo_project_id||(campaignID??null)!==p.campaignID||(campaign&&(campaign.authoritySessionID!==s.authoritySessionID||campaign.budgetUsd!==null))||p.planRef!==s.planRef||p.validationRef!==s.taskGraph?.validationRef||p.planReviewRef!==s.planReviewRef||a.chainRef!==wpChainRef(project.id,issue.id,p)||input.commandID!==a.chainRef)return yield* refused('Exact WP chain authority or scope unavailable');
              const relative=path.relative(p.sourceDirectory,maestro.directory);if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))return yield* refused('WP source path does not contain Maestro');
              const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie);if(associations.length!==1||associations[0]!.id!==project.id)return yield* refused('Selected Board association changed');
              const row=(id:string)=>db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(id))).get().pipe(Effect.orDie);
              const pr=yield* row(p.planRef),vr=yield* row(p.validationRef),rr=yield* row(p.planReviewRef);if(!pr||pr.aggregate_id!==maestro.id||pr.type!==EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)||!vr||vr.aggregate_id!==maestro.id||vr.type!==EventV2.versionedType(MaestroEvent.Validation.RecordedV3.type,3)||!rr||rr.aggregate_id!==maestro.id||rr.type!==EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type,2))return yield* refused('Exact reviewed WP plan rows missing');
              const plan=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(pr.data),v=Schema.decodeUnknownSync(MaestroEvent.Validation.RecordedV3.data)(vr.data),r=Schema.decodeUnknownSync(MaestroEvent.Review.ReceivedV2.data)(rr.data),d=plan.upstreamAttribution.dispatch;
              if(plan.id!==p.planRef||plan.sessionID!==maestro.id||d.boardProjectID!==project.id||d.issueID!==issue.id||!plan.taskWorkflowBindings||plan.workflowBinding.publication.projectID!==project.repo_project_id||v.sessionID!==maestro.id||v.projectID!==project.repo_project_id||v.planRevisionID!==plan.id||v.outcome!=='VALID'||v.validatorVersion!=='board-plan-gate-v1'||v.checks.map(c=>c.id).join(',')!==boardPlanGateCheckIDs('tasks-v3',plan.wpAcceptancePin)||!wpAcceptanceValidationMatches(plan,v)||v.checks.some(c=>c.status!=='PASS')||r.sessionID!==maestro.id||r.projectID!==project.repo_project_id||r.stage!=='plan'||r.verdict!=='APPROVE'||r.reviewerID!=='lucy'||r.validationRecordID!==p.validationRef||r.workCardHash!==v.workCardHash||r.artifact.workCardHash!==v.workCardHash||r.rosterHash!==v.rosterHash||r.grantHash!==v.grantHash||r.reviewPolicyHash!==v.reviewPolicyHash)return yield* refused('Exact WP plan qualification differs')
              if(plan.taskWorkflowBindings&&!activeOwnerWPPolicyPin(projection,issue.id,plan.wpAcceptancePin))return yield* refused('Exact active owner WP acceptance policy revision required');
              const originID='evt_maestro_board_review_origin_'+createHash('sha256').update(JSON.stringify(p.planReviewRef),'utf8').digest('hex'),oRow=yield* row(originID);
              if(!oRow||oRow.type!==EventV2.versionedType(MaestroEvent.Review.BoardOriginRecorded.type,1)||oRow.aggregate_id!==maestro.id)return yield* refused('WP review origin missing')
              const o=Schema.decodeUnknownSync(MaestroEvent.Review.BoardOriginRecorded.data)(oRow.data)
              if(o.sessionID!==maestro.id||o.boardProjectID!==project.id||o.issueID!==issue.id||o.reviewReceiptID!==p.planReviewRef||o.validationRecordID!==p.validationRef||o.stage!=='plan'||o.candidateRef!==plan.id)return yield* refused('WP review origin differs')
              const cr=yield* row(v.contextRecordID);if(!cr||cr.aggregate_id!==maestro.id||cr.type!==EventV2.versionedType(MaestroEvent.Context.RecordedV2.type,2))return yield* refused('Exact WP context missing');const c=Schema.decodeUnknownSync(MaestroEvent.Context.RecordedV2.data)(cr.data);
              if(c.id!==v.contextRecordID||c.mode!=='GROUNDED'||c.sessionID!==maestro.id||c.projectID!==project.repo_project_id||c.directory!==maestro.directory||c.planRevisionID!==plan.id||c.planRevisionHash!==plan.revisionHash||c.contextHash!==v.contextHash||c.sourceIdentityHash!==plan.grounding?.sourceIdentityHash||c.changedPaths.length||c.headSHA!==p.baseSHA)return yield* refused('Exact grounded WP context differs');
              const graph=yield* Effect.try({try:()=>taskGraphFromWorkCard(project.id,issue.id,p.validationRef,v.workCard),catch:()=>refused('WP graph bytes changed')});if(!graph||!equal(graph,s.taskGraph)||v.workCardHash!==graph.workCardHash)return yield* refused('Exact WP graph missing');
              yield* Effect.try({try:()=>taskWorkflowBinding(plan,graph,graph.tasks[0]!.id),catch:()=>refused('Exact WP Task workflow bindings differ')});
              const x=yield* Effect.try({try:()=>wpChainSkeleton(s,projectHistory,issue.id,campaignID??null,c.headSHA,p.sourceDirectory,p.commonDirectory),catch:()=>refused('Exact linear accepted Task chain absent')});
              const {sha256,changedPaths,...skeleton}=p;if(!equal(skeleton,x.skeleton)||!wpChainArtifactMatches(wpChainWitness,{proof:p,artifacts:x.artifacts,writePaths:plan.workflowBinding.writePaths}))return yield* refused('Actual exact WP chain artifact witness required');
              const deps=yield* db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,issue.id)).all().pipe(Effect.orDie);for(const dep of deps){const upstream=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,dep.depends_on_id)).get().pipe(Effect.orDie);if(!upstream||(yield* forIssue(upstream.project_id,upstream.id))?.column!=='finished')return yield* refused('Required WP dependency not officially closed')}
              to='integration';break;
            }
            case 'task-place-request':
            case 'task-placed':
            case 'task-queued':
            case 'task-turn-recorded':
            case 'task-turn-held':
            case 'task-candidate-recorded':
            case 'task-accepted':
            case 'task-grade-recorded':
            case 'task-repair-prepared':
            case 'task-review-blocked':
            case 'task-review-recorded':
            case 'task-review-bind':
            case 'task-bind':
            case 'task-authorize':
            case 'task-mandate':
            case 'task-revoke':
              yield* validateTaskCommand({db,taskGradeWitness,taskAcceptanceWitness,forIssue,session,writer,input,verifiedTask,s,cardHistory,project,issue,projection,projectHistory,a,campaignID,campaign})
              break
            case "mandate": {
              if(ownerWPAcceptancePolicy(projection,issue.id))return yield* refused("Owner WP policy requires native Task execution")
              const reserved=s.reservedSeats.archie
              if(reserved){
                const cap=yield* db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,reserved.captureActivityID)).get().pipe(Effect.orDie)
                const meta=cap?.after?.nativeIntent
                if(!cap||cap.project_id!==project.id||cap.issue_id!==issue.id||cap.actor!=="owner"||cap.action!=="issue.create"||cap.undone_by!==null||typeof cap.after?.title!=="string"||typeof cap.after.body!=="string"||typeof meta!=="object"||meta===null||!("commandID" in meta)||typeof meta.commandID!=="string")return yield* refused("Exact reserved planning method missing")
                const method=planningMethod(cap.after.title,cap.after.body,reserved.prompt)
                if(!method)return yield* refused("Unknown retained planning method")
                if(method!=="legacy-v1")return yield* refused("Native Task acceptance execution is not qualified yet")
              }
              if (
                !authority ||
                s.template !== "standard" ||
                s.column !== "backend" ||
                !s.planRef ||
                !s.planReviewRef ||
                a.planRef !== s.planRef ||
                a.reviewRef !== s.planReviewRef ||
                !a.validationRef.trim() ||
                !a.prompt.trim() ||
                Buffer.byteLength(a.prompt) > 256 * 1024 ||
                (s.mandate && !s.mandate.revoked && s.mandate.authorizationID)
              )
                return yield* refused("Expected unbound current reviewed plan and authorized mandate intent")
              break
            }
            case "mandate-authorize": {
              if (
                !authority ||
                s.column !== "backend" ||
                !s.mandate ||
                s.mandate.revoked ||
                s.mandate.authorizationID ||
                s.mandate.id !== a.mandateID ||
                !a.authorizationID.trim() ||
                !a.sessionID.trim() ||
                !verifiedMandate ||
                !equal(verifiedMandate, a)
              )
                return yield* refused("Missing exact native grant for current mandate")
              break
            }
            case "mandate-revoke": {
              if (
                !authority ||
                !executionColumn(s) ||
                !s.mandate ||
                s.mandate.revoked ||
                s.mandate.id !== a.mandateID ||
                !a.reason.trim()
              )
                return yield* refused("Cannot revoke stale mandate")
              to = "backend"
              break
            }
            case 'admission-clarified':
              if(!verifyAdmissionClarification)return yield* refused('Dedicated owner clarification adapter required')
              yield* validateAdmissionClarification({db,input,writer,state:s,project,issue,history:projectHistory,verify:verifyAdmissionClarification})
              break
            case 'reserve-seat': {const parent=yield* session(s.authoritySessionID);const capture=yield* db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,a.captureActivityID)).get().pipe(Effect.orDie);if(!capture||capture.project_id!==project.id||capture.issue_id!==issue.id||capture.actor!=='owner'||capture.action!=='issue.create'||capture.undone_by!==null||typeof capture.after?.title!=='string'||typeof capture.after?.body!=='string'||typeof capture.after.nativeIntent!=='object'||capture.after.nativeIntent===null||!('commandID' in capture.after.nativeIntent)||typeof capture.after.nativeIntent.commandID!=='string'||!planningMethod(capture.after.title,capture.after.body,a.prompt))return yield* refused('Invalid native planning intention');if(ownerWPAcceptancePolicy(projection,issue.id)&&planningMethod(capture.after.title,capture.after.body,a.prompt)!=='tasks-v3')return yield* refused('Owner WP policy requires exact Task execution plan');if(!authority||writer.kind!=='seat'||writer.seat!=='maestro'||s.column!=='archie-plan'||a.seat!=='archie'||s.bindings.archie||s.reservedSeats.archie||!parent||parent.agent!=='maestro'||parent.time_archived!==null||!project.repo_project_id||parent.project_id!==project.repo_project_id||a.sessionID!==planningSessionID(project.id,issue.id,parent.id,s.admissionReframe?.rounds.at(-1)?.commandID)||(s.admissionReframe&&(!planningStage||!equal(s.admissionReframe.base,{captureActivityID:a.captureActivityID,model:a.model,prompt:a.prompt})))||!a.model.id||!a.model.providerID||(yield* session(a.sessionID)))return yield* refused('Invalid native planning seat reservation');break}
            case "bind": {
              if(isWPIntegrationSession(a.sessionID)||(s.wpChain&&a.seat==="general"))return yield* refused("Dedicated WP chain integration stage required")
              if (!authority || !a.sessionID || isTaskReviewSession(a.sessionID) || !knownSeats.has(a.seat) || seats[s.column] !== a.seat)
                return yield* refused("Invalid binding authority or destination")
              if(s.admissionReframe&&a.seat==='archie'&&!planningStage)return yield* refused('Dedicated reframe planning stage required');const reserved=s.reservedSeats[a.seat]; if((reserved||isPlanningSession(a.sessionID))&&(!reserved||reserved.sessionID!==a.sessionID||!equal(reserved.model,a.model))) return yield* refused('Native seat binding requires its exact reservation')
              if(a.seat==='archie'&&ownerWPAcceptancePolicy(projection,issue.id)){
                const r=s.reservedSeats.archie,cap=r?yield* db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,r.captureActivityID)).get().pipe(Effect.orDie):undefined
                if(!r||r.sessionID!==a.sessionID||!isPlanningSession(a.sessionID)||typeof cap?.after?.title!=='string'||typeof cap.after?.body!=='string'||planningMethod(cap.after.title,cap.after.body,r.prompt)!=='tasks-v3')return yield* refused('Owner WP acceptance policy requires tasks-v3 binding')
              }

              if (
                a.seat === "backend" &&
                s.mandateRequired &&
                (!s.mandate ||
                  s.mandate.revoked ||
                  !s.mandate.authorizationID ||
                  s.mandate.sessionID !== a.sessionID ||
                  !equal(s.mandate.model, a.model))
              )
                return yield* refused("Backend binding requires exact active mandate")
              const child = yield* session(a.sessionID)
              const parent = yield* session(s.authoritySessionID)
              if (
                !child ||
                !parent ||
                child.agent !== a.seat ||
                child.parent_id !== parent.id ||
                child.project_id !== parent.project_id ||
                parent.time_archived !== null ||
                child.time_archived !== null ||
                !child.model ||
                !equal(child.model, a.model)
              )
                return yield* refused("Native bind requires an existing eligible seat Session in the mandate")
              if(reserved&&(child.directory!==parent.directory||child.workspace_id!==parent.workspace_id||project.repo_project_id!==parent.project_id))return yield* refused('Reserved planning Session location mismatch')
              const boundHistory = yield* db
                .select()
                .from(EventV2.EventTable)
                .where(eq(EventV2.EventTable.type, EventV2.versionedType(Board.Event.NativeEvent.type, 1)))
                .all()
                .pipe(Effect.orDie)
              if (
                boundHistory.some((row) => {
                  const e = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(row.data)
                  return e.issueID !== issue.id && (e.action.kind === "bind" || e.action.kind === "reserve-seat") && e.action.sessionID === a.sessionID
                })
              )
                return yield* refused("Session already belongs to a different native card")
              const old = s.bindings[a.seat]
              if (old === a.sessionID && !equal(s.bindingModels[a.seat], a.model))
                return yield* refused("Existing seat model cannot be changed")
              if (
                a.seat === "lucy" &&
                old !== a.sessionID &&
                cardHistory.some(
                  (e) => e.action.kind === "bind" && e.action.seat === "lucy" && e.action.sessionID === a.sessionID,
                )
              )
                return yield* refused("Historical review Session cannot judge a new candidate")
              if (
                old &&
                old !== a.sessionID &&
                !(a.seat === "lucy" && reviewTarget(s) !== s.reviewCandidate) &&
                !(
                  a.seat === "backend" &&
                  s.mandateRequired &&
                  s.mandate?.sessionID === a.sessionID &&
                  !cardHistory.some(
                    (e) =>
                      e.action.kind === "bind" && e.action.seat === "backend" && e.action.sessionID === a.sessionID,
                  )
                )
              )
                return yield* refused("Existing seat binding cannot be replaced")
              if (old === a.sessionID)
                return yield* refused(
                  "Seat binding unchanged; use existing delivery or explicit authorized work message",
                )
              break
            }
            case "message":
              if ((!authority && !current(s, writer)) || (!knownSeats.has(a.toSeat) && a.toSeat !== "maestro") || !a.text.trim())
                return yield* refused("Invalid native message")
              break
            case "decision-request": {
              const q = yield* db
                .select()
                .from(BoardQuestionTable)
                .where(eq(BoardQuestionTable.id, a.questionID))
                .get()
                .pipe(Effect.orDie)
              if (
                s.resolvedDecisionID ||
                !current(s, writer) ||
                !a.text.trim() ||
                !q ||
                q.issue_id !== issue.id ||
                q.project_id !== project.id ||
                q.status !== "open" ||
                !q.blocking ||
                q.text !== a.text
              )
                return yield* refused("Expected an actual open blocking Board question on this card")
              break
            }
            case "decision-resolve": {
              const d = yield* db
                .select()
                .from(BoardDecisionTable)
                .where(eq(BoardDecisionTable.id, a.decisionID))
                .get()
                .pipe(Effect.orDie)
              if (
                !authority ||
                s.decisionID !== a.questionID ||
                !a.text.trim() ||
                !d ||
                d.question_id !== a.questionID ||
                d.issue_id !== issue.id ||
                d.project_id !== project.id ||
                d.answered_by !== "owner" ||
                d.overturned_by_id !== null ||
                (d.chosen_text ?? d.chosen) !== a.text
              )
                return yield* refused("Missing applicable current owner answer")
              break
            }
            case "result":
              if(a.outcome==="plan-ready"&&ownerWPAcceptancePolicy(projection,issue.id)&&(!writer.sessionID||!isPlanningSession(writer.sessionID)))return yield* refused("Owner WP acceptance policy requires retained Task planning")
              if(a.taskGraph&&(a.outcome!=="plan-ready"||!writer.sessionID||!isPlanningSession(writer.sessionID)))return yield* refused("Task graph outside retained plan-ready result")
              if (
                !current(s, writer) ||
                (executionColumn(s) && !activeMandate(s)) ||
                writer.sessionID !== a.sessionID ||
                !a.receiptRef.trim() ||
                !verified ||
                !equal(verified, a)
              )
                return yield* refused("Missing matching verified host result")
              const reservedFix=s.column==="lucy-plan"&&a.outcome==="review-fix"&&!!s.bindings.archie&&isPlanningSession(s.bindings.archie)
              if(reservedFix?!a.feedback:a.feedback!==undefined)return yield* refused("Invalid retained planning feedback")
              if(s.column==='lucy-plan'&&(a.outcome==='review-pass'||a.outcome==='review-fix')&&s.bindings.archie&&isPlanningSession(s.bindings.archie)){
                if(!s.planRef)return yield* refused('Exact retained plan review required')
                if(project.budget_usd!==null||(campaignID&&!campaign)||(campaign&&(campaign.authoritySessionID!==s.authoritySessionID||campaign.budgetUsd!==null)))return yield* refused('Recorded plan review resource or campaign authority changed')
                if(!project.repo_project_id)return yield* refused('Selected Board association changed')
                const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie)
                if(associations.length!==1||associations[0]!.id!==project.id)return yield* refused('Selected Board association changed')

                const row=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(s.planRef))).get().pipe(Effect.orDie)
                if(!row||row.aggregate_id!==s.authoritySessionID||row.type!==EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4))return yield* refused('Exact retained plan review required')
                const reviewed=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(row.data)
                if(reviewed.id!==s.planRef||reviewed.sessionID!==s.authoritySessionID||reviewed.upstreamAttribution.dispatch.boardProjectID!==project.id||reviewed.upstreamAttribution.dispatch.issueID!==issue.id||!ownerWPPolicyPinMatches(projection,issue.id,reviewed.wpAcceptancePin))return yield* refused('Exact current owner WP acceptance policy pin required for review')
              }

// In native.ts result branch inside existing transaction, after current(s,writer) and matching verified result checks:
if (a.outcome==="plan-ready" && writer.sessionID && isPlanningSession(writer.sessionID)) {
  const reserved=s.reservedSeats.archie
  const parent=yield* session(s.authoritySessionID),child=yield* session(writer.sessionID)
  if(!reserved||reserved.sessionID!==writer.sessionID||!parent||!child||parent.parent_id!==null||parent.agent!=="maestro"||parent.time_archived!==null||child.parent_id!==parent.id||child.project_id!==parent.project_id||project.repo_project_id!==parent.project_id||child.workspace_id!==parent.workspace_id||child.directory!==parent.directory||!a.candidateRef||a.receiptRef!==a.candidateRef||a.requiresMandate!==true)return yield* refused("Reserved plan authority changed")
  if(project.budget_usd!==null||(campaignID&&!campaign)||(campaign&&(campaign.authoritySessionID!==s.authoritySessionID||campaign.budgetUsd!==null)))return yield* refused('Reserved planning result resource or campaign authority changed')
  const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,parent.project_id)).limit(2).all().pipe(Effect.orDie);if(associations.length!==1||associations[0]!.id!==project.id)return yield* refused('Reserved planning selected project association changed')
  const planRow=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(a.candidateRef))).get().pipe(Effect.orDie)
  if(!planRow||planRow.type!==EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)||planRow.aggregate_id!==parent.id)return yield* refused("Reserved native plan receipt missing")
  const plan=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(planRow.data)
  const origin=plan.upstreamAttribution,d=origin.dispatch
  const ds=planningDispatches(yield* readJournalEntries(db,project.id),issue.id,writer.sessionID);const original=ds[0]
  if(!original||original.kind!=="bind"||ds.at(-1)?.eventID!==d.eventID)return yield* refused("Unapproved retained planning dispatch")
  if(plan.id!==a.candidateRef||plan.sessionID!==parent.id||origin.authorSessionID!==writer.sessionID||origin.authorMessageID!==writer.messageID||d.boardProjectID!==project.id||d.issueID!==issue.id||d.revision!==s.revision||plan.admissionMessageID!==admissionReceiptID(original.eventID))return yield* refused("Reserved native plan source mismatch")
  const rootReceipt=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(plan.admissionMessageID))).get().pipe(Effect.orDie)
  if(!rootReceipt||rootReceipt.type!==EventV2.versionedType(MaestroEvent.Admission.BoardDecided.type,1)||rootReceipt.aggregate_id!==parent.id)return yield* refused("Reserved native admission receipt missing")
  const admission=Schema.decodeUnknownSync(MaestroEvent.Admission.BoardDecided.data)(rootReceipt.data)
  if(admission.outcome!=="READY_TO_DRAFT"||admission.sessionID!==parent.id||admission.boardProjectID!==project.id||admission.issueID!==issue.id||admission.captureActivityID!==reserved.captureActivityID||admission.dispatchEventID!==original.eventID)return yield* refused("Reserved native admission changed")
  const workCardID='board-wp-'+plan.revisionHash;
  const validationID='evt_maestro_validation_'+createHash('sha256').update(JSON.stringify([parent.id,workCardID]),'utf8').digest('hex');
  const vRow=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(validationID))).get().pipe(Effect.orDie);
  if(!vRow||vRow.type!==EventV2.versionedType(MaestroEvent.Validation.RecordedV3.type,3)||vRow.aggregate_id!==parent.id)return yield* refused('Reserved native validation missing');
  const v=Schema.decodeUnknownSync(MaestroEvent.Validation.RecordedV3.data)(vRow.data);
  const workHash=createHash('sha256').update(v.workCard,'utf8').digest('hex');
  const captured=yield* db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,reserved.captureActivityID)).get().pipe(Effect.orDie)
  const meta=captured?.after?.nativeIntent
  if(!captured||captured.project_id!==project.id||captured.issue_id!==issue.id||captured.actor!=="owner"||captured.action!=="issue.create"||captured.undone_by!==null||typeof captured.after?.title!=="string"||typeof captured.after.body!=="string"||typeof meta!=="object"||meta===null||!("commandID" in meta)||typeof meta.commandID!=="string"||captured.after.title!==issue.title||captured.after.body!==issue.body)return yield* refused("Exact reserved planning capture missing")
  const method=planningMethod(captured.after.title,captured.after.body,reserved.prompt)
  if(!method)return yield* refused("Unknown retained planning method")
  if(method==='tasks-v3'){if(!ownerWPPolicyPinMatches(projection,issue.id,plan.wpAcceptancePin))return yield* refused('Exact current owner WP acceptance policy pin required')}else if(plan.wpAcceptancePin||ownerWPAcceptancePolicy(projection,issue.id))return yield* refused('WP acceptance policy requires exact Task execution plan')
  const expectedChecks=boardPlanGateCheckIDs(method,plan.wpAcceptancePin)
  if(method!=="legacy-v1"&&!v.workCard.includes("\n\n## Task decomposition (host-bound)\n```json\n"))return yield* refused("Task contracts missing from reviewed WorkCard")

  if(v.sessionID!==parent.id||v.projectID!==parent.project_id||v.planRevisionID!==plan.id||v.workCardID!==workCardID||v.workCardHash!==workHash||v.validatorVersion!=='board-plan-gate-v1'||v.routedMemberID!=='backend'||v.outcome!=='VALID'||v.checks.map(x=>x.id).join(',')!==expectedChecks||!wpAcceptanceValidationMatches(plan,v)||v.checks.some(x=>x.status!=='PASS'))return yield* refused('Reserved validation mismatch');
  const expectedGraph=method!=="legacy-v1"?yield* Effect.try({try:()=>taskGraphFromWorkCard(project.id,issue.id,validationID,v.workCard),catch:()=>refused("Invalid Task graph proof")}):undefined
  if((method!=="legacy-v1")!==!!expectedGraph||!equal(expectedGraph,a.taskGraph))return yield* refused("Exact validated Task graph differs")
  if(method==="tasks-v3"){
    if(!expectedGraph||!plan.taskWorkflowBindings||expectedGraph.tasks.some(t=>!t.executionBindingHash))return yield* refused("Exact Task execution bindings required")
    yield* Effect.try({try:()=>taskWorkflowBinding(plan,expectedGraph,expectedGraph.tasks[0]!.id),catch:()=>refused("Task binding graph differs")})
  }else if(plan.taskWorkflowBindings||expectedGraph?.tasks.some(t=>t.executionBindingHash!==undefined))return yield* refused("Legacy planning method has unexpected Task execution bindings")

  const cRow=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(v.contextRecordID))).get().pipe(Effect.orDie);
  if(!cRow||cRow.type!==EventV2.versionedType(MaestroEvent.Context.RecordedV2.type,2)||cRow.aggregate_id!==parent.id)return yield* refused('Reserved context missing');
  const c=Schema.decodeUnknownSync(MaestroEvent.Context.RecordedV2.data)(cRow.data);
  if(c.mode!=='GROUNDED'||c.id!==v.contextRecordID||c.contextHash!==v.contextHash||c.sessionID!==parent.id||c.projectID!==parent.project_id||c.directory!==parent.directory||c.planRevisionID!==plan.id||c.planRevisionHash!==plan.revisionHash||c.sourceIdentityHash!==plan.grounding?.sourceIdentityHash||c.changedPaths.length)return yield* refused('Reserved context mismatch')

}


              if (
                cardHistory.some(
                  (e) =>
                    e.action.kind === "result" &&
                    e.action.sessionID === a.sessionID &&
                    e.action.receiptRef === a.receiptRef,
                )
              )
                return yield* refused("Result receipt already settled")
              if (a.outcome === "plan-ready" && a.candidateRef?.startsWith("evt_")) {
                const row = yield* db
                  .select({ type: EventV2.EventTable.type })
                  .from(EventV2.EventTable)
                  .where(eq(EventV2.EventTable.id, EventV2.ID.make(a.candidateRef)))
                  .get()
                  .pipe(Effect.orDie)
                if (
                  row?.type === EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type, 4) &&
                  a.requiresMandate !== true
                )
                  return yield* refused("Board-origin plan requires explicit mandate")
              }
              to = resultDestination(s, a)
              if (!to) return yield* refused("Result is not valid for current native column/candidate")
              break
            case "close":
              if (
                !authoritative(s, writer) ||
                s.column !== "integration" ||
                !activeMandate(s) ||
                !s.integrationRef ||
                a.receiptRef !== s.integrationRef ||
                a.candidateRef !== s.candidateRef ||
                !closure ||
                !equal(closure, a)
              )
                return yield* refused("Official closure requires authorized Maestro or owner and exact current integrated receipt")
              to = "finished"
              break
          }
        }
        if (!to) return yield* refused("No native destination")
        const event: Board.NativeEventData = {
          aggregateID,
          projectID: project.id,
          issueID: issue.id,
          commandID: input.commandID,
          revision: (s?.revision??-1)+1,
          actor: writer,
          action: a,
          occurredAt: yield* Clock.currentTimeMillis,
          from: s?.column ?? null,
          to,
        }
        const payload = yield* events.publish(Board.Event.NativeEvent, event)
        return { state: fold(s, event), activity: payload.id, project: project.id, issue: issue.id }
      }),
    )
    if (committed.activity !== undefined)
      yield* events.publish(Board.Event.Changed, {
        project: committed.project!,
        issue: committed.issue!,
        activity: committed.activity,
      })
    return committed.state
  })
  const {scopeCommand,scopeOptions}=makeScopeCommands(db,events,session)
  return { state, command, forIssue, hasProject, ownsIssue, ownsNumber, scopeCommand, scopeOptions }
}

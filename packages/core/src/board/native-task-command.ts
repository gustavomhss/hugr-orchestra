import { createHash } from "node:crypto"

import path from "node:path"

import {ProjectTable,ProjectDirectoryTable} from "../project/sql"

import { and, asc, desc, eq, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm"

import { Clock, DateTime, Effect, Option, Schema } from "effect"

import { Board } from "@orchestra/schema/board"

import {SessionEvent} from "@orchestra/schema/session-event"

import { MaestroEvent } from "@orchestra/schema/maestro-event"

import type { Database } from "../database/database"

import { EventV2 } from "../event"

import { Prompt } from "../session/prompt"

import { SessionTable, SessionMessageTable, SessionInputTable } from "../session/sql"

import { BoardActivityTable, BoardAttemptTable, BoardIssueTable, BoardProjectTable, BoardDependencyTable, BoardQuestionTable, BoardDecisionTable } from "./sql"

import { ReviewSettings } from "../review/settings"

import { refused, equal, taskReviewSessionID, boardPlanGateCheckIDs, wpAcceptanceValidationMatches, ownerWPAcceptancePolicy, taskGraphFromWorkCard, taskMandateIntent, taskPlacementDirectory, taskWorkflowBinding, taskCandidateRef, taskGradeProofValid, taskRepairProofValid, taskRoundPosition, taskRoundPromptID, taskRunPrompt, taskRoundCommandID, taskRepairPrompt, readPackageObservation, packageObservationScope, taskAcceptedRef, taskAcceptedCommit, taskAcceptedArtifactMatches, authoritative } from "./native-contracts"

import type { NativeState, NativeInput, TaskAction, ProjectProjection, CampaignScope } from "./native-contracts"

import { taskAcceptanceValid, taskDependencyBasis, taskPlacementOrigin, verifyTaskPlacementRegistration, taskTransition } from "./native-state"

import type { ProjectJournalEntry } from "./native-state"

import { activeOwnerWPPolicyPin, readTaskGrantSource, taskLocalTurnProof, taskRoundCustody, taskReviewBlockedNativeProof, taskReviewNativeProof, taskFirstTurnProof, taskTurnHeldProof } from "./native-proof"



export type NativeCommandSessionLookup=(id:string)=>Effect.Effect<typeof SessionTable.$inferSelect|undefined>

type NativeCommandIssueLookup=(projectID:Board.ProjectID,issueID:Board.IssueID)=>Effect.Effect<NativeState|undefined>

type NativeTaskCommandContext={
 readonly db:Database.Interface["db"]
 readonly taskGradeWitness?:object
 readonly taskAcceptanceWitness?:object
 readonly forIssue:NativeCommandIssueLookup
 readonly session:NativeCommandSessionLookup
 readonly writer:Board.Writer
 readonly input:NativeInput
 readonly verifiedTask?:TaskAction
 readonly s:NativeState
 readonly cardHistory:readonly Board.NativeEventData[]
 readonly project:typeof BoardProjectTable.$inferSelect
 readonly issue:typeof BoardIssueTable.$inferSelect
 readonly projection:ProjectProjection
 readonly projectHistory:readonly ProjectJournalEntry[]
 readonly a:TaskAction
 readonly campaignID:Board.CampaignID|undefined
 readonly campaign:CampaignScope|undefined
}

export const validateTaskCommand=Effect.fnUntraced(function*({db,taskGradeWitness,taskAcceptanceWitness,forIssue,session,writer,input,verifiedTask,s,cardHistory,project,issue,projection,projectHistory,a,campaignID,campaign}:NativeTaskCommandContext){
 switch(a.kind){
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
            case 'task-mandate':{
              const run=s.taskRuns?.[a.taskID]
              const proposalRow=a.kind!=='task-mandate'?cardHistory.find(e=>e.commandID===a.mandateID):undefined
              const proposal=a.kind==='task-mandate'?a:proposalRow?.action
              if(!proposal||proposal.kind!=='task-mandate'||proposal.taskID!==a.taskID)return yield* refused('Exact Task proposal missing')
              if(a.kind==='task-accepted'&&(!run||run.phase!=='grade-recorded'||!run.candidate||!run.review||!run.reviewResult||!run.gradeResult||!run.placement||!run.turn?.receipt.continuations?.length||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||!taskAcceptanceValid(a.proof,run,s.authoritySessionID,project.repo_project_id??undefined)))return yield* refused('Exact Task official acceptance required')
              if(a.kind==='task-grade-recorded'&&(!run||run.phase!=='review-recorded'||!run.candidate||!run.review||!run.reviewResult||run.reviewResult.verdict!=='APPROVE'||!run.placement||!run.turn?.receipt.continuations?.length||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||run.review.candidateEventID!==a.candidateEventID||run.reviewResult.reviewReceiptID!==a.reviewReceiptID||!equal(run.reviewResult.settlement,a.settlement)))return yield* refused('Exact Task signed grade required')
              if(a.kind==='task-repair-prepared'&&(!run||run.phase!=='review-recorded'||!run.candidate||!run.review||!run.reviewResult||run.reviewResult.verdict!=='FIX_FIRST'||!run.placement||!run.turn?.receipt.continuations?.length||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||run.review.candidateEventID!==a.candidateEventID||run.reviewResult.reviewReceiptID!==a.reviewReceiptID||!equal(run.reviewResult.settlement,a.settlement)))return yield* refused('Exact Task FIX_FIRST signed repair required')
              if(a.kind==='task-review-blocked'&&(!run||run.phase!=='review-bound'||run.reviewBlocked||run.reviewResult||!run.candidate||!run.review||!run.placement||!run.turn?.receipt.continuations?.length||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||run.review.candidateEventID!==a.candidateEventID||run.review.reviewerSessionID!==a.reviewerSessionID))return yield* refused('Exact current Task blocked review scope required')
              if(a.kind==='task-review-recorded'&&(!run||run.phase!=='review-bound'||run.reviewBlocked||!run.candidate||!run.review||!run.placement||!run.turn?.receipt.continuations?.length||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||run.review.candidateEventID!==a.candidateEventID||run.review.reviewerSessionID!==a.reviewerSessionID||!equal(a.settlement,{assistantMessageID:run.turn.receipt.replyID,expected:taskRoundPosition(run,run.candidate.position)})))return yield* refused('Exact Task review result required')
              if(a.kind==='task-review-bind'&&(!run||run.phase!=='candidate-recorded'||!run.candidate||!run.placement||!run.turn?.receipt.continuations?.length||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||a.reviewerSessionID!==taskReviewSessionID(a.candidateEventID,a.model)))return yield* refused('Exact Task candidate and reviewer required')
              if(a.kind==='task-candidate-recorded'&&(!run||run.phase!=='turn-recorded'||!run.placement||!run.turn?.receipt.continuations?.length||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID))return yield* refused('Current exact local Task turn required')
              if((a.kind==='task-turn-recorded'||a.kind==='task-turn-held')&&(!run||run.phase!=='queued'||!run.placement||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||run.promptID!==a.receipt.promptID||run.admittedSeq!==a.receipt.admittedSeq))return yield* refused('Current exact Task queued checkpoint required')
              if(a.kind==='task-queued'&&(!run||(run.phase!=='bound'&&run.phase!=='repair-prepared')||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID))return yield* refused('Current exact Task bind required')
              if(a.kind==='task-bind'&&(!run||run.phase!=='authorized'||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1||!run.authorizationID||!run.reservationID||run.sessionID!==a.sessionID||!equal(run.model,a.model)))return yield* refused('Current exact Task reservation required')
              if(a.kind==='task-authorize'&&(!run||(run.phase!=='proposed'&&run.phase!=='placed')||run.revision!==a.expectedTaskRevision||run.planRef!==a.planRef||run.mandateID!==a.mandateID||run.mandateRevision!==proposal.expectedTaskRevision+1))return yield* refused('Current exact Task proposal required')
              if(writer.kind!=='seat'||writer.seat!=='maestro'||writer.sessionID!==s.authoritySessionID||!writer.model||!verifiedTask||!equal(verifiedTask,a)||project.budget_usd!==null||(campaignID??null)!==proposal.campaignID||(campaign&&(campaign.authoritySessionID!==s.authoritySessionID||campaign.budgetUsd!==null))||!project.repo_project_id||s.mandate||!s.taskGraph||!s.planReviewRef||!s.planRef||Buffer.byteLength(proposal.prompt)>256*1024)return yield* refused('Current exact Task mandate scope or resource gate absent')
              const parent=yield* session(s.authoritySessionID),initial=cardHistory.find(e=>e.action.kind==='adopt')
              if(!parent||parent.parent_id!==null||parent.project_id!==project.repo_project_id||!initial||!equal(initial.actor.model,writer.model))return yield* refused('Task Maestro authority changed')
              const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie)
              if(associations.length!==1||associations[0]!.id!==project.id)return yield* refused('Selected Board association changed')
              const row=(id:string)=>db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(id))).get().pipe(Effect.orDie)
              const pRow=yield* row(a.planRef),vRow=yield* row(proposal.validationRef),rRow=yield* row(proposal.reviewRef)
              if(!pRow||pRow.type!==EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)||pRow.aggregate_id!==parent.id||!vRow||vRow.type!==EventV2.versionedType(MaestroEvent.Validation.RecordedV3.type,3)||vRow.aggregate_id!==parent.id||!rRow||rRow.type!==EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type,2)||rRow.aggregate_id!==parent.id)return yield* refused('Exact Task plan qualification and approval rows missing')
              const plan=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(pRow.data),v=Schema.decodeUnknownSync(MaestroEvent.Validation.RecordedV3.data)(vRow.data),r=Schema.decodeUnknownSync(MaestroEvent.Review.ReceivedV2.data)(rRow.data)
              const d=plan.upstreamAttribution.dispatch
              if(plan.id!==s.planRef||plan.sessionID!==parent.id||d.boardProjectID!==project.id||d.issueID!==issue.id||plan.workflowBinding.publication.projectID!==parent.project_id||v.planRevisionID!==plan.id||v.sessionID!==parent.id||v.projectID!==parent.project_id||v.outcome!=='VALID'||v.workCardHash!==s.taskGraph.workCardHash||v.validatorVersion!=='board-plan-gate-v1'||v.checks.map(c=>c.id).join(',')!==boardPlanGateCheckIDs(plan.taskWorkflowBindings?'tasks-v3':'tasks-v2',plan.wpAcceptancePin)||!wpAcceptanceValidationMatches(plan,v)||v.checks.some(c=>c.status!=='PASS')||r.sessionID!==parent.id||r.projectID!==parent.project_id||r.stage!=='plan'||r.verdict!=='APPROVE'||r.reviewerID!=='lucy'||r.validationRecordID!==proposal.validationRef||r.workCardHash!==v.workCardHash||r.artifact.workCardHash!==v.workCardHash||r.rosterHash!==v.rosterHash||r.grantHash!==v.grantHash||r.reviewPolicyHash!==v.reviewPolicyHash)return yield* refused('Task approval identity changed')
              if(plan.taskWorkflowBindings&&!activeOwnerWPPolicyPin(projection,issue.id,plan.wpAcceptancePin))return yield* refused('Exact active owner WP acceptance policy revision required')
              if(!plan.taskWorkflowBindings&&ownerWPAcceptancePolicy(projection,issue.id))return yield* refused('Owner WP acceptance policy requires exact Task execution plan')
              const originID='evt_maestro_board_review_origin_'+createHash('sha256').update(JSON.stringify(proposal.reviewRef),'utf8').digest('hex'),oRow=yield* row(originID)
              if(!oRow||oRow.type!==EventV2.versionedType(MaestroEvent.Review.BoardOriginRecorded.type,1)||oRow.aggregate_id!==parent.id)return yield* refused('Task review origin missing')
              const o=Schema.decodeUnknownSync(MaestroEvent.Review.BoardOriginRecorded.data)(oRow.data)
              if(o.sessionID!==parent.id||o.boardProjectID!==project.id||o.issueID!==issue.id||o.reviewReceiptID!==proposal.reviewRef||o.validationRecordID!==proposal.validationRef||o.stage!=='plan'||o.candidateRef!==plan.id)return yield* refused('Task review origin differs')
              const graph=yield* Effect.try({try:()=>taskGraphFromWorkCard(project.id,issue.id,proposal.validationRef,v.workCard),catch:()=>refused('Task contract bytes changed')})
              if(!graph||!equal(graph,s.taskGraph))return yield* refused('Task graph changed')
              const basis=yield* Effect.try({try:()=>taskDependencyBasis(s,projectHistory,issue.id,a.taskID),catch:()=>refused('Task predecessor official closure absent')})
              if(!equal(basis,proposal.basis))return yield* refused('Exact Task predecessor basis differs')
              const expected=yield* Effect.try({try:()=>taskMandateIntent({projectID:project.id,issueID:issue.id,taskID:a.taskID,expectedTaskRevision:proposal.expectedTaskRevision,campaignID:proposal.campaignID,graph,reviewRef:s.planReviewRef!,plan,workCard:v.workCard,model:proposal.model,basis}),catch:()=>refused("Task outside exact graph")})
              if(expected.id!==(a.kind!=='task-mandate'?a.mandateID:input.commandID)||!equal(expected.action,proposal))return yield* refused('Exact Task mandate intent differs')
              if(a.kind==='task-place-request'||a.kind==='task-placed'){
                if(!run||run.mandateID!==a.mandateID||!graph.tasks.find(t=>t.id===a.taskID)?.executionBindingHash||!plan.taskWorkflowBindings)return yield* refused('Reviewed executable Task placement required')
                const placement=a.placement
                const cRow=yield* row(v.contextRecordID)
                if(!cRow||cRow.aggregate_id!==parent.id||cRow.type!==EventV2.versionedType(MaestroEvent.Context.RecordedV2.type,2))return yield* refused('Exact grounded Task placement context missing')
                const c=Schema.decodeUnknownSync(MaestroEvent.Context.RecordedV2.data)(cRow.data)
                if(placement.baseSHA!==(basis?.commitSHA??c.headSHA)||c.directory!==parent.directory||c.planRevisionID!==plan.id||c.planRevisionHash!==plan.revisionHash||c.contextHash!==v.contextHash||c.sourceIdentityHash!==plan.grounding?.sourceIdentityHash||c.changedPaths.length||c.sessionID!==parent.id||c.projectID!==parent.project_id)return yield* refused('Exact grounded Task placement base differs')
                const sourceRelative=path.relative(placement.sourceDirectory,parent.directory)
                if(!path.isAbsolute(placement.sourceDirectory)||path.resolve(placement.sourceDirectory)!==placement.sourceDirectory||!path.isAbsolute(placement.commonDirectory)||path.resolve(placement.commonDirectory)!==placement.commonDirectory||sourceRelative==='..'||sourceRelative.startsWith('..'+path.sep)||path.isAbsolute(sourceRelative)||placement.directory!==taskPlacementDirectory(placement.sourceDirectory,a.mandateID))return yield* refused('Exact Task placement directory differs')
                const root=yield* db.select({worktree:ProjectTable.worktree}).from(ProjectTable).where(eq(ProjectTable.id,parent.project_id)).get().pipe(Effect.orDie)
                const registered=yield* db.select().from(ProjectDirectoryTable).where(eq(ProjectDirectoryTable.directory,placement.sourceDirectory)).limit(2).all().pipe(Effect.orDie)
                if(registered.some(r=>r.project_id!==parent.project_id)||registered.length>1||(root?.worktree!==placement.sourceDirectory&&registered.length!==1))return yield* refused('Task source directory is not registered in this project')
                if(a.kind==='task-place-request'){
                  if(input.commandID!=='task-place-request-'+a.mandateID)return yield* refused('Task placement request identity differs')
                }else{
                  if(input.commandID!=='task-placed-'+a.mandateID||a.placement.workspaceID!==null)return yield* refused('Task placement receipt identity differs')
                  const request=projectHistory.find(r=>r.id===a.placement.requestEventID)
                  const {registrationID:_,requestEventID:__,workspaceID:___,...wanted}=a.placement
                  if(!request||request.kind!=='card'||request.event.issueID!==issue.id||request.event.action.kind!=='task-place-request'||request.event.action.taskID!==a.taskID||request.event.action.mandateID!==a.mandateID||!equal(request.event.action.placement,wanted))return yield* refused('Exact Task placement request missing')
                  const copies=yield* db.select().from(ProjectDirectoryTable).where(eq(ProjectDirectoryTable.directory,placement.directory)).limit(2).all().pipe(Effect.orDie)
                  if(copies.length!==1||copies[0]!.project_id!==parent.project_id||copies[0]!.strategy!=='git_worktree'||copies[0]!.registration_id!==a.placement.registrationID)return yield* refused('Exact Task worktree registration missing')
                }
              }
              if(a.kind==='task-authorize'&&(plan.taskWorkflowBindings?run?.phase!=='placed'||!run.placement:run?.phase!=='proposed'||!!run.placement))return yield* refused('Executable Task isolated placement required')
              const deps=yield* db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,issue.id)).all().pipe(Effect.orDie)
              for(const dep of deps){const upstream=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,dep.depends_on_id)).get().pipe(Effect.orDie);if(!upstream||(yield* forIssue(upstream.project_id,upstream.id))?.column!=='finished')return yield* refused('Required WP dependency not officially closed')}
              if(a.kind==='task-authorize'||a.kind==='task-bind'||a.kind==='task-queued'||a.kind==='task-turn-recorded'||a.kind==='task-turn-held'||a.kind==='task-candidate-recorded'||a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'){
                const authID=a.kind==='task-authorize'?a.authorizationID:run?.authorizationID,reservationID=a.kind==='task-authorize'?a.reservationID:run?.reservationID
                if(!authID||!reservationID)return yield* refused('Exact Task reservation missing')
                const digest=(v:string)=>createHash('sha256').update(v,'utf8').digest('hex')
                if((!run||input.commandID!==taskRoundCommandID(a.kind,run))||reservationID!=='evt_maestro_dispatch_'+digest(authID)||a.sessionID!=='ses_maestro_dispatch_'+digest(authID))return yield* refused('Task authorization identity differs')
                const resRow=yield* row(reservationID)
                if(!resRow||resRow.type!==EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4)||resRow.aggregate_id!==parent.id)return yield* refused('Exact Task reservation missing')
                const placement=run?taskPlacementOrigin(projectHistory,issue.id,a.taskID,run):undefined
                if(plan.taskWorkflowBindings&&!placement)return yield* refused('Isolated Task placement required')
                if(placement)yield* verifyTaskPlacementRegistration(db,parent.project_id,placement)
                const expectedOrigin={boardProjectID:project.id,issueID:issue.id,planRevisionID:proposal.planRef,mandateID:a.mandateID,taskID:a.taskID,definitionHash:proposal.definitionHash,validationRef:proposal.validationRef,reviewRef:proposal.reviewRef,taskMandateRevision:proposal.expectedTaskRevision+1,campaignID:proposal.campaignID,...(placement?{placement}:{})}
                const reservation=Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV4.data)(resRow.data),auth=yield* readTaskGrantSource(db,{authorizationID:authID,authoritySessionID:parent.id,origin:expectedOrigin,history:projectHistory,prompt:proposal.prompt,model:proposal.model}),intentHash=digest('backend\0'+proposal.prompt+'\0'+proposal.model.providerID+'/'+proposal.model.id)
                if(auth.sessionID!==parent.id||auth.projectID!==parent.project_id||auth.validationRecordID!==proposal.validationRef||auth.workCardHash!==v.workCardHash||auth.rosterHash!==v.rosterHash||auth.grantHash!==v.grantHash||auth.reviewPolicyHash!==v.reviewPolicyHash||!equal(auth.actor,v.actor)||auth.routedMemberID!=='backend'||auth.reviewerID!=='lucy'||auth.taskIntentHash!==intentHash||reservation.sessionID!==parent.id||reservation.projectID!==parent.project_id||reservation.authorizationID!==authID||reservation.childSessionID!==a.sessionID||reservation.routedMemberID!=='backend'||reservation.taskIntentHash!==intentHash||!equal(reservation.boardOrigin,expectedOrigin))return yield* refused('Task origin/grant mismatch')
                if(a.kind==='task-bind'||a.kind==='task-queued'||a.kind==='task-turn-recorded'||a.kind==='task-turn-held'||a.kind==='task-candidate-recorded'||a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'){
                  const child=yield* session(a.sessionID)
                  if(!child||child.parent_id!==parent.id||child.project_id!==parent.project_id||child.directory!==(placement?.directory??parent.directory)||child.workspace_id!==(placement?null:parent.workspace_id)||child.agent!=='backend'||child.time_archived!==null||!equal(child.model,proposal.model)||!equal(child.permission??[],reservation.permission))return yield* refused('Task Session placement or permission differs')
                  const pending=yield* db.select({id:SessionInputTable.id}).from(SessionInputTable).where(eq(SessionInputTable.session_id,child.id)).limit(1).get().pipe(Effect.orDie)
                  const transcript=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,child.id)).limit(1).get().pipe(Effect.orDie)
                  if(a.kind!=='task-turn-recorded'&&a.kind!=='task-turn-held'&&a.kind!=='task-candidate-recorded'&&a.kind!=='task-review-bind'&&a.kind!=='task-review-blocked'&&a.kind!=='task-review-recorded'&&a.kind!=='task-grade-recorded'&&a.kind!=='task-repair-prepared'&&a.kind!=='task-accepted'&&(transcript||a.kind==='task-bind'&&pending)&&!(a.kind==='task-queued'&&run?.phase==='repair-prepared'&&run.repair))return yield* refused('Task Session must be pristine before native bind or queued checkpoint')
                  const lRow=yield* row('evt_maestro_task_bound_'+digest(child.id))
                  if(!lRow||lRow.type!==EventV2.versionedType(MaestroEvent.Task.Bound.type,1)||lRow.aggregate_id!==child.id)return yield* refused('Exact native logical Task binding missing')
                  const logical=Schema.decodeUnknownSync(MaestroEvent.Task.Bound.data)(lRow.data)
                  if(logical.executionSessionID!==child.id||logical.authoritySessionID!==parent.id||logical.projectID!==parent.project_id||logical.memberID!=='backend'||logical.source!=='dispatch'||logical.taskId!=='tsk_'+digest(authID))return yield* refused('Native Task binding differs')
                  const previousUses=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.type,EventV2.versionedType(Board.Event.NativeEvent.type,1)),sql`json_extract(${EventV2.EventTable.data},'$.action.sessionID') = ${child.id}`,inArray(sql<string>`json_extract(${EventV2.EventTable.data},'$.action.kind')`,['bind','reserve-seat','task-bind']))).limit(1).get().pipe(Effect.orDie)
                  if(a.kind==='task-bind'&&previousUses)return yield* refused('Task Session already bound elsewhere')
                  if(a.kind==='task-queued'||a.kind==='task-turn-recorded'||a.kind==='task-turn-held'||a.kind==='task-candidate-recorded'||a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'){
                    const workflowEventID=a.kind==='task-queued'?a.workflowEventID:run!.workflowEventID,promptID=a.kind==='task-queued'?a.promptID:(a.kind==='task-candidate-recorded'||a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted')?run!.promptID!:a.receipt.promptID,admittedSeq=a.kind==='task-queued'?a.admittedSeq:(a.kind==='task-candidate-recorded'||a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted')?run!.admittedSeq!:a.receipt.admittedSeq
                    const bindRow=projectHistory.find(r=>r.kind==='card'&&r.event.commandID==='task-bind-'+a.mandateID&&r.event.issueID===issue.id)
                    if(!bindRow||bindRow.kind!=='card'||bindRow.event.action.kind!=='task-bind'||bindRow.event.action.taskID!==a.taskID||bindRow.event.action.sessionID!==child.id)return yield* refused('Exact Task bind checkpoint missing')
                    const workflowID='evt_maestro_workflow_bound_'+digest(child.id),bRow=yield* row(workflowID)
                    if(workflowEventID!==workflowID||!bRow||bRow.aggregate_id!==child.id||bRow.type!==EventV2.versionedType(MaestroEvent.Task.WorkflowBoundV3.type,3))return yield* refused('Exact Task arm binding missing')
                    const b=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV3.data)(bRow.data),o=b.origin
                    const expectedToken='board-task-'+digest(JSON.stringify([a.taskID,a.mandateID,authID,child.id])),expectedPromptID='msg_board_task_'+digest(JSON.stringify([a.taskID,a.mandateID,authID,child.id,bindRow.id]))
                    if(b.executionSessionID!==child.id||b.binding.executionSessionID!==child.id||b.binding.authoritySessionID!==parent.id||b.binding.logicalTaskID!==logical.taskId||b.binding.planRevisionID!==proposal.planRef||!equal(b.binding.definition,taskWorkflowBinding(plan,graph,a.taskID))||b.token!==expectedToken||o.promptID!==expectedPromptID||!run||promptID!==taskRoundPromptID(expectedPromptID,run)||o.bindEventID!==bindRow.id||o.taskID!==a.taskID||o.mandateID!==a.mandateID||o.authorizationID!==authID||o.reservationID!==reservationID||o.validationRecordID!==proposal.validationRef||o.boardProjectID!==project.id||o.issueID!==issue.id||o.definitionHash!==proposal.definitionHash||o.taskMandateRevision!==proposal.expectedTaskRevision+1||o.campaignID!==proposal.campaignID)return yield* refused('Task arm dispatch identity differs')
                    if(a.kind==='task-turn-recorded'||a.kind==='task-turn-held'||a.kind==='task-candidate-recorded'||a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'){
                      const queue=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-queued',run!)&&r.event.action.kind==='task-queued'&&r.event.action.taskID===a.taskID&&r.event.action.sessionID===child.id&&r.event.action.promptID===promptID&&r.event.action.admittedSeq===admittedSeq&&r.event.action.workflowEventID===workflowEventID)
                      if(queue.length!==1||!placement||!plan.taskWorkflowBindings||child.revert!==null)return yield* refused('Exact Task queue provenance missing')
                      if(a.kind==='task-candidate-recorded'||a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'){
                       const position=a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'?run!.candidate!.position:a.position
                       if(!run?.turn?.receipt.continuations?.length||!placement||position!==run.turn.position)return yield* refused('Exact native local Task turn required')
                       const turns=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-turn-recorded',run!)&&r.event.action.kind==='task-turn-recorded'&&r.event.action.taskID===a.taskID&&equal(r.event.action.receipt,run.turn!.receipt)&&r.event.action.position===run.turn!.position)
                       const currentProof=yield* taskLocalTurnProof(db,{sessionID:child.id,promptID:run.promptID!,admittedSeq:run.admittedSeq!,prompt:taskRunPrompt(run),model:proposal.model,history:run.repair?.history})
                       const receipt=a.kind==='task-review-bind'||a.kind==='task-review-blocked'||a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'?run!.candidate!.receipt:a.receipt,scope=taskWorkflowBinding(plan,graph,a.taskID).writePaths
                       if(turns.length!==1||receipt.turnEventID!==turns[0]!.id||!equal(currentProof,run.turn.receipt)||receipt.placementEventID!==placement.placementEventID||receipt.baseSHA!==placement.baseSHA||receipt.artifactRef!==taskCandidateRef({boardProjectID:project.id,issueID:issue.id,taskID:a.taskID,mandateID:a.mandateID,turnEventID:receipt.turnEventID})||!equal([...new Set(receipt.changedPaths)].sort(),receipt.changedPaths)||receipt.changedPaths.some(file=>!file.trim()||file.includes('\0')||path.isAbsolute(file)||path.win32.isAbsolute(file)||path.posix.normalize(file)!==file||file.split(/[\\/]/).some(segment=>segment==='.'||segment==='..')||!scope.some(root=>{const rel=path.relative(path.resolve(placement.directory,root),path.resolve(placement.directory,file));return rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)})))return yield* refused('Task candidate receipt or scope differs')
                       if(a.kind==='task-review-bind'){
                        const candidates=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-candidate-recorded',run!)&&r.event.action.kind==='task-candidate-recorded'&&r.event.action.taskID===a.taskID&&r.event.action.sessionID===child.id&&r.event.action.expectedTaskRevision+1===run!.candidateRevision&&equal(r.event.action.receipt,receipt)&&r.event.action.position===position)
                        if(candidates.length!==1||candidates[0]!.id!==a.candidateEventID)return yield* refused('Exact frozen Task candidate event missing')
                        const reviewID='evt_board_review_session_'+digest(JSON.stringify(a.reviewerSessionID)),reviewRow=yield* row(reviewID),reviewer=yield* session(a.reviewerSessionID)
                        if(!reviewRow||reviewRow.aggregate_id!==a.reviewerSessionID||reviewRow.type!==EventV2.versionedType(MaestroEvent.Review.BoardSessionReserved.type,MaestroEvent.Review.BoardSessionReserved.durable!.version)||!reviewer||reviewer.parent_id!==parent.id||reviewer.project_id!==parent.project_id||reviewer.agent!=='lucy'||reviewer.directory!==parent.directory||reviewer.workspace_id!==parent.workspace_id||reviewer.time_archived!==null||reviewer.revert!==null||!equal(reviewer.model,a.model))return yield* refused('Exact independent Task reviewer reservation missing')
                        const reserved=Schema.decodeUnknownSync(MaestroEvent.Review.BoardSessionReserved.data)(reviewRow.data)
                        if(!equal(reserved,{sessionID:a.reviewerSessionID,leadSessionID:a.reviewerSessionID,parentSessionID:parent.id,authoritySessionID:parent.id,projectID:parent.project_id,boardProjectID:project.id,issueID:issue.id,dispatchEventID:a.candidateEventID,validationRecordID:proposal.validationRef,candidateRef:receipt.artifactRef,stage:'code',model:a.model,task:{taskID:a.taskID,mandateID:a.mandateID,definitionHash:proposal.definitionHash,candidateEventID:a.candidateEventID}}))return yield* refused('Task reviewer provenance differs')
const {SessionSubagentModels}=yield* Effect.promise(()=>import('../session/subagent-models'))
const reviewerPolicy=yield* Effect.try({try:()=>SessionSubagentModels.fromStorage(parent.id,parent.subagent_models),catch:()=>refused('Task reviewer model policy invalid')})
if(!SessionSubagentModels.permits(reviewerPolicy?[reviewerPolicy]:[],a.model))return yield* refused('Task reviewer model ceiling changed')
const {BoardReviewSession}=yield* Effect.promise(()=>import('./review-session'))
const soleLead=yield* BoardReviewSession.taskLeadReservation(db,{boardProjectID:project.id,issueID:issue.id,taskID:a.taskID,mandateID:a.mandateID,candidateEventID:a.candidateEventID}).pipe(Effect.mapError(e=>refused(e.reason)))
if(!soleLead||soleLead.id!==reviewRow.id||!equal(soleLead.data,reserved))return yield* refused('Exactly one independent Task reviewer reservation required')

                        const reviewInput=yield* db.select({id:SessionInputTable.id}).from(SessionInputTable).where(eq(SessionInputTable.session_id,reviewer.id)).limit(1).get().pipe(Effect.orDie)
                        const reviewMessage=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,reviewer.id)).limit(1).get().pipe(Effect.orDie)
                        const used=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.type,EventV2.versionedType(Board.Event.NativeEvent.type,1)),sql`(json_extract(${EventV2.EventTable.data},'$.action.kind')='bind' AND json_extract(${EventV2.EventTable.data},'$.action.sessionID')=${reviewer.id}) OR (json_extract(${EventV2.EventTable.data},'$.action.kind')='task-review-bind' AND json_extract(${EventV2.EventTable.data},'$.action.reviewerSessionID')=${reviewer.id})`)).limit(1).get().pipe(Effect.orDie)
                        if(reviewInput||reviewMessage||used)return yield* refused('Task reviewer is not independently pristine')
                       }else if(a.kind==='task-review-blocked'){
 const candidates=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-candidate-recorded',run!)&&r.event.action.kind==='task-candidate-recorded'&&r.event.action.taskID===a.taskID&&r.event.action.sessionID===child.id&&r.event.action.expectedTaskRevision+1===run!.candidateRevision&&equal(r.event.action.receipt,receipt)&&r.event.action.position===position)
 const binds=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-review-bind',run!)&&r.event.action.kind==='task-review-bind'&&r.event.action.taskID===a.taskID&&r.event.action.mandateID===a.mandateID&&r.event.action.planRef===a.planRef&&r.event.action.sessionID===child.id&&r.event.action.expectedTaskRevision+1===run!.reviewRevision&&r.event.action.candidateEventID===a.candidateEventID&&r.event.action.reviewerSessionID===a.reviewerSessionID&&equal(r.event.action.model,run!.review!.model)&&r.event.actor.kind==='seat'&&r.event.actor.seat==='maestro'&&r.event.actor.sessionID===parent.id)
 const reviewer=yield* session(a.reviewerSessionID)
 if(candidates.length!==1||candidates[0]!.id!==a.candidateEventID||binds.length!==1||!reviewer||reviewer.parent_id!==parent.id||reviewer.project_id!==parent.project_id||reviewer.agent!=='lucy'||reviewer.directory!==parent.directory||reviewer.workspace_id!==parent.workspace_id||reviewer.time_archived!==null||reviewer.revert!==null||!equal(reviewer.model,run!.review!.model))return yield* refused('Exact Task blocked reviewer and candidate provenance differs')
 const proof=yield* taskReviewBlockedNativeProof(db,{authoritySessionID:parent.id,projectID:parent.project_id,boardProjectID:project.id,issueID:issue.id,validationRecordID:proposal.validationRef,candidateEventID:a.candidateEventID,candidateRef:receipt.artifactRef,taskID:a.taskID,mandateID:a.mandateID,definitionHash:proposal.definitionHash,reviewerSessionID:a.reviewerSessionID,model:run!.review!.model})
 if(!equal(proof,a.receipt))return yield* refused('Exact Task blocked native finish proof differs')
}else if(a.kind==='task-review-recorded'||a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'){
                        const reviewerID=a.kind==='task-review-recorded'?a.reviewerSessionID:run!.review!.reviewerSessionID,verdict=a.kind==='task-review-recorded'?a.verdict:run!.reviewResult!.verdict,candidateEventID=a.kind==='task-accepted'?a.proof.candidateEventID:a.candidateEventID,reviewReceiptID=a.kind==='task-accepted'?a.proof.reviewReceiptID:a.reviewReceiptID
                        const candidates=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-candidate-recorded',run!)&&r.event.action.kind==='task-candidate-recorded'&&r.event.action.taskID===a.taskID&&r.event.action.sessionID===child.id&&r.event.action.expectedTaskRevision+1===run!.candidateRevision&&equal(r.event.action.receipt,receipt)&&r.event.action.position===position)
                        const binds=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-review-bind',run!)&&r.event.action.kind==='task-review-bind'&&r.event.action.taskID===a.taskID&&r.event.action.mandateID===a.mandateID&&r.event.action.sessionID===child.id&&r.event.action.candidateEventID===candidateEventID&&r.event.action.reviewerSessionID===reviewerID&&equal(r.event.action.model,run!.review!.model))
                        if(candidates.length!==1||candidates[0]!.id!==candidateEventID||binds.length!==1)return yield* refused('Exact Task review checkpoints missing')
                        const raw=yield* row(reviewReceiptID),reviewer=yield* session(reviewerID)
                        if(!raw||raw.aggregate_id!==parent.id||raw.type!==EventV2.versionedType(MaestroEvent.Review.TaskReceived.type,1)||!reviewer||reviewer.parent_id!==parent.id||reviewer.project_id!==parent.project_id||reviewer.agent!=='lucy'||reviewer.directory!==parent.directory||reviewer.workspace_id!==parent.workspace_id||reviewer.time_archived!==null||reviewer.revert!==null||!equal(reviewer.model,run!.review!.model))return yield* refused('Exact independent Task review receipt required')
                        const review=Schema.decodeUnknownSync(MaestroEvent.Review.TaskReceived.data)(raw.data),origin=review.taskOrigin
                        const currentSettings=ReviewSettings.read({review:{tier:project.review_tier,acceptedUnavailable:project.review_accepted_unavailable}}),settings={tier:currentSettings.tier??null,acceptedUnavailable:[...new Set(currentSettings.acceptedUnavailable)].sort()}
                        const bytes=JSON.stringify({memberId:'lucy',projectId:parent.project_id,sessionId:parent.id}),actor={version:'rfc8785-v1',bytes,sha256:digest(bytes)}
                        if(review.sessionID!==parent.id||review.projectID!==parent.project_id||review.validationRecordID!==proposal.validationRef||review.workCardHash!==v.workCardHash||review.rosterHash!==v.rosterHash||review.grantHash!==v.grantHash||review.reviewPolicyHash!==v.reviewPolicyHash||review.routedMemberID!==v.routedMemberID||review.reviewerID!=='lucy'||!equal(review.actor,actor)||review.stage!=='code'||review.verdict!==verdict||!equal(review.artifact,{workCardHash:v.workCardHash,worktree:placement.directory,baseSHA:receipt.baseSHA,headSHA:receipt.tree,sha256:receipt.sha256,changedPaths:receipt.changedPaths})||origin.boardProjectID!==project.id||origin.issueID!==issue.id||origin.dispatchEventID!==candidateEventID||origin.bindEventID!==binds[0]!.id||origin.reviewerSessionID!==reviewerID||!equal(origin.model,run!.review!.model)||origin.candidateRef!==receipt.artifactRef||!equal(origin.task,{taskID:a.taskID,mandateID:a.mandateID,definitionHash:proposal.definitionHash,candidateEventID:candidateEventID})||!equal(origin.reviewSettings,settings))return yield* refused('Task review receipt authority differs')
                        const proof=yield* taskReviewNativeProof(db,reviewReceiptID)
                        if(!equal(proof,a.kind==='task-review-recorded'?a.receipt:run!.reviewResult!.receipt))return yield* refused('Exact Task Lucy native proof differs')
                        if(a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared'||a.kind==='task-accepted'){
                         const gradeProof=(a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared')?a.proof:run!.gradeResult!.proof,reviewEventID=(a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared')?a.reviewEventID:run!.gradeResult!.reviewEventID,settlement=(a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared')?a.settlement:run!.gradeResult!.settlement
                         const history=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-review-recorded',run!)&&r.event.action.kind==='task-review-recorded'&&r.event.action.taskID===a.taskID&&r.event.action.mandateID===a.mandateID&&r.event.action.planRef===a.planRef&&r.event.action.sessionID===child.id&&r.event.action.expectedTaskRevision+1===run!.reviewResultRevision&&r.event.action.candidateEventID===candidateEventID&&r.event.action.reviewerSessionID===reviewerID&&r.event.actor.kind==='seat'&&r.event.actor.seat==='maestro'&&r.event.actor.sessionID===parent.id&&equal({reviewReceiptID:r.event.action.reviewReceiptID,verdict:r.event.action.verdict,settlement:r.event.action.settlement,receipt:r.event.action.receipt},run!.reviewResult))
                         if(history.length!==1||history[0]!.id!==reviewEventID||!(a.kind==='task-repair-prepared'?taskRepairProofValid(gradeProof,run!,parent.id,parent.project_id):taskGradeProofValid(gradeProof,run!,parent.id,parent.project_id)))return yield* refused('Exact Task signed grade scope differs')
                         const {RelayWorkflowEvaluator}=yield* Effect.promise(()=>import("../relay-workflow-evaluator"))
                         if(!RelayWorkflowEvaluator.receiptMatches(taskGradeWitness,{token:b.token,binding:b.binding,settlement,worktree:placement.directory,proof:gradeProof}))return yield* refused('Actual signed native Task grade witness required')
                         const pkgID=gradeProof.checklist.find(c=>c.host_check==='package-verification')?.event_id;if(pkgID?.startsWith('evt_board_package_'))yield* readPackageObservation(db,pkgID,packageObservationScope(b,candidateEventID,receipt,reviewReceiptID,settlement));
                         if(a.kind==='task-repair-prepared'){
                          if(!review.findings.length||gradeProof.checklist.some(c=>c.host_check==='package-verification'&&c.verdict==='pass'&&!c.event_id?.startsWith('evt_board_package_')))return yield* refused('Exact Task FIX_FIRST findings and passing package evidence required')
                          const expectedPrompt=yield* Effect.try({try:()=>taskRepairPrompt(proposal.prompt,receipt,reviewReceiptID,review.findings,a.cursor),catch:()=>refused('Exact Task repair findings exceed prompt envelope')})
                          if(a.prompt!==expectedPrompt||!equal(a.cursor,{position:settlement.expected.position,attempt:settlement.expected.attempt+1,ledgerSeq:gradeProof.evaluation.ledgerSeq}))return yield* refused('Task FIX_FIRST findings or signed retry cursor differs')
                         }
                         if(a.kind==='task-accepted'){
                          const gradeRows=projectHistory.filter(r=>r.kind==='card'&&r.event.issueID===issue.id&&r.event.commandID===taskRoundCommandID('task-grade-recorded',run!)&&r.event.action.kind==='task-grade-recorded'&&r.event.action.taskID===a.taskID&&r.event.action.sessionID===child.id&&r.event.action.mandateID===a.mandateID&&r.event.action.expectedTaskRevision+1===run!.gradeResultRevision&&r.event.action.candidateEventID===candidateEventID&&r.event.action.reviewEventID===reviewEventID&&r.event.action.reviewReceiptID===reviewReceiptID&&equal(r.event.action.settlement,settlement)&&equal(r.event.action.proof,gradeProof)&&r.event.actor.kind==='seat'&&r.event.actor.seat==='maestro'&&r.event.actor.sessionID===parent.id)
                          if(gradeRows.length!==1||gradeRows[0]!.id!==a.proof.gradeEventID||gradeRows[0]!.event.occurredAt===undefined||a.proof.acceptedRef!==taskAcceptedRef({boardProjectID:project.id,issueID:issue.id,taskID:a.taskID,mandateID:a.mandateID,gradeEventID:a.proof.gradeEventID})||a.proof.baseSHA!==placement.baseSHA||a.proof.commitSHA!==taskAcceptedCommit({tree:a.proof.tree,baseSHA:a.proof.baseSHA,gradeEventID:a.proof.gradeEventID,occurredAt:gradeRows[0]!.event.occurredAt}).commitSHA)return yield* refused('Task accepted immutable commit identity differs')
                          if(!taskAcceptedArtifactMatches(taskAcceptanceWitness,{worktree:placement.directory,commonDirectory:placement.commonDirectory,proof:a.proof,occurredAt:gradeRows[0]!.event.occurredAt!}))return yield* refused('Actual accepted Task Git artifact witness required')
                         }


                        }
                       }

                      }else{
                      const received=yield* (a.kind==='task-turn-recorded'?(a.receipt.continuations?taskLocalTurnProof:taskFirstTurnProof):taskTurnHeldProof)(db,{sessionID:child.id,promptID,admittedSeq,prompt:taskRunPrompt(run!),model:proposal.model,history:run!.repair?.history})
                      if(!equal(received,a.receipt)||!a.position.trim())return yield* refused('Exact Task turn receipt differs')
                      }
                    }else{
                    const history=run!.repair?.history??[],inputs=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,child.id)).limit(history.length+2).all().pipe(Effect.orDie)
                    if(inputs.length!==history.length+1)return yield* refused('Exact Task round input count differs');const q=inputs.find(row=>row.id===a.promptID);if(!q)return yield* refused('Exact Task current input absent')
                    if(history.length){const round=yield* taskRoundCustody(db,{sessionID:child.id,promptID:a.promptID,prompt:taskRunPrompt(run!),model:proposal.model,history,admittedSeq:a.admittedSeq});if(!round.q||round.q.promoted_seq!==null)return yield* refused('Exact unpromoted Task repair round required')}
                    if(q.id!==a.promptID||q.admitted_seq!==a.admittedSeq||q.delivery!=='queue'||q.wake_requested||q.promoted_seq!==null||q.prompt_context!==null||!equal(Schema.encodeSync(Prompt)(Schema.decodeUnknownSync(Prompt)(q.prompt)),Schema.encodeSync(Prompt)(Prompt.make({text:taskRunPrompt(run!)}))))return yield* refused('Task queued receipt differs')
                    const admitted=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,child.id),eq(EventV2.EventTable.seq,a.admittedSeq),eq(EventV2.EventTable.type,EventV2.versionedType(SessionEvent.PromptAdmitted.type,1)))).get().pipe(Effect.orDie)
                    if(!admitted)return yield* refused('Durable Task prompt admission missing')
                    const admission=Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(admitted.data)
                    if(admission.sessionID!==child.id||admission.messageID!==a.promptID||admission.delivery!=='queue'||admission.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(admission.prompt),Schema.encodeSync(Prompt)(Prompt.make({text:taskRunPrompt(run!)}))))return yield* refused('Durable Task prompt admission differs')
                    }

                  }
                }
              }
              yield* Effect.try({try:()=>taskTransition(s,a,input.commandID),catch:()=>refused('Task intent stale or dependencies/lease unresolved')})
              break
            }
            case 'task-revoke':{
              if(!authoritative(s,writer))return yield* refused('Task revoke requires current authority')
              yield* Effect.try({try:()=>taskTransition(s,a,input.commandID),catch:()=>refused('Task revocation stale')})
              break
            }
 }
})

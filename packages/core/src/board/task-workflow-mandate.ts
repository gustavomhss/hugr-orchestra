export * as BoardTaskWorkflowMandate from "./task-workflow-mandate"
import {createHash} from "node:crypto"
import {isDeepStrictEqual as same} from "node:util"
import {and,eq} from "drizzle-orm"
import {Effect,Option,Schema} from "effect"
import {Board} from "@orchestra/schema/board"
import {MaestroEvent} from "@orchestra/schema/maestro-event"
import {Prompt} from "../session/prompt"
import {SessionInput} from "../session/input"
import type {Relay} from "../relay"
import {SessionSchema} from "../session/schema"
import {SessionInputTable,SessionMessageTable,SessionTable} from "../session/sql"
import type {Database} from "../database/database"
import {EventV2} from "../event"
import {RelayWorkflowBinding} from "../relay-workflow-binding"
import {BoardNative} from "./native"
import {BoardProjectTable,BoardIssueTable,BoardDependencyTable,BoardQuestionTable,BoardDecisionTable} from "./sql"

export type Bound=typeof MaestroEvent.Task.WorkflowBoundV3.data.Type
type Db=Database.Interface["db"]
const held=(reason:string)=>new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_TASK_"+reason})
const hash=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex")
export const identity=(x:{taskID:string;mandateID:string;authorizationID:string;sessionID:string;bindEventID:string})=>({token:"board-task-"+hash(JSON.stringify([x.taskID,x.mandateID,x.authorizationID,x.sessionID])),promptID:"msg_board_task_"+hash(JSON.stringify([x.taskID,x.mandateID,x.authorizationID,x.sessionID,x.bindEventID]))})
const row=(db:Db,id:string)=>db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(id))).get().pipe(Effect.orDie)

export const current=Effect.fn("BoardTaskWorkflowMandate.current")(function*(db:Db,bound:Bound){
 const o=bound.origin,b=bound.binding,projectID=Board.ProjectID.make(o.boardProjectID),issueID=Board.IssueID.make(o.issueID)
 const project=yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.id,projectID)).get().pipe(Effect.orDie)
 if(!project||project.status!=="active"||project.github_repo!==null||project.budget_usd!==null||!project.repo_project_id||project.repo_project_id!==b.definition.publication.projectID)return yield* held("RESOURCE_OR_PROJECT_HOLD")
 const assoc=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie)
 if(assoc.length!==1||assoc[0]!.id!==project.id)return yield* held("PROJECT_MISMATCH")
 const issue=yield* db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.project_id,projectID),eq(BoardIssueTable.id,issueID))).get().pipe(Effect.orDie)
 if(!issue||issue.paused||issue.hold_before_merge||["intake","queue","shipped","cut"].includes(issue.stage))return yield* held("CARD_HELD")
 const history=yield* BoardNative.readProjectJournalEntries(db,projectID),projection=BoardNative.projectedProject(history),state=projection.cards.get(issueID),run=state?.taskRuns?.[o.taskID],def=state?.taskGraph?.tasks.find(t=>t.id===o.taskID),claim=projection.claims.get(issueID),campaign=claim?projection.campaigns.get(claim):undefined
 if(!state||state.column!=="backend"||state.authoritySessionID!==b.authoritySessionID||state.planRef!==b.planRevisionID||state.planReviewRef===undefined||state.decisionID||state.taskGraph?.validationRef!==o.validationRecordID||!def||def.dependsOn.length||def.definitionHash!==o.definitionHash||!run||(run.phase!=="bound"&&run.phase!=="queued")||run.planRef!==b.planRevisionID||run.mandateID!==o.mandateID||run.mandateRevision!==o.taskMandateRevision||run.definitionHash!==o.definitionHash||run.authorizationID!==o.authorizationID||run.reservationID!==o.reservationID||run.sessionID!==bound.executionSessionID||bound.executionSessionID!==b.executionSessionID||run.campaignID!==o.campaignID||(claim??null)!==o.campaignID||(campaign&&(campaign.authoritySessionID!==state.authoritySessionID||campaign.budgetUsd!==null)))return yield* held("MANDATE_STALE")
 const ids=identity({taskID:o.taskID,mandateID:o.mandateID,authorizationID:o.authorizationID,sessionID:bound.executionSessionID,bindEventID:o.bindEventID})
 if(ids.token!==bound.token||ids.promptID!==o.promptID||(run.phase==="queued"&&(run.promptID!==o.promptID||run.workflowEventID!=="evt_maestro_workflow_bound_"+hash(bound.executionSessionID))))return yield* held("IDENTITY_MISMATCH")
 const bind=history.find(r=>r.id===o.bindEventID)
 if(!bind||bind.kind!=="card"||bind.event.issueID!==issueID||bind.event.action.kind!=="task-bind"||bind.event.action.taskID!==o.taskID||bind.event.action.mandateID!==o.mandateID||bind.event.action.sessionID!==bound.executionSessionID||!same(bind.event.action.model,run.model))return yield* held("BIND_MISMATCH")
 const historical=BoardNative.projectedProject(history.filter(r=>r.seq<=bind.seq)).cards.get(issueID)?.taskRuns?.[o.taskID]
 if(!historical||historical.phase!=="bound"||historical.mandateID!==run.mandateID||historical.authorizationID!==run.authorizationID||historical.sessionID!==run.sessionID)return yield* held("BIND_HISTORY_MISMATCH")
 const placement=BoardNative.taskPlacementOrigin(history,issueID,o.taskID,run)
 const parent=yield* db.select().from(SessionTable).where(eq(SessionTable.id,b.authoritySessionID)).get().pipe(Effect.orDie),child=yield* db.select().from(SessionTable).where(eq(SessionTable.id,bound.executionSessionID)).get().pipe(Effect.orDie)
 const adoption=history.find(r=>r.kind==="card"&&r.event.issueID===issueID&&r.event.action.kind==="adopt")
 if(!parent||!child||parent.parent_id!==null||parent.agent!=="maestro"||parent.time_archived!==null||parent.project_id!==project.repo_project_id||!adoption||adoption.kind!=="card"||!same(adoption.event.actor.model,parent.model)||child.parent_id!==parent.id||child.project_id!==parent.project_id||child.directory!==(placement?.directory??parent.directory)||child.workspace_id!==(placement?null:parent.workspace_id)||child.agent!=="backend"||child.time_archived!==null||!same(child.model,run.model))return yield* held("SESSION_MISMATCH")
 const planRow=yield* row(db,b.planRevisionID),reservationRow=yield* row(db,o.reservationID),logicalRow=yield* row(db,"evt_maestro_task_bound_"+hash(child.id))
 if(!planRow||planRow.aggregate_id!==parent.id||planRow.type!==EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)||!reservationRow||reservationRow.aggregate_id!==parent.id||reservationRow.type!==EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4)||!logicalRow||logicalRow.aggregate_id!==child.id||logicalRow.type!==EventV2.versionedType(MaestroEvent.Task.Bound.type,1))return yield* held("NATIVE_EVIDENCE_MISSING")
 const plan=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(planRow.data),reservation=Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV4.data)(reservationRow.data),logical=Schema.decodeUnknownSync(MaestroEvent.Task.Bound.data)(logicalRow.data),intentHash=hash("backend\0"+run.prompt+"\0"+run.model.providerID+"/"+run.model.id)
 if(plan.taskWorkflowBindings&&!placement)return yield* held("TASK_PLACEMENT_REQUIRED")
 if(placement)yield* BoardNative.verifyTaskPlacementRegistration(db,parent.project_id,placement).pipe(Effect.mapError(()=>held("TASK_PLACEMENT_CHANGED")))
 const expectedOrigin={boardProjectID:o.boardProjectID,issueID:o.issueID,planRevisionID:b.planRevisionID,mandateID:o.mandateID,taskID:o.taskID,definitionHash:o.definitionHash,validationRef:o.validationRecordID,reviewRef:state.planReviewRef,taskMandateRevision:o.taskMandateRevision,campaignID:o.campaignID,...(placement?{placement}:{})}
 const auth=yield* BoardNative.readTaskGrantSource(db,{authorizationID:o.authorizationID,authoritySessionID:parent.id,origin:expectedOrigin,history,prompt:run.prompt,model:run.model}).pipe(Effect.mapError(()=>held('GRANT_SOURCE_STALE')))

 if(plan.id!==b.planRevisionID||plan.sessionID!==parent.id||plan.upstreamAttribution.dispatch.boardProjectID!==projectID||plan.upstreamAttribution.dispatch.issueID!==issueID||!same(BoardNative.taskWorkflowBinding(plan,state.taskGraph,o.taskID),b.definition)||reservation.authorizationID!==o.authorizationID||reservation.childSessionID!==child.id||reservation.sessionID!==parent.id||reservation.projectID!==parent.project_id||reservation.routedMemberID!=="backend"||reservation.taskIntentHash!==intentHash||!same(child.permission??[],reservation.permission)||!same(reservation.boardOrigin,expectedOrigin)||auth.sessionID!==parent.id||auth.projectID!==parent.project_id||auth.validationRecordID!==o.validationRecordID||auth.taskIntentHash!==intentHash||auth.workCardHash!==state.taskGraph.workCardHash||auth.routedMemberID!=="backend"||logical.taskId!==b.logicalTaskID||logical.taskId!=="tsk_"+hash(o.authorizationID)||logical.executionSessionID!==child.id||logical.authoritySessionID!==parent.id||logical.projectID!==parent.project_id||logical.memberID!=="backend"||logical.source!=="dispatch")return yield* held("NATIVE_EVIDENCE_MISMATCH")
 const q=yield* db.select().from(BoardQuestionTable).where(and(eq(BoardQuestionTable.project_id,projectID),eq(BoardQuestionTable.issue_id,issueID),eq(BoardQuestionTable.status,"open"),eq(BoardQuestionTable.blocking,true))).get().pipe(Effect.orDie)
 if(q)return yield* held("OWNER_QUESTION")
 if(state.resolvedDecisionID){const d=yield* db.select().from(BoardDecisionTable).where(eq(BoardDecisionTable.id,state.resolvedDecisionID)).get().pipe(Effect.orDie);if(!d||d.overturned_by_id!==null)return yield* held("DECISION_SUPERSEDED")}
 const deps=yield* db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,issueID)).all().pipe(Effect.orDie)
 for(const dep of deps){const prior=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,dep.depends_on_id)).get().pipe(Effect.orDie);if(!prior||BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,prior.project_id)).cards.get(prior.id)?.column!=="finished")return yield* held("PREREQUISITE_UNCLOSED")}
 return {state,run,reservation,auth,plan,child,parent}
},Effect.catchDefect(()=>Effect.fail(held("EVIDENCE_ACQUISITION"))))

export const pristine=Effect.fn("BoardTaskWorkflowMandate.pristine")(function*(db:Db,bound:Bound){
 yield* current(db,bound);const id=SessionSchema.ID.make(bound.executionSessionID)
 const input=yield* db.select({id:SessionInputTable.id}).from(SessionInputTable).where(eq(SessionInputTable.session_id,id)).limit(1).get().pipe(Effect.orDie),message=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,id)).limit(1).get().pipe(Effect.orDie)
 if(input||message)return yield* held("NOT_PRISTINE")
})

const bindingsEventID=(sessionID:string)=>"evt_maestro_workflow_bound_"+hash(sessionID)
export const readTaskBound=Effect.fn("BoardTaskWorkflowMandate.readTaskBound")(function*(db:Db,sessionID:string){
 const stored=yield* row(db,bindingsEventID(sessionID))
 if(!stored||stored.aggregate_id!==sessionID||stored.type!==EventV2.versionedType(MaestroEvent.Task.WorkflowBoundV3.type,3))return yield* held("BOUND_RECORD_MISSING")
 const bound=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV3.data)(stored.data)
 if(bound.executionSessionID!==sessionID||bound.binding.executionSessionID!==sessionID)return yield* held("BOUND_RECORD_MISMATCH")
 return bound
},Effect.catchDefect(()=>Effect.fail(held("BOUND_RECORD_MISMATCH"))))

type ExactInput={sessionID:string;messageID:string;prompt:Prompt;delivery:string}
type StageOptions=SessionInput.PromptCommitOptions
const staged=new WeakMap<StageOptions,{bound:Bound}>()
export const isStageOptions=(o:StageOptions|undefined):boolean=>!!o&&staged.has(o)
const checkQueued=Effect.fn("BoardTaskWorkflowMandate.checkQueued")(function*(db:Db,bound:Bound,input:ExactInput){
 const stored=yield* readTaskBound(db,bound.executionSessionID)
 if(!same(stored,bound)||input.sessionID!==bound.executionSessionID||input.messageID!==bound.origin.promptID||input.delivery!=="queue")return yield* held("PROMPT_SCOPE_MISMATCH")
 const witness=yield* current(db,bound),expected=Prompt.make({text:witness.run.prompt})
 if(witness.child.revert!==null)return yield* held("TRANSCRIPT_NOT_PRISTINE")
 if(!same(Schema.encodeSync(Prompt)(input.prompt),Schema.encodeSync(Prompt)(expected)))return yield* held("PROMPT_BODY_MISMATCH")
 const rows=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,bound.executionSessionID)).limit(2).all().pipe(Effect.orDie)
 if(rows.length>1||(witness.run.phase==="queued"&&(rows.length!==1||rows[0]!.id!==witness.run.promptID||rows[0]!.admitted_seq!==witness.run.admittedSeq)))return yield* held("INBOX_MISMATCH")
 if(rows.length){const r=rows[0]!;if(r.id!==bound.origin.promptID||r.delivery!=="queue"||r.wake_requested||r.promoted_seq!==null||r.prompt_context!==null||!same(Schema.encodeSync(Prompt)(Schema.decodeUnknownSync(Prompt)(r.prompt)),Schema.encodeSync(Prompt)(expected)))return yield* held("QUEUED_INPUT_MISMATCH")}
 const message=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,bound.executionSessionID)).limit(1).get().pipe(Effect.orDie)
 if(message)return yield* held("TRANSCRIPT_NOT_PRISTINE")
 return {bound:stored,witness,expected}
})
export const checkStage=Effect.fn("BoardTaskWorkflowMandate.checkStage")(function*(db:Db,input:ExactInput,options:StageOptions|undefined){
 const authority=options?staged.get(options):undefined
 if(!authority)return yield* held("HOST_STAGE_CAPABILITY_REQUIRED")
 yield* checkQueued(db,authority.bound,input)
})
/** Physical pristine arm evidence authorizes staging only. Ordinary API cannot forge WeakMap capability. */
export const authorizeStage=Effect.fn("BoardTaskWorkflowMandate.authorizeStage")(function*(db:Db,bound:Bound,relay:Pick<Relay.Interface,"holder"|"currentStep">){
 const snapshot=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV3.data)(JSON.parse(JSON.stringify(bound)))
 const exact=(w:Effect.Success<ReturnType<typeof current>>):ExactInput=>({sessionID:snapshot.executionSessionID,messageID:snapshot.origin.promptID,prompt:Prompt.make({text:w.run.prompt}),delivery:"queue"})
 const check=Effect.gen(function*(){
  const witness=yield* current(db,snapshot);yield* checkQueued(db,snapshot,exact(witness))
  const holder=yield* relay.holder(snapshot.token).pipe(Effect.mapError(()=>held("ARM_HOLDER_MISMATCH")))
  if(Option.getOrUndefined(holder)!==snapshot.executionSessionID)return yield* held("ARM_HOLDER_MISMATCH")
  const view=yield* relay.currentStep(snapshot.token,snapshot.binding).pipe(Effect.mapError(()=>held("ARM_CURSOR_MISMATCH")))
  if(view.state!=="active"||view.pending||view.attempt!==0||view.ledgerSeq!==-1)return yield* held("ARM_NOT_PRISTINE")
  return {witness,view}
 })
 const {witness,view}=yield* check
 const guard=check.pipe(Effect.asVoid,Effect.orDie)
 const options:StageOptions=Object.freeze({beforeCommit:guard,beforeReconcile:guard})
 staged.set(options,{bound:snapshot})
 return {messageID:snapshot.origin.promptID,prompt:exact(witness).prompt,options,view}
})

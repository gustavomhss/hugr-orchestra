export * as BoardTaskWorkflowMandate from "./task-workflow-mandate"
import {createHash} from "node:crypto"
import {isDeepStrictEqual as same} from "node:util"
import {and,eq} from "drizzle-orm"
import {Context,Effect,Option,Schema} from "effect"
import {Board} from "@orchestra/schema/board"
import {RelayArm} from "@orchestra/schema/relay-arm"
import {SessionEvent} from "@orchestra/schema/session-event"
import type {RelayWorkflowCurrentStep} from "../relay-workflow-currentstep"
import {MaestroEvent} from "@orchestra/schema/maestro-event"
import {Prompt} from "../session/prompt"
import {SessionInput} from "../session/input"
import {SessionMessage} from "../session/message"
import type {Relay} from "../relay"
import {SessionSchema} from "../session/schema"
import {SessionInputTable,SessionMessageTable,SessionTable} from "../session/sql"
import type {Database} from "../database/database"
import {EventV2} from "../event"
import {RelayWorkflowBinding} from "../relay-workflow-binding"
import {BoardNative} from "./native"
import {taskRoundCustody,taskRoundAdmissionCommit} from "./native-proof"
import type {TaskRun} from "./native-contracts"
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
 if(!state||state.column!=="backend"||state.authoritySessionID!==b.authoritySessionID||state.planRef!==b.planRevisionID||state.planReviewRef===undefined||state.decisionID||state.taskGraph?.validationRef!==o.validationRecordID||!def||def.definitionHash!==o.definitionHash||!run||(run.phase!=="bound"&&run.phase!=="repair-prepared"&&run.phase!=="queued"&&run.phase!=="turn-recorded"&&run.phase!=="turn-held"&&run.phase!=="candidate-recorded"&&run.phase!=="review-bound"&&run.phase!=="review-recorded"&&run.phase!=="grade-recorded")||run.planRef!==b.planRevisionID||run.mandateID!==o.mandateID||run.mandateRevision!==o.taskMandateRevision||run.definitionHash!==o.definitionHash||run.authorizationID!==o.authorizationID||run.reservationID!==o.reservationID||run.sessionID!==bound.executionSessionID||bound.executionSessionID!==b.executionSessionID||run.campaignID!==o.campaignID||(claim??null)!==o.campaignID||(campaign&&(campaign.authoritySessionID!==state.authoritySessionID||campaign.budgetUsd!==null)))return yield* held("MANDATE_STALE")
 const ids=identity({taskID:o.taskID,mandateID:o.mandateID,authorizationID:o.authorizationID,sessionID:bound.executionSessionID,bindEventID:o.bindEventID})
 if(ids.token!==bound.token||ids.promptID!==o.promptID||((run.phase==="queued"||run.phase==="turn-recorded"||run.phase==="turn-held"||run.phase==="candidate-recorded"||run.phase==="review-bound"||run.phase==="review-recorded"||run.phase==="grade-recorded")&&(run.promptID!==BoardNative.taskRoundPromptID(o.promptID,run)||run.workflowEventID!=="evt_maestro_workflow_bound_"+hash(bound.executionSessionID))))return yield* held("IDENTITY_MISMATCH")
 const bind=history.find(r=>r.id===o.bindEventID)
 if(!bind||bind.kind!=="card"||bind.event.issueID!==issueID||bind.event.action.kind!=="task-bind"||bind.event.action.taskID!==o.taskID||bind.event.action.mandateID!==o.mandateID||bind.event.action.sessionID!==bound.executionSessionID||!same(bind.event.action.model,run.model))return yield* held("BIND_MISMATCH")
 const historical=BoardNative.projectedProject(history.filter(r=>r.seq<=bind.seq)).cards.get(issueID)?.taskRuns?.[o.taskID]
 if(!historical||historical.phase!=="bound"||historical.mandateID!==run.mandateID||historical.authorizationID!==run.authorizationID||historical.sessionID!==run.sessionID)return yield* held("BIND_HISTORY_MISMATCH")
 const placement=BoardNative.taskPlacementOrigin(history,issueID,o.taskID,run)
 const basis=yield* Effect.try({try:()=>BoardNative.taskDependencyBasis(state,history,issueID,o.taskID),catch:()=>held('DEPENDENCY_CLOSURE_REQUIRED')})
 if(!same(basis,run.basis)||basis&&placement?.baseSHA!==basis.commitSHA)return yield* held('DEPENDENCY_BASIS_CHANGED')

 const parent=yield* db.select().from(SessionTable).where(eq(SessionTable.id,b.authoritySessionID)).get().pipe(Effect.orDie),child=yield* db.select().from(SessionTable).where(eq(SessionTable.id,bound.executionSessionID)).get().pipe(Effect.orDie)
 const adoption=history.find(r=>r.kind==="card"&&r.event.issueID===issueID&&r.event.action.kind==="adopt")
 if(!parent||!child||parent.parent_id!==null||parent.agent!=="maestro"||parent.time_archived!==null||parent.project_id!==project.repo_project_id||!adoption||adoption.kind!=="card"||!same(adoption.event.actor.model,parent.model)||child.parent_id!==parent.id||child.project_id!==parent.project_id||child.directory!==(placement?.directory??parent.directory)||child.workspace_id!==(placement?null:parent.workspace_id)||child.agent!=="backend"||child.time_archived!==null||!same(child.model,run.model))return yield* held("SESSION_MISMATCH")
 const planRow=yield* row(db,b.planRevisionID),reservationRow=yield* row(db,o.reservationID),logicalRow=yield* row(db,"evt_maestro_task_bound_"+hash(child.id))
 if(!planRow||planRow.aggregate_id!==parent.id||planRow.type!==EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)||!reservationRow||reservationRow.aggregate_id!==parent.id||reservationRow.type!==EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4)||!logicalRow||logicalRow.aggregate_id!==child.id||logicalRow.type!==EventV2.versionedType(MaestroEvent.Task.Bound.type,1))return yield* held("NATIVE_EVIDENCE_MISSING")
 const plan=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(planRow.data),reservation=Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV4.data)(reservationRow.data),logical=Schema.decodeUnknownSync(MaestroEvent.Task.Bound.data)(logicalRow.data),intentHash=hash("backend\0"+run.prompt+"\0"+run.model.providerID+"/"+run.model.id)
 if(plan.taskWorkflowBindings&&!placement)return yield* held("TASK_PLACEMENT_REQUIRED")
 if(plan.taskWorkflowBindings?!BoardNative.activeOwnerWPPolicyPin(projection,issueID,plan.wpAcceptancePin):!!BoardNative.ownerWPAcceptancePolicy(projection,issueID))return yield* held('WP_POLICY_PIN_STALE')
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

/** Accepted leaf evidence only; never grants current Task execution. */
export const verifyAcceptedWPLeaf=Effect.fnUntraced(function*(db:Db,x:Effect.Success<ReturnType<typeof BoardNative.currentWPChain>>,bound:Bound){
 const r=x.leaf,p=x.chain.proof,taskID=p.acceptances.at(-1)!.taskID,o=bound.origin,b=bound.binding;
 if(r.phase!=='accepted'||!r.placement||!r.sessionID||!r.reservationID||!r.authorizationID||!r.promptID||o.boardProjectID!==x.project.id||o.issueID!==x.issue.id||o.taskID!==taskID||o.mandateID!==r.mandateID||o.authorizationID!==r.authorizationID||o.reservationID!==r.reservationID||o.validationRecordID!==p.validationRef||o.definitionHash!==r.definitionHash||o.taskMandateRevision!==r.mandateRevision||o.campaignID!==r.campaignID||b.planRevisionID!==p.planRef||b.authoritySessionID!==x.parent.id||b.executionSessionID!==r.sessionID||bound.executionSessionID!==r.sessionID||!same(b.definition,x.leafDefinition))return yield* held('ACCEPTED_WP_LEAF_BINDING_MISMATCH');
 const ids=identity({taskID,mandateID:r.mandateID,authorizationID:r.authorizationID,sessionID:r.sessionID,bindEventID:o.bindEventID});if(ids.token!==bound.token||ids.promptID!==o.promptID||BoardNative.taskRoundPromptID(o.promptID,r)!==r.promptID||r.workflowEventID!==bindingsEventID(r.sessionID)||r.reservationID!=='evt_maestro_dispatch_'+hash(r.authorizationID)||r.sessionID!=='ses_maestro_dispatch_'+hash(r.authorizationID)||b.logicalTaskID!=='tsk_'+hash(r.authorizationID))return yield* held('ACCEPTED_WP_LEAF_IDENTITY');
 const bind=BoardNative.cardJournalEntries(x.history).find(e=>e.id===o.bindEventID);if(!bind||bind.event.issueID!==x.issue.id||bind.event.action.kind!=='task-bind'||bind.event.action.taskID!==taskID||bind.event.action.mandateID!==r.mandateID||bind.event.action.sessionID!==r.sessionID||!same(bind.event.action.model,r.model)||bind.event.actor.kind!=='seat'||bind.event.actor.seat!=='maestro'||bind.event.actor.sessionID!==x.parent.id)return yield* held('ACCEPTED_WP_LEAF_BIND_HISTORY');
 const at=BoardNative.projectedProject(x.history.filter(e=>e.seq<=bind.seq)).cards.get(x.issue.id)?.taskRuns?.[taskID];if(!at||at.phase!=='bound'||at.mandateID!==r.mandateID||at.authorizationID!==r.authorizationID||at.reservationID!==r.reservationID||at.sessionID!==r.sessionID)return yield* held('ACCEPTED_WP_LEAF_BIND_HISTORY');
 const placement=BoardNative.taskPlacementOrigin(x.history,x.issue.id,taskID,r);if(!placement||placement.baseSHA!==r.acceptance?.baseSHA||!same(at.placement,r.placement))return yield* held('ACCEPTED_WP_LEAF_PLACEMENT');
 const expectedOrigin={boardProjectID:x.project.id,issueID:x.issue.id,planRevisionID:p.planRef,mandateID:r.mandateID,taskID,definitionHash:r.definitionHash,validationRef:p.validationRef,reviewRef:p.planReviewRef,taskMandateRevision:r.mandateRevision,campaignID:r.campaignID,placement};
 const rr=yield* row(db,r.reservationID),lr=yield* row(db,'evt_maestro_task_bound_'+hash(r.sessionID));if(!rr||rr.aggregate_id!==x.parent.id||rr.type!==EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4)||!lr||lr.aggregate_id!==r.sessionID||lr.type!==EventV2.versionedType(MaestroEvent.Task.Bound.type,1))return yield* held('ACCEPTED_WP_LEAF_RESERVATION');
 const reservation=Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV4.data)(rr.data),logical=Schema.decodeUnknownSync(MaestroEvent.Task.Bound.data)(lr.data),intentHash=hash('backend\0'+r.prompt+'\0'+r.model.providerID+'/'+r.model.id);if(reservation.sessionID!==x.parent.id||reservation.projectID!==x.parent.project_id||reservation.authorizationID!==r.authorizationID||reservation.childSessionID!==r.sessionID||reservation.routedMemberID!=='backend'||reservation.taskIntentHash!==intentHash||!same(reservation.boardOrigin,expectedOrigin)||logical.taskId!==b.logicalTaskID||logical.executionSessionID!==r.sessionID||logical.authoritySessionID!==x.parent.id||logical.projectID!==x.parent.project_id||logical.memberID!=='backend'||logical.source!=='dispatch')return yield* held('ACCEPTED_WP_LEAF_RESERVATION_MISMATCH');return placement
},Effect.catchDefect(()=>Effect.fail(held('ACCEPTED_WP_LEAF_ACQUISITION'))))

type ExactInput={sessionID:string;messageID:string;prompt:Prompt;delivery:string}
type StageOptions=SessionInput.PromptCommitOptions
const staged=new WeakMap<StageOptions,{bound:Bound;input:ExactInput;beforeStage:Effect.Effect<void,RelayWorkflowBinding.Held>}>()
export const isStageOptions=(o:StageOptions|undefined):boolean=>!!o&&staged.has(o)
const activeInput=(bound:Bound,run:TaskRun):ExactInput=>({sessionID:bound.executionSessionID,messageID:BoardNative.taskRoundPromptID(bound.origin.promptID,run),prompt:Prompt.make({text:BoardNative.taskRunPrompt(run)}),delivery:"queue"})
const cursorMatches=(run:TaskRun,view:RelayWorkflowCurrentStep.View)=>
 view.state==='active'&&!view.pending&&!view.human&&(!run.repair||view.position===run.repair.action.cursor.position)&&same({position:view.position,attempt:view.attempt,ledgerSeq:view.ledgerSeq},BoardNative.taskRoundPosition(run,view.position))
const checkQueued=Effect.fn("BoardTaskWorkflowMandate.checkQueued")(function*(db:Db,bound:Bound,input:ExactInput,admissionCommit=false){
 const stored=yield* readTaskBound(db,bound.executionSessionID)
 if(!same(stored,bound)||input.sessionID!==bound.executionSessionID||input.delivery!=="queue")return yield* held("PROMPT_SCOPE_MISMATCH")
 const witness=yield* current(db,bound),run=witness.run,exact=activeInput(bound,run),expected=exact.prompt
 if(!['bound','repair-prepared','queued'].includes(run.phase)||input.messageID!==exact.messageID||witness.child.revert!==null)return yield* held("TRANSCRIPT_NOT_PRISTINE")
 if(!same(Schema.encodeSync(Prompt)(input.prompt),Schema.encodeSync(Prompt)(expected)))return yield* held("PROMPT_BODY_MISMATCH")
 if(run.repair){
  const proof=admissionCommit&&run.phase==='repair-prepared'?taskRoundAdmissionCommit:taskRoundCustody
  const w=yield* proof(db,{sessionID:bound.executionSessionID,promptID:exact.messageID,prompt:BoardNative.taskRunPrompt(run),model:run.model,history:run.repair.history,...(run.phase==='queued'?{admittedSeq:run.admittedSeq}: {})}).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:"WORKFLOW_BOARD_TASK_REPAIR_HISTORY_MISMATCH",detail:e.message})))
  if(run.phase==='queued'&&(!w.q||w.q.id!==run.promptID||w.q.admitted_seq!==run.admittedSeq)||w.q&&w.q.promoted_seq!==null)return yield* held("QUEUED_INPUT_MISMATCH")
 }else{
  const rows=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,bound.executionSessionID)).limit(2).all().pipe(Effect.orDie)
  if(rows.length>1||(run.phase==="queued"&&(rows.length!==1||rows[0]!.id!==run.promptID||rows[0]!.admitted_seq!==run.admittedSeq)))return yield* held("INBOX_MISMATCH")
  if(rows.length){const r=rows[0]!;if(r.id!==bound.origin.promptID||r.delivery!=="queue"||r.wake_requested||r.promoted_seq!==null||r.prompt_context!==null||!same(Schema.encodeSync(Prompt)(Schema.decodeUnknownSync(Prompt)(r.prompt)),Schema.encodeSync(Prompt)(expected)))return yield* held("QUEUED_INPUT_MISMATCH")}
  const message=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,bound.executionSessionID)).limit(1).get().pipe(Effect.orDie)
  if(message)return yield* held("TRANSCRIPT_NOT_PRISTINE")
 }
 return {bound:stored,witness,expected}
})
export const checkStage=Effect.fn("BoardTaskWorkflowMandate.checkStage")(function*(db:Db,input:ExactInput,options:StageOptions|undefined){
 const authority=options?staged.get(options):undefined
 if(!authority||input.sessionID!==authority.input.sessionID||input.messageID!==authority.input.messageID||input.delivery!==authority.input.delivery||!same(Schema.encodeSync(Prompt)(input.prompt),Schema.encodeSync(Prompt)(authority.input.prompt)))return yield* held("HOST_STAGE_CAPABILITY_REQUIRED")
 yield* authority.beforeStage;yield* checkQueued(db,authority.bound,input)
})
/** Physical current-arm evidence authorizes staging only. A repair must also bind the reviewed worktree seed. */
export const authorizeStage=Effect.fn("BoardTaskWorkflowMandate.authorizeStage")(function*(db:Db,bound:Bound,relay:Pick<Relay.Interface,"holder"|"currentStep">,beforeStage?:Effect.Effect<void,RelayWorkflowBinding.Held>){
 const snapshot=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV3.data)(JSON.parse(JSON.stringify(bound)))
 const initial=yield* current(db,snapshot),exact=activeInput(snapshot,initial.run)
 if(initial.run.repair&&!beforeStage)return yield* held("REPAIR_SEED_REQUIRED")
 const physical=beforeStage??Effect.void
 const check=(admissionCommit=false)=>Effect.gen(function*(){
  yield* physical
  const {witness}=yield* checkQueued(db,snapshot,exact,admissionCommit)
  const holder=yield* relay.holder(snapshot.token).pipe(Effect.mapError(()=>held("ARM_HOLDER_MISMATCH")))
  if(Option.getOrUndefined(holder)!==snapshot.executionSessionID)return yield* held("ARM_HOLDER_MISMATCH")
  const view=yield* relay.currentStep(snapshot.token,snapshot.binding,witness.child.directory).pipe(Effect.mapError(()=>held("ARM_CURSOR_MISMATCH")))
  if(!cursorMatches(witness.run,view))return yield* held("ARM_NOT_PRISTINE")
  return {witness,view}
 }).pipe(Effect.catchDefect(()=>Effect.fail(held("ARM_CURSOR_MISMATCH"))))
 const {view}=yield* check()
 const options:StageOptions=Object.freeze({beforeCommit:check(true).pipe(Effect.asVoid,Effect.orDie),beforeReconcile:check().pipe(Effect.asVoid,Effect.orDie)})
 staged.set(options,{bound:snapshot,input:exact,beforeStage:physical})
 return {messageID:SessionMessage.ID.make(exact.messageID),prompt:exact.prompt,options,view}
})

/** Scoped first-turn qualification; the durable queue is the sole admissible input. */
export type RunMode='qualification'|'local-tools'
type RunPermit={readonly mode:RunMode;readonly bound:Bound;readonly view:RelayWorkflowCurrentStep.View;readonly relay:Pick<Relay.Interface,'holder'|'currentStep'>;readonly promptID:string;readonly physical:Effect.Effect<void,RelayWorkflowBinding.Held>;readonly transport:Effect.Effect<void,RelayWorkflowBinding.Held>;readonly beforePromotion?:Effect.Effect<void,RelayWorkflowBinding.Held>}
const runPermits=new WeakMap<Db,Map<string,RunPermit>>()
const runWitness=Effect.fn('BoardTaskWorkflowMandate.runWitness')(function*(db:Db,bound:Bound,replyID?:string,mode:RunMode='qualification'){
 const stored=yield* readTaskBound(db,bound.executionSessionID);if(!same(stored,bound))return yield* held('RUN_BINDING_CHANGED')
 const w=yield* current(db,bound),id=bound.executionSessionID,run=w.run
 if((run.phase!=='queued'&&!(replyID&&run.phase==='turn-recorded'))||!run.placement||!w.plan.taskWorkflowBindings||!run.promptID||run.admittedSeq===undefined||run.workflowEventID!==bindingsEventID(id)||w.child.revert!==null)return yield* held('RUN_PLACEMENT_OR_QUEUE_UNQUALIFIED')
 const history=yield* BoardNative.readProjectJournalEntries(db,Board.ProjectID.make(bound.origin.boardProjectID)),queue=history.filter(r=>r.kind==='card'&&r.event.issueID===bound.origin.issueID&&r.event.commandID===BoardNative.taskRoundCommandID('task-queued',run)&&r.event.action.kind==='task-queued'&&r.event.action.taskID===bound.origin.taskID&&r.event.action.promptID===run.promptID&&r.event.action.admittedSeq===run.admittedSeq&&r.event.action.workflowEventID===run.workflowEventID&&r.event.action.sessionID===id)
 if(queue.length!==1)return yield* held('RUN_QUEUE_CHECKPOINT_MISSING')
 if(run.repair){
  const prompt=BoardNative.taskRunPrompt(run),promptID=BoardNative.taskRoundPromptID(bound.origin.promptID,run)
  if(run.promptID!==promptID)return yield* held('RUN_REPAIR_INPUT_MISMATCH')
  const round=yield* taskRoundCustody(db,{sessionID:id,promptID,prompt,model:run.model,history:run.repair.history,admittedSeq:run.admittedSeq}).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_REPAIR_HISTORY_MISMATCH',detail:e.message})))
  const q=round.q
  if(!q)return yield* held('RUN_REPAIR_INBOX_MISSING')
  if(q.promoted_seq!==null){
   const proofInput={sessionID:id,promptID,admittedSeq:q.admitted_seq,prompt,model:run.model,history:run.repair.history}
   if(replyID){
    const receipt=yield* BoardNative.taskLocalTurnProof(db,proofInput).pipe(Effect.mapError(()=>held('RUN_REPAIR_TURN_PROOF')))
    if(receipt.replyID!==replyID)return yield* held('RUN_REPAIR_REPLY_MISMATCH')
   }else yield* BoardNative.taskLocalTranscript(db,proofInput,false).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_LOCAL_CONTINUATION_PROOF',detail:e.message})))
  }
  return {...w,bound,queueEventID:queue[0]!.id,promptID:q.id,promoted:q.promoted_seq!==null,firstRepairDispatch:!round.attempts.some(a=>a.phase==='settled')}
 }

 const rows=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,id)).limit(2).all().pipe(Effect.orDie),q=rows[0],encoded=Schema.encodeSync(Prompt)(Prompt.make({text:run.prompt}))
 if(rows.length!==1||!q||q.id!==run.promptID||q.admitted_seq!==run.admittedSeq||q.delivery!=='queue'||q.wake_requested||q.prompt_context!==null||!same(q.prompt,encoded))return yield* held('RUN_INBOX_CHANGED')
 const durable=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,id),eq(EventV2.EventTable.seq,q.admitted_seq),eq(EventV2.EventTable.type,EventV2.versionedType(SessionEvent.PromptAdmitted.type,1)))).get().pipe(Effect.orDie)
 if(!durable)return yield* held('RUN_ADMISSION_MISSING');const admitted=Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(durable.data)
 if(admitted.sessionID!==id||admitted.messageID!==q.id||admitted.delivery!=='queue'||admitted.promptContext!==undefined||!same(Schema.encodeSync(Prompt)(admitted.prompt),encoded))return yield* held('RUN_ADMISSION_CHANGED')
 const messages=yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id,id)).orderBy(SessionMessageTable.seq).limit(3).all().pipe(Effect.orDie)
 if(q.promoted_seq===null){if(messages.length)return yield* held('RUN_TRANSCRIPT_NOT_PRISTINE')}
 else{
  if((mode==='qualification'&&messages.length!==(replyID?2:1))||!messages[0]||messages[0]!.type!=='user'||messages[0]!.id!==q.id||messages[0]!.seq!==q.promoted_seq||(replyID&&(messages[1]!.type!=='assistant'||messages[1]!.id!==replyID)))return yield* held('RUN_PROMOTION_CHANGED')
  const u=Schema.decodeUnknownSync(SessionMessage.User)({...messages[0]!.data,id:messages[0]!.id,type:'user'})
  if(!same(Schema.encodeSync(Prompt)(Prompt.fromUserMessage(u)),encoded)||u.promptContext!==undefined)return yield* held('RUN_USER_PROJECTION_CHANGED')
  const event=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,id),eq(EventV2.EventTable.seq,q.promoted_seq),eq(EventV2.EventTable.type,EventV2.versionedType(SessionEvent.Prompted.type,1)))).get().pipe(Effect.orDie)
  if(!event)return yield* held('RUN_PROMOTION_MISSING');const p=Schema.decodeUnknownSync(SessionEvent.Prompted.data)(event.data)
  if(p.sessionID!==id||p.messageID!==q.id||p.delivery!=='queue'||p.promptContext!==undefined||!same(Schema.encodeSync(Prompt)(p.prompt),encoded))return yield* held('RUN_PROMOTION_CHANGED')
  if(mode==='local-tools'&&!replyID)yield* BoardNative.taskLocalTranscript(db,{sessionID:id,promptID:q.id,admittedSeq:q.admitted_seq,prompt:run.prompt,model:run.model},false).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_LOCAL_CONTINUATION_PROOF',detail:e.message})))
 }
 return {...w,bound,queueEventID:queue[0]!.id,promptID:q.id,promoted:q.promoted_seq!==null,firstRepairDispatch:false}
},Effect.catchDefect(()=>Effect.fail(held('RUN_EVIDENCE_ACQUISITION'))))
export const verifyRecordedInput=Effect.fnUntraced(function*(db:Db,bound:Bound,replyID:string){const w=yield* runWitness(db,bound,replyID);if(!w.promoted)return yield* held('RUN_PROMOTION_MISSING');return w})
const runView=Effect.fnUntraced(function*(relay:RunPermit['relay'],bound:Bound,directory:string,run:TaskRun){
 const holder=yield* relay.holder(bound.token).pipe(Effect.mapError(()=>held('RUN_ARM_HOLDER')));if(Option.getOrUndefined(holder)!==bound.executionSessionID)return yield* held('RUN_ARM_HOLDER')
 const view=yield* relay.currentStep(bound.token,bound.binding,directory).pipe(Effect.mapError(()=>held('RUN_ARM_CURSOR')))
 if(!cursorMatches(run,view))return yield* held('RUN_ARM_NOT_PRISTINE')
 return view
})
export const withRun=<A,E,R>(db:Db,bound:Bound,relay:RunPermit['relay'],physical:RunPermit['physical'],work:Effect.Effect<A,E,R>,mode:RunMode='qualification',transport=physical,beforePromotion?:Effect.Effect<void,RelayWorkflowBinding.Held>)=>Effect.acquireUseRelease(Effect.gen(function*(){
 const snapshot=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV3.data)(JSON.parse(JSON.stringify(bound))),w=yield* runWitness(db,snapshot,undefined,mode)
 if(w.promoted)return yield* held('RUN_OUTCOME_UNKNOWN')
 if(w.run.repair&&(!beforePromotion||mode!=='local-tools'))return yield* held('RUN_REPAIR_SEED_REQUIRED')
 if(beforePromotion)yield* beforePromotion
 yield* physical;const view=yield* runView(relay,snapshot,w.child.directory,w.run)
 let map=runPermits.get(db);if(!map){map=new Map();runPermits.set(db,map)}
 if(map.has(snapshot.executionSessionID))return yield* held('RUN_BUSY')
 const permit:RunPermit=Object.freeze({bound:snapshot,view,relay,physical,mode,transport,promptID:w.promptID,beforePromotion});map.set(snapshot.executionSessionID,permit);return {map,permit}
}),()=>work,({map,permit})=>Effect.sync(()=>{if(map.get(permit.bound.executionSessionID)===permit)map.delete(permit.bound.executionSessionID)}))
export const checkRun=Effect.fn('BoardTaskWorkflowMandate.checkRun')(function*(db:Db,id:string){
 const permit=runPermits.get(db)?.get(id);if(!permit)return yield* held('RUN_HOST_REQUIRED')
 const w=yield* runWitness(db,permit.bound,undefined,permit.mode)
 if(w.promptID!==permit.promptID)return yield* held('RUN_GENERATION_CHANGED')
 // The reviewed seed remains exact through promotion and the first provider admission.
 if(permit.beforePromotion&&(!w.promoted||w.firstRepairDispatch))yield* permit.beforePromotion
 yield* permit.physical
 const view=yield* runView(permit.relay,permit.bound,w.child.directory,w.run);if(!same(view,permit.view))return yield* held('RUN_CURSOR_CHANGED')
 return {...w,mode:permit.mode,current:{token:permit.bound.token,binding:permit.bound.binding,view}}
})
export const checkPromoted=Effect.fnUntraced(function*(db:Db,id:string){const w=yield* checkRun(db,id);if(!w.promoted)return yield* held('RUN_PROMOTION_MISSING');return w})

export const checkTransport=Effect.fnUntraced(function*(db:Db,id:string){const permit=runPermits.get(db)?.get(id);if(!permit)return yield* held('RUN_HOST_REQUIRED');yield* permit.transport;const w=yield* checkPromoted(db,id);if(w.plan.taskWorkflowBindings&&!BoardNative.activeOwnerWPPolicyPin(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,Board.ProjectID.make(permit.bound.origin.boardProjectID))),Board.IssueID.make(permit.bound.origin.issueID),w.plan.wpAcceptancePin))return yield* held('WP_POLICY_PIN_STALE');return w})
export const checkLocalTool=Effect.fnUntraced(function*(db:Db,id:string,name:string){
 const permit=runPermits.get(db)?.get(id)
 if(!permit||permit.mode!=='local-tools'||!(BoardNative.taskQualifiedLocalTools as readonly string[]).includes(name))return yield* held('RUN_LOCAL_TOOL_UNQUALIFIED')
 const w=yield* current(db,permit.bound);if(w.run.phase!=='queued')return yield* held('RUN_SCOPE_CHANGED')
 const run=w.run,promptID=BoardNative.taskRoundPromptID(permit.bound.origin.promptID,run),prompt=BoardNative.taskRunPrompt(run)
 if(promptID!==permit.promptID||run.promptID!==promptID)return yield* held('RUN_GENERATION_CHANGED')
 if(run.repair){
  const round=yield* taskRoundCustody(db,{sessionID:id,promptID,prompt,model:run.model,history:run.repair.history,admittedSeq:run.admittedSeq}).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_REPAIR_HISTORY_MISMATCH',detail:e.message})))
  if(!round.q||round.q.promoted_seq===null)return yield* held('RUN_PROMOTION_MISSING')
 }else{
  const q=yield* SessionInput.find(db,permit.bound.origin.promptID);if(!q||q.sessionID!==id||q.promotedSeq===undefined||q.admittedSeq!==run.admittedSeq||q.delivery!=='queue'||!same(Schema.encodeSync(Prompt)(q.prompt),Schema.encodeSync(Prompt)(Prompt.make({text:run.prompt}))))return yield* held('RUN_INPUT_CHANGED')
  const users=yield* db.select().from(SessionMessageTable).where(and(eq(SessionMessageTable.session_id,q.sessionID),eq(SessionMessageTable.type,'user'))).limit(2).all().pipe(Effect.orDie)
  if(users.length!==1||users[0]!.id!==q.id||users[0]!.seq!==q.promotedSeq)return yield* held('RUN_USER_CHANGED')
 }
 yield* permit.physical;const view=yield* runView(permit.relay,permit.bound,w.child.directory,run);if(!same(view,permit.view))return yield* held('RUN_CURSOR_CHANGED')
 yield* current(db,permit.bound)
})

// Only a host holding this exact current Task proof can mutate its reserved native Relay arm.
export const GradeCapability=Context.Reference<object|undefined>('@orchestra/BoardTaskGradeCapability',{defaultValue:()=>undefined})
const gradeCapabilities=new WeakMap<object,{db:Db;bound:Bound;settlement:RelayArm.WorkflowSettlement;verdict:'APPROVE'|'FIX_FIRST';guard:Effect.Effect<void,RelayWorkflowBinding.Held>}>()
const gradeAuthority=Effect.fnUntraced(function*(x:{db:Db;bound:Bound;settlement:RelayArm.WorkflowSettlement;verdict:'APPROVE'|'FIX_FIRST';guard:Effect.Effect<void,RelayWorkflowBinding.Held>}){
 const w=yield* current(x.db,x.bound),r=w.run
 if(r.phase!=='review-recorded'||!r.reviewResult||r.reviewResult.verdict!==x.verdict||!same(r.reviewResult.settlement,x.settlement))return yield* held('GRADE_SCOPE_CHANGED')
 const proof=yield* BoardNative.taskReviewNativeProof(x.db,r.reviewResult.reviewReceiptID).pipe(Effect.mapError(()=>held('GRADE_REVIEW_PROOF_CHANGED')))
 if(!same(proof,r.reviewResult.receipt))return yield* held('GRADE_REVIEW_PROOF_CHANGED')
 yield* x.guard
})
const withGradeVerdict=<A,E,R>(db:Db,bound:Bound,settlement:RelayArm.WorkflowSettlement,guard:Effect.Effect<void,RelayWorkflowBinding.Held>,operation:Effect.Effect<A,E,R>,verdict:'APPROVE'|'FIX_FIRST')=>Effect.gen(function*(){
 const scope={db,bound:Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV3.data)(JSON.parse(JSON.stringify(bound))),settlement:Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)(JSON.parse(JSON.stringify(settlement))),guard,verdict},cap={};yield* gradeAuthority(scope);gradeCapabilities.set(cap,scope)
 return yield* operation.pipe(Effect.provideService(GradeCapability,cap),Effect.ensuring(Effect.sync(()=>{gradeCapabilities.delete(cap)})))
})
export const withGrade=<A,E,R>(db:Db,bound:Bound,settlement:RelayArm.WorkflowSettlement,guard:Effect.Effect<void,RelayWorkflowBinding.Held>,operation:Effect.Effect<A,E,R>)=>withGradeVerdict(db,bound,settlement,guard,operation,'APPROVE')
/** Host-only negative grade consumes the existing Relay retry budget; never grants acceptance. */
export const withRepairGrade=<A,E,R>(db:Db,bound:Bound,settlement:RelayArm.WorkflowSettlement,guard:Effect.Effect<void,RelayWorkflowBinding.Held>,operation:Effect.Effect<A,E,R>)=>withGradeVerdict(db,bound,settlement,guard,operation,'FIX_FIRST')
export const requireGrade=Effect.fnUntraced(function*(input:{token:RelayArm.Token;binding:RelayArm.WorkflowBinding;settlement:RelayArm.WorkflowSettlement|RelayArm.WorkflowApproval;agentID?:string}){
 if(!input.token.startsWith('board-task-'))return
 const cap=yield* GradeCapability,scope=cap?gradeCapabilities.get(cap):undefined
 if(!scope||scope.bound.token!==input.token||input.agentID!==scope.bound.executionSessionID||!same(scope.bound.binding,input.binding)||!same(scope.settlement,input.settlement))return yield* held('GRADE_CAPABILITY_REQUIRED')
 yield* gradeAuthority(scope)
})

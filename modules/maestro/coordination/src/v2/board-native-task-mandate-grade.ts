import {isDeepStrictEqual as same} from "node:util"

import {FSUtil} from '@orchestra/core/fs-util'

import {Flock} from '@orchestra/core/util/flock'

import {WorkflowReviewV2} from './workflow/review'

import {BoardNativePackage} from './board-native-package'

import {createHash} from "node:crypto"

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {Relay} from "@orchestra/core/relay"

import type {RelayArm} from '@orchestra/schema/relay-arm'

import type {PermissionV2} from '@orchestra/core/permission'

import {AppProcess} from '@orchestra/core/process'

import {ToolSafety} from '@orchestra/core/tool-safety'

import {WorkflowSettlementV2} from './workflow/settlement'

import {SessionExecution} from "@orchestra/core/session/execution"

import {RelayWorkflowBinding} from "@orchestra/core/relay-workflow-binding"

import {BoardTaskWorkflowMandate} from "@orchestra/core/board/task-workflow-mandate"

import {BoardNative} from "@orchestra/core/board/native"

import {SessionV2,SessionInput,type SessionSubagentModels} from "@orchestra/core/session"

import {Board as BoardSchema,type Writer} from "@orchestra/schema/board"

import type { CandidateServices } from "./board-native-task-mandate-candidate"

import { grant } from "./board-native-task-mandate-grant"
import type { ReservationInput } from "./board-native-task-mandate-grant"

import { readTaskReviewCheckpoint } from "./board-native-task-mandate-review"

import { refuse, noResult, boardRefused } from "./board-native-task-mandate-context"



// Internal one-step signed grade qualifier. A grade is not official Task acceptance.
export type TaskGradeReadServices=CandidateServices&{execution:Pick<SessionExecution.Interface,'exclusive'>;relay:Pick<Relay.Interface,'holder'|'currentStep'|'settledReceipt'>;publication:RelayWorkflowBinding.PublicationPort}

type TaskGradeLivePorts={relay:Pick<Relay.Interface,'transition'>;permission:Pick<PermissionV2.Interface,'evaluate'>;processes:AppProcess.Interface}

type TaskGradeServices=TaskGradeReadServices&TaskGradeLivePorts&{relay:TaskGradeReadServices['relay']&TaskGradeLivePorts['relay']}

export const gradeHeld=(e:unknown)=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_GRADE_HELD',detail:e instanceof Error?e.message:String(e)})

export const gradeProofFromSigned=(signed:Effect.Success<ReturnType<NonNullable<Relay.Interface['settledReceipt']>>>)=>Schema.decodeUnknownSync(BoardSchema.NativeTaskGradeProof)({anchor:signed.anchor,evaluation:signed.evaluation,checklist:signed.checklist.map(x=>({seq:x.seq,h:x.h,item:x.item,verdict:x.verdict,graded_by:x.graded_by,oracle:x.oracle,...(x.host_check!==undefined?{host_check:x.host_check}:{}),...(x.event_id!==undefined?{event_id:x.event_id}:{}),...(x.revision!==undefined?{revision:x.revision}:{})}))})

const resolveTaskGrade=Effect.fn('BoardNativeTaskMandate.resolveTaskGrade')(function*(s:TaskGradeReadServices,input:ReservationInput&{reviewReceiptID:string},live?:TaskGradeLivePorts,before?:Effect.Effect<void,RelayWorkflowBinding.Held>,repair?:{reviewEventID:string;expectedTaskRevision:number}){
 const verdict=repair?'FIX_FIRST' as const:'APPROVE' as const
 const read=Effect.gen(function*(){
  if(before)yield* before.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
  const checked=yield* readTaskReviewCheckpoint(s,input,'settlement'),{c,v,action,frozen}=checked,r=c.r
  if((r.phase!=='review-recorded'&&r.phase!=='grade-recorded')||!r.reviewResult||action.verdict!==verdict)return yield* refuse('Exact recorded Task review verdict required')
  if(repair&&(r.phase!=='review-recorded'||r.revision!==repair.expectedTaskRevision||r.reviewResultRevision!==repair.expectedTaskRevision||r.reviewBlocked||!checked.review.findings.length))return yield* refuse('Current FIX_FIRST review and expected Task revision required')
  // Refuse an over-envelope feedback prompt before spending the arm's retry. The ledger sequence
  // will be supplied by the signed settlement; use its maximum representable size for this check.
  if(repair)yield* Effect.try({try:()=>BoardNative.taskRepairPrompt(r.prompt,frozen.receipt,input.reviewReceiptID,checked.review.findings,{position:action.settlement.expected.position,attempt:action.settlement.expected.attempt+1,ledgerSeq:Number.MAX_SAFE_INTEGER}),catch:()=>refuse('Exact FIX_FIRST findings exceed the Task prompt envelope')})

  // Only frozen tracked input is qualified here; ignored dependencies require a separately verified grant.
  const ignored=yield* WorkflowReviewV2.literalGit(s.atlas.git).run(['ls-files','--others','--ignored','--exclude-standard','-z'],{cwd:c.p.directory})
  if(ignored.exitCode!==0||ignored.truncated||ignored.stdout.length)return yield* refuse('Unreviewed ignored Task inputs require a verified dependency grant')
  const rows=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(e=>e.event.issueID===v.issue.id&&e.event.commandID===checked.commandID&&e.event.action.kind==='task-review-recorded'&&same(e.event.action,action))
  if(rows.length!==1||(repair&&rows[0]!.id!==repair.reviewEventID))return yield* refuse('Exact Task review checkpoint absent')
  const bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,action.sessionID).pipe(Effect.mapError(e=>refuse(e.reason)))
  const plan=yield* RelayWorkflowBinding.revalidate(s.publication,bound.binding.definition).pipe(Effect.mapError(e=>refuse(e.reason)))
  // Bound task parameters are data, never permission to alter the native launcher/toolchain or credential environment.
  if(Object.keys(bound.binding.definition.parameters).some(k=>/^(?:PATH|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TMPDIR|TMP|TEMP|(?:XDG|CARGO|RUSTUP|BUN|NODE|LD|DYLD|GIT|PYTHON|RUBY|PERL|NPM|PIP|UV|GO)[_A-Z0-9]*|BASH_ENV|ENV|SHELLOPTS|BASHOPTS)$/i.test(k)))return yield* refuse('Task grade parameters may not grant operational environment')
  const wp=plan.sprint.work_packages[0],controls=wp?.checklist??[],pkg=controls.filter(x=>x.host_check==='package-verification'),cold=controls.filter(x=>x.host_check==='cold-review')
  if(plan.sprint.work_packages.length!==1||!wp||(wp.kind!==undefined&&wp.kind!=='execute')||pkg.length!==1||cold.length!==1||new Set(controls.map(x=>x.id)).size!==controls.length||controls.some(x=>x.host_check?x.host_check!=='cold-review'&&x.host_check!=='package-verification':typeof x.cmd!=='string'||!x.cmd.trim()||x.cmd.includes('\0')||!!x.judge||!!x.diff||!!x.context||!!x.paths?.length)||!same(plan.definition,bound.binding.definition))return yield* refuse('Only exact one-step deterministic native terminal Task grade is qualified')
  return {checked,bound,wp:wp.id,pkg:pkg[0]!.id,cold:cold[0]!.id,controls,reviewEventID:rows[0]!.id}
 })
 const first=yield* read,id=first.bound.executionSessionID,p=first.checked.c.p,settlement=first.checked.action.settlement,token=first.bound.token,binding=first.bound.binding
 const packageScope=BoardNative.packageObservationScope(first.bound,first.checked.frozen.eventID,first.checked.frozen.receipt,input.reviewReceiptID,settlement)
 const readSigned=s.relay.settledReceipt
 if(!readSigned)return yield* refuse('Native signed settlement reader unavailable')
 const acquired=yield* s.execution.exclusive(id,Effect.scoped(Flock.exclusive('board-task-artifact:'+p.commonDirectory+':'+first.checked.frozen.receipt.artifactRef).pipe(Effect.mapError(()=>refuse('Task artifact lock unavailable')),Effect.andThen(Effect.gen(function*(){
  const guard=Effect.gen(function*(){const now=yield* read;if(!same(now.checked.action,first.checked.action)||!same(now.checked.frozen,first.checked.frozen)||!same(now.checked.c.p,p)||!same(now.bound,first.bound)||now.wp!==first.wp||now.pkg!==first.pkg||now.cold!==first.cold||!same(now.controls,first.controls)||now.reviewEventID!==first.reviewEventID)return yield* refuse('Task review/grade authority changed');return now}).pipe(Effect.mapError(gradeHeld))
  yield* guard
  const view=yield* s.relay.currentStep(token,binding,p.directory).pipe(Effect.mapError(gradeHeld))
  if(view.wp!==first.wp||view.position!==settlement.expected.position||view.human||(view.pending&&(!same(view.pending.binding,binding)||!same(view.pending.settlement,settlement))))return yield* refuse('Exact Task grade cursor differs')
  let prepared:{outcome:WorkflowSettlementV2.Outcome;eventID?:string}|undefined,evaluated:RelayArm.Evaluation|undefined
  const host={projectID:first.checked.v.parent.projectID,sessionID:first.checked.v.parent.id}
  if(live&&first.checked.c.r.phase==='review-recorded'&&(view.pending||(view.state==='active'&&view.attempt===settlement.expected.attempt&&view.ledgerSeq===settlement.expected.ledgerSeq))){
   const profile:ToolSafety.Profile={requireSandbox:true,writeRoots:[],sandbox:{enabled:true,scratch:true,unconfinedFallback:false,allowedDomains:[],readRoots:[p.directory],denyPaths:[p.commonDirectory],readyPinned:true}}
   const commandPermit=(program:string)=>Effect.gen(function*(){
    for(const sessionID of [first.checked.v.parent.id,id]){
     if((yield* live.permission.evaluate({sessionID,action:'bash',resources:[program],metadata:{completionCheck:true}}))!=='allow')return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_COMMAND_PERMISSION_UNAVAILABLE'})
    }
   }).pipe(Effect.mapError(gradeHeld))
   const nativePermit=(x:{program:string;cwd:string;env:Readonly<Record<string,string>>})=>Effect.gen(function*(){
    if(x.cwd!==p.directory||!same(x.env,binding.definition.parameters)||!first.controls.some(c=>!c.host_check&&c.cmd===x.program))return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_COMMAND_SCOPE_MISMATCH'})
    yield* guard;yield* commandPermit(x.program)
   })
   evaluated=yield* (repair?BoardTaskWorkflowMandate.withRepairGrade:BoardTaskWorkflowMandate.withGrade)(s.db,first.bound,settlement,guard.pipe(Effect.asVoid),live.relay.transition({token,binding,settlement,agentID:id,revalidate:()=>guard.pipe(Effect.asVoid),prepare:()=>Effect.gen(function*(){
    yield* guard
    for(const control of first.controls)if(!control.host_check)yield* commandPermit(control.cmd!)
    const authorize=(command:string)=>Effect.gen(function*(){const request={sessionID:first.checked.v.parent.id,action:'bash',resources:[command],metadata:{completionCheck:true}};if((yield* live.permission.evaluate(request))!=='allow')return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_PERMISSION_UNAVAILABLE'})})
    const verified=yield* WorkflowSettlementV2.verification(p.directory,authorize,{profile,projectID:host.projectID}).pipe(Effect.provideService(FSUtil.Service,s.atlas.fs),Effect.provideService(AppProcess.Service,live.processes),Effect.mapError(gradeHeld))
    if(verified.outcome.status!=='pass'&&verified.outcome.status!=='fail')return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_EVIDENCE_UNAVAILABLE',detail:verified.reason??verified.outcome.status})
    yield* guard
    if(verified.outcome.status==='pass'){
      if(!verified.report)return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_CASE_EVIDENCE_UNAVAILABLE'})
      const observed=yield* BoardNativePackage.record({db:s.db,events:s.events,git:s.atlas.git},first.bound,packageScope,p.directory,verified.report,repair?'repair':'approval');prepared={outcome:verified.outcome,eventID:observed.id}
    }else prepared={outcome:verified.outcome};yield* guard

   }),hostChecks:new Map([
    ['package-verification',(x:RelayArm.HostCheckInput)=>WorkflowSettlementV2.adapt(guard.pipe(Effect.andThen(Effect.suspend(()=>prepared?Effect.succeed(prepared.outcome):Effect.fail(new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_EVIDENCE_MISSING'}))))),host,prepared?.eventID)(x)],
    ['cold-review',WorkflowSettlementV2.adapt(guard.pipe(Effect.as(repair?{status:'fail' as const,exitCode:1}:{status:'pass' as const,exitCode:0})),host,input.reviewReceiptID)]
   ])}).pipe(Effect.provideService(Relay.NativeGatePermit,nativePermit),Effect.provideService(ToolSafety.RuntimeProfile,profile),Effect.provideService(ToolSafety.NativeContext,{directory:p.directory,projectID:host.projectID}),Effect.mapError(gradeHeld)))
  }
  yield* guard
  const signed=yield* readSigned({token,binding,settlement,worktree:p.directory}).pipe(Effect.mapError(gradeHeld)),e=signed.evaluation
  if(evaluated&&!same(evaluated,e))return yield* refuse('Native signed grade differs')
  if(e.wp!==first.wp||!e.capture?.complete||e.capture.results.length!==2)return yield* refuse('Native mandatory host capture absent')
  yield* WorkflowSettlementV2.requireReviewCapture(e,[first.cold],{codeReviewID:input.reviewReceiptID,verdict,candidate:{projectID:host.projectID,authoritySessionID:host.sessionID,base:p.baseSHA}})
  const packageResults=e.capture.results.filter(x=>x.name===first.pkg),pr=packageResults[0]
  if(packageResults.length!==1||!pr||!['pass','fail'].includes(pr.status)||pr.provenance.source!=='host-check'||pr.provenance.projectID!==host.projectID||pr.provenance.sessionID!==host.sessionID||pr.provenance.revision!==p.baseSHA||pr.provenance.revisionKind!=='git'||!pr.provenance.eventID)return yield* refuse('Native package verification evidence differs')
  if(pr.provenance.eventID.startsWith('evt_board_package_')){if(pr.status!=='pass')return yield* refuse('Package observation must attest passing report');yield* BoardNative.readPackageObservation(s.db,pr.provenance.eventID,packageScope).pipe(Effect.mapError(e=>refuse(e.message)));if(prepared?.eventID&&prepared.eventID!==pr.provenance.eventID)return yield* refuse('Signed package observation differs')}else if(prepared?.outcome.status==='pass'||(repair&&pr.status==='pass'))return yield* refuse('Passing named package observation missing from signed evaluation')
  if(signed.checklist.length!==first.controls.length)return yield* refuse('Native checklist evidence incomplete')
  for(const control of first.controls){
   const rows=signed.checklist.filter(x=>x.item===control.id),row=rows[0],oracle=createHash('sha256').update(control.host_check?'host_check:'+control.host_check:control.cmd!,'utf8').digest('hex')
   if(rows.length!==1||!row||row.graded_by!=='deterministic'||row.oracle!==oracle||row.verdict!==(e.failing.includes(control.id)?'fail':'pass'))return yield* refuse('Native deterministic checklist evidence differs')
   if(control.host_check){
    const capture=e.capture.results.find(x=>x.name===control.id)
    if(!capture||row.host_check!==control.host_check||row.event_id!==capture.provenance.eventID||row.revision!==capture.provenance.revision)return yield* refuse('Native host checklist evidence differs')
   }else if(row.host_check!==undefined||row.event_id!==undefined)return yield* refuse('Native command checklist provenance differs')
  }
  const gradeProof=gradeProofFromSigned(signed)
  if(!(repair?BoardNative.taskRepairProofValid:BoardNative.taskGradeProofValid)(gradeProof,first.checked.c.r,host.sessionID,host.projectID))return yield* refuse('Exact signed Task grade proof shape differs')
  if(first.checked.c.r.phase==='grade-recorded'&&!same(first.checked.c.r.gradeResult?.proof,gradeProof))return yield* refuse('Recorded Task grade proof differs')
  if(!repair&&e.outcome==='complete'&&!e.failing.length&&pr.status==='pass'&&signed.view.state==='complete')return {status:'signed-terminal-grade-not-accepted' as const,evaluation:e,anchor:signed.anchor,reviewEventID:first.reviewEventID,reviewReceiptID:input.reviewReceiptID,proof:gradeProof,witness:signed}
  if(e.outcome==='gate-fail'&&e.failing.length&&(!repair||e.failing.includes(first.cold))&&signed.view.state==='active'&&!signed.view.pending&&!signed.view.human&&signed.view.position===settlement.expected.position&&signed.view.attempt===settlement.expected.attempt+1&&signed.view.ledgerSeq===e.ledgerSeq)return {status:'signed-grade-failed-not-accepted' as const,evaluation:e,anchor:signed.anchor,reviewEventID:first.reviewEventID,reviewReceiptID:input.reviewReceiptID,proof:gradeProof,witness:signed}
  return yield* refuse('No qualified signed terminal Task grade')
 })))),{discardPending:false}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(Option.isNone(acquired))return yield* refuse('Task execution busy')
 const {witness,...result}=acquired.value;return {result,checked:first.checked,witness}
})

export const gradeTaskReview=(s:TaskGradeServices,input:ReservationInput&{reviewReceiptID:string},before?:Effect.Effect<void,RelayWorkflowBinding.Held>)=>resolveTaskGrade(s,input,{relay:s.relay,permission:s.permission,processes:s.processes},before).pipe(Effect.map(x=>x.result))

// This checkpoint consumes only a read-only verified existing signed grade; never performs a grade.
export const recordTaskGrade=Effect.fn('BoardNativeTaskMandate.recordTaskGrade')(function*(s:TaskGradeReadServices,input:ReservationInput&{reviewReceiptID:string}){
 const read=Effect.gen(function*(){
  const x=yield* resolveTaskGrade(s,input),{checked,result}=x,{c,v,frozen}=checked,r=c.r
  if(r.phase!=='review-recorded'&&r.phase!=='grade-recorded')return yield* refuse('Exact Task grade phase required')
  const action={kind:'task-grade-recorded' as const,taskID:input.taskID,expectedTaskRevision:r.phase==='grade-recorded'?r.gradeResultRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID!),candidateEventID:frozen.eventID,reviewEventID:result.reviewEventID,reviewReceiptID:input.reviewReceiptID,settlement:checked.action.settlement,proof:result.proof}
  if(r.gradeResult&&(r.gradeResult.candidateEventID!==action.candidateEventID||r.gradeResult.reviewEventID!==action.reviewEventID||r.gradeResult.reviewReceiptID!==action.reviewReceiptID||!same(r.gradeResult.settlement,action.settlement)||!same(r.gradeResult.proof,action.proof)))return yield* refuse('Recorded Task grade differs')
  return {c,v,action,witness:x.witness,commandID:BoardNative.taskRoundCommandID('task-grade-recorded',r)}
 })
 const first=yield* read
 if(first.c.r.phase!=='grade-recorded'){
  const state=yield* s.board.nativeCommandWithHost({project:first.v.project.key,number:first.v.issue.number,commandID:first.commandID,expectedRevision:first.v.state.revision,action:first.action},first.c.g.d.writer,{verify:noResult,taskGradeWitness:first.witness,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* read;if(!same(now.action,first.action)||!same(req.action,now.action)||req.commandID!==now.commandID||!same(actor,now.c.g.d.writer))return yield* refuse('Task signed grade changed');return now.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='grade-recorded')return yield* refuse('Task signed grade checkpoint absent')
 }
 const rows=(yield* BoardNative.readJournalEntries(s.db,first.v.project.id)).filter(e=>e.event.issueID===first.v.issue.id&&e.event.commandID===first.commandID&&e.event.action.kind==='task-grade-recorded'&&same(e.event.action,first.action));if(rows.length!==1)return yield* refuse('Exact Task signed grade checkpoint missing')
 return {eventID:rows[0]!.id,proof:first.action.proof,status:'grade-recorded-not-accepted' as const}
})


// A signed negative grade consumes one retry in the existing Relay arm. This checkpoint does not
// wake the executor or grant another mandate. On an uncertain acknowledgement read the exact
// existing round/receipt instead of settling the failure again.
export const prepareTaskRepair=Effect.fn('BoardNativeTaskMandate.prepareTaskRepair')(function*(s:TaskGradeServices,input:ReservationInput&{reviewReceiptID:string;reviewEventID:string;expectedTaskRevision:number},before?:Effect.Effect<void,RelayWorkflowBinding.Held>){
 if(before)yield* before.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
 const g=yield* grant(s,input,true),v=g.d.v,r=v.state.taskRuns?.[input.taskID]
 if(!r||!r.sessionID||r.mandateID!==input.mandateID)return yield* refuse('Exact Task repair scope required')
 const prior=r.repair?.action
 if(prior?.reviewEventID===input.reviewEventID){
  if(prior.reviewReceiptID!==input.reviewReceiptID||prior.expectedTaskRevision!==input.expectedTaskRevision||
    (r.phase!=='repair-prepared'&&r.phase!=='queued'))return yield* refuse('Task repair acknowledgement is stale or differs')
  const rows=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(e=>e.event.issueID===v.issue.id&&e.event.action.kind==='task-repair-prepared'&&same(e.event.action,prior)&&e.event.actor.kind==='seat'&&e.event.actor.seat==='maestro'&&e.event.actor.sessionID===v.parent.id)
  if(rows.length!==1||r.repair!.revision!==prior.expectedTaskRevision+1)return yield* refuse('Exact retained Task repair checkpoint missing')
  return {state:v.state,eventID:rows[0]!.id,action:prior,replayed:true}
 }
 const inputCheckpoint={reviewEventID:input.reviewEventID,expectedTaskRevision:input.expectedTaskRevision}
 const read=Effect.gen(function*(){
  const x=yield* resolveTaskGrade(s,input,undefined,before,inputCheckpoint),{checked,result}=x,{c,v,frozen}=checked,r=c.r
  if(r.phase!=='review-recorded'||r.reviewResult?.verdict!=='FIX_FIRST'||r.revision!==input.expectedTaskRevision||result.status!=='signed-grade-failed-not-accepted'||result.reviewEventID!==input.reviewEventID)return yield* refuse('A signed FIX_FIRST retry in the same arm is required')
  const cursor={position:checked.action.settlement.expected.position,attempt:checked.action.settlement.expected.attempt+1,ledgerSeq:result.evaluation.ledgerSeq}
  const action={kind:'task-repair-prepared' as const,taskID:input.taskID,expectedTaskRevision:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID!),candidateEventID:frozen.eventID,reviewEventID:input.reviewEventID,reviewReceiptID:input.reviewReceiptID,settlement:checked.action.settlement,proof:result.proof,cursor,prompt:BoardNative.taskRepairPrompt(r.prompt,frozen.receipt,input.reviewReceiptID,checked.review.findings,cursor)}
  return {c,v,action,witness:x.witness,commandID:BoardNative.taskRoundCommandID('task-repair-prepared',r)}
 })
 // If a prior invocation settled the grade but did not record the Board checkpoint,
 // resolveTaskGrade observes the actual signed ledger and does not repeat the transition.
 yield* resolveTaskGrade(s,input,{relay:s.relay,permission:s.permission,processes:s.processes},before,inputCheckpoint)
 const first=yield* read
 const state=yield* s.board.nativeCommandWithHost({project:first.v.project.key,number:first.v.issue.number,commandID:first.commandID,expectedRevision:first.v.state.revision,action:first.action},first.c.g.d.writer,{verify:noResult,taskGradeWitness:first.witness,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* read;if(!same(now.action,first.action)||!same(req.action,now.action)||req.commandID!==now.commandID||!same(actor,now.c.g.d.writer))return yield* refuse('Exact signed Task repair changed');return now.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(state.taskRuns?.[input.taskID]?.phase!=='repair-prepared'||!same(state.taskRuns?.[input.taskID]?.repair?.action,first.action))return yield* refuse('Task repair checkpoint absent')
 const rows=(yield* BoardNative.readJournalEntries(s.db,first.v.project.id)).filter(e=>e.event.issueID===first.v.issue.id&&e.event.commandID===first.commandID&&e.event.action.kind==='task-repair-prepared'&&same(e.event.action,first.action))
 if(rows.length!==1)return yield* refuse('Exact Task repair checkpoint missing')
 return {state,eventID:rows[0]!.id,action:first.action,replayed:false}
})

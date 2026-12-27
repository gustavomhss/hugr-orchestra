import {isDeepStrictEqual as same} from "node:util"

import {AbsolutePath} from '@orchestra/core/schema'

import {Flock} from '@orchestra/core/util/flock'

import {WorkflowReviewV2} from './workflow/review'

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {MaestroEvent} from "@orchestra/schema/maestro-event"

import {RelayWorkflowBinding} from "@orchestra/core/relay-workflow-binding"

import {RelayWorkflowEvaluator} from "@orchestra/core/relay-workflow-evaluator"

import {BoardTaskWorkflowMandate} from "@orchestra/core/board/task-workflow-mandate"

import {MaestroPlanningTools} from "./tools/planning"

import {BoardNativePlanRead} from "./board-native-plan-read"

import type {BoardNativeIntegration} from "./board-native-integration"

import {BoardNative} from "@orchestra/core/board/native"

import {Board as BoardSchema,type Writer} from "@orchestra/schema/board"

import {GovernanceRecordsV2} from "./governance/records"

import type { CandidateServices } from "./board-native-task-mandate-candidate"

import { refuse, noResult, boardRefused } from "./board-native-task-mandate-context"

import type { Services } from "./board-native-task-mandate-context"

import type { ReservationInput } from "./board-native-task-mandate-grant"

import { gradeHeld, gradeProofFromSigned } from "./board-native-task-mandate-grade"

import type { TaskGradeReadServices } from "./board-native-task-mandate-grade"

import { readTaskReviewCheckpoint } from "./board-native-task-mandate-review"



// A Task acceptance produces one canonical immutable Git object/ref, then the Maestro records official closure.
const acceptedObject=Effect.fnUntraced(function*(s:Pick<CandidateServices,'atlas'>,cwd:string,x:Parameters<typeof BoardNative.taskAcceptedCommit>[0],create:boolean){
 const expected=yield* Effect.try({try:()=>BoardNative.taskAcceptedCommit(x),catch:()=>refuse('Invalid deterministic Task accepted commit identity')}),git=WorkflowReviewV2.literalGit(s.atlas.git)
 if(create){const wrote=yield* git.run(['hash-object','-t','commit','-w','--stdin'],{cwd,stdin:Stream.make(expected.bytes)});if(wrote.exitCode||wrote.truncated||wrote.text().trim()!==expected.commitSHA)return yield* refuse('Deterministic Task commit write differs')}
 const raw=yield* git.run(['cat-file','commit',expected.commitSHA],{cwd}),tree=yield* git.run(['cat-file','-t',x.tree],{cwd}),base=yield* git.run(['cat-file','-t',x.baseSHA],{cwd})
 if(raw.exitCode||raw.truncated||!raw.stdout.equals(expected.bytes)||tree.exitCode||tree.truncated||tree.text().trim()!=='tree'||base.exitCode||base.truncated||base.text().trim()!=='commit')return yield* refuse('Exact accepted Task commit or objects unavailable')
 return expected.commitSHA
})

const verifyAcceptedRef=Effect.fnUntraced(function*(s:Pick<CandidateServices,'atlas'>,cwd:string,ref:string,sha:string){
 const git=WorkflowReviewV2.literalGit(s.atlas.git),symbolic=yield* git.run(['symbolic-ref','-q',ref],{cwd}),value=yield* git.run(['rev-parse','--verify',ref],{cwd})
 if(symbolic.exitCode!==1||symbolic.truncated||value.exitCode||value.truncated||value.text().trim()!==sha)return yield* refuse('Exact direct accepted Task ref unavailable')
})

type AcceptanceInput=ReservationInput&{reviewReceiptID:string;gradeEventID:string}

export type LocalPolicyPorts=Pick<Services,'db'>&{localArtifactPolicy?:BoardNativeIntegration.Services['localArtifactPolicy'];wpAcceptancePolicy?:MaestroPlanningTools.WPPolicySource}

export const localTaskPolicy=Effect.fnUntraced(function*(s:LocalPolicyPorts,plan:typeof MaestroEvent.PlanRevision.RecordedV4.data.Type,scope:{boardProjectID:string;issueID:string;candidateRef:string}){
 if(!plan.taskWorkflowBindings){if(!s.localArtifactPolicy)return yield* refuse('Explicit local artifact policy required');return yield* s.localArtifactPolicy(scope)}
 const pin=plan.wpAcceptancePin,d=plan.upstreamAttribution.dispatch;if(!pin||!BoardNative.isOwnerWPPolicyRef(pin.policy.policyRef)||scope.boardProjectID!==d.boardProjectID||scope.issueID!==d.issueID)return yield* refuse('Exact owner-authorized local WP acceptance policy required')
 yield* MaestroPlanningTools.verifyCurrentWPPolicyPin(s,plan).pipe(Effect.mapError(e=>refuse(e.message)))
 if(s.localArtifactPolicy){
  const extra=yield* s.localArtifactPolicy(scope),extraPin=yield* Effect.try({try:()=>extra.wpAcceptance!==undefined?BoardNative.makeWPAcceptancePin(extra.wpAcceptance):undefined,catch:()=>refuse('Current WP acceptance policy invalid')})
  if(extra.closureAuthority!=='maestro'||extra.linearTaskChain!==undefined&&extra.linearTaskChain!=='general-after-reviewed-deltas-v1'||extraPin!==undefined&&!same(extraPin,pin))return yield* refuse('Current WP acceptance policy differs from reviewed pin')
 }
 return {closureAuthority:'maestro' as const,linearTaskChain:'general-after-reviewed-deltas-v1' as const,wpAcceptance:pin.policy}
})

type TaskAcceptanceServices=TaskGradeReadServices&LocalPolicyPorts

export const readAcceptedTask=Effect.fn('BoardNativeTaskMandate.readAcceptedTask')(function*(s:Pick<Services,'db'|'store'|'events'|'board'|'atlas'|'placementPorts'>,input:AcceptanceInput){
 const plan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,input.planRef).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(plan.revision!=='v4')return yield* refuse('Exact Board Task plan required')
 const origin=plan.upstreamAttribution.dispatch,coreProjectID=plan.upstreamAttribution.projectID,project=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>refuse(e.message)))
 if(project.kind!=='bound'||project.project.id!==origin.boardProjectID||!project.cards.some(c=>c.issue.id===origin.issueID))return yield* refuse('Selected Task Board scope unavailable')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,project.project.id),rows=BoardNative.cardJournalEntries(history).filter(r=>r.event.issueID===origin.issueID&&r.event.commandID==='task-accepted-'+input.mandateID)
 if(!rows.length)return undefined
 const row=rows[0]!,a=row.event.action
 if(rows.length!==1||a.kind!=='task-accepted'||a.taskID!==input.taskID||a.planRef!==input.planRef||a.mandateID!==input.mandateID||a.proof.gradeEventID!==input.gradeEventID||a.proof.reviewReceiptID!==input.reviewReceiptID||row.event.actor.kind!=='seat'||row.event.actor.seat!=='maestro'||row.event.actor.sessionID!==plan.sessionID)return yield* refuse('Exact historical Task acceptance scope differs')
 const before=BoardNative.projectedProject(history.filter(x=>x.seq<row.seq)).cards.get(BoardSchema.IssueID.make(origin.issueID)),at=BoardNative.projectedProject(history.filter(x=>x.seq<=row.seq)).cards.get(BoardSchema.IssueID.make(origin.issueID)),prior=before?.taskRuns?.[input.taskID],r=at?.taskRuns?.[input.taskID]
 if(!prior||prior.phase!=='grade-recorded'||prior.revision!==a.expectedTaskRevision||!r||r.phase!=='accepted'||r.acceptanceRevision!==r.revision||!same(r.acceptance,a.proof)||r.authorizationID!==input.authorizationID||r.mandateID!==input.mandateID||r.sessionID!==a.sessionID||!same(r.model,input.model)||!r.placement||!r.gradeResult||r.gradeResult.proof.evaluation.outcome!=='complete')return yield* refuse('Exact historical Task acceptance checkpoint differs')
 const grade=BoardNative.cardJournalEntries(history).find(x=>x.id===input.gradeEventID&&x.seq<row.seq)
 if(!grade||grade.event.issueID!==origin.issueID||grade.event.action.kind!=='task-grade-recorded'||grade.event.action.taskID!==input.taskID||grade.event.action.mandateID!==input.mandateID||grade.event.action.reviewReceiptID!==input.reviewReceiptID||!same(grade.event.action.proof,r.gradeResult.proof)||grade.event.occurredAt===undefined)return yield* refuse('Exact historical signed grade checkpoint differs')
 const pinned=yield* BoardNativePlanRead.read(s,coreProjectID,origin.issueID,row.seq).pipe(Effect.mapError(e=>refuse(e.message)))
 if(pinned.kind!=='verified'||pinned.planRef!==input.planRef||pinned.readiness.validationID!==input.validationRef||!pinned.tasks?.some(t=>t.id===input.taskID&&t.taskMandateStatus==='accepted'&&t.taskAcceptance?.eventID===row.id&&same(t.taskAcceptance.proof,a.proof)))return yield* refuse('Historical Task acceptance evidence unavailable')
 const p=r.placement,ports=s.placementPorts
 if(!ports)return yield* refuse('Accepted Task source custody unavailable')
 const source=yield* ports.git.repo.discover(AbsolutePath.make(p.sourceDirectory))
 if(!source||source.worktree!==p.sourceDirectory||source.commonDirectory!==p.commonDirectory||(yield* s.atlas.fs.realPath(source.worktree))!==source.worktree||(yield* s.atlas.fs.realPath(source.commonDirectory))!==source.commonDirectory)return yield* refuse('Accepted Task source repository differs')
 const resolved=yield* ports.projects.resolve(source.worktree)
 if(resolved.id!==coreProjectID||resolved.directory!==source.worktree||resolved.vcs?.type!=='git'||resolved.vcs.store!==source.commonDirectory)return yield* refuse('Accepted Task project custody differs')
 const sha=yield* acceptedObject(s,source.worktree,{tree:a.proof.tree,baseSHA:a.proof.baseSHA,gradeEventID:grade.id,occurredAt:grade.event.occurredAt},false)
 if(sha!==a.proof.commitSHA||a.proof.acceptedRef!==BoardNative.taskAcceptedRef({boardProjectID:project.project.id,issueID:origin.issueID,taskID:input.taskID,mandateID:input.mandateID,gradeEventID:grade.id}))return yield* refuse('Historical accepted Task commit identity differs')
 yield* verifyAcceptedRef(s,source.worktree,a.proof.acceptedRef,sha)
 return {eventID:row.id,taskID:input.taskID,commitSHA:sha,acceptedRef:a.proof.acceptedRef,status:'accepted' as const}
})

export const acceptTask=Effect.fn('BoardNativeTaskMandate.acceptTask')(function*(s:TaskAcceptanceServices,input:AcceptanceInput){
 const replay=yield* readAcceptedTask(s,input)
 if(replay)return replay
 const read=Effect.gen(function*(){
  const checked=yield* readTaskReviewCheckpoint(s,input,'settlement'),{v,c,frozen}=checked,r=c.r
  if(r.phase!=='grade-recorded'||!r.gradeResult||r.gradeResult.proof.evaluation.outcome!=='complete'||r.gradeResult.proof.evaluation.failing.length||!s.relay.settledReceipt)return yield* refuse('Exact terminal signed Task grade and explicit local acceptance policy required')
  const grades=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(e=>e.event.issueID===v.issue.id&&e.event.commandID==='task-grade-recorded-'+r.mandateID&&e.event.action.kind==='task-grade-recorded'&&e.event.action.taskID===input.taskID&&e.event.action.mandateID===r.mandateID&&e.event.action.reviewReceiptID===input.reviewReceiptID&&e.event.action.planRef===input.planRef&&e.event.action.sessionID===r.sessionID&&e.event.action.expectedTaskRevision+1===r.gradeResultRevision&&same({candidateEventID:e.event.action.candidateEventID,reviewEventID:e.event.action.reviewEventID,reviewReceiptID:e.event.action.reviewReceiptID,settlement:e.event.action.settlement,proof:e.event.action.proof},r.gradeResult)&&e.event.actor.kind==='seat'&&e.event.actor.seat==='maestro'&&e.event.actor.sessionID===v.parent.id)
  const grade=grades[0]
  if(grades.length!==1||!grade||grade.id!==input.gradeEventID||grade.event.occurredAt===undefined)return yield* refuse('Exact Task grade event required')
  const bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,checked.action.sessionID).pipe(Effect.mapError(e=>refuse(e.reason)))
  yield* RelayWorkflowBinding.revalidate(s.publication,bound.binding.definition).pipe(Effect.mapError(e=>refuse(e.reason)))
  const signed=yield* s.relay.settledReceipt({token:bound.token,binding:bound.binding,settlement:r.gradeResult.settlement,worktree:c.p.directory,anchor:r.gradeResult.proof.anchor}).pipe(Effect.mapError(gradeHeld)),proof=gradeProofFromSigned(signed)
  if(signed.view.state!=='complete'||!same(proof,r.gradeResult.proof)||!RelayWorkflowEvaluator.receiptMatches(signed,{token:bound.token,binding:bound.binding,settlement:r.gradeResult.settlement,worktree:c.p.directory,proof:r.gradeResult.proof})||!BoardNative.taskGradeProofValid(proof,r,v.parent.id,v.parent.projectID))return yield* refuse('Exact terminal signed Task grade differs')
  const policy=yield* localTaskPolicy(s,v.revision,{boardProjectID:v.project.id,issueID:v.issue.id,candidateRef:frozen.receipt.artifactRef})
  if(policy.closureAuthority!=='maestro')return yield* refuse('Local Task acceptance is not authorized for Maestro')
  const ref=BoardNative.taskAcceptedRef({boardProjectID:v.project.id,issueID:v.issue.id,taskID:input.taskID,mandateID:r.mandateID,gradeEventID:grade.id})
  const bytes={tree:frozen.receipt.tree,baseSHA:frozen.receipt.baseSHA,gradeEventID:grade.id,occurredAt:grade.event.occurredAt}
  const commit=BoardNative.taskAcceptedCommit(bytes)
  const action={kind:'task-accepted' as const,taskID:input.taskID,expectedTaskRevision:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:checked.action.sessionID,proof:{gradeEventID:grade.id,candidateEventID:frozen.eventID,reviewReceiptID:input.reviewReceiptID,baseSHA:frozen.receipt.baseSHA,tree:frozen.receipt.tree,sha256:frozen.receipt.sha256,candidateRef:frozen.receipt.artifactRef,commitSHA:commit.commitSHA,acceptedRef:ref,gradeAnchor:proof.anchor,policy:'local-immutable-task-v1' as const}}
  return {checked,c,v,frozen,grade,bytes,action,signed}
 })
 const first=yield* read,id=first.action.sessionID,p=first.c.p
 const acquired=yield* s.execution.exclusive(id,Effect.scoped(Flock.exclusive('board-task-artifact:'+p.commonDirectory+':'+first.frozen.receipt.artifactRef).pipe(Effect.mapError(()=>refuse('Task artifact lock unavailable')),Effect.andThen(Effect.gen(function*(){
  const prior=yield* readAcceptedTask(s,input);if(prior)return prior
  const guard=Effect.gen(function*(){const x=yield* read;if(!same(x.action,first.action)||!same(x.c.p,p)||!same(x.frozen,first.frozen)||!same(x.bytes,first.bytes))return yield* refuse('Task acceptance authority changed');return x})
  const now=yield* guard,git=WorkflowReviewV2.literalGit(s.atlas.git),ref=now.action.proof.acceptedRef,cwd=p.directory
  const symbolic=yield* git.run(['symbolic-ref','-q',ref],{cwd}),exists=yield* git.run(['show-ref','--verify','--quiet',ref],{cwd})
  if(symbolic.exitCode!==1||symbolic.truncated||exists.truncated||![0,1].includes(exists.exitCode))return yield* refuse('Task accepted ref unavailable')
  const sha=yield* acceptedObject(s,cwd,now.bytes,exists.exitCode===1)
  if(sha!==now.action.proof.commitSHA)return yield* refuse('Accepted commit differs')
  if(exists.exitCode===1){const write=yield* git.run(['update-ref','--no-deref',ref,sha,'0'.repeat(sha.length)],{cwd});if(write.exitCode||write.truncated)return yield* refuse('Task accepted ref compare-and-swap refused')}
  yield* verifyAcceptedRef(s,cwd,ref,sha)
  const checked=yield* guard,artifactWitness=yield* BoardNative.verifyTaskAcceptedArtifact(s.atlas.git,{worktree:p.directory,commonDirectory:p.commonDirectory,proof:checked.action.proof,occurredAt:checked.bytes.occurredAt}).pipe(Effect.mapError(e=>refuse(e.message)))
  const state=yield* s.board.nativeCommandWithHost({project:checked.v.project.key,number:checked.v.issue.number,commandID:'task-accepted-'+input.mandateID,expectedRevision:checked.v.state.revision,action:checked.action},checked.c.g.d.writer,{verify:noResult,taskGradeWitness:checked.signed,taskAcceptanceWitness:artifactWitness,verifyTask:(req,actor)=>Effect.gen(function*(){const fresh=yield* guard;if(!same(req.action,fresh.action)||req.commandID!=='task-accepted-'+input.mandateID||!same(actor,fresh.c.g.d.writer))return yield* refuse('Task acceptance scope changed');yield* acceptedObject(s,cwd,fresh.bytes,false);yield* verifyAcceptedRef(s,cwd,ref,sha);return fresh.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='accepted')return yield* refuse('Task official acceptance checkpoint absent')
  const saved=yield* readAcceptedTask(s,input);if(!saved)return yield* refuse('Exact Task acceptance journal absent')
  return saved
 })))),{discardPending:false}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(Option.isNone(acquired))return yield* refuse('Task execution busy')
 return acquired.value
})

import {isDeepStrictEqual as same} from "node:util"

import {Flock} from '@orchestra/core/util/flock'

import {WorkflowReviewV2} from './workflow/review'

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {Relay} from "@orchestra/core/relay"

import {SessionExecution} from "@orchestra/core/session/execution"

import {BoardTaskWorkflowMandate} from "@orchestra/core/board/task-workflow-mandate"

import {BoardNative} from "@orchestra/core/board/native"

import {SessionV2,SessionInput,type SessionSubagentModels} from "@orchestra/core/session"

import { refuse, noResult, boardRefused } from "./board-native-task-mandate-context"

import type { Services } from "./board-native-task-mandate-context"

import { grant } from "./board-native-task-mandate-grant"

import type { ReservationInput } from "./board-native-task-mandate-grant"



/** Read-only candidate observation from the real isolated Task tree and exact recorded continuation. */
export type CandidateServices=Services&{relay:Pick<Relay.Interface,'holder'|'currentStep'>}

const inspectCandidateWithGrant=Effect.fn('BoardNativeTaskMandate.inspectCandidateWithGrant')(function*(s:CandidateServices,input:ReservationInput,g:Effect.Success<ReturnType<typeof grant>>,mode:'pristine'|'settlement'='pristine'){
 const run=g.d.v.state.taskRuns?.[input.taskID],placement=g.origin.placement
 if(!run||(run.phase!=='turn-recorded'&&run.phase!=='candidate-recorded'&&run.phase!=='review-bound'&&run.phase!=='review-recorded'&&!(mode==='settlement'&&run.phase==='grade-recorded'))||!run.turn?.receipt.continuations||!placement||!run.sessionID||!run.promptID||run.admittedSeq===undefined)return yield* refuse('Exact local Task turn candidate required')
 const id=SessionV2.ID.make(run.sessionID),bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,id).pipe(Effect.mapError(e=>refuse(e.reason)))
 yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
 const received=yield* BoardNative.taskLocalTurnProof(s.db,{sessionID:id,promptID:run.promptID,admittedSeq:run.admittedSeq,prompt:BoardNative.taskRunPrompt(run),model:run.model,history:run.repair?.history}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!same(received,run.turn.receipt))return yield* refuse('Task candidate turn proof changed')
 const rows=(yield* BoardNative.readJournalEntries(s.db,g.d.v.project.id)).filter(r=>r.event.issueID===g.d.v.issue.id&&r.event.commandID===BoardNative.taskRoundCommandID('task-turn-recorded',run)&&r.event.action.kind==='task-turn-recorded'&&same(r.event.action.receipt,run.turn!.receipt))
 if(rows.length!==1)return yield* refuse('Task candidate checkpoint missing')
 const holder=yield* s.relay.holder(bound.token).pipe(Effect.mapError(e=>refuse(String(e))));if(Option.getOrUndefined(holder)!==id)return yield* refuse('Task candidate holder changed')
 const view=yield* s.relay.currentStep(bound.token,bound.binding,placement.directory).pipe(Effect.mapError(e=>refuse(String(e))))
 if(mode==='pristine'&&(view.state!=='active'||view.pending||view.human||!same({position:view.position,attempt:view.attempt,ledgerSeq:view.ledgerSeq},BoardNative.taskRoundPosition(run,run.turn.position)))||mode==='settlement'&&((run.phase!=='review-recorded'&&run.phase!=='grade-recorded')||!run.reviewResult||!run.candidate))return yield* refuse('Task candidate Relay cursor changed')
 const candidate=yield* WorkflowReviewV2.result(s.atlas.git,{worktree:placement.directory,base:placement.baseSHA,writePaths:g.d.workflow.writePaths,maxOutputBytes:2*1024*1024,strictWritePaths:true})
 if(candidate.status!=='ready')return yield* refuse('Task candidate '+candidate.status)
 if(run.repair){
  yield* verifyTaskCandidateRef(s,placement.directory,run.repair.candidate)
  if(candidate.tree===run.repair.candidate.tree)return yield* refuse('Task repair did not change the reviewed candidate')
 }
 return {taskID:input.taskID,mandateID:run.mandateID,definitionHash:run.definitionHash,planRef:run.planRef,validationRef:g.d.v.validation.id,reviewRef:g.d.v.review.id,turnEventID:rows[0]!.id,position:mode==='settlement'?run.turn.position:view.position,baseSHA:placement.baseSHA,tree:candidate.tree,sha256:candidate.sha256,changedPaths:candidate.changedPaths.slice().sort(),worktree:placement.directory}
})

export const inspectTaskCandidate=Effect.fn('BoardNativeTaskMandate.inspectTaskCandidate')(function*(s:CandidateServices,input:ReservationInput){return yield* inspectCandidateWithGrant(s,input,yield* grant(s,input,true))})

type CandidateProof=typeof import('@orchestra/schema/board').NativeTaskCandidateProof.Type

export const taskCandidateBody=Effect.fn('BoardNativeTaskMandate.taskCandidateBody')(function*(s:CandidateServices,input:ReservationInput,known?:Effect.Success<ReturnType<typeof grant>>,mode:'pristine'|'settlement'='pristine'){
 const g=known??(yield* grant(s,input,true)),v=g.d.v,r=v.state.taskRuns?.[input.taskID],p=g.origin.placement
 if(!p||!r||!r.sessionID||(r.phase!=='turn-recorded'&&r.phase!=='candidate-recorded'&&r.phase!=='review-bound'&&r.phase!=='review-recorded'&&!(mode==='settlement'&&r.phase==='grade-recorded')))return yield* refuse('Exact Task candidate scope required')
 const c=yield* inspectCandidateWithGrant(s,input,g,mode)
 const receipt:CandidateProof={turnEventID:c.turnEventID,placementEventID:p.placementEventID,baseSHA:c.baseSHA,tree:c.tree,sha256:c.sha256,changedPaths:c.changedPaths.slice().sort(),artifactRef:BoardNative.taskCandidateRef({boardProjectID:v.project.id,issueID:v.issue.id,taskID:input.taskID,mandateID:r.mandateID,turnEventID:c.turnEventID})}
 if(r.candidate&&(!same(r.candidate.receipt,receipt)||r.candidate.position!==c.position))return yield* refuse('Recorded Task candidate changed; preserve original artifact')
 const action={kind:'task-candidate-recorded' as const,taskID:input.taskID,expectedTaskRevision:r.candidate? r.candidateRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID),position:c.position,receipt}
 return {g,v,p,r,action,commandID:BoardNative.taskRoundCommandID('task-candidate-recorded',r)}
})

const requireTaskDirectRef=Effect.fn('BoardNativeTaskMandate.requireTaskDirectRef')(function*(s:Pick<CandidateServices,'atlas'>,worktree:string,ref:string){
 const symbolic=yield* s.atlas.git.run(['symbolic-ref','-q',ref],{cwd:worktree})
 if(symbolic.exitCode!==1||symbolic.truncated)return yield* refuse('Task artifact ref must not be symbolic')
})

const verifyTaskCandidateRef=Effect.fn('BoardNativeTaskMandate.verifyTaskCandidateRef')(function*(s:Pick<CandidateServices,'atlas'>,worktree:string,r:CandidateProof){
 yield* requireTaskDirectRef(s,worktree,r.artifactRef)
 const git=s.atlas.git,ref=yield* git.run(['--no-replace-objects','rev-parse','--verify',r.artifactRef],{cwd:worktree}),kind=yield* git.run(['--no-replace-objects','cat-file','-t',r.tree],{cwd:worktree})
 if(ref.exitCode||ref.truncated||ref.text().trim()!==r.tree||kind.exitCode||kind.truncated||kind.text().trim()!=='tree')return yield* refuse('Exact immutable Task candidate ref differs')
})

// Only a repair generation can start from this dirty worktree. Its bytes must still be the exact
// immutable FIX_FIRST artifact; do not check out, reset, or import arbitrary changes.
export const verifyTaskRepairSeed=Effect.fn('BoardNativeTaskMandate.verifyTaskRepairSeed')(function*(s:Services,input:ReservationInput,reviewEventID:string){
 const g=yield* grant(s,input,true),r=g.d.v.state.taskRuns?.[input.taskID],p=g.origin.placement
 if(!r?.repair||r.repair.action.reviewEventID!==reviewEventID||!p||(r.phase!=='repair-prepared'&&r.phase!=='queued'))return yield* refuse('Exact prepared Task repair required')
 const prior=r.repair.candidate
 if(prior.baseSHA!==p.baseSHA||prior.placementEventID!==p.placementEventID)return yield* refuse('Task repair placement differs from reviewed candidate')
 yield* verifyTaskCandidateRef(s,p.directory,prior)
 const ignored=yield* WorkflowReviewV2.literalGit(s.atlas.git).run(['ls-files','--others','--ignored','--exclude-standard','-z'],{cwd:p.directory})
 if(ignored.exitCode!==0||ignored.truncated||ignored.stdout.length)return yield* refuse('Unreviewed ignored Task repair inputs require a verified dependency grant')
 const observed=yield* WorkflowReviewV2.result(s.atlas.git,{worktree:p.directory,base:p.baseSHA,writePaths:g.d.workflow.writePaths,maxOutputBytes:2*1024*1024,strictWritePaths:true})
 if(observed.status!=='ready'||observed.tree!==prior.tree||observed.sha256!==prior.sha256||!same(observed.changedPaths.slice().sort(),prior.changedPaths))return yield* refuse('Task repair seed differs from the exact immutable reviewed candidate')
})

export const freezeTaskCandidate=Effect.fn('BoardNativeTaskMandate.freezeTaskCandidate')(function*(s:CandidateServices&{execution:Pick<SessionExecution.Interface,'exclusive'>},input:ReservationInput){
 const initial=yield* taskCandidateBody(s,input),id=initial.action.sessionID
 if(initial.r.phase!=='turn-recorded'&&initial.r.phase!=='candidate-recorded')return yield* refuse('Frozen Task candidate already assigned to review')
 const acquired=yield* s.execution.exclusive(id,Effect.scoped(Flock.exclusive('board-task-artifact:'+initial.p.commonDirectory+':'+initial.action.receipt.artifactRef).pipe(Effect.mapError(()=>refuse('Task artifact lock unavailable')),Effect.andThen(Effect.gen(function*(){
  const now=yield* taskCandidateBody(s,input),a=now.action,r=a.receipt
  if((now.r.phase!=='turn-recorded'&&now.r.phase!=='candidate-recorded')||!same(a,initial.action)||!same(now.p,initial.p))return yield* refuse('Task candidate changed before freeze')
  const git=s.atlas.git,cwd=now.p.directory
  yield* requireTaskDirectRef(s,cwd,r.artifactRef)
  const exists=yield* git.run(['show-ref','--verify','--quiet',r.artifactRef],{cwd})
  if(exists.truncated)return yield* refuse('Task artifact reference unavailable')
  if(exists.exitCode===1){
   if(now.r.phase!=='turn-recorded')return yield* refuse('Recorded Task candidate reference disappeared; no reconstruction')
   yield* git.run(['update-ref','--no-deref',r.artifactRef,r.tree,'0'.repeat(r.tree.length)],{cwd})
  }else if(exists.exitCode!==0)return yield* refuse('Task artifact reference unavailable')
  yield* verifyTaskCandidateRef(s,cwd,r)
  const checked=yield* taskCandidateBody(s,input)
  if((checked.r.phase!=='turn-recorded'&&checked.r.phase!=='candidate-recorded')||!same(checked.action,a)||!same(checked.p,now.p))return yield* refuse('Task candidate drift after freeze')
  const state=yield* s.board.nativeCommandWithHost({project:checked.v.project.key,number:checked.v.issue.number,commandID:checked.commandID,expectedRevision:checked.v.state.revision,action:a},checked.g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){
   const fresh=yield* taskCandidateBody(s,input)
   if(!same(fresh.action,a)||!same(fresh.p,checked.p)||!same(req.action,a)||req.commandID!==checked.commandID||!same(actor,fresh.g.d.writer))return yield* refuse('Exact Task candidate scope changed')
   yield* verifyTaskCandidateRef(s,fresh.p.directory,r);return a
  }).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='candidate-recorded')return yield* refuse('Task candidate checkpoint missing')
  yield* verifyTaskCandidateRef(s,cwd,r)
  const rows=(yield* BoardNative.readJournalEntries(s.db,checked.v.project.id)).filter(e=>e.event.issueID===checked.v.issue.id&&e.event.commandID===checked.commandID&&e.event.action.kind==='task-candidate-recorded'&&same(e.event.action,a))
  if(rows.length!==1)return yield* refuse('Exact Task candidate checkpoint absent')
  return {eventID:rows[0]!.id,taskID:input.taskID,position:a.position,receipt:r,status:'candidate-recorded' as const}
 })))),{discardPending:false}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(Option.isNone(acquired))return yield* refuse('Task execution busy')
 return acquired.value
})

export const frozenFromBody=Effect.fn('BoardNativeTaskMandate.frozenFromBody')(function*(s:CandidateServices,c:Effect.Success<ReturnType<typeof taskCandidateBody>>){
 if(c.r.phase!=='candidate-recorded'&&c.r.phase!=='review-bound'&&c.r.phase!=='review-recorded'&&c.r.phase!=='grade-recorded')return yield* refuse('Task candidate not recorded')
 yield* verifyTaskCandidateRef(s,c.p.directory,c.action.receipt)
 const rows=(yield* BoardNative.readJournalEntries(s.db,c.v.project.id)).filter(e=>e.event.issueID===c.v.issue.id&&e.event.commandID===c.commandID&&e.event.action.kind==='task-candidate-recorded'&&same(e.event.action,c.action))
 if(rows.length!==1)return yield* refuse('Exact Task candidate checkpoint absent')
 return {eventID:rows[0]!.id,taskID:c.action.taskID,position:c.action.position,receipt:c.action.receipt,status:'candidate-recorded' as const}
})

export const verifyFrozenTaskCandidate=Effect.fn('BoardNativeTaskMandate.verifyFrozenTaskCandidate')(function*(s:CandidateServices,input:ReservationInput){return yield* frozenFromBody(s,yield* taskCandidateBody(s,input))})

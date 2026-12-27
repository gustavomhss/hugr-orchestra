export * as BoardNativeIntegration from "./board-native-integration"

import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { ToolFailure } from "@orchestra/llm"
import type { Board } from "@orchestra/core/board/board"
import { BoardProjectTable, BoardIssueTable } from "@orchestra/core/board/sql"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { NativeSession } from "@orchestra/core/board/native-session"
import { Flock } from "@orchestra/core/util/flock"
import { EventV2 } from "@orchestra/core/event"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { Writer, NativeAction } from "@orchestra/schema/board"
import type { MaestroChainTools } from "./tools/chain"
import { GovernanceRecordsV2 } from "./governance/records"
import { WorkflowRecordsV2 } from "./workflow/records"
import { MaestroReviewRecords } from "./tools/review-records"
import type { MaestroWorkflowHostV2 } from "./workflow/host"

type Body=typeof MaestroEvent.Integration.Recorded.data.Type
export type Services=MaestroChainTools.Services&{
  board:Pick<Board.Interface,"nativeState">
  workflow:Pick<MaestroWorkflowHostV2.Interface,"verifyIntegratedCandidate">
  localArtifactPolicy?:(scope:{boardProjectID:string;issueID:string;candidateRef:string} )=>Effect.Effect<{closureAuthority:"maestro"|"owner";linearTaskChain?:"general-after-reviewed-deltas-v1";wpAcceptance?:import("@orchestra/core/board/native").WPCoveragePolicy},ToolFailure>
}
type Result=Extract<NativeAction,{kind:"result"}>
type Close=Extract<NativeAction,{kind:"close"}>
const deny=(message:string)=>new ToolFailure({message:"Board integration HOLD: "+message})
const Report=Schema.Struct({candidateRef:Schema.NonEmptyString,verdict:Schema.Literals(["ready","blocked"]),notes:Schema.Array(Schema.String)})
const id=(body:Body)=>EventV2.ID.make("evt_maestro_board_integration_"+GovernanceRecordsV2.hash(body))
const report=(text:string)=>Effect.try({
  try:()=>{
    const matches=[...text.matchAll(/(?:^|\n)```integration-report\r?\n([\s\S]*?)\r?\n```(?=\n|$)/g)]
    if(matches.length!==1)throw Error("Exactly one integration-report required")
    const bytes=matches[0][1],value=Schema.decodeUnknownSync(Report)(JSON.parse(bytes),{onExcessProperty:"error"})
    return {value,hash:createHash("sha256").update(bytes,"utf8").digest("hex")}
  },catch:()=>deny("Invalid integration report"),
})
const inspect=Effect.fn("BoardNativeIntegration.inspect")(function*(services:Services,eventID:string,writer:Writer,requireCurrent:boolean){
  if(!services.localArtifactPolicy||writer.kind!=="seat"||writer.seat!=="general"||!writer.sessionID||!writer.messageID||!writer.model||writer.callID!==null)return yield* deny("Explicit local artifact policy and actual general report required")
  if(requireCurrent)yield* NativeSession.committedDelivery(services.db,services.board,services.store,eventID).pipe(Effect.catchDefect(()=>Effect.fail(deny("Integration dispatch not current"))))
  const historical=yield* NativeSession.historicalDelivery(services.db,services.store,eventID).pipe(Effect.catchDefect(()=>Effect.fail(deny("Native integration reply unavailable"))),Effect.mapError(e=>deny(String(e))))
  const reply=historical.reply
  if(!reply||reply.sessionID!==writer.sessionID||reply.replyID!==writer.messageID||historical.intent.binding.agent!=="general"||!isDeepStrictEqual(historical.intent.binding.model,writer.model))return yield* deny("Integrator reply identity mismatch")
  const project=yield* services.db.select().from(BoardProjectTable).where(eq(BoardProjectTable.id,historical.scope.projectID)).get().pipe(Effect.orDie)
  const issue=yield* services.db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.id,historical.scope.issueID),eq(BoardIssueTable.project_id,historical.scope.projectID))).get().pipe(Effect.orDie)
  if(!project||!issue)return yield* deny("Missing Board card")
  const state=yield* services.board.nativeState(project.key,issue.number).pipe(Effect.mapError(e=>deny(e.message)))
  if(!state||state.column!=="integration"||state.authoritySessionID!==historical.intent.binding.parentID||state.bindings.general!==writer.sessionID||!isDeepStrictEqual(state.bindingModels.general,writer.model)||!state.candidateRef||!state.backendRef||!state.reviewedRef||!state.bindings.backend||!state.bindings.lucy||!state.bindingModels.lucy)return yield* deny("Integration candidate/stage superseded")
  const policy=yield* services.localArtifactPolicy({boardProjectID:project.id,issueID:issue.id,candidateRef:state.candidateRef})
  const bound=yield* WorkflowRecordsV2.read(services.db,state.bindings.backend).pipe(Effect.mapError(e=>deny(e.reason)))
  if(!bound||!("origin" in bound))return yield* deny("Missing Board execution")
  const witness=yield* BoardWorkflowMandate.current(services.db,bound,true,true).pipe(Effect.mapError(e=>deny(e.reason)))
  if(witness.state.revision!==state.revision)return yield* deny("Card changed")
  const held=yield* GovernanceRecordsV2.row(services.db,state.backendRef)
  if(!held||held.type!==EventV2.versionedType(MaestroEvent.Task.WorkflowReviewHeldV2.type,2))return yield* deny("Held candidate missing")
  const h=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowReviewHeldV2.data)(held.data),c=h.candidate
  if(h.executionSessionID!==bound.executionSessionID||h.token!==bound.token||c.planRevisionID!==bound.binding.planRevisionID||c.validationRecordID!==bound.origin.validationRecordID||`${c.validationRecordID}:${c.tree}:${c.sha256}`!==state.candidateRef)return yield* deny("Held candidate differs")
  const origin=yield* MaestroReviewRecords.verifyBoardOrigin(services,state.reviewedRef,{sessionID:state.authoritySessionID,boardProjectID:project.id,issueID:issue.id,stage:"code",validationRecordID:c.validationRecordID,candidateRef:state.candidateRef,reviewerSessionID:state.bindings.lucy,model:state.bindingModels.lucy},state.backendRef)
  const proof=yield* services.workflow.verifyIntegratedCandidate({executionSessionID:h.executionSessionID,settlement:{assistantMessageID:h.assistantMessageID,expected:h.expected},expectedBoard:{holdID:state.backendRef,codeReviewID:state.reviewedRef,dispatchEventID:origin.dispatchEventID,bindEventID:origin.bindEventID,candidateRef:state.candidateRef}}).pipe(Effect.mapError(e=>deny(e.reason)))
  if(proof.disposition!=="complete"||proof.holdID!==state.backendRef||proof.codeReviewID!==state.reviewedRef||!proof.anchor||proof.evaluation.outcome!=="complete"||!isDeepStrictEqual(proof.candidate,c))return yield* deny("Exact signed terminal proof missing")
  const text=reply.reply.content.flatMap(p=>p.type==="text"?[p.text]:[]).join("\n"),claim=yield* report(text)
  if(claim.value.verdict!=="ready"||claim.value.candidateRef!==state.candidateRef)return yield* deny("Integration report did not accept this candidate")
  const artifactRef="refs/orchestra/board/result/"+GovernanceRecordsV2.hash([project.id,issue.id,witness.mandate.id,state.candidateRef])
  const body=Schema.decodeUnknownSync(MaestroEvent.Integration.Recorded.data)({sessionID:state.authoritySessionID,projectID:c.projectID,boardProjectID:project.id,issueID:issue.id,mandateID:witness.mandate.id,planRevisionID:c.planRevisionID,validationRecordID:c.validationRecordID,backendSessionID:bound.executionSessionID,integratorSessionID:writer.sessionID,dispatchEventID:eventID,promptID:reply.promptID,replyID:reply.replyID,reportHash:claim.hash,holdID:proof.holdID,codeReviewID:proof.codeReviewID,candidateRef:state.candidateRef,base:c.base,tree:c.tree,sha256:c.sha256,worktree:c.worktree,artifactRef,ledgerAnchor:proof.anchor,ledgerSeq:proof.evaluation.ledgerSeq,acceptance:"local-immutable-tree-v1",closureAuthority:policy.closureAuthority})
  return {body,bound,state,project,issue}
},e=>e.pipe(Effect.mapError(x=>x instanceof ToolFailure?x:deny(String(x))),Effect.catchDefect(()=>Effect.fail(deny("Integration evidence acquisition failed")))))

const requireDirectRef=Effect.fn("BoardNativeIntegration.requireDirectRef")(function*(services:Services,body:Body){
  const symbolic=yield* services.atlas.git.run(["symbolic-ref","-q",body.artifactRef],{cwd:body.worktree})
  if(symbolic.exitCode!==1||symbolic.truncated)return yield* deny("Artifact reference must not be symbolic")
})
const verifyRef=Effect.fn("BoardNativeIntegration.verifyRef")(function*(services:Services,body:Body){
  yield* requireDirectRef(services,body)
  const git=services.atlas.git
  const ref=yield* git.run(["--no-replace-objects","rev-parse","--verify",body.artifactRef],{cwd:body.worktree})
  const kind=yield* git.run(["--no-replace-objects","cat-file","-t",body.tree],{cwd:body.worktree})
  if(ref.exitCode||ref.truncated||ref.text().trim()!==body.tree||kind.exitCode||kind.truncated||kind.text().trim()!=="tree")return yield* deny("Immutable candidate reference mismatch")
})
export const read=Effect.fn("BoardNativeIntegration.read")(function*(services:Pick<Services,"db">,receiptID:string){
  const r=yield* GovernanceRecordsV2.row(services.db,receiptID)
  if(!r||r.type!==EventV2.versionedType(MaestroEvent.Integration.Recorded.type,1))return yield* deny("Integration receipt missing")
  const body=Schema.decodeUnknownSync(MaestroEvent.Integration.Recorded.data)(r.data,{onExcessProperty:"error"})
  if(body.sessionID!==r.aggregate_id||id(body)!==receiptID)return yield* deny("Integration receipt identity mismatch")
  return body
},Effect.catchDefect(()=>Effect.fail(deny("Integration receipt acquisition failed"))))
export const freeze=Effect.fn("BoardNativeIntegration.freeze")(function*(services:Services,input:{eventID:string;writer:Writer}){
  const initial=yield* inspect(services,input.eventID,input.writer,true),body=initial.body
  return yield* Effect.scoped(Flock.exclusive("board-artifact:"+body.worktree+":"+body.artifactRef).pipe(Effect.mapError(()=>deny("Immutable candidate lock unavailable")),Effect.andThen(Effect.gen(function*(){
    const current=yield* inspect(services,input.eventID,input.writer,true)
    if(!isDeepStrictEqual(current.body,body)||current.state.revision!==initial.state.revision)return yield* deny("Integration candidate changed")
    const git=services.atlas.git
    yield* requireDirectRef(services,body)
    const policy=yield* services.localArtifactPolicy!({boardProjectID:body.boardProjectID,issueID:body.issueID,candidateRef:body.candidateRef})
    if(policy.closureAuthority!==body.closureAuthority)return yield* deny("Local artifact policy changed")
    const exists=yield* git.run(["show-ref","--verify","--quiet",body.artifactRef],{cwd:body.worktree})
    if(exists.truncated)return yield* deny("Immutable reference acquisition failed")
    if(exists.exitCode===1){
      // Git's expected-old zero is the compare-and-swap. A concurrent exact retry is accepted only on read-back.
      yield* git.run(["update-ref","--no-deref",body.artifactRef,body.tree,"0".repeat(body.tree.length)],{cwd:body.worktree})
    }else if(exists.exitCode!==0)return yield* deny("Immutable reference acquisition failed")
    yield* verifyRef(services,body)
    const checked=yield* inspect(services,input.eventID,input.writer,true)
    if(!isDeepStrictEqual(checked.body,body)||checked.state.revision!==current.state.revision)return yield* deny("Candidate drift after freeze")
    const receiptID=id(body)
    yield* services.events.transact(Effect.gen(function*(){
      const final=yield* BoardWorkflowMandate.current(services.db,current.bound,true,true).pipe(Effect.mapError(e=>deny(e.reason)))
      if(final.state.revision!==current.state.revision||final.state.column!=="integration"||final.state.candidateRef!==body.candidateRef||final.state.reviewedRef!==body.codeReviewID||final.state.bindings.general!==body.integratorSessionID)return yield* deny("Board scope changed before receipt")
      const policy=yield* services.localArtifactPolicy!({boardProjectID:body.boardProjectID,issueID:body.issueID,candidateRef:body.candidateRef})
      if(policy.closureAuthority!==body.closureAuthority)return yield* deny("Local artifact policy changed")
      const previous=yield* GovernanceRecordsV2.row(services.db,receiptID)
      if(previous){
        if(!isDeepStrictEqual(yield* read(services,receiptID),body))return yield* deny("Integration receipt conflict")
      }else yield* services.events.publish(MaestroEvent.Integration.Recorded,body,{id:receiptID})
    }))
    return {receiptID,action:{kind:"result",outcome:"integration-ready",sessionID:body.integratorSessionID,receiptRef:receiptID,candidateRef:body.candidateRef} satisfies Result,actor:input.writer}
  }))))
},e=>e.pipe(Effect.mapError(x=>x instanceof ToolFailure?x:deny(String(x))),Effect.catchDefect(()=>Effect.fail(deny("Immutable candidate acquisition failed")))))
const verifyStored=Effect.fn("BoardNativeIntegration.verifyStored")(function*(services:Services,receiptID:string,writer?:Writer){
  const body=yield* read(services,receiptID)
  const historical=yield* NativeSession.historicalDelivery(services.db,services.store,body.dispatchEventID).pipe(Effect.catchDefect(()=>Effect.fail(deny("Integrator history missing"))),Effect.mapError(e=>deny(String(e))))
  const expected:Writer={kind:"seat",seat:"general",sessionID:body.integratorSessionID,messageID:body.replyID,callID:null,model:historical.intent.binding.model}
  if(writer&&!isDeepStrictEqual(writer,expected))return yield* deny("Integration writer differs")
  const current=yield* inspect(services,body.dispatchEventID,expected,false)
  if(!isDeepStrictEqual(current.body,body))return yield* deny("Current integration evidence differs")
  yield* verifyRef(services,body)
  return current
})
export const verifyReady=Effect.fn("BoardNativeIntegration.verifyReady")(function*(services:Services,input:Parameters<Board.Interface["nativeCommand"]>[0],writer:Writer){
  const a=input.action
  if(a.kind!=="result"||a.outcome!=="integration-ready")return yield* deny("Integration result required")
  const c=yield* verifyStored(services,a.receiptRef,writer)
  // A historical report cannot be reused to advance after another integration instruction.
  yield* NativeSession.committedDelivery(services.db,services.board,services.store,c.body.dispatchEventID).pipe(Effect.catchDefect(()=>Effect.fail(deny("Integration dispatch superseded"))))
  if(c.project.key!==input.project||c.issue.number!==input.number||c.state.revision!==input.expectedRevision||c.body.candidateRef!==a.candidateRef)return yield* deny("Integration result scope stale")
  return {kind:"result",outcome:"integration-ready",sessionID:c.body.integratorSessionID,receiptRef:id(c.body),candidateRef:c.body.candidateRef} satisfies Result
})
export const verifyClose=Effect.fn("BoardNativeIntegration.verifyClose")(function*(services:Services,input:Parameters<Board.Interface["nativeCommand"]>[0],writer:Writer){
  const a=input.action
  if(a.kind!=="close")return yield* deny("Explicit local artifact closure required")
  const c=yield* verifyStored(services,a.receiptRef)
  if(writer.kind!=="owner"&&!(writer.kind==="seat"&&writer.seat==="maestro"&&writer.sessionID===c.state.authoritySessionID&&c.body.closureAuthority==="maestro"))return yield* deny("Explicit local artifact closure authority required")
  if(c.project.key!==input.project||c.issue.number!==input.number||c.state.revision!==input.expectedRevision||c.state.integrationRef!==a.receiptRef||c.body.candidateRef!==a.candidateRef)return yield* deny("Integration closure scope stale")
  return {kind:"close",receiptRef:id(c.body),candidateRef:c.body.candidateRef} satisfies Close
})

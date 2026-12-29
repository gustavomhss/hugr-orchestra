import assert from "node:assert/strict"
import { eq } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { BoardReviewSession } from "@orchestra/core/board/review-session"
import { PermissionV2 } from "@orchestra/core/permission"
import { SessionInput, SessionMessage } from "@orchestra/core/session"
import { SessionInputTable, SessionMessageTable } from "@orchestra/core/session/sql"
import { Tool } from "@orchestra/core/tool/tool"
import type { SessionExecution } from "@orchestra/core/session/execution"
import type { Model } from "@orchestra/schema/model"
import type { SessionV2 } from "@orchestra/core/session"
import { MaestroReviewTools } from "../../src/v2/tools/review"
import { eligibleEntry, HOST_OUTCOMES, line } from "./lucy-governed-data"

type RuntimeInput=Parameters<typeof MaestroReviewTools.runtime>[0]
export function controlledBoardPlanApproval(input:{
  services:RuntimeInput["services"]
  sessions:SessionV2.Interface
  execution:SessionExecution.Interface
  processes:RuntimeInput["processes"]
  model:Model.Ref
  validation:{id:string;workCard:string}
}) {
  const {db,events,store}=input.services,model=input.model
  const permission=PermissionV2.Service.of({evaluate:()=>Effect.die('unused'),authorize:()=>Effect.die('unused'),askExplicit:()=>Effect.die('unused'),assert:()=>Effect.void,ask:()=>Effect.die('unused'),reply:()=>Effect.die('unused'),cancelSession:()=>Effect.void,get:()=>Effect.die('unused'),forSession:()=>Effect.die('unused'),list:()=>Effect.die('unused')})
  const append=Effect.fnUntraced(function*(sid:SessionV2.ID,msg:SessionMessage.Assistant){
    const entries=yield* store.entries(sid),{id:_,type,...data}=Schema.encodeSync(SessionMessage.Message)(msg)
    yield* db.insert(SessionMessageTable).values({id:msg.id,session_id:sid,type,seq:(entries.at(-1)?.seq??0)+1,time_created:DateTime.toEpochMillis(msg.time.created),data}).run().pipe(Effect.orDie)
  })
  let runtime:ReturnType<typeof MaestroReviewTools.runtime>
  let drains=0,records=0,controlledAnalyzerCalls=0
  const controlled:SessionExecution.Interface={...input.execution,resume:sid=>Effect.gen(function*(){
    const pending=(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,sid)).all().pipe(Effect.orDie)).filter(x=>x.promoted_seq===null)
    assert.equal(pending.length,1,'exact controlled Lucy turn required')
    const next=pending[0]!,brief=next.prompt.text
    assert.equal((yield* BoardReviewSession.checkInbox(db,sid))?.turn.promptID,next.id)
    assert.equal(yield* SessionInput.promoteNextQueued(db,events,sid),true)
    yield* BoardReviewSession.checkPromoted(db,sid)
    drains++
    const time={created:DateTime.makeUnsafe(Date.now()),completed:DateTime.makeUnsafe(Date.now())}
    const messageID=SessionMessage.ID.create(),callID='call_cli_controlled_plan_'+messageID
    if(brief.includes('artifact JSON:')&&!brief.includes('entry stage returned no eligible record')){
      assert.equal(records,0)
      const n=brief.indexOf(HOST_OUTCOMES);assert.ok(n>=0)
      const reviewInput={validationRecordID:input.validation.id,workCard:input.validation.workCard,stage:'plan' as const,verdict:'APPROVE' as const,findings:[],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(n+HOST_OUTCOMES.length).split('\n')[0]!),artifact:JSON.parse(line(brief,'artifact JSON: ')!),checks:JSON.parse(line(brief,'checks JSON: ')!)}
      const running=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model,time:{created:time.created},content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time:{created:time.created},state:{status:'running',input:reviewInput,structured:{},content:[]}}]})
      yield* append(sid,running)
      // Actual registered receipt-producing tool: validates the exact scoped origin, artifact, finish authority and checks.
      const out=yield* Tool.settle(runtime.toolset[MaestroReviewTools.names.review],{type:'tool-call',id:callID,name:MaestroReviewTools.names.review,input:reviewInput},{sessionID:sid,agent:AgentV2.ID.make('lucy'),assistantMessageID:messageID,toolCallID:callID,model})
      const done=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model,time,finish:'tool-calls',content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time,state:{status:'completed',input:reviewInput,structured:Schema.decodeUnknownSync(Schema.Record(Schema.String,Schema.Unknown))(out.structured),content:out.content}}]})
      const {id:_,type,...data}=Schema.encodeSync(SessionMessage.Message)(done)
      yield* db.update(SessionMessageTable).set({type,data}).where(eq(SessionMessageTable.id,messageID)).run().pipe(Effect.orDie)
      yield* append(sid,SessionMessage.Assistant.make({id:SessionMessage.ID.create(),type:'assistant',agent:'lucy',model,finish:'stop',time,content:[{type:'text',id:'text',text:'recorded'}]}))
      records++
      return
    }
    assert.ok(brief.includes('Stage: entry.'),'unexpected controlled Lucy stage')
    yield* append(sid,SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model,finish:'stop',time,content:[{type:'text',id:'text',text:eligibleEntry()}]}))
  }).pipe(Effect.orDie)}
  runtime=MaestroReviewTools.runtime({
    services:input.services,sessions:Option.some(input.sessions),execution:Option.some(controlled),
    gate:(ctx,owner,refusal)=>ctx.agent===owner?Effect.void:Effect.fail(new Tool.Failure({message:refusal})),
    permission,processes:input.processes,
    analyze:step=>Effect.sync(()=>{
      controlledAnalyzerCalls++
      return {checks:step.packs.map(p=>({id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-cli-plan-approval',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-cli-plan-approval',total:0,unread:{}}}
    })
  })
  return {runtime,counts:()=>({drains,records,controlledAnalyzerCalls})}
}

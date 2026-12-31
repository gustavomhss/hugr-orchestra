import {expect,test} from "bun:test"
import {Schema} from "effect"
import {Board} from "@orchestra/schema/board"
import {BoardTaskPlacement} from "@orchestra/schema/board-task-placement"
import {taskTransition} from "../src/board/native-state"
import {BoardNative as N} from "../src/board/native"
import {activeMandate} from "../src/board/native-contracts"
import {Model} from "@orchestra/schema/model"
import {Provider} from "@orchestra/schema/provider"
const p="project",w="wp",id=N.taskID(p,w,"first"),other=N.taskID(p,w,"second")
const tasks=[{id,key:"first",title:"First",goal:"A",dependsOn:[] as string[],workCard:"Five axioms A"},{id:other,key:"second",title:"Second",goal:"B",dependsOn:[id],workCard:"Five axioms B"}]
const heading="\n\n## Task decomposition (host-bound)\n```json\n", end="\n```\n"
const work=(v:unknown)=>"Work package"+heading+JSON.stringify(v,null,2)+end
test("host graph commitment binds canonical normalized task bytes and sibling DAG",()=>{
  const g=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))
  expect(g?.tasks.map(t=>[t.id,t.dependsOn])).toEqual([[id,[]],[other,[id]]])
  expect(g?.tasks[0]?.definitionHash).not.toBe(g?.tasks[1]?.definitionHash)
  expect(N.taskGraphFromWorkCard(p,w,"validation","Legacy WorkCard")).toBeUndefined()
  expect(()=>N.taskGraphFromWorkCard("other",w,"validation",work(tasks))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work([tasks[0],{...tasks[1],dependsOn:[N.taskID(p,w,"foreign")]}]))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work([{...tasks[0],dependsOn:[other]},tasks[1]]))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation","Work package"+heading+JSON.stringify(tasks)+end)).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work(tasks)+heading+JSON.stringify(tasks,null,2)+end)).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work(tasks).slice(0,-end.length))).toThrow()
  expect(()=>N.taskGraphFromWorkCard(p,w,"validation",work([tasks[0],tasks[0]]))).toThrow()
})

// Golden hashes from actual Git hash-object in separate SHA-1 and SHA-256 repositories.
test("official Task commit identity is byte-deterministic across Git object formats",()=>{
 const base={gradeEventID:"fixture-grade",occurredAt:1766784000000}
 const a=N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40)})
 const b=N.taskAcceptedCommit({...base,tree:"1".repeat(64),baseSHA:"2".repeat(64)})
 expect(a.commitSHA).toBe("5dc1519d6adfd6cb172c171fac09a32399df8b2b")
 expect(b.commitSHA).toBe("3b571d065128f9cea478b3640d7edb0d8e57de83c38a27c78fa7626152160ac0")
 expect(a.bytes.toString()).toContain("author Orchestra <orchestra@local.invalid> 1766784000 +0000")
 expect(N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40)})).toEqual(a)
 expect(()=>N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(64)})).toThrow()
 expect(()=>N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40),gradeEventID:"fixture\nforged"})).toThrow()
 expect(()=>N.taskAcceptedCommit({...base,tree:"1".repeat(40),baseSHA:"2".repeat(40),occurredAt:-1})).toThrow()
})

test("prerequisite basis holds missing or multiply-parented Tasks; root requires no basis",()=>{
 const graph=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))!
 const rootState={template:"standard",revision:0,column:"backend",authoritySessionID:"maestro",bindings:{},bindingModels:{},reservedSeats:{},planRef:"plan",planReviewRef:"review",taskGraph:graph,taskRuns:{}} as N.NativeState
 expect(N.taskDependencyBasis(rootState,[],w as never,id)).toBeUndefined()
 expect(()=>N.taskDependencyBasis(rootState,[],w as never,other)).toThrow("Required Task not officially accepted")
 const third=N.taskID(p,w,"third"),multi=N.taskGraphFromWorkCard(p,w,"validation",work([...tasks,{id:third,key:"third",title:"Third",goal:"C",dependsOn:[id,other],workCard:"Five axioms C"}]))!
 expect(()=>N.taskDependencyBasis({...rootState,taskGraph:multi},[],w as never,third)).toThrow("Multiple predecessor integration is not qualified")
})

test("WP composition accepts only one executable linear Task chain",()=>{
 const g=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))!
 const exec={...g,tasks:g.tasks.map(t=>({...t,executionBindingHash:"a".repeat(64)}))}
 expect(N.linearTaskOrder({...exec,tasks:[...exec.tasks].reverse()}).map(t=>t.id)).toEqual([id,other])
 expect(()=>N.linearTaskOrder(g)).toThrow("Reviewed executable linear Task chain required")
 const third=N.taskID(p,w,"third"),t={...exec.tasks[1]!,id:third,dependsOn:[id]}
 expect(()=>N.linearTaskOrder({...exec,tasks:[...exec.tasks,t]})).toThrow("Branching Task integration is not qualified")
 expect(()=>N.linearTaskOrder({...exec,tasks:[...exec.tasks,{...t,dependsOn:[id,other]}]})).toThrow("Reviewed executable linear Task chain required")
 expect(()=>N.linearTaskOrder({...exec,tasks:[...exec.tasks,{...t,dependsOn:[]}]})).toThrow("Reviewed executable linear Task chain required")
})

test("Task graphs never inherit the legacy WP mandate waiting badge or grant legacy authority",()=>{
 const legacy:N.NativeState={template:"standard",revision:0,column:"backend",authoritySessionID:"maestro",bindings:{},bindingModels:{},reservedSeats:{},planRef:"plan",planReviewRef:"review",mandateRequired:true}
 expect(N.publicState(legacy).mandateWaiting).toBe(true)
 expect(activeMandate(legacy)).toBe(false)
 expect(N.publicState({...legacy,mandateRequired:false}).mandateWaiting).toBe(false)
 const mandate={id:"mandate",revision:1,planRef:"plan",validationRef:"validation",reviewRef:"review",model:Model.Ref.make({id:Model.ID.make("fixture"),providerID:Provider.ID.make("fixture")}),prompt:"Fixture",authorizationID:"authorized",sessionID:"backend-session"}
 const bound={...legacy,mandate,bindings:{backend:"backend-session"}}
 expect(activeMandate(bound)).toBe(true)
 expect(N.publicState(bound).mandateWaiting).toBe(false)
 expect(N.publicState({...bound,mandate:{...mandate,revoked:true}}).mandateWaiting).toBe(true)
 const graph=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))!
 const taskState={...legacy,taskGraph:graph,taskRuns:{}}
 expect(N.publicState(taskState)).toMatchObject({column:"backend",mandateWaiting:false})
 expect(activeMandate(taskState)).toBe(false)
 expect(N.publicState({...legacy,column:"lucy-plan"}).mandateWaiting).toBe(false)
})


// Structural projection only: nativeCommand separately requires an actual host-issued signed Relay witness.
test("FIX_FIRST repair projection preserves the Task grant and immutable basis while advancing only the round",()=>{
 const graph=N.taskGraphFromWorkCard(p,w,"validation",work(tasks))!,baseSHA="a".repeat(40)
 const placement=Schema.decodeUnknownSync(BoardTaskPlacement.Receipt)({sourceDirectory:"/repo",directory:"/repo/.worktrees/mandate",commonDirectory:"/repo/.git",baseSHA,registrationID:"registration",requestEventID:"place",workspaceID:null})
 const turn=Schema.decodeUnknownSync(Board.NativeTaskTurnProof)({promptID:"msg_original",admittedSeq:10,promotedSeq:11,replyID:"msg_original_reply",stepStartedEventID:"started",stepEndedEventID:"ended",executionAttemptID:"attempt",continuations:[{replyID:"msg_tool",stepStartedEventID:"tool-start",stepEndedEventID:"tool-end",executionAttemptID:"tool-attempt",tools:[{callID:"call",name:"write",calledEventID:"call-start",settledEventID:"call-end",outcome:"succeeded"}]}]})
 const candidate=Schema.decodeUnknownSync(Board.NativeTaskCandidateProof)({turnEventID:"turn",placementEventID:"placement",baseSHA,tree:"b".repeat(40),sha256:"c".repeat(64),changedPaths:["src/file.ts"],artifactRef:"refs/orchestra/board/task-candidate/old"})
 const reviewer=Schema.decodeUnknownSync(Board.NativeTaskReviewNativeProof)({promptID:"msg_lucy",admittedSeq:20,promotedSeq:21,assistantMessageID:"msg_lucy_review",toolCallID:"review-tool",stepStartedEventID:"review-start",stepEndedEventID:"review-end",calledEventID:"review-called",successEventID:"review-success",executionAttemptID:"review-attempt",finalReplyID:"msg_lucy_final",finalStepStartedEventID:"final-start",finalStepEndedEventID:"final-end"})
 const settlement=Schema.decodeUnknownSync(Board.NativeTaskReviewRecorded.fields.settlement)({assistantMessageID:turn.replyID,expected:{position:"task",attempt:0,ledgerSeq:-1}})
 const model=Model.Ref.make({id:Model.ID.make("fixture"),providerID:Provider.ID.make("fixture")})
 const run:N.TaskRun={revision:10,phase:"review-recorded",mandateID:"mandate",mandateRevision:0,planRef:"plan",definitionHash:graph.tasks[0]!.definitionHash,campaignID:"campaign",model,prompt:"Original approved Task",authorizationID:"authorization",reservationID:"reservation",sessionID:"ses_backend",placement,placementRevision:2,promptID:turn.promptID,admittedSeq:turn.admittedSeq,workflowEventID:"workflow",turn:{position:"task",receipt:turn},turnRevision:7,candidate:{position:"task",receipt:candidate},candidateRevision:8,review:{candidateEventID:"candidate",reviewerSessionID:"ses_lucy",model},reviewRevision:9,reviewResult:{reviewReceiptID:"review-receipt",verdict:"FIX_FIRST",settlement,receipt:reviewer},reviewResultRevision:10}
 const state:N.NativeState={template:"standard",revision:15,column:"backend",authoritySessionID:"maestro",bindings:{},bindingModels:{},reservedSeats:{},planRef:"plan",planReviewRef:"plan-review",taskGraph:graph,taskRuns:{[id]:run}}
 const provenance=(eventID:string)=>({source:"host-check",projectID:"project",sessionID:"maestro",eventID,revision:baseSHA,revisionKind:"git"})
 const proof=Schema.decodeUnknownSync(Board.NativeTaskGradeProof)({anchor:"d".repeat(64),evaluation:{outcome:"gate-fail",wp:"task",failing:["cold","package"],ledgerSeq:4,capture:{complete:true,results:[{name:"cold",status:"fail",provenance:provenance("review-receipt")},{name:"package",status:"fail",provenance:provenance("package-failed")}]}},checklist:[{seq:1,h:"e".repeat(64),item:"cold",verdict:"fail",graded_by:"deterministic",oracle:"e".repeat(64),host_check:"cold-review",event_id:"review-receipt",revision:baseSHA},{seq:2,h:"f".repeat(64),item:"package",verdict:"fail",graded_by:"deterministic",oracle:"f".repeat(64),host_check:"package-verification",event_id:"package-failed",revision:baseSHA}]})
 const cursor={position:"task",attempt:1,ledgerSeq:4}
 const action=Board.NativeTaskRepairPrepared.make({kind:"task-repair-prepared",taskID:id,expectedTaskRevision:10,planRef:"plan",mandateID:run.mandateID,sessionID:run.sessionID!,candidateEventID:"candidate",reviewEventID:"review-event",reviewReceiptID:"review-receipt",settlement,proof,cursor,prompt:N.taskRepairPrompt(run.prompt,candidate,"review-receipt",[{message:"correct the verified finding"}],cursor)})
 const command=N.taskRoundCommandID(action.kind,run)
 expect(N.taskRepairProofValid(proof,run,"maestro","project")).toBe(true)
 expect(N.taskGradeProofValid(proof,run,"maestro","project")).toBe(false)
 expect(()=>taskTransition(state,{...action,cursor:{...cursor,attempt:0}},command)).toThrow("Stale or unsigned")
 expect(()=>taskTransition(state,{...action,proof:{...proof,evaluation:{...proof.evaluation,outcome:"escalate"}}},command)).toThrow("Stale or unsigned")
 expect(()=>taskTransition({...state,taskRuns:{[id]:{...run,reviewResult:{...run.reviewResult!,verdict:"REJECT"}}}},action,command)).toThrow("Stale or unsigned")
 expect(()=>taskTransition(state,{...action,kind:"task-grade-recorded"},N.taskRoundCommandID("task-grade-recorded",run))).toThrow("Stale Task signed grade")
 const next=taskTransition(state,action,command)
 expect(run.phase).toBe("review-recorded")
 expect(next).toMatchObject({revision:11,phase:"repair-prepared",mandateID:run.mandateID,authorizationID:run.authorizationID,reservationID:run.reservationID,sessionID:run.sessionID,placement,prompt:run.prompt,repair:{action,candidate,history:[{prompt:run.prompt,receipt:turn}]}})
 expect(next.candidate).toBeUndefined()
 expect(next.reviewResult).toBeUndefined()
 expect(next.acceptance).toBeUndefined()
 expect(N.taskRunPrompt(next)).toBe(action.prompt)
 expect(N.taskRoundPosition(next,"task")).toEqual(cursor)
 expect(N.taskRoundCommandID("task-queued",next)).toBe("task-queued-mandate-round-1")
 expect(N.taskRoundCommandID("task-accepted",next)).toBe("task-accepted-mandate")
 const promptID=N.taskRoundPromptID(turn.promptID,next)
 expect(promptID).not.toBe(turn.promptID)
 const queue=Board.NativeTaskQueued.make({kind:"task-queued",taskID:id,expectedTaskRevision:11,planRef:"plan",mandateID:run.mandateID,sessionID:run.sessionID!,workflowEventID:"workflow",promptID,admittedSeq:50})
 const scoped={...state,taskRuns:{[id]:next}}
 expect(()=>taskTransition(scoped,queue,"task-queued-mandate")).toThrow("Stale Task queue")
 expect(taskTransition(scoped,queue,N.taskRoundCommandID("task-queued",next))).toMatchObject({phase:"queued",revision:12,promptID,repair:next.repair})
})

import path from "node:path"
import {expect} from "bun:test"
import {Effect,Exit,Option,Stream} from "effect"
import {LLMError,LLMEvent} from "@orchestra/llm"
import {AbsolutePath} from "@orchestra/core/schema"
import {SessionInput} from "@orchestra/core/session"
import {BoardNative} from "@orchestra/core/board/native"
import type {Writer} from "@orchestra/schema/board"
import {RelayArm} from "@orchestra/schema/relay-arm"
import {ArmCreate} from "@orchestra/relay/arm/create"
import {ArmState} from "@orchestra/relay/arm/state"
import {scratch,run} from "@orchestra/relay/test/arm-harness"
import {RelayWorkflowCurrentStep} from "@orchestra/core/relay-workflow-currentstep"
import {RelayWorkflowBinding} from "@orchestra/core/relay-workflow-binding"
import {BoardNativeTaskMandate} from "../src/v2/board-native-task-mandate"
import {BoardArmV2} from "../src/v2/workflow/board-arm"
import {WorkflowRelayV2} from "../src/v2/workflow/relay"
import {withTaskRunner,taskAnswer} from "./fixture/board-task-runner"
import {model} from "./v2-board-formal-common"
import type {Prepared as PlanPrepared} from "./v2-board-formal-plan"
import {runPhase as runChild,runMatrix as runMatrixChild,runRepair as runRepairChild} from "./v2-board-formal-backend-run"

// A single uninterrupted immutable two-Task/WP lineage, independent of abandoned-generation adversarial matrix.
export const prepare=(__incoming:PlanPrepared)=>Effect.gen(function*(){
 const {approvedPublic,approved,nextPlan,authority,board,cap,newValidation,full,models,placementPorts,directory,coreProjectID,tasksV3,delegated,ownerReceipt,campaignReceipt,db,managed,setPolicy,ownerSelection,requiredCases,events,sessions,store,planReader,nextRevision,snap,port,services,database,entries,policyDrift,cli,reviewModel,processes,skills,pinnedFile,reviewedPolicy,tasksV2}=__incoming
 if(!tasksV2||!tasksV3||!delegated||!placementPorts||!ownerReceipt||!campaignReceipt||approvedPublic.kind!=="verified"||!cap.issue||nextRevision.revision!=="v4")return yield* Effect.die("Exact approved V3 continuous Task fixture required")
 const taskList=approvedPublic.tasks
 if(!taskList||taskList.length!==2)return yield* Effect.die("Canonical two-Task chain required")
 const [rootTask,dependent]=taskList
 if(!rootTask||!dependent)return yield* Effect.die("Exact Task definitions missing")
 expect(taskList.map(t=>t.definitionStatus)).toEqual(["plan-approved","plan-approved"])
 expect(taskList.map(t=>t.executionReadiness)).toEqual(["dependencies-satisfied","waiting-for-closure"])
 expect(approved.state.taskGraph).toEqual(nextPlan.state.taskGraph)
 const authorityWriter:Writer={kind:"seat",seat:"maestro",sessionID:authority,messageID:null,callID:null,model}
 const svcTask={...full,models,placementPorts,location:{directory:AbsolutePath.make(directory),project:{id:coreProjectID,directory:AbsolutePath.make(directory)}},canonical:(id:string)=>id}
 const denied=(op:Effect.Effect<unknown,unknown,never>)=>Effect.exit(op).pipe(Effect.map(Exit.isFailure))
 const base={planRef:nextPlan.planRef,validationRef:newValidation.id,taskID:rootTask.id,model}
 const taskExec={...svcTask,sessions,models}
 const env=yield* Effect.promise(scratch)
 const arm=<A,E>(effect:Effect.Effect<A,E,ArmState.Store>)=>Effect.promise(()=>run(env,Effect.result(effect),{key:'board-task-arm-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)))
 const relay={create:(input:ArmCreate.Input)=>arm(ArmCreate.create(input)),holder:(token:RelayArm.Token)=>arm(ArmCreate.holder(token)),currentStep:(token:RelayArm.Token,binding:RelayArm.WorkflowBinding,expectedDirectory?:string)=>arm(RelayWorkflowCurrentStep.read(token,binding,expectedDirectory)).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_STATE_ACQUISITION'})))}
 const stageSvc={...taskExec,relay}
 expect((yield* board.nativeState('PLN',cap.issue.number))?.taskRuns).toBeUndefined()
 const toolMandate=yield* BoardNativeTaskMandate.propose(svcTask,base),toolDirectory=BoardNative.taskPlacementDirectory(directory,toolMandate.id)
 managed.add(toolDirectory)
 const toolPlacement=yield* BoardNativeTaskMandate.place(svcTask,{...base,mandateID:toolMandate.id})
 expect(toolPlacement.placement.directory).toBe(AbsolutePath.make(toolDirectory))
 const toolAuth=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,{...base,mandateID:toolMandate.id})
 expect(toolAuth.authority.scopeEventID).toBe(campaignReceipt.eventID)
 const toolRequest={...base,mandateID:toolMandate.id,authorizationID:toolAuth.id},toolReserved=yield* BoardNativeTaskMandate.reserve(svcTask,toolRequest)
 const toolChild=yield* BoardNativeTaskMandate.prepareExecution(taskExec,toolRequest)
 expect<unknown>(toolChild.child.id).toBe(toolReserved.reservation.childSessionID)
 expect(toolChild.bound.binding.definition.writePaths).toEqual(['src/schema'])
 const armServices={db,events,relay,authorize:BoardNativeTaskMandate.verifyArmAuthorization(taskExec,toolRequest,toolChild.bound).pipe(Effect.mapError(error=>new RelayWorkflowBinding.Held({reason:error.message}))),materialized:RelayWorkflowBinding.revalidate(port,toolChild.bound.binding.definition).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BINDING_ACQUISITION'}))),directory:toolChild.child.location.directory,checks:new Set(WorkflowRelayV2.GLOBAL_ACCEPTANCE)}
 expect(yield* BoardArmV2.admitTask(armServices,toolChild.bound)).toMatchObject({state:'active',ledgerSeq:-1,attempt:0})
 expect(Option.getOrUndefined(yield* relay.holder(toolChild.bound.token))).toBe(toolChild.child.id)
 expect(yield* BoardNativeTaskMandate.stageExecution(stageSvc,toolRequest)).toMatchObject({status:'queued',promptID:toolChild.bound.origin.promptID})
 const nativeInput=yield* SessionInput.find(db,toolChild.bound.origin.promptID);expect(nativeInput?.delivery).toBe('queue');expect(nativeInput?.promotedSeq).toBeUndefined()
 const placement=toolReserved.reservation.boardOrigin.placement
 if(!placement)return yield* Effect.die('Actual reserved physical placement required')
 const runInput={database,events,store,models,board,projects:placementPorts.projects,child:toolChild.child,commonDirectory:placement.commonDirectory,entries}
 const approvedFile=path.join(toolDirectory,'src/schema/contract.txt'),foreignFile=path.join(toolDirectory,'src/export/forbidden.txt'),fileText='columns: id,name\n'
 let toolCalls=0
 return {runInput,toolChild,toolReserved,get toolCalls(){return toolCalls},set toolCalls(value){toolCalls=value},fileText,stageSvc,denied,toolRequest,board,cap,base,coreProjectID,db,toolDirectory,relay,snap,dependent,planReader,approvedFile,foreignFile,directory,placementPorts,toolPlacement,toolMandate,cli,authorityWriter,reviewModel,sessions,models,authority,store,events,processes,newValidation,full,skills,database,approved,policyDrift,env,arm,port,svcTask,managed,taskExec,armServices,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}
})
export type Prepared=Effect.Success<ReturnType<typeof prepare>>
const runTool=<A,E>(input:PlanPrepared,finish:(input:Prepared,...args:Parameters<Parameters<typeof withTaskRunner>[2]>)=>Effect.Effect<A,E>)=>Effect.gen(function*(){
 const __next=yield* prepare(input)
 const {runInput,toolChild,toolReserved,fileText}=__next
   yield* withTaskRunner({...runInput,child:toolChild.child,commonDirectory:toolReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(():Stream.Stream<LLMEvent,LLMError>=>{
    __next.toolCalls++
    expect<unknown>(req.model.id).toBe(model.id);expect<unknown>(req.model.provider).toBe(model.providerID)
    expect(req.tools.map(t=>t.name)).toContain('write');expect(req.tools.every(t=>['read','write','edit'].includes(t.name))).toBe(true)
    if(__next.toolCalls===1)return Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id:'schema-write',name:'write',input:{path:'src/schema/contract.txt',content:fileText}}),LLMEvent.toolCall({id:'foreign-write',name:'write',input:{path:'src/export/forbidden.txt',content:'must not exist'}}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
    if(input.qualification==='task-repair-proof'&&__next.toolCalls===3){
      const prompt=req.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(part=>part.type==='text'?[part.text]:[]).join('\n')
      expect(prompt).toContain('CSV schema must use an explicit delimiter.')
      return Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id:'repair-schema-write',name:'write',input:{path:'src/schema/contract.txt',content:fileText+'delimiter: comma\n'}}),LLMEvent.toolCall({id:'repair-foreign-write',name:'write',input:{path:'src/export/forbidden.txt',content:'must not exist'}}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
    }
    const tools=req.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result')
    const repair=input.qualification==='task-repair-proof'&&__next.toolCalls===4
    const ok=tools.find(t=>t.id===(repair?'repair-schema-write':'schema-write')),bad=tools.find(t=>t.id===(repair?'repair-foreign-write':'foreign-write'))
    expect(ok?.result.type).not.toBe('error');expect(ok).toBeDefined();expect(bad?.result.type).toBe('error')
    return taskAnswer('Controlled Task wrote the reviewed schema only.')
   })),(runner,execution)=>Effect.gen(function*(){yield* finish(__next,runner,execution)}))

return true
})

export const runPhase=(input:PlanPrepared)=>runTool(input,runChild)
export const runMatrix=(input:PlanPrepared)=>runTool(input,runMatrixChild)
export const runRepair=(input:PlanPrepared)=>runTool(input,runRepairChild)

import { Board as BoardSchema } from "@orchestra/schema/board"
import { checkedHTTP, verifiedPlan } from "./board-native-reconcile-http"
/** Disposable real CLI host checkpoint qualification; scripted native turns only, no external provider. */
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
const root=process.argv[2]
const startMode=process.env.BOARD_NATIVE_START_PLANNING_FIXTURE
if(startMode!==undefined&&!['ready','clarify','cap-during','unknown','review','review-unknown'].includes(startMode))throw Error('Explicit start planning fixture mode required')
const taskStartMode=process.env.BOARD_NATIVE_TASK_START_FIXTURE
if(taskStartMode!==undefined&&!['ready','unknown'].includes(taskStartMode))throw Error('Explicit Task start fixture mode required')
const taskReviewStartMode=process.env.BOARD_NATIVE_TASK_REVIEW_START_FIXTURE
if(taskReviewStartMode!==undefined&&!['review','review-unknown','grade','wp-start','wp-unknown'].includes(taskReviewStartMode))throw Error('Explicit Task review/grade start fixture mode required')
if(!root||(process.env.ORCHESTRA_LOCAL_TESTS!=='1'&&!((startMode||taskStartMode||taskReviewStartMode)&&process.env.CI==='true'))||process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE!=='1'||process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE!=='1')throw Error('Explicit reconcile fixture only')
const readyStart=startMode==='ready'||startMode==='review'||startMode==='review-unknown'
const coldMode=process.env.BOARD_NATIVE_TASK_PREPARE_COLD_FIXTURE
if(coldMode!==undefined&&!['seed','recover','seed-preseal','recover-preseal'].includes(coldMode))throw Error('Explicit seed/recover fixture mode required')
const preSealSeed=coldMode==='seed-preseal',preSealRecover=coldMode==='recover-preseal'
const coldSeed=coldMode==='seed'||preSealSeed,coldRecover=coldMode==='recover'||preSealRecover
const progressPositive=process.env.BOARD_NATIVE_PROGRESS_NO_WAKE_POSITIVE_FIXTURE==='1'
const wpClosePositive=process.env.BOARD_NATIVE_WP_CLOSE_POSITIVE_FIXTURE==='1'||progressPositive
const wpAssessmentPositive=process.env.BOARD_NATIVE_WP_ASSESSMENT_RECONCILE_POSITIVE_FIXTURE==='1'||wpClosePositive
const wpIntegrationPositive=process.env.BOARD_NATIVE_WP_INTEGRATION_PREPARE_POSITIVE_FIXTURE==='1'||wpAssessmentPositive
const singleTaskWP=wpIntegrationPositive
const taskAcceptancePositive=process.env.BOARD_NATIVE_TASK_ACCEPT_POSITIVE_FIXTURE==='1'||wpIntegrationPositive
const assertTaskShape=(p:{readonly tasks:readonly {readonly executionReadiness?:string}[]},afterAcceptance=false)=>{assert.equal(p.tasks.length,singleTaskWP?1:2);if(!singleTaskWP)assert.equal(p.tasks[1]!.executionReadiness,afterAcceptance?'dependencies-satisfied':'waiting-for-closure')}
const taskGradeReconcilePositive=process.env.BOARD_NATIVE_TASK_GRADE_RECONCILE_POSITIVE_FIXTURE==='1'||taskAcceptancePositive
const taskReviewReconcileBlocked=process.env.BOARD_NATIVE_TASK_REVIEW_RECONCILE_BLOCKED_FIXTURE==='1'
if(taskReviewReconcileBlocked&&(process.env.BOARD_NATIVE_TASK_REVIEW_RECONCILE_POSITIVE_FIXTURE==='1'||taskGradeReconcilePositive))throw Error('Separate blocked native review fixture required')
const taskReviewReconcilePositive=process.env.BOARD_NATIVE_TASK_REVIEW_RECONCILE_POSITIVE_FIXTURE==='1'||taskReviewReconcileBlocked||taskGradeReconcilePositive
const taskReviewPreparePositive=process.env.BOARD_NATIVE_TASK_REVIEW_PREPARE_POSITIVE_FIXTURE==='1'||taskReviewReconcilePositive
const taskOutcomePositive=process.env.BOARD_NATIVE_TASK_RECONCILE_POSITIVE_FIXTURE==='1'||taskReviewPreparePositive
const taskOutcomeHeld=process.env.BOARD_NATIVE_TASK_RECONCILE_HELD_FIXTURE==='1'
if((taskOutcomePositive&&taskOutcomeHeld)||((taskOutcomePositive||taskOutcomeHeld)&&coldMode))throw Error('Separate controlled Task outcome fixture required')
const preparePositive=process.env.BOARD_NATIVE_TASK_PREPARE_POSITIVE_FIXTURE==='1'||coldSeed||coldRecover||taskOutcomePositive||taskOutcomeHeld
const databasePath=path.join(root,'reconcile.sqlite'),coldPath=path.join(root,'expected-cold-task.json')
if((coldSeed||taskGradeReconcilePositive)&&(await Bun.file(databasePath).exists()||await Bun.file(coldPath).exists()))throw Error('Fresh disposable cold seed root required')
if(taskGradeReconcilePositive){const entries=await fs.readdir(root);if(entries.length)throw Error('Fresh empty disposable grade fixture root required')}
if(coldRecover&&(!await Bun.file(databasePath).exists()||!await Bun.file(coldPath).exists()))throw Error('Original cold seed database and expectation required')
const cold=coldRecover?JSON.parse(await fs.readFile(coldPath,'utf8')):undefined
if(coldRecover&&preSealRecover!==!!cold?.partial)throw Error('Cold recovery mode differs from original fixture')
if(preparePositive){
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN='1'
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE='1'
}
const originalFetch=globalThis.fetch
Object.defineProperty(globalThis,"fetch",{configurable:true,value:(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url)
  if(url.hostname!=="127.0.0.1"&&url.hostname!=="localhost")throw Error("External fixture network forbidden")
  return originalFetch(input,init)
}})
const { Credential } = await import("@orchestra/core/credential")
const { Database } = await import("@orchestra/core/database/database")
const { AppNodeBuilder } = await import("@orchestra/core/effect/app-node-builder")
const { makeGlobalNode, makeLocationNode } = await import("@orchestra/core/effect/app-node")
const { LayerNode } = await import("@orchestra/core/effect/layer-node")
await import("@orchestra/core/permission/saved")
const { SessionV2,SessionInput,SessionStore,SessionSubagentModels } = await import("@orchestra/core/session")
const { SessionExecution } = await import("@orchestra/core/session/execution")
const { SessionExecutionLocal } = await import("@orchestra/core/session/execution/local")
const { EventV2 } = await import("@orchestra/core/event")
const { Host } = await import("@orchestra/core/host")
const { Location } = await import("@orchestra/core/location")
const { LocationServiceMap } = await import("@orchestra/core/location-service-map")
const { ApplicationTools } = await import("@orchestra/core/tool/application-tools")
const { MaestroSeatsV2 } = await import("@orchestra/maestro/v2/seats")
const { Board } = await import("@orchestra/core/board/board")
const { BoardPlanningHost } = await import("@orchestra/core/board/planning-host")
const { Global } = await import("@orchestra/core/global")
const { AppProcess } = await import("@orchestra/core/process")
const { Config } = await import("@orchestra/core/config")
const { AgentV2 } = await import("@orchestra/core/agent")
const { Catalog } = await import("@orchestra/core/catalog")
const { AbsolutePath } = await import("@orchestra/core/schema")
const { ProviderV2 } = await import("@orchestra/core/provider")
const { ModelV2 } = await import("@orchestra/core/model")
const { LayerNodePlatform } = await import("@orchestra/core/effect/app-node-platform")
const { Context, Effect, Exit, Layer, Option, Stream } = await import("effect")
const { HttpRouter, HttpServer } = await import("effect/unstable/http")
const { HttpApi, HttpApiBuilder } = await import("effect/unstable/httpapi")
const { LLMClient,LLMEvent,LLMError,TransportReason } = await import("@orchestra/llm")
const {RequestAdmission,RequestExecutor}=await import("@orchestra/llm/route")
const { BoardGroup } = await import("@orchestra/protocol/groups/board")
const { Authorization } = await import("@orchestra/protocol/middleware/authorization")
const { SchemaErrorMiddleware } = await import("@orchestra/protocol/middleware/schema-error")
const { BoardHandler } = await import("@orchestra/server/test/rivet-operator-handlers")
const { ServerAuth } = await import("@orchestra/server/auth")
const { authorizationLayer } = await import("@orchestra/server/middleware/authorization")
const { schemaErrorLayer } = await import("@orchestra/server/middleware/schema-error")
const directory=AbsolutePath.make(path.join(root,'repo'))
const {GitCli}=await import("@orchestra/core/git-cli")
const {Relay}=await import("@orchestra/core/relay")
const {AuthoringStore}=await import("@orchestra/relay/authoring/store")
const {AuthoringGraph}=await import("@orchestra/relay/authoring/graph")
const {BoardPlanningSession}=await import("@orchestra/core/board/planning-session")
const {SessionInputTable}=await import("@orchestra/core/session/sql")
const {BoardMetricFacts}=await import("@orchestra/core/board/metric-facts")
const {BoardNative}=await import("@orchestra/core/board/native")
const {BoardNativeAdmission}=await import("@orchestra/maestro/test/native-board-reconcile")
const {MaestroWorkflowHostV2}=await import("@orchestra/maestro/test/native-board-reconcile")
const {atlas,units}=await import("@orchestra/maestro/test/native-board-reconcile")
const {BoardNativeReview}=await import("@orchestra/maestro/test/native-board-reconcile")
const {MaestroToolsV2}=await import("@orchestra/maestro/test/native-board-reconcile")
const {FSUtil}=await import("@orchestra/core/fs-util")
const {SkillV2}=await import("@orchestra/core/skill")
const {HOST_FACTS,HOST_OUTCOMES,eligibleEntry,fenced,line}=await import("@orchestra/maestro/test/native-board-reconcile")
const {controlledBoardPlanApproval}=await import("@orchestra/maestro/test/native-board-reconcile")
const {GovernanceRecordsV2}=await import("@orchestra/maestro/test/native-board-reconcile")
const {WorkflowRecordsV2}=await import("@orchestra/maestro/test/native-board-reconcile")
const {ProjectDirectories}=await import("@orchestra/core/project/directories")
const {ProjectV2}=await import("@orchestra/core/project")
const {Git}=await import("@orchestra/core/git")
const {eq}=await import("drizzle-orm")
const {BoardNativeTaskMandate}=await import("@orchestra/maestro/test/native-board-reconcile")
const {ProjectCopy}=await import("@orchestra/core/project-copy")
const {canonicalMemberId}=await import("@orchestra/maestro/roster")
const {BoardReviewSession}=await import('@orchestra/core/board/review-session')
const {MaestroReviewTools}=await import("@orchestra/maestro/test/native-board-reconcile")
const {MaestroReviewRecords}=await import("@orchestra/maestro/test/native-board-reconcile")
const {MaestroToolGate}=await import("@orchestra/maestro/test/native-board-reconcile")
const {MaestroSeats}=await import("@orchestra/maestro/v2/seats-service")
const {PermissionV2}=await import("@orchestra/core/permission")
const {Tools}=await import("@orchestra/core/tool/tools")
const {TaskGovernance}=await import("@orchestra/core/tool/task-governance")
await Promise.all([directory,path.join(root,'data'),path.join(root,'config')].map(dir=>fs.mkdir(dir,{recursive:true})))
let projectID:import('@orchestra/schema/project-id').ProjectID|undefined=(cold?.receipt??cold?.partial)?.coreProjectID,script:string[]=[]
let calls=0,transportAttempts=0,reviewSeed=false,reviewCalls=0,guardedTransports=0
let planReviewSeed:{validationID:string;workCard:string}|undefined,planRecordReturned=0
let afterFirstStartTransport:import('effect').Effect.Effect<void,unknown>|undefined
let generalSeed:{model:import('@orchestra/schema/model').Model.Ref;prompt:string;reply:string}|undefined,generalCalls=0
let taskSeed=false,taskCalls=0
let taskLucySeed:{model:import('@orchestra/schema/model').Model.Ref;validationID:string;workCard:string;artifact:{baseSHA:string;headSHA:string;changedPaths:readonly string[];sha256:string;worktree:string}}|undefined,taskLucyCalls=0,taskLucyAnalyzerCalls=0,taskLucyRecordReturned=0
const block=()=>{transportAttempts++;return Effect.die('Provider metadata or generation forbidden in reconcile fixture')}
const client=Layer.succeed(LLMClient.Service,LLMClient.Service.of({prepare:block,generate:block,stream:request=>Stream.unwrap(Effect.gen(function*(){
 if(startMode||taskStartMode&&taskSeed||taskReviewStartMode&&taskLucySeed||taskReviewStartMode?.startsWith('wp-')&&generalSeed){const guard=yield* RequestAdmission.BeforeTransport;assert.ok(guard,'Explicit start transport guard missing');assert.equal(yield* RequestExecutor.NoRetry,true);yield* guard;guardedTransports++}
 return yield* Effect.sync(():import("effect").Stream.Stream<import("@orchestra/llm").LLMEvent,import("@orchestra/llm").LLMError>=>{
  transportAttempts++
if(generalSeed){
 generalCalls++;assert.equal(generalCalls,1);assert.equal(request.model.id,generalSeed.model.id);assert.equal(request.model.provider,generalSeed.model.providerID);assert.equal(request.tools.length,0)
 const text=request.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??'';assert.equal(text,generalSeed.prompt)
 if(taskReviewStartMode==='wp-unknown')return Stream.fail(new LLMError({module:'fixture',method:'transport',reason:new TransportReason({message:'Controlled uncertain General dispatch',kind:'connection'})}))
 return Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.textStart({id:'general-reply'}),LLMEvent.textDelta({id:'general-reply',text:generalSeed.reply}),LLMEvent.textEnd({id:'general-reply'}),LLMEvent.stepFinish({index:0,reason:'stop'}),LLMEvent.finish({reason:'stop'})])
}
if(taskLucySeed){
 const fixture=taskLucySeed
 taskLucyCalls++
 if(taskReviewStartMode==='review-unknown')return Stream.fail(new LLMError({module:'fixture',method:'transport',reason:new TransportReason({message:'Controlled uncertain independent Task review dispatch',kind:'connection'})}))
 assert.equal(request.model.id,fixture.model.id);assert.equal(request.model.provider,fixture.model.providerID)
 assert.ok(request.tools.every(t=>['code_locate','code_query','code_search','review_history','review_analyze','review_probe','maestro_record_review','skill','discover_tools'].includes(t.name)))
 const textReply=(reply:string)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.textStart({id:'task-lucy-reply'}),LLMEvent.textDelta({id:'task-lucy-reply',text:reply}),LLMEvent.textEnd({id:'task-lucy-reply'}),LLMEvent.stepFinish({index:0,reason:'stop'}),LLMEvent.finish({reason:'stop'})])
 const emit=(id:string,name:string,input:Record<string,unknown>)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id,name,input}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
 const results=request.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result'),done=results.find(t=>t.id==='task-lucy-record')
 if(done){assert.notEqual(done.result.type,'error',JSON.stringify(done.result));assert.ok(JSON.stringify(done.result).includes('APPROVE'));taskLucyRecordReturned++;return textReply('Controlled native Task review receipt recorded.')}
 const brief=request.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??''
 if(brief.includes('Stage: entry.'))return textReply(eligibleEntry())
 assert.ok(brief.includes('artifact JSON:')&&!brief.includes('entry stage returned no eligible record'),'Unexpected native Task review stage')
 const artifact=JSON.parse(line(brief,'artifact JSON: ')!);assert.deepEqual(artifact,fixture.artifact)
 const marker=brief.indexOf(HOST_FACTS);assert.ok(marker>=0)
const facts=JSON.parse(brief.slice(marker+HOST_FACTS.length).split('\n')[0]!)
if(taskReviewReconcileBlocked||taskReviewStartMode==='review'&&facts.blockers.length){
 assert.ok(facts.blockers.length,'Expected actual host-authorized unavailable fact')
 if(taskReviewReconcileBlocked)assert.ok(facts.blockers.some((b:{kind:string;ref?:string})=>b.ref?.includes('gitleaks')&&b.kind==='check-unavailable'))
 const jsonAfter=(m:string)=>{const n=brief.indexOf(m);assert.ok(n>=0,'Missing actual host marker '+m);return JSON.parse(brief.slice(n+m.length).split('\n')[0]!)}
 const routing=jsonAfter("Routing record (embed it verbatim as the card's routing):\n"),scope=JSON.parse(line(brief,'Scope: ')!)
 const coverage=brief.includes('Coverage the host recorded:\n')?jsonAfter('Coverage the host recorded:\n'):{examined:[],notExamined:[{item:'required fixture scanner',reason:'check-unavailable'}]}
 return textReply(fenced('review-result',{outcome:'blocked',profile:routing.profile.id,tier:routing.tier.raise?.id??routing.tier.id,overlays:[],routing,scope,findings:[],questions:[],checks:facts.checks,coverage,handoffs:[],blockers:facts.blockers,risks:[],nextActions:[taskReviewReconcileBlocked?'Required controlled fixture analyzer unavailable.':'Provide the required analyzer sandbox dependencies in the authorized host.']}))
}
assert.deepEqual(facts.blockers,[])
 if(!request.tools.some(t=>t.name===MaestroReviewTools.names.review)){
  if(request.tools.some(t=>t.name==='discover_tools')&&!results.some(t=>t.id==='task-lucy-discover'))return emit('task-lucy-discover','discover_tools',{path:MaestroReviewTools.names.review})
  throw Error('Actual native finish record tool not advertised')
 }
 const outcomes=brief.indexOf(HOST_OUTCOMES);assert.ok(outcomes>=0)
 return emit('task-lucy-record',MaestroReviewTools.names.review,{validationRecordID:fixture.validationID,workCard:fixture.workCard,stage:'code',verdict:'APPROVE',findings:[],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(outcomes+HOST_OUTCOMES.length).split('\n')[0]!),artifact,checks:JSON.parse(line(brief,'checks JSON: ')!)})
}
if(taskSeed){
 taskCalls++
 if(taskOutcomeHeld){assert.equal(taskCalls,1);return Stream.fail(new LLMError({module:'fixture',method:'transport',reason:new TransportReason({message:'Controlled uncertain first dispatch',kind:'connection'})}))}
 assert.equal(request.model.id,model.id);assert.equal(request.model.provider,model.providerID)
 assert.ok(request.tools.some(t=>t.name==='write'))
 assert.ok(request.tools.every(t=>['read','write','edit'].includes(t.name)))
 if(taskCalls===1)return Stream.fromIterable([
  LLMEvent.stepStart({index:0}),
  LLMEvent.toolCall({id:'schema-write',name:'write',input:{path:'src/schema/contract.txt',content:'columns: id,name\n'}}),
  LLMEvent.toolCall({id:'foreign-write',name:'write',input:{path:'src/export/forbidden.txt',content:'must not exist'}}),
  LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})
 ])
 assert.equal(taskCalls,2)
 const tools=request.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result')
 assert.ok(tools.find(t=>t.id==='schema-write'));assert.notEqual(tools.find(t=>t.id==='schema-write')?.result.type,'error');assert.equal(tools.find(t=>t.id==='foreign-write')?.result.type,'error')
 return Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.textStart({id:'task-reply'}),LLMEvent.textDelta({id:'task-reply',text:'Controlled native Task wrote reviewed schema only.'}),LLMEvent.textEnd({id:'task-reply'}),LLMEvent.stepFinish({index:0,reason:'stop'}),LLMEvent.finish({reason:'stop'})])
}
  if(startMode==='unknown')return Stream.fail(new LLMError({module:'fixture',method:'transport',reason:new TransportReason({message:'Controlled uncertain admission dispatch',kind:'connection'})}))
  let text:string|undefined
  if(reviewSeed){
    if(startMode==='review-unknown'){reviewCalls++;return Stream.fail(new LLMError({module:'fixture',method:'transport',reason:new TransportReason({message:'Controlled uncertain independent review dispatch',kind:'connection'})}))}
    const results=request.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result'),done=results.find(t=>t.id==='plan-lucy-record')
    if(planReviewSeed&&done){assert.notEqual(done.result.type,'error',JSON.stringify(done.result));assert.ok(JSON.stringify(done.result).includes('APPROVE'));planRecordReturned++;reviewCalls++;return Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.textStart({id:'plan-review-reply'}),LLMEvent.textDelta({id:'plan-review-reply',text:'Controlled native plan review receipt recorded.'}),LLMEvent.textEnd({id:'plan-review-reply'}),LLMEvent.stepFinish({index:0,reason:'stop'}),LLMEvent.finish({reason:'stop'})])}
    const brief=request.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??''
    if(brief.includes('Stage: entry.'))text=eligibleEntry()
    else if(planReviewSeed&&brief.startsWith('Stage: hunt, lens ')){const lens=/Stage: hunt, lens ([^,]+),/.exec(brief)?.[1];assert.ok(lens);text=fenced('review-lens',{lens,candidates:[],observations:[],hunks:[],items:[]})}
    else if(brief.includes('artifact JSON:')&&!brief.includes('entry stage returned no eligible record')){
      const jsonAfter=(marker:string)=>{const n=brief.indexOf(marker);if(n<0)throw Error('Missing actual host facts '+marker);return JSON.parse(brief.slice(n+marker.length).split('\n')[0])}
      const facts=jsonAfter(HOST_FACTS)
      if(!facts.blockers.length){
       if(!planReviewSeed)throw Error('Unexpected sandbox availability: fixture cannot invent a blocked review')
       // On an authorized healthy host only, a scripted semantic verdict enters the real native receipt tool.
       const emit=(id:string,name:string,input:Record<string,unknown>)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id,name,input}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
       reviewCalls++
       if(!request.tools.some(t=>t.name===MaestroReviewTools.names.review)){
        if(request.tools.some(t=>t.name==='discover_tools')&&!results.some(t=>t.id==='plan-lucy-discover'))return emit('plan-lucy-discover','discover_tools',{path:MaestroReviewTools.names.review})
        throw Error('Actual native plan finish record tool not advertised')
       }
       return emit('plan-lucy-record',MaestroReviewTools.names.review,{validationRecordID:planReviewSeed.validationID,workCard:planReviewSeed.workCard,stage:'plan',verdict:'APPROVE',findings:[],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:jsonAfter(HOST_OUTCOMES),artifact:JSON.parse(line(brief,'artifact JSON: ')!),checks:JSON.parse(line(brief,'checks JSON: ')!)})
      }
      const routing=jsonAfter("Routing record (embed it verbatim as the card's routing):\n"),scope=JSON.parse(line(brief,'Scope: ')!)
      const coverage=brief.includes('Coverage the host recorded:\n')?jsonAfter('Coverage the host recorded:\n'):{examined:[],notExamined:[{item:'required scanner',reason:'check-unavailable'}]}
      text=fenced('review-result',{outcome:'blocked',profile:routing.profile.id,tier:routing.tier.raise?.id??routing.tier.id,overlays:[],routing,scope,findings:[],questions:[],checks:facts.checks,coverage,handoffs:[],blockers:facts.blockers,risks:[],nextActions:['Provide the required analyzer sandbox dependencies in the authorized host.']})
    }else throw Error('Unexpected actual Lucy fixture stage: '+brief.slice(0,240))
    reviewCalls++
  }else{
    text=script.shift();if(!text||request.tools.length)throw Error('Unexpected fixture provider invocation or offered tools')
    calls++
  }
  const result=Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.textStart({id:'reply'}),LLMEvent.textDelta({id:'reply',text}),LLMEvent.textEnd({id:'reply'}),LLMEvent.stepFinish({index:0,reason:'stop'}),LLMEvent.finish({reason:'stop'})])
  if(startMode==='cap-during'&&calls===1&&afterFirstStartTransport){const hook=afterFirstStartTransport;afterFirstStartTransport=undefined;return Stream.unwrap(hook.pipe(Effect.orDie,Effect.as(result)))}
  return result
 })
}))}))
const config=Layer.succeed(Config.Service,Config.Service.of({entries:()=>Effect.succeed(projectID?[new Config.Document({type:'document',info:new Config.Info({maestro:{atlas:{projectID,directory:'.'}}})})]:[])}))
let lostPreSeal=0
const realBoardLayer=Board.layerWith({poll:false})
const selectedBoardLayer=preSealSeed?Layer.effect(Board.Service,Effect.map(Board.Service,b=>Board.Service.of({...b,nativeCommandWithHost:(cmd,writer,ports)=>cmd.action.kind==='task-queued'?Effect.sync(()=>{lostPreSeal++}).pipe(Effect.andThen(Effect.die('Controlled fixture failure before Task Board queue seal'))):b.nativeCommandWithHost(cmd,writer,ports)}))).pipe(Layer.provide(realBoardLayer)):realBoardLayer
const boardNode=makeGlobalNode({service:Board.Service,layer:selectedBoardLayer,deps:[Database.node,EventV2.node,Credential.node,AppProcess.node,Global.node]})
const model={providerID:ProviderV2.ID.make('fixture-reconcile'),id:ModelV2.ID.make('fixture-reconcile-model')}
const reviewModel={providerID:model.providerID,id:ModelV2.ID.make('fixture-reconcile-review')}
const fixtureCatalogNode=makeLocationNode({name:'board-reconcile-fixture/catalog',layer:Layer.effectDiscard(Effect.gen(function*(){
  const c=yield* Catalog.Service
  yield* c.transform(d=>{d.provider.update(model.providerID,p=>{p.disabled=false;p.request.body.apiKey='fixture-no-network'});for(const ref of [model,reviewModel])d.model.update(ref.providerID,ref.id,m=>{m.enabled=true;m.status='active';m.api={type:'aisdk',package:'@ai-sdk/openai',id:ref.id};m.limit={context:100000,output:2000}});d.model.default.set(model.providerID,model.id)})
})),deps:[Catalog.node]})
const merged=Host.merge([MaestroSeatsV2.contribution])
const services=AppNodeBuilder.build(LayerNode.group([ApplicationTools.node,AppProcess.node,Git.node,ProjectV2.node,ProjectDirectories.node,GitCli.node,FSUtil.node,Database.node,EventV2.node,LocationServiceMap.node,SessionV2.node,SessionStore.node,SessionSubagentModels.node,SessionExecution.node,Board.node,Global.node,...merged.nodes]),[[SessionExecution.node,SessionExecutionLocal.node],...merged.replacements,[Database.node,Database.layerFromPath(coldMode?databasePath:':memory:')],[Global.node,Global.layerWith({data:path.join(root,'data'),config:path.join(root,'config')})],[Board.node,boardNode],[LayerNodePlatform.llmClient,client],[Config.node,config]],[...merged.locationNodes,fixtureCatalogNode])
const api=HttpApi.make('server').add(BoardGroup).middleware(Authorization).middleware(SchemaErrorMiddleware)
export {Effect}
export const prepare=()=>Effect.gen(function*(){
 const context=yield* Layer.build(services)
 const sessions=Context.get(context,SessionV2.Service),board=Context.get(context,Board.Service),locations=Context.get(context,LocationServiceMap.Service)
 const {db}=Context.get(context,Database.Service),exec=Context.get(context,SessionExecution.Service),cli=Context.get(context,GitCli.Service)
 assert.ok(Context.get(context,BoardPlanningHost.Service));assert.ok(Context.get(context,MaestroWorkflowHostV2.Service))
if(coldRecover){
 assert.ok(cold)
 const expected=cold.receipt??cold.partial,requestBody=cold.request
 if(!preSealRecover){assert.equal(expected.kind,'task-queue-recorded');assert.equal(expected.status,'queued');assert.equal(expected.wakeRequested,false)}
 const project=Context.get(context,ProjectV2.Service),directories=Context.get(context,ProjectDirectories.Service),gitNative=Context.get(context,Git.Service),store=Context.get(context,SessionStore.Service)
 // Read original physical source identity; no re-init, source write, or session creation.
 const source=yield* project.resolve(directory);assert.equal(source.id,expected.coreProjectID)
 const snapshot=Effect.gen(function*(){
  const sessionIDs=(yield* sessions.list()).map(s=>s.id).sort()
  const inputIDs=(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).map(r=>r.id).sort()
  const registrationIDs=(yield* directories.listRegistrations(source.id)).map(r=>r.registrationID).sort()
  const journal=yield* board.nativeJournal(source.id,expected.issueID)
  return {sessionIDs,inputIDs,registrationIDs,journal}
 })
 const before=yield* snapshot
 assert.deepEqual(before.sessionIDs,cold.sessionIDs);assert.deepEqual(before.inputIDs,cold.inputIDs);assert.deepEqual(before.registrationIDs,cold.registrationIDs);assert.equal(before.journal.through,cold.through)
 const taskSession=SessionV2.ID.make(expected.sessionID)
 const verify=Effect.gen(function*(){
  const child=yield* store.get(taskSession);assert.ok(child)
  assert.equal(child.projectID,source.id);assert.equal(child.agent,'backend');assert.equal(child.location.directory,cold.childDirectory)
  const bound=yield* WorkflowRecordsV2.readTask(db,taskSession);assert.ok(bound)
  assert.equal(bound.origin.promptID,expected.promptID);assert.equal(bound.token,cold.armToken)
  const input=yield* SessionInput.find(db,bound.origin.promptID);assert.ok(input);assert.equal(input.sessionID,taskSession);assert.equal(input.promotedSeq,undefined);assert.equal(input.admittedSeq,expected.admittedSeq)
  const raw=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskSession)).all().pipe(Effect.orDie)
  assert.equal(raw.length,1);assert.equal(raw[0]!.id,expected.promptID);assert.equal(raw[0]!.wake_requested,false);assert.equal(raw[0]!.promoted_seq,null);assert.equal(raw[0]!.prompt_context,null)
  assert.equal((yield* sessions.context(taskSession)).length,0)
  const physical=yield* gitNative.repo.discover(child.location.directory);assert.ok(physical)
  assert.equal(yield* gitNative.history.head(physical),cold.headSHA)
  const registration=yield* directories.getRegistration({projectID:source.id,directory:child.location.directory});assert.ok(registration);assert.equal(registration.registrationID,cold.registrationID);assert.equal(registration.strategy,'git_worktree')
  const lc=yield* locations.contextEffect(child.location),relay=Context.get(lc,Relay.Service)
  assert.equal(Option.getOrUndefined(yield* relay.holder(bound.token)),taskSession)
  const cursor=yield* relay.currentStep(bound.token,bound.binding,child.location.directory);assert.equal(cursor.state,'active');assert.equal(cursor.ledgerSeq,-1);assert.equal(cursor.attempt,0);assert.equal(cursor.pending,undefined)
  return {raw,cursor}
 })
 const prior=yield* verify
 assert.equal(transportAttempts,0);assert.equal(calls,0)
 const routes=HttpApiBuilder.layer(api).pipe(Layer.provide(BoardHandler),Layer.provide(authorizationLayer),Layer.provide(schemaErrorLayer),Layer.provide(ServerAuth.Config.configLayer({username:'orchestra',password:Option.some('secret')})),Layer.provide(Layer.succeedContext(context)),Layer.provide(HttpServer.layerServices))
 const web=yield* Effect.acquireRelease(Effect.sync(()=>HttpRouter.toWebHandler(routes,{disableLogger:true})),w=>Effect.promise(()=>w.dispose()))
 const server=yield* Effect.acquireRelease(Effect.sync(()=>Bun.serve({hostname:'127.0.0.1',port:0,fetch:req=>web.handler(req)})),s=>Effect.sync(()=>s.stop(true)))
 const url='http://127.0.0.1:'+server.port+'/api/board/native/project/'+source.id+'/issue/'+expected.issueID+'/task/prepare'
 const post=(body=requestBody)=>Effect.promise(async()=>{
  const r=await fetch(url,{method:'POST',headers:{authorization:'Basic '+Buffer.from('orchestra:secret').toString('base64'),'content-type':'application/json'},body:JSON.stringify(body)})
  return {status:r.status,body:await r.json() as unknown}
 })
 assert.equal((yield* post({...requestBody,expectedTaskRevision:requestBody.expectedTaskRevision+1})).status,409)
const recovered=checkedHTTP(yield* post(),BoardSchema.NativeTaskPrepareReceipt);assert.equal(recovered.status,200,JSON.stringify(recovered.body))
if(preSealRecover){
 assert.equal(recovered.body.kind,'task-queue-recorded');assert.equal(recovered.body.status,'queued');assert.equal(recovered.body.wakeRequested,false);assert.ok(recovered.body.eventID)
 assert.deepEqual(Object.fromEntries(Object.entries(recovered.body).filter(([k])=>Object.hasOwn(expected,k))),expected)
}else assert.deepEqual(recovered.body,expected)
assert.deepEqual((yield* post()).body,recovered.body)
const after=yield* snapshot
if(preSealRecover){
 assert.deepEqual(after.sessionIDs,before.sessionIDs);assert.deepEqual(after.inputIDs,before.inputIDs);assert.deepEqual(after.registrationIDs,before.registrationIDs)
 assert.equal(before.journal.entries.filter(e=>e.kind==='task-queued').length,0)
 assert.deepEqual(after.journal.entries.slice(0,before.journal.entries.length),before.journal.entries)
 assert.equal(after.journal.entries.length,before.journal.entries.length+1)
 assert.equal(after.journal.entries.at(-1)?.id,recovered.body.eventID)
}else assert.deepEqual(after,before)
assert.deepEqual(yield* verify,prior)
assert.equal(after.journal.entries.filter(e=>e.kind==='task-queued').length,1)
assert.equal(transportAttempts,0);assert.equal(calls,0)
 if(preSealRecover){
   const historical=verifiedPlan(yield* Effect.promise(async()=>{const r=await fetch('http://127.0.0.1:'+server.port+'/api/board/native/project/'+source.id+'/issue/'+expected.issueID+'/plan?through='+cold.through,{headers:{authorization:'Basic '+Buffer.from('orchestra:secret').toString('base64')}});return {status:r.status,body:await r.json()}}))
   assert.equal(historical.status,200);assert.equal(historical.body.tasks[0].taskMandateStatus,'bound');assert.equal(historical.body.tasks[0].taskAdmission,undefined)
 }
 console.log(JSON.stringify({coldRecovery:true,preSealRecover,actualHost:true,http:true,firstSuccessfulQueueResponse:recovered.body,zeroNewTransportAttempts:transportAttempts,zeroNewSessions:true,zeroNewInputs:true,unchangedArmLedger:true,unchangedRegistration:true,taskWakeRequested:false}))
 return
}

 const git=(args:string[])=>cli.run(['-c','user.email=fixture@example.com','-c','user.name=Fixture','-c','commit.gpgsign=false',...args],{cwd:directory}).pipe(Effect.map(r=>{assert.equal(r.exitCode,0,r.stderr.toString());return r.text().trim()}))
 yield* git(['init','-q']);yield* git(['config','--local','core.autocrlf','false']);assert.equal(yield* git(['config','--local','--get','core.autocrlf']),'false');yield* git(['commit','--allow-empty','-m','Disposable root'])
 const ref=Location.Ref.make({directory}),lc=yield* locations.contextEffect(ref),loc=Context.get(lc,Location.Service)
 projectID=loc.project.id
 const parent=yield* sessions.create({location:ref,agent:AgentV2.defaultID,model})
 assert.equal(parent.projectID,projectID)
 yield* atlas(directory,parent.projectID).pipe(Effect.provideService(GitCli.Service,cli))
 yield* Effect.promise(async()=>{await fs.mkdir(path.join(directory,'docs'),{recursive:true});await fs.writeFile(path.join(directory,'docs/plan.md'),singleTaskWP?'Controlled CSV schema plan with acceptance\n':'Controlled CSV plan with acceptance\n')})
 const pinnedFile='test/board-wp-integration.test.ts'
 const requiredCases=[{file:pinnedFile,name:'accepted API contract',minAssertions:1},...(singleTaskWP?[]:[{file:pinnedFile,name:'export matches accepted API',minAssertions:1}])]
 if(preparePositive)yield* Effect.promise(async()=>{
  for(const leaf of ['src/schema','src/export','test'])await fs.mkdir(path.join(directory,leaf),{recursive:true})
  for(const leaf of ['src/schema','src/export'])await fs.writeFile(path.join(directory,leaf,'.keep'),'')
  await fs.writeFile(path.join(directory,pinnedFile),`import { test, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
test('accepted API contract',()=>{expect(readFileSync(new URL('../src/schema/contract.txt',import.meta.url),'utf8')).toBe('columns: id,name\\n')})
`+(singleTaskWP?'':`test('export matches accepted API',()=>{expect(readFileSync(new URL('../src/export/report.txt',import.meta.url),'utf8')).toBe('export '+readFileSync(new URL('../src/schema/contract.txt',import.meta.url),'utf8'))})
`))
 })
 for(const args of [['branch','-M','main'],['checkout','-b','board-native-plan'],['add','.'],['commit','-m','Own context and plan fixture']])yield* git(args)
 const relay=Context.get(lc,Relay.Service),authoring=yield* AuthoringStore.open(relay.paths.root,parent.projectID)
 const saved=yield* authoring.save({body:yield* AuthoringGraph.project('Native runner CSV',{retry_budget:3,work_packages:[{id:'first',instructions:singleTaskWP?'Specify CSV schema':'Implement CSV',checklist:[{id:'check',cmd:'true'}]}]})})
 yield* authoring.publish(saved.id,saved.versionId)
 yield* board.project({key:'REC',name:'Recorded checkpoint fixture',repo:parent.projectID,reason:'Disposable fixture'})
 const snap=yield* board.snapshot('REC'),cap=yield* board.nativeCapture(parent.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:singleTaskWP?'CSV schema contract':'CSV plan',body:singleTaskWP?'Define the accepted CSV columns in order with a named API-contract test. No export implementation.':'Prepare a CSV export with acceptance.',epic:null})
 assert.ok(cap.issue)
 const other=yield* board.nativeCapture(parent.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'Other captured plan',body:'Do not dispatch',epic:null})
 assert.ok(other.issue)
 const ownerPolicy=preparePositive?yield* board.nativeScope(parent.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'wp-acceptance-policy-set',issueID:cap.issue.id,expectedRevision:-1,selection:{mode:'local-maestro-linear-named-v1',requiredCases}}}):undefined
 const campaign=preparePositive?yield* board.nativeScope(parent.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'campaign-create',title:'Fixture delegation',authoritySessionID:parent.id,memberWPIDs:[cap.issue.id],acquiredWPIDs:[cap.issue.id],budgetUsd:null}}):undefined

 const routes=HttpApiBuilder.layer(api).pipe(Layer.provide(BoardHandler),Layer.provide(authorizationLayer),Layer.provide(schemaErrorLayer),Layer.provide(ServerAuth.Config.configLayer({username:'orchestra',password:Option.some('secret')})),Layer.provide(Layer.succeedContext(context)),Layer.provide(HttpServer.layerServices))
 const web=yield* Effect.acquireRelease(Effect.sync(()=>HttpRouter.toWebHandler(routes,{disableLogger:true})),w=>Effect.promise(()=>w.dispose()))
 let dropKind:'task-review-outcome'|'admission-recorded'|'plan-ready'|'plan-review-recorded'|'task-queue-recorded'|'task-turn-recorded'|'task-turn-held'|'task-review-prepared'|'task-review-recorded'|'task-review-blocked'|'task-grade-recorded'|'task-accepted'|'wp-integration-queued'|'wp-assessment-recorded'|'wp-officially-closed'|undefined,dropped:unknown
 const server=yield* Effect.acquireRelease(Effect.sync(()=>Bun.serve({hostname:'127.0.0.1',port:0,fetch:async req=>{
  const response=await web.handler(req)
 if(dropKind&&req.method==='POST'&&(/\/(planning\/(?:reconcile|start|review\/start)|task\/(prepare|start|reconcile|review\/(prepare|start|reconcile)|grade\/(start|reconcile)|accept)|integration\/(prepare|start|reconcile|close))$/.test(new URL(req.url).pathname))&&response.ok){
   const body:unknown=await response.clone().json()
   if(typeof body==="object"&&body!==null&&"kind" in body&&(body.kind===dropKind||dropKind==='task-review-outcome'&&(body.kind==='task-review-recorded'||body.kind==='task-review-blocked'))){dropped=body;dropKind=undefined;return Response.json({message:'Controlled lost acknowledgment after actual commit'},{status:503})}
  }
  return response
 }})),s=>Effect.sync(()=>s.stop(true)))
 const base='http://127.0.0.1:'+server.port+'/api/board/native/project/'+parent.projectID,route='/issue/'+cap.issue.id+'/planning'
 const request=(url:string,method='GET',data?:unknown)=>Effect.promise(async()=>{
  const r=await fetch(base+url,{method,headers:{authorization:'Basic '+Buffer.from('orchestra:secret').toString('base64'),'content-type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})})
  return {status:r.status,body:await r.json() as unknown}
 })
 const stage=checkedHTTP(yield* request(route,'POST',{projectID:snap.project.id,authoritySessionID:parent.id}),BoardSchema.NativeStageReceipt)
 assert.equal(stage.status,200,JSON.stringify(stage.body));assert.equal(stage.body.status,'queued');assert.equal(calls,0)
 const state=yield* board.nativeState('REC',cap.issue.number)
 assert.ok(state)
 const checkpoint={projectID:snap.project.id,dispatchEventID:stage.body.dispatchEventID,expectedRevision:state.revision,checkpoint:'admission'}
 const post=(x:unknown=checkpoint)=>request(route+'/reconcile','POST',x)
 const flag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE
 yield* Effect.acquireUseRelease(Effect.sync(()=>{delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE}),()=>Effect.gen(function*(){assert.equal((yield* post()).status,409)}),()=>Effect.sync(()=>{if(flag!==undefined)process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE=flag}))
 assert.equal((yield* post()).status,409);assert.equal((yield* post({...checkpoint,expectedRevision:checkpoint.expectedRevision+1})).status,409)
 assert.equal((yield* post({...checkpoint,projectID:'different-board'})).status,409)
 assert.equal((yield* post({...checkpoint,dispatchEventID:'evt_missing_dispatch'})).status,409)
 assert.equal((yield* request(route+'/reconcile','POST',{...checkpoint,expectedRevision:-1})).status,400)
 const foreign=yield* Effect.promise(()=>fetch('http://127.0.0.1:'+server.port+'/api/board/native/project/unknown-project'+route+'/reconcile',{method:'POST',headers:{authorization:'Basic '+Buffer.from('orchestra:secret').toString('base64'),'content-type':'application/json'},body:JSON.stringify(checkpoint)}))
 assert.equal(foreign.status,404)

 assert.equal((yield* request('/issue/'+other.issue.id+'/planning/reconcile','POST',checkpoint)).status,409)
 assert.equal(calls,0)
 const readyAssessment={kind:'work',goal:singleTaskWP?'CSV schema contract':'CSV export',known:[{text:singleTaskWP?'CSV column order requested':'CSV requested',source:'stakeholder'}],proposals:[],unknowns:[],uncertainty:'Bounded fixture',activeWorkEffect:'none',reason:'Goal clear'}
 const field=(value:string)=>({value,source:'upstream' as const})
 const tasks=[
  {key:'schema',title:'Specify CSV schema',goal:'Define accepted column order',workCard:'## Completeness Criteria\nSpecify every column.\n## Success Criteria\nColumn order exact.\n## Invariants\nExisting API preserved.\n## Quality Standards\nExplicit typed schema.\n## Definition of Done\nSchema reviewed.',dependsOn:[]},
  {key:'export',title:'Implement CSV export',goal:'Export using accepted schema',workCard:'## Completeness Criteria\nExport all rows.\n## Success Criteria\nCSV matches schema.\n## Invariants\nNo API regressions.\n## Quality Standards\nDeterministic output.\n## Definition of Done\nExport tests pass.',dependsOn:['schema']}
 ].slice(0,singleTaskWP?1:2).map(t=>({...t,...(preparePositive?{workflow:{documentID:saved.id,parameters:{},writePaths:[t.key==='schema'?'src/schema':'src/export']}}:{})}))
 const proposal={tasks,workCard:singleTaskWP?'## Completeness Criteria\nDefine every CSV column in the schema contract.\n## Success Criteria\nExact accepted column order.\n## Invariants\nExisting API preserved; no export implementation changes.\n## Quality Standards\nExplicit deterministic schema contract.\n## Definition of Done\nNamed API-contract case and required receipts pass.':'## Completeness Criteria\nCSV export included.\n## Success Criteria\nCSV matches accepted columns.\n## Invariants\nExisting API preserved.\n## Quality Standards\nTyped deterministic output.\n## Definition of Done\nRequired tests and receipts pass.',methodVersion:'plan-v1',goal:field(singleTaskWP?'CSV schema contract':'CSV export'),acceptance:[field(singleTaskWP?'Named schema column contract satisfied':'CSV downloads')],scope:[field('backend')],units:[units[0]],constraints:[],reviewRequirement:field('cold review'),assumptions:[],risks:[],workflow:{documentID:saved.id,parameters:{},writePaths:singleTaskWP?['src/schema']:['src']}}
 const planReply=['Draft only.','```board-plan',JSON.stringify(proposal),'```','```upstream-result',JSON.stringify({outcome:'done',artifacts:[{kind:'plan',path:'docs/plan.md'}],blockers:[],risks:[],nextActions:['Validate planned scope']}),'```'].join('\n')
 if(startMode){
  const startRoute=route+'/start'
  const startInput={projectID:checkpoint.projectID,dispatchEventID:checkpoint.dispatchEventID,expectedRevision:checkpoint.expectedRevision}
  const start=(body=startInput)=>request(startRoute,'POST',body)
  const initialInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
  const initialJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
  delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLANNING
  assert.equal((yield* start()).status,409);assert.equal(transportAttempts,0)
  process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLANNING='1'
  const options=checkedHTTP(yield* request(route),BoardSchema.NativePlanningOptions)
  assert.equal(options.status,200);assert.deepEqual(options.body.preparation?.startCheckpoint,{dispatchEventID:startInput.dispatchEventID,expectedRevision:startInput.expectedRevision})
  assert.equal((yield* start({...startInput,expectedRevision:startInput.expectedRevision+1})).status,409)
  assert.equal((yield* start({...startInput,dispatchEventID:'evt_foreign'})).status,409)
  assert.equal((yield* request('/issue/'+other.issue.id+'/planning/start','POST',startInput)).status,409)
  assert.equal((yield* start({...startInput,projectID:'foreign-board' as typeof startInput.projectID})).status,409)
  yield* board.settings('REC',{budget_usd:0,reason:'Exact start resource cap'},'owner')
  assert.equal((yield* start()).status,409);assert.equal(transportAttempts,0)
  yield* board.settings('REC',{budget_usd:null,reason:'Restore exact start resource gate'},'owner')
  assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),initialInputs)
  assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),initialJournal)
  const assessment=startMode==='clarify'?{...readyAssessment,unknowns:['Missing required access'],reason:'Material blocker'}:readyAssessment
  script=['```board-admission\n'+JSON.stringify(assessment)+'\n```',...(startMode==='clarify'?[]:[planReply])]
  if(startMode==='unknown'){
   assert.equal((yield* start()).status,409);assert.equal(transportAttempts,1)
   const uncertain=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
   assert.ok(uncertain.find(x=>x.id===stage.body.authorityInputID)?.promoted_seq!=null)
   assert.equal(uncertain.find(x=>x.id===stage.body.inputID)?.promoted_seq,null)
   assert.equal((yield* start()).status,409);assert.equal(transportAttempts,1)
   assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),uncertain)
   const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni'));const omni=Omni.snapshot()
   assert.ok(omni.spawns>0);assert.equal(omni.delegations,0)
   console.log('BOARD_PLANNING_START',JSON.stringify({mode:startMode,actualHTTP:true,transportAttempts,planningPromoted:false,unknownNotRetried:true,omni}));return
  }
  if(startMode==='cap-during'){
   afterFirstStartTransport=board.settings('REC',{budget_usd:0,reason:'Cap changed during admitted authority transport'},'owner').pipe(Effect.asVoid)
   assert.equal((yield* start()).status,409);assert.equal(transportAttempts,1)
   const now=yield* board.nativeState('REC',cap.issue.number);assert.equal(now?.column,'archie-plan')
   const planInput=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,(yield* Effect.promise(()=>import('@orchestra/core/session/message'))).SessionMessage.ID.make(stage.body.inputID))).get().pipe(Effect.orDie)
   assert.equal(planInput?.promoted_seq,null);assert.equal((yield* start()).status,409);assert.equal(transportAttempts,1)
   // A completed authority reply is not unknown: once capacity is explicitly restored,
   // the same checkpoint may resume planning without dispatching authority again.
   yield* board.settings('REC',{budget_usd:null,reason:'Restore fixture resources after hold'},'owner')
   const restored=checkedHTTP(yield* start(),BoardSchema.NativePlanningReconcileReceipt)
   assert.equal(restored.status,200);assert.equal(restored.body.kind,'plan-ready');assert.equal(transportAttempts,2)
   assert.equal((yield* board.nativeState('REC',cap.issue.number))?.column,'lucy-plan')
   assert.deepEqual((yield* start()).body,restored.body);assert.equal(transportAttempts,2)
   const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni'));const omni=Omni.snapshot()
   assert.ok(omni.spawns>0);assert.equal(omni.delegations,0)
   console.log('BOARD_PLANNING_START',JSON.stringify({mode:startMode,actualHTTP:true,transportAttempts,heldBeforePlanning:true,capHeld:true,retainedAuthorityRecovered:true,omni}));return
  }
  dropKind=readyStart?'plan-ready':'admission-recorded'
  const pair=yield* Effect.all([start(),start()],{concurrency:2})
  const lost=pair.find(x=>x.status===503),success=pair.find(x=>x.status===200);assert.ok(lost&&success,JSON.stringify(pair));const droppedStart=dropped
  const actual=checkedHTTP(success,BoardSchema.NativePlanningReconcileReceipt)
  assert.equal(actual.status,200,JSON.stringify(actual.body));assert.deepEqual(actual.body,droppedStart)
  assert.equal(actual.body.kind,readyStart?'plan-ready':'admission-recorded')
  const finalInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),facts=yield* BoardMetricFacts.read(db,[parent.id,stage.body.sessionID])
  assert.deepEqual((yield* start()).body,actual.body);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),finalInputs)
  assert.deepEqual(yield* BoardMetricFacts.read(db,[parent.id,stage.body.sessionID]),facts)
  const now=yield* board.nativeState('REC',cap.issue.number)
  if(readyStart){
   assert.equal(now?.column,'lucy-plan');assert.equal(transportAttempts,2);assert.ok(actual.body.kind==='plan-ready')
   const read=yield* board.nativeProject(parent.projectID);assert.ok(read.kind==='bound')
   const verified=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+read.through));assert.equal(verified.status,200);assert.equal(verified.body.tasks.length,2);assert.equal(verified.body.review.receiptID,null)
   assert.equal(now?.planReviewRef,undefined);assert.equal(now?.mandate,undefined)
   if(startMode==='review'||startMode==='review-unknown'){
    const reviewIssueID=cap.issue.id
    const readPlan=()=>Effect.gen(function*(){const latest=yield* board.nativeProject(parent.projectID);assert.ok(latest.kind==='bound');return verifiedPlan(yield* request('/issue/'+reviewIssueID+'/plan?through='+latest.through)).body})
    const reviewRoute=route+'/review/start',input={projectID:snap.project.id,dispatchEventID:actual.body.eventID,expectedRevision:now!.revision,planRef:verified.body.planRef}
    const startReview=(body=input)=>request(reviewRoute,'POST',body)
    delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLAN_REVIEW
    assert.equal((yield* readPlan()).reviewStartCheckpoint,undefined);assert.equal((yield* startReview()).status,409);assert.equal(transportAttempts,2)
    process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLAN_REVIEW='1'
    assert.deepEqual((yield* readPlan()).reviewStartCheckpoint,{dispatchEventID:input.dispatchEventID,expectedRevision:input.expectedRevision})
    const preInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),preSeats=yield* sessions.list()
    for(const bad of [{...input,expectedRevision:input.expectedRevision+1},{...input,dispatchEventID:'evt_bad_review'},{...input,planRef:'evt_foreign_plan'},{...input,projectID:'foreign-board' as typeof input.projectID}])assert.equal((yield* startReview(bad)).status,409)
    assert.equal((yield* request('/issue/'+other.issue.id+'/planning/review/start','POST',input)).status,409)
    yield* board.settings('REC',{budget_usd:0,reason:'Exact review start resource cap'},'owner')
    assert.equal((yield* startReview()).status,409);assert.equal(transportAttempts,2)
    yield* board.settings('REC',{budget_usd:null,reason:'Restore exact review resources'},'owner')
    assert.deepEqual(yield* sessions.list(),preSeats);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),preInputs)
    const parentLocation=yield* locations.contextEffect(parent.location),runtime=Context.getOption(parentLocation,MaestroToolsV2.ReviewRuntime)
    assert.ok(Option.isSome(runtime),'Actual persisted parent Lucy runtime unavailable')
    const skills=Context.get(parentLocation,SkillV2.Service)
    yield* skills.transform(d=>d.source(SkillV2.DirectorySource.make({type:'directory',path:AbsolutePath.make(path.resolve(import.meta.dir,'../../../../modules/maestro/specialists/lucy/skills'))}),{first:true}))
    const validation=yield* GovernanceRecordsV2.readValidation(db,verified.body.readiness.validationID);assert.ok(validation)
    planReviewSeed={validationID:validation.id,workCard:validation.workCard};reviewSeed=true
    if(startMode==='review-unknown'){
     assert.equal((yield* startReview()).status,409);assert.equal(transportAttempts,3);assert.equal(reviewCalls,1)
     const sameInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
     assert.equal((yield* startReview()).status,409);assert.equal(transportAttempts,3);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),sameInputs)
     const held=yield* board.nativeState('REC',cap.issue.number);assert.equal(held?.column,'lucy-plan');assert.equal(held?.planReviewRef,undefined);assert.equal(held?.mandate,undefined)
     const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni'));const omni=Omni.snapshot();assert.ok(omni.spawns>0);assert.equal(omni.delegations,0);assert.equal(guardedTransports,transportAttempts)
     console.log('BOARD_PLANNING_START',JSON.stringify({mode:startMode,actualHTTP:true,transportAttempts,guardedTransports,unknownNotRetried:true,column:held?.column,omni}));return
    }
    dropKind='plan-review-recorded'
    const replies=yield* Effect.all([startReview(),startReview()],{concurrency:2})
    const lostReview=replies.find(x=>x.status===503),ok=replies.find(x=>x.status===200);assert.ok(lostReview&&ok,JSON.stringify(replies))
    const result=checkedHTTP(ok,BoardSchema.NativePlanningReconcileReceipt)
    assert.ok(result.body.kind==='plan-review-recorded');assert.deepEqual(result.body,dropped);assert.ok(result.body.disposition==='blocked'||result.body.disposition==='pass')
    const final=yield* board.nativeState('REC',cap.issue.number);assert.ok(final?.bindings.lucy);assert.equal(final.mandate,undefined);assert.equal(final.decisionID,undefined)
    const lucy=yield* sessions.get(SessionV2.ID.make(final.bindings.lucy));assert.equal(lucy?.agent,'lucy');assert.equal(lucy?.parentID,parent.id);assert.deepEqual(lucy?.location,parent.location);assert.ok(lucy)
    const childLocation=yield* locations.contextEffect(lucy.location),childRuntime=Context.getOption(childLocation,MaestroToolsV2.ReviewRuntime);assert.ok(Option.isSome(childRuntime));assert.strictEqual(childRuntime.value,runtime.value);assert.strictEqual(Context.get(childLocation,Tools.Service),Context.get(parentLocation,Tools.Service))
    const projected=yield* readPlan()
    if(result.body.disposition==='blocked'){assert.equal(final.column,'lucy-plan');assert.equal(final.planReviewRef,undefined);assert.equal(projected.review.status,'blocked');assert.equal(projected.review.receiptID,null);assert.ok(projected.review.blockers.length>0);assert.equal(planRecordReturned,0)}
    else{assert.equal(final.column,'backend');assert.equal(final.planReviewRef,result.body.receiptID);assert.equal(projected.review.status,'recorded-approval');assert.equal(planRecordReturned,1)}
    assert.equal(projected.reviewStartCheckpoint,undefined);assert.equal(projected.review.eventID,result.body.eventID)
    const attempts=transportAttempts,inputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),seats=yield* sessions.list()
    assert.deepEqual((yield* startReview()).body,result.body);assert.equal(transportAttempts,attempts);assert.deepEqual(yield* sessions.list(),seats);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),inputs);assert.equal(guardedTransports,attempts)
    const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni'));const omni=Omni.snapshot();assert.ok(omni.spawns>0);assert.equal(omni.delegations,0)
    console.log('BOARD_PLANNING_START',JSON.stringify({mode:startMode,actualHTTP:true,transportAttempts,guardedTransports,receipt:result.body,blockers:projected.review.blockers,controlledReview:true,runtimeAligned:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:final.column,omni}));return
   }
  }else{
   assert.ok(actual.body.kind==='admission-recorded');assert.equal(actual.body.outcome,'CLARIFY');assert.equal(now?.column,'archie-plan');assert.equal(transportAttempts,1)
  }
  const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni'));const omni=Omni.snapshot()
  assert.ok(omni.spawns>0);assert.equal(omni.delegations,0)
  console.log('BOARD_PLANNING_START',JSON.stringify({mode:startMode,actualHTTP:true,transportAttempts,receipt:actual.body,lostAcknowledgmentRecovered:true,concurrentDuplicateTransport:false,duplicateTransport:false,column:now?.column,omni}))
  return
 }
 script=['```board-admission\n'+JSON.stringify(readyAssessment)+'\n```']
 const authorityDrain=yield* exec.exclusive(parent.id,exec.withRunner(parent.id,r=>BoardPlanningSession.withFrameRun(db,parent.id,stage.body.authorityInputID,r.run({sessionID:parent.id,force:false}))),{discardPending:false})
 assert.ok(Option.isSome(authorityDrain));assert.equal(script.length,0);assert.equal(calls,1)
 const noNewAdmission=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),admissionFacts=yield* BoardMetricFacts.read(db,[parent.id,stage.body.sessionID])
 yield* board.settings('REC',{budget_usd:0,reason:'Fixture hold'},'owner')
 assert.equal((yield* post()).status,409)
 yield* board.settings('REC',{budget_usd:null,reason:'Fixture restore'},'owner')
 dropKind='admission-recorded';assert.equal((yield* post()).status,503);const droppedAdmission=dropped
 const admittedResponse=checkedHTTP(yield* post(),BoardSchema.NativePlanningReconcileReceipt);assert.ok(admittedResponse.body.kind==="admission-recorded");const admitted={...admittedResponse,body:admittedResponse.body};assert.deepEqual(admitted.body,droppedAdmission);assert.equal(admitted.status,200,JSON.stringify(admitted.body));assert.equal(admitted.body.kind,'admission-recorded');assert.equal(admitted.body.outcome,'READY_TO_DRAFT')
 assert.deepEqual((yield* post()).body,admitted.body)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),noNewAdmission);assert.deepEqual(yield* BoardMetricFacts.read(db,[parent.id,stage.body.sessionID]),admissionFacts);assert.equal(calls,1)
 assert.equal((yield* post({...checkpoint,checkpoint:'plan'})).status,409)
 script=[planReply]
 const childID=SessionV2.ID.make(stage.body.sessionID)
 const drained=yield* exec.exclusive(childID,exec.withRunner(childID,r=>BoardPlanningSession.withRun(db,childID,admitted.body.receiptID,r.run({sessionID:childID,force:false}))),{discardPending:false})
 assert.ok(Option.isSome(drained));assert.equal(script.length,0);assert.equal(calls,2)
 const beforePlan=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),planFacts=yield* BoardMetricFacts.read(db,[parent.id,childID])
 const dirty=path.join(directory,'dirty-reconcile-fixture.txt');yield* Effect.promise(()=>fs.writeFile(dirty,'Fixture dirty tree'))
 assert.equal((yield* post({...checkpoint,checkpoint:'plan'})).status,409);yield* Effect.promise(()=>fs.rm(dirty))
 assert.equal((yield* board.nativeState('REC',cap.issue.number))?.column,'archie-plan')
 dropKind='plan-ready';const lostPlan=yield* post({...checkpoint,checkpoint:'plan'});assert.equal(lostPlan.status,503,JSON.stringify(lostPlan.body));const droppedPlan=dropped
 assert.equal((yield* board.nativeState('REC',cap.issue.number))?.column,'lucy-plan')
 const settledResponse=checkedHTTP(yield* post({...checkpoint,checkpoint:'plan'}),BoardSchema.NativePlanningReconcileReceipt);assert.ok(settledResponse.body.kind==='plan-ready');const settled={...settledResponse,body:settledResponse.body};assert.deepEqual(settled.body,droppedPlan)
 assert.equal(settled.status,200,JSON.stringify(settled.body));assert.equal(settled.body.kind,'plan-ready')
 assert.equal((yield* board.nativeState('REC',cap.issue.number))?.column,'lucy-plan')
 yield* board.settings('REC',{budget_usd:0,reason:'Historical replay fixture cap'},'owner')
 yield* Effect.promise(()=>fs.writeFile(dirty,'Historical replay dirty source'))
 assert.deepEqual((yield* post({...checkpoint,checkpoint:'plan'})).body,settled.body)
 assert.deepEqual((yield* post()).body,admitted.body)
 yield* board.settings('REC',{budget_usd:null,reason:'Fixture restore'},'owner')
 yield* Effect.promise(()=>fs.rm(dirty))
 const read=yield* board.nativeProject(parent.projectID);if(read.kind!=='bound')throw Error('Actual native project unavailable')
 const plan=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+read.through))
 assert.equal(plan.status,200,JSON.stringify(plan.body));assert.equal(plan.body.kind,'verified');assert.equal(plan.body.planRef,settled.body.planRef);assert.equal(plan.body.review.status,'pending');assert.equal(plan.body.tasks.length,singleTaskWP?1:2);if(singleTaskWP)assert.deepEqual(plan.body.tasks[0].dependsOn,[]);else assert.deepEqual(plan.body.tasks[1].dependsOn,[plan.body.tasks[0].id])
 if(preparePositive){
  assert.ok(ownerPolicy&&campaign)
  assert.ok(plan.body.wpAcceptancePin);assert.equal(plan.body.wpAcceptancePin.policy.policyRef,ownerPolicy.eventID)
  assert.equal(plan.body.readiness.checks.map((c:{id:string})=>c.id).join(','),BoardNative.boardPlanGateCheckIDs('tasks-v3',plan.body.wpAcceptancePin))
  assert.deepEqual(plan.body.tasks.map(t=>{assert.ok(t.executionWorkflow);return t.executionWorkflow.writePaths}),singleTaskWP?[['src/schema']]:[['src/schema'],['src/export']])
 }else assert.equal(plan.body.readiness.checks.length,6)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforePlan);assert.deepEqual(yield* BoardMetricFacts.read(db,[parent.id,childID]),planFacts);assert.equal(calls,2);assert.equal(transportAttempts,2)
 const readyState=yield* board.nativeState('REC',cap.issue.number);assert.equal(readyState?.column,'lucy-plan')
 const reviewCheckpoint={...checkpoint,dispatchEventID:settled.body.eventID,expectedRevision:readyState!.revision,checkpoint:'plan-review' as const}
 const beforeReviewSeats=yield* sessions.list()
 assert.equal((yield* post(reviewCheckpoint)).status,409)
 assert.equal((yield* post({...reviewCheckpoint,expectedRevision:reviewCheckpoint.expectedRevision+1})).status,409)
 assert.equal((yield* request('/issue/'+other.issue.id+'/planning/reconcile','POST',reviewCheckpoint)).status,409)
 assert.deepEqual(yield* sessions.list(),beforeReviewSeats);assert.equal(transportAttempts,2)
 const skills=Context.get(lc,SkillV2.Service)
 yield* skills.transform(d=>d.source(SkillV2.DirectorySource.make({type:'directory',path:AbsolutePath.make(path.resolve(import.meta.dir,'../../../../modules/maestro/specialists/lucy/skills'))}),{first:true}))
 const reviewerRuntime=Context.getOption(lc,MaestroToolsV2.ReviewRuntime);assert.ok(Option.isSome(reviewerRuntime),'Actual Maestro ReviewRuntime unavailable')
 const reviewerServices={db,events:Context.get(context,EventV2.Service),store:Context.get(context,SessionStore.Service),board,atlas:{git:cli,fs:Context.get(context,FSUtil.Service),config:Context.get(lc,Config.Service),skills},sessions,models:Context.get(context,SessionSubagentModels.Service),review:reviewerRuntime.value,host:{sessions,execution:exec}}
return {taskStartMode,taskReviewStartMode,get guardedTransports(){return guardedTransports},preparePositive,ownerPolicy,campaign,GovernanceRecordsV2,db,plan,controlledBoardPlanApproval,reviewerServices,sessions,exec,reviewModel,Context,context,AppProcess,BoardNativeReview,settled,SessionInputTable,post,reviewCheckpoint,board,cap:{...cap,issue:cap.issue},snap,request,singleTaskWP,preSealSeed,SessionV2,SessionStore,WorkflowRecordsV2,SessionInput,eq,Git,ProjectDirectories,parent,locations,Relay,Option,fs,coldPath,coldSeed,directory,ProjectV2,Location,assertTaskShape,other:{...other,issue:other.issue},taskOutcomePositive,taskOutcomeHeld,EventV2,atlas,loc,canonicalMemberId,lc,ProjectCopy,BoardNativeTaskMandate,Exit,path,BoardMetricFacts,taskReviewPreparePositive,BoardNative,cli,AgentV2,BoardReviewSession,taskReviewReconcilePositive,Tools,SkillV2,skills,AbsolutePath,MaestroReviewTools,Config,Database,Global,MaestroToolGate,MaestroSeats,PermissionV2,taskReviewReconcileBlocked,TaskGovernance,MaestroReviewRecords,taskGradeReconcilePositive,relay,pinnedFile,root,taskAcceptancePositive,BoardPlanningSession,wpAssessmentPositive,fenced,wpClosePositive,progressPositive,requiredCases,childID,dirty,admitted,get transportAttempts(){return transportAttempts}, set transportAttempts(value){transportAttempts=value},get calls(){return calls}, set calls(value){calls=value},get dropKind(){return dropKind}, set dropKind(value){dropKind=value},get dropped(){return dropped}, set dropped(value){dropped=value},get lostPreSeal(){return lostPreSeal}, set lostPreSeal(value){lostPreSeal=value},get taskSeed(){return taskSeed}, set taskSeed(value){taskSeed=value},get taskCalls(){return taskCalls}, set taskCalls(value){taskCalls=value},get taskLucyAnalyzerCalls(){return taskLucyAnalyzerCalls}, set taskLucyAnalyzerCalls(value){taskLucyAnalyzerCalls=value},get taskLucySeed(){return taskLucySeed}, set taskLucySeed(value){taskLucySeed=value},get taskLucyCalls(){return taskLucyCalls}, set taskLucyCalls(value){taskLucyCalls=value},get taskLucyRecordReturned(){return taskLucyRecordReturned}, set taskLucyRecordReturned(value){taskLucyRecordReturned=value},get generalCalls(){return generalCalls}, set generalCalls(value){generalCalls=value},get generalSeed(){return generalSeed}, set generalSeed(value){generalSeed=value},get reviewSeed(){return reviewSeed}, set reviewSeed(value){reviewSeed=value},get reviewCalls(){return reviewCalls}, set reviewCalls(value){reviewCalls=value}}
})

import { isDeepStrictEqual } from "node:util"
import { Deferred,Effect,Layer,LayerMap,Option,Stream } from "effect"
import { LLMClient,LLMEvent,LLMError,type LLMRequest } from "@orchestra/llm"
import { AgentV2 } from "@orchestra/core/agent"
import { Board } from "@orchestra/core/board/board"
import { BoardNative } from "@orchestra/core/board/native"
import { Catalog } from "@orchestra/core/catalog"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import type { LocationServices } from "@orchestra/core/location-services"
import { ModelV2 } from "@orchestra/core/model"
import { ProjectV2 } from "@orchestra/core/project"
import { ReferenceGuidance } from "@orchestra/core/reference/guidance"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2,SessionStore,SessionSubagentModels } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionRunCoordinator } from "@orchestra/core/session/run-coordinator"
import { SessionRunner } from "@orchestra/core/session/runner"
import { node } from "@orchestra/core/session/runner/llm"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { Snapshot } from "@orchestra/core/snapshot"
import { SystemContext } from "@orchestra/core/system-context"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tools } from "@orchestra/core/tool/tools"
import { PermissionV2 } from "@orchestra/core/permission"
import { AppProcess } from "@orchestra/core/process"
import { MaestroSeats } from "../../src/v2/seats-service"
import { MaestroToolGate } from "../../src/v2/tools/gate"
import { WriteTool } from "@orchestra/core/tool/write"
import { ReadTool } from "@orchestra/core/tool/read"
import { EditTool } from "@orchestra/core/tool/edit"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ArsenalNative } from "../../src/arsenal-native"
import { nativeProfiles,renderPrompt,roster } from "../../src/roster"
import { Seats } from "../../src/seats"
import { MaestroGovernanceV2 } from "../../src/v2/governance"
import { GovernanceBackgroundV2 } from "../../src/v2/governance/background"
import { MaestroSeatsV2 } from "../../src/v2/seats"
import { worktree } from "./v2-governance"

type Shared={database:Database.Interface;events:EventV2.Interface;store:SessionStore.Interface;models:SessionSubagentModels.Interface;board:Board.Interface;projects:ProjectV2.Interface;child:SessionV2.Info;commonDirectory:string;entries:Config.Entry[]}
type ReviewFixturePorts={tools:Tools.Interface;gate:MaestroToolGate.Gate;permission:PermissionV2.Interface;processes:AppProcess.Interface}
export const withTaskRunner=<A,E>(s:Shared,stream:(r:LLMRequest)=>Stream.Stream<LLMEvent,LLMError>,use:(runner:SessionRunner.Interface,execution:SessionExecution.Interface,reviewPorts?:ReviewFixturePorts)=>Effect.Effect<A,E>,mode:"backend"|"task-review"|"general"="backend")=>Effect.scoped(Effect.gen(function*(){
 const directory=s.child.location.directory,coreProjectID=s.child.projectID,data=yield* worktree
 const ready=yield* Deferred.make<SessionRunner.Interface>()
 const permitted=(id:SessionV2.ID)=>mode!=="task-review"?Effect.succeed(id===s.child.id):Effect.gen(function*(){
  if(!BoardNative.isTaskReviewSession(id))return false
  const got=yield* s.store.get(id)
  return !!got&&got.agent==="lucy"&&got.projectID===coreProjectID&&got.location.directory===directory&&got.location.workspaceID===s.child.location.workspaceID&&isDeepStrictEqual(got.model,s.child.model)&&(id===s.child.id||got.parentID===s.child.id)
 })
 const coordinator=yield* SessionRunCoordinator.make<SessionV2.ID,SessionRunner.RunError>({drain:(id,force)=>permitted(id).pipe(Effect.flatMap(ok=>ok?Deferred.await(ready).pipe(Effect.flatMap(r=>r.run({sessionID:id,force}))):Effect.die('Unexpected fixture drain')))})
 const execution=SessionExecution.Service.of({active:coordinator.active,resume:(id,o)=>coordinator.run(id,o),wake:coordinator.wake,interrupt:coordinator.interrupt,exclusive:coordinator.exclusive,withRunner:(id,use)=>permitted(id).pipe(Effect.flatMap(ok=>ok?Deferred.await(ready).pipe(Effect.flatMap(use)):Effect.die('Unexpected fixture runner')))})
 const graph=AppNodeBuilder.build(LayerNode.group([node,AgentV2.node,Catalog.node,TaskGovernance.node,SessionStore.node,SessionSubagentModels.node,SessionExecution.node,Database.node,EventV2.node,ToolRegistry.node,ToolRegistry.toolsNode,MaestroSeats.node,PermissionV2.node,AppProcess.node,WriteTool.node,ReadTool.node,EditTool.node]),[
  ...ArsenalNative.nativeRegistryReplacements,...MaestroGovernanceV2.replacements,
  [GovernanceBackgroundV2.sessionsNode,Layer.succeed(GovernanceBackgroundV2.Sessions,Option.none())],
  [Database.node,Layer.succeed(Database.Service,s.database)],[EventV2.node,Layer.succeed(EventV2.Service,s.events)],[SessionStore.node,Layer.succeed(SessionStore.Service,s.store)],[SessionSubagentModels.node,Layer.succeed(SessionSubagentModels.Service,s.models)],
  [Board.node,Layer.succeed(Board.Service,s.board)],[ProjectV2.node,Layer.succeed(ProjectV2.Service,s.projects)],
  [Global.node,Global.layerWith({data})],[Location.node,Layer.succeed(Location.Service,{directory,project:{id:coreProjectID,directory},vcs:{type:'git',store:AbsolutePath.make(s.commonDirectory)}})],
  [LocationServiceMap.node,Layer.effect(LocationServiceMap.Service,LayerMap.make((_ref:Location.Ref)=>Layer.effectContext<LocationServices,never,never>(Effect.die("Unexpected hook Location acquisition"))))],
  [SessionExecution.node,Layer.succeed(SessionExecution.Service,execution)],
  [LayerNodePlatform.llmClient,Layer.succeed(LLMClient.Service,LLMClient.Service.of({prepare:()=>Effect.die('Unexpected metadata call'),generate:()=>Effect.die('Unexpected generation'),stream}))],
  [Snapshot.node,Snapshot.noopLayer],[ToolOutputStore.node,ToolOutputStore.nodeWithoutConfig],[Config.node,Layer.succeed(Config.Service,{entries:()=>Effect.succeed(s.entries)})],
  [SkillGuidance.node,Layer.succeed(SkillGuidance.Service,{load:()=>Effect.succeed(SystemContext.empty)})],[ReferenceGuidance.node,Layer.succeed(ReferenceGuidance.Service,{load:()=>Effect.succeed(SystemContext.empty)})],
 ])
 return yield* Effect.gen(function*(){
  const runner=yield* SessionRunner.Service;yield* Deferred.succeed(ready,runner)
  const agents=yield* AgentV2.Service
  if(!s.child.model)return yield* Effect.die('Missing native seat fixture model')
  if(mode!=='general'){
    const role=mode==='task-review'?'lucy':'backend',delegate=AgentV2.ID.make(role),member=roster.find(x=>x.memberId===delegate)
    if(!member)return yield* Effect.die('Missing native seat fixture')
    yield* agents.transform(draft=>draft.update(delegate,agent=>{agent.mode='subagent';agent.native=true;agent.system=renderPrompt(member,member.displayName);agent.description=Seats.all[role].description;agent.permissions=[...MaestroSeatsV2.floor(nativeProfiles[delegate]),...MaestroSeatsV2.visibility(delegate)]}))
  }
  const catalog=yield* Catalog.Service,{providerID,id}=s.child.model
  yield* catalog.transform(draft=>{draft.model.update(providerID,id,m=>{m.enabled=true;m.status='active';m.api={type:'aisdk',package:'@ai-sdk/openai',id};m.limit={context:100_000,output:2_000}});draft.model.default.set(providerID,id)})
  const reviewPorts=mode==="task-review"?{tools:yield* Tools.Service,gate:MaestroToolGate.make(agents,yield* MaestroSeats.Service),permission:yield* PermissionV2.Service,processes:yield* AppProcess.Service}:undefined
  return yield* use(runner,execution,reviewPorts)
 }).pipe(Effect.provide(Layer.fresh(graph)))
}))
export const taskAnswer=(text:string)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.textStart({id:'reply'}),LLMEvent.textDelta({id:'reply',text}),LLMEvent.textEnd({id:'reply'}),LLMEvent.stepFinish({index:0,reason:'stop'}),LLMEvent.finish({reason:'stop'})])

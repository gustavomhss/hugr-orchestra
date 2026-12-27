/** Disposable native UI host. Real CLI contribution graph, database, HTTP and staging; no provider calls. */
import path from "node:path"
const root=process.argv[2]
if(!root||process.env.ORCHESTRA_LOCAL_TESTS!=='1'||process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE!=='1')throw Error('Explicit local stage fixture only')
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
const { SessionV2 } = await import("@orchestra/core/session")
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
const { Context, Effect, Layer, Option, Stream } = await import("effect")
const { HttpRouter, HttpServer } = await import("effect/unstable/http")
const { HttpApi, HttpApiBuilder } = await import("effect/unstable/httpapi")
const { LLMClient } = await import("@orchestra/llm")
const { BoardGroup } = await import("@orchestra/protocol/groups/board")
const { Authorization } = await import("@orchestra/protocol/middleware/authorization")
const { SchemaErrorMiddleware } = await import("@orchestra/protocol/middleware/schema-error")
const { BoardHandler } = await import("@orchestra/server/test/rivet-operator-handlers")
const { ServerAuth } = await import("@orchestra/server/auth")
const { authorizationLayer } = await import("@orchestra/server/middleware/authorization")
const { schemaErrorLayer } = await import("@orchestra/server/middleware/schema-error")
const directory=AbsolutePath.make(path.join(root,'repo'))
const planFixture=process.env.BOARD_NATIVE_PLAN_FIXTURE_DB
const block=()=>Effect.die('Provider calls forbidden in staging UI fixture')
const client=Layer.succeed(LLMClient.Service,LLMClient.Service.of({prepare:block,generate:block,stream:()=>Stream.die('Provider stream forbidden')}))
const config=Layer.succeed(Config.Service,Config.Service.of({entries:()=>Effect.succeed([])}))
const boardNode=makeGlobalNode({service:Board.Service,layer:Board.layerWith({poll:false}),deps:[Database.node,EventV2.node,Credential.node,AppProcess.node,Global.node]})
const model={providerID:ProviderV2.ID.make('fixture-stage'),id:ModelV2.ID.make('stage-model')}
const fixtureCatalogNode=makeLocationNode({name:'board-stage-ui-fixture/catalog',layer:Layer.effectDiscard(Effect.gen(function*(){
  const c=yield* Catalog.Service
  yield* c.transform(d=>{d.provider.update(model.providerID,p=>{p.disabled=false;p.request.body.apiKey='fixture-no-network'});d.model.update(model.providerID,model.id,m=>{m.enabled=true;m.status='active';m.api={type:'aisdk',package:'@ai-sdk/openai',id:model.id};m.limit={context:100000,output:2000}})})
})),deps:[Catalog.node]})
const merged=Host.merge([MaestroSeatsV2.contribution])
const services=AppNodeBuilder.build(LayerNode.group([ApplicationTools.node,Database.node,EventV2.node,LocationServiceMap.node,SessionV2.node,SessionExecution.node,Board.node,Global.node,...merged.nodes]),[[SessionExecution.node,SessionExecutionLocal.node],...merged.replacements,[Database.node,Database.layerFromPath(planFixture??':memory:')],[Global.node,Global.layerWith({data:path.join(root,'data'),config:path.join(root,'config')})],[Board.node,boardNode],[LayerNodePlatform.llmClient,client],[Config.node,config]],[...merged.locationNodes,fixtureCatalogNode])
const api=HttpApi.make('server').add(BoardGroup).middleware(Authorization).middleware(SchemaErrorMiddleware)
await Effect.runPromise(Effect.scoped(Effect.gen(function*(){
 const context=yield* Layer.build(services)
 const sessions=Context.get(context,SessionV2.Service),board=Context.get(context,Board.Service),locations=Context.get(context,LocationServiceMap.Service)
 let fixture:Record<string,unknown>
 if(planFixture){
   const project=yield* board.nativeProject('board-runner-fixture');if(project.kind!=='bound')throw Error('Captured actual project missing')
   const card=project.cards.find(c=>c.native?.planRef);if(!card)throw Error('Captured plan missing')
   fixture={coreID:project.coreProjectID,boardID:project.project.id,issueID:card.issue.id,planRef:card.native?.planRef,through:project.through}
 }else{
 const ref=Location.Ref.make({directory})
 const lc=yield* locations.contextEffect(ref)
 const agent=Context.get(lc,AgentV2.Service),catalog=Context.get(lc,Catalog.Service),loc=Context.get(lc,Location.Service)
 const planner=yield* agent.get(AgentV2.ID.make('archie'));if(!planner?.native)throw Error('Actual native planning roster not installed')
 const a=yield* sessions.create({location:ref,agent:AgentV2.defaultID,model});yield* sessions.rename({sessionID:a.id,title:'Maestro · Stage fixture'})
 const b=yield* sessions.create({location:ref,agent:AgentV2.defaultID,model});yield* sessions.rename({sessionID:b.id,title:'Maestro · Secondary fixture'})
 if(a.projectID!==loc.project.id||b.projectID!==a.projectID)throw Error('Actual placement mismatch')
 yield* board.project({key:'NAT',name:'Native staging',repo:a.projectID,reason:'Disposable UI fixture'})
 const snap=yield* board.snapshot('NAT')
 const cap=yield* board.nativeCapture(a.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'Actual staged WP',body:'Full real intention for staging; no inference authorized.',epic:null});if(!cap.issue)throw Error('Missing intent')
   fixture={coreID:a.projectID,boardID:snap.project.id,issueID:cap.issue.id,authority:a.id,secondary:b.id,directory}
 }
 if(Option.isNone(Context.getOption(context,BoardPlanningHost.Service)))throw Error('Actual host contribution not exported')
 const routes=HttpApiBuilder.layer(api).pipe(Layer.provide(BoardHandler),Layer.provide(authorizationLayer),Layer.provide(schemaErrorLayer),Layer.provide(ServerAuth.Config.configLayer({username:'orchestra',password:Option.some('secret')})),Layer.provide(Layer.succeedContext(context)),Layer.provide(HttpServer.layerServices))
 const web=yield* Effect.acquireRelease(Effect.sync(()=>HttpRouter.toWebHandler(routes,{disableLogger:true})),w=>Effect.promise(()=>w.dispose()))
 const server=yield* Effect.acquireRelease(Effect.sync(()=>Bun.serve({hostname:'127.0.0.1',port:Number(process.env.BOARD_NATIVE_UI_PORT??4398),fetch:req=>web.handler(req)})),s=>Effect.sync(()=>s.stop(true)))
 console.log('STAGE_UI_READY '+JSON.stringify({...fixture,port:server.port}))
 yield* Effect.never
})))

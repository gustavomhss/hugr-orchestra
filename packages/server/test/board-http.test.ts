import {ModelV2} from "@orchestra/core/model"
import {ProviderV2} from "@orchestra/core/provider"
import { BoardNative } from "@orchestra/core/board/native"
import { Board as BoardSchema } from "@orchestra/schema/board"
import { describe, expect, test } from "bun:test"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { Board } from "@orchestra/core/board/board"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { AppProcess } from "@orchestra/core/process"
import { Credential } from "@orchestra/core/credential"
import { EventV2 } from "@orchestra/core/event"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { SessionV2 } from "@orchestra/core/session"
import { SessionInputTable, SessionTable } from "@orchestra/core/session/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { eq } from "drizzle-orm"
import { BoardIssueTable } from "@orchestra/core/board/sql"

import { BoardGroup } from "@orchestra/protocol/groups/board"
import { Authorization } from "@orchestra/protocol/middleware/authorization"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { Context, Effect, Layer, Option, Schema, Stream } from "effect"
import { HttpRouter, HttpServer } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder } from "effect/unstable/httpapi"
import { ServerAuth } from "../src/auth"
import { BoardHandler } from "../src/handlers/board"
import { authorizationLayer } from "../src/middleware/authorization"
import { schemaErrorLayer } from "../src/middleware/schema-error"

const api = HttpApi.make("server").add(BoardGroup).middleware(Authorization).middleware(SchemaErrorMiddleware)
const auth = ServerAuth.headers({ username: "orchestra", password: "secret" })
const processNode=makeGlobalNode({service:AppProcess.Service,layer:Layer.mock(AppProcess.Service,{run:()=>Effect.die('unexpected Board HTTP process'),runStream:()=>Stream.die('unexpected Board HTTP stream'),spawn:()=>Effect.die('unexpected Board HTTP spawn')}),deps:[]})
const testBoard=makeGlobalNode({service:Board.Service,layer:Board.layerWith({poll:false,nativeVerify:()=>Effect.fail(new Board.RefusedError({message:'No result verifier in read fixture'}))}),deps:[Database.node,EventV2.node,Credential.node,AppProcess.node,Global.node]})


describe("board routes", () => {
  test("reads the board Maestro planned and takes owner writes with 404 and 409 for refusals", () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const directory = yield* Effect.acquireRelease(
            Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), "orchestra-server-board-"))),
            (directory) => Effect.promise(() => fs.rm(directory, { recursive: true, force: true })),
          )
          const context = yield* Layer.build(
            AppNodeBuilder.build(LayerNode.group([Board.node,Database.node,EventV2.node]), [
              [Database.node, Database.layerFromPath(":memory:")],
              [Global.node, Global.layerWith({ config: directory })],
              [Board.node,testBoard],
              [AppProcess.node,processNode],
            ]),
          )
          const routes = HttpApiBuilder.layer(api).pipe(
            Layer.provide(BoardHandler),
            Layer.provide(Layer.succeedContext(context)),
            Layer.provide(authorizationLayer),
            Layer.provide(schemaErrorLayer),
            Layer.provide(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.some("secret") })),
            Layer.provide(HttpServer.layerServices),
          )
          const web = yield* Effect.acquireRelease(
            Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })),
            (web) => Effect.promise(() => web.dispose()),
          )
          const request = (pathname: string, init: RequestInit = {}) =>
            Effect.promise(async () => {
              const response = await web.handler(
                new Request(new URL(pathname, "http://orchestra.test"), {
                  ...init,
                  headers: { ...auth, "content-type": "application/json" },
                }),
              )
              return { status: response.status, body: await response.json().catch(() => null) }
            })

          const board = Context.get(context, Board.Service)
          yield* board.project({ key: "WEB", name: "Web", reason: "Start." })
          yield* board.issue({ project: "WEB", title: "Serve it", reason: "Plan." })

          expect(yield* request("/api/board")).toMatchObject({
            status: 200,
            body: [{ project: { key: "WEB" }, stages: { backlog: 1 }, health: "on_track" }],
          })
          expect(yield* request("/api/board/WEB")).toMatchObject({
            status: 200,
            body: { project: { key: "WEB" }, issues: [{ ref: "WEB-1", title: "Serve it" }] },
          })
          expect((yield* request("/api/board/NOPE")).status).toBe(404)

          expect(yield* request("/api/board/WEB/issue", {
            method: "POST", body: JSON.stringify({ title: "Owner proposal", writer: { kind: "seat", seat: "maestro" }, session: "spoofed" }),
          })).toMatchObject({ status: 200, body: { issue: { ref: "WEB-2", stage: "backlog", sessionID: null } } })
          expect(yield* request("/api/board/WEB/issue/2/execution")).toMatchObject({
            status: 200, body: { creator: { writer: { kind: "owner", seat: null, sessionID: null, model: null } }, attempts: [], metrics: { tokens: null, modelUsd: null } },
          })
          expect((yield* request("/api/board/WEB/issue/999/execution")).status).toBe(404)
          expect((yield* request("/api/board/WEB/issue", { method: "POST", body: JSON.stringify({ title: "   " }) })).status).toBe(400)

          const note = yield* request("/api/board/WEB/issue/1/note", {
            method: "POST",
            body: JSON.stringify({ body: "Keep it simple." }),
          })
          expect(note.status).toBe(200)
          const page = yield* request("/api/board/WEB/issue/1")
          expect(page).toMatchObject({ status: 200, body: { notes: [{ author: "owner", body: "Keep it simple." }] } })
          expect(page.body.trail).toEqual({ state: "none", branch: null })
          expect((yield* request("/api/board/WEB/activity")).body.at(-1)).toMatchObject({
            id: note.body.activity,
            actor: "owner",
            action: "note.add",
          })

          expect((yield* request("/api/board/WEB/pause", { method: "POST", body: JSON.stringify({}) })).status).toBe(200)
          expect(yield* request("/api/board/WEB/pause", { method: "POST", body: JSON.stringify({}) })).toMatchObject({
            status: 409,
            body: { message: "WEB is already paused." },
          })
          expect(yield* request("/api/board/WEB/issue", { method: "POST", body: JSON.stringify({ title: "Paused proposal" }) })).toMatchObject({
            status: 409,
            body: { message: "WEB is paused. Resume this project before creating issues or changing execution. You can still add notes while it is paused." },
          })
          expect((yield* request("/api/board/WEB/issue/1/note", { method: "POST", body: JSON.stringify({ body: "Owner note while paused." }) })).status).toBe(200)
          expect((yield* request("/api/board/WEB/resume", { method: "POST", body: JSON.stringify({}) })).status).toBe(200)
          expect((yield* request("/api/board/WEB/issue", { method: "POST", body: JSON.stringify({ title: "Proposal after resume" }) })).status).toBe(200)
          const db=Context.get(context,Database.Service).db
          const projA=Project.ID.make('native-http-a'),projB=Project.ID.make('native-http-b')
          yield* db.insert(ProjectTable).values([{id:projA,worktree:AbsolutePath.make(path.join(directory,'a')),sandboxes:[]},{id:projB,worktree:AbsolutePath.make(path.join(directory,'b')),sandboxes:[]}]).run().pipe(Effect.orDie)
          yield* board.project({key:'NAT',name:'Same name',repo:projA,reason:'Fixture'})
          yield* board.project({key:'OTH',name:'Same name',repo:projB,reason:'Fixture'})
          const card=(yield* board.issue({project:'NAT',title:'Canonical native WP',reason:'Fixture'})).issue!
          const entry=(yield* board.issue({project:'NAT',title:'Waiting intention',reason:'Fixture'})).issue!
          const legacy=(yield* board.issue({project:'NAT',title:'Old shipped legacy',reason:'Fixture'})).issue!
          const interleaved=(yield* board.issue({project:'NAT',title:'Other native WP',reason:'Fixture'})).issue!
          const foreign=(yield* board.issue({project:'OTH',title:'Never shown in NAT',reason:'Fixture'})).issue!
          yield* db.update(BoardIssueTable).set({stage:'shipped'}).where(eq(BoardIssueTable.id,legacy.id)).run().pipe(Effect.orDie)
          const authority=SessionV2.ID.make('ses_native_http_authority')
          yield* db.insert(SessionTable).values({id:authority,project_id:projA,slug:authority,directory:path.join(directory,'a'),title:'Fixture authority',version:'test',agent:'maestro'}).run().pipe(Effect.orDie)
          const writer={kind:'seat',seat:'maestro',sessionID:authority,messageID:null,callID:null,model:null} as const
          const routeA='/api/board/native/project/'+projA,routeB='/api/board/native/project/'+projB
          const journal=routeA+'/issue/'+card.id+'/journal'
          const before=yield* request(routeA)
          expect(before.status).toBe(200);expect(before.body).toMatchObject({kind:'bound',coreProjectID:projA,project:{key:'NAT'},through:null})
          expect(before.body.cards.find((x:import('@orchestra/schema/board').NativeCardRead)=>x.issue.id===card.id).kind).toBe('entry')
          yield* board.nativeCommand({project:'NAT',number:card.number,commandID:'read-adopt',expectedRevision:-1,action:{kind:'adopt'}},writer)
          for(let i=0;i<66;i++){if(i===3)yield* board.nativeCommand({project:'NAT',number:interleaved.number,commandID:'read-adopt-other',expectedRevision:-1,action:{kind:'adopt'}},writer);yield* board.nativeCommand({project:'NAT',number:card.number,commandID:'read-message-'+i,expectedRevision:i,action:{kind:'message',toSeat:'archie',text:'Explicit Board message '+i}},writer)}
          const selected=yield* request(routeA)
          expect(selected.status).toBe(200);expect(selected.body.cards).toHaveLength(4)
          expect(selected.body.cards.find((x:import('@orchestra/schema/board').NativeCardRead)=>x.issue.id===card.id)).toMatchObject({kind:'native',native:{column:'archie-plan',revision:66,closureRef:null}})
          expect(selected.body.cards.find((x:import('@orchestra/schema/board').NativeCardRead)=>x.issue.id===entry.id)).toMatchObject({kind:'entry',native:null})
          expect(selected.body.cards.find((x:import('@orchestra/schema/board').NativeCardRead)=>x.issue.id===legacy.id)).toMatchObject({kind:'legacy',native:null})
          expect(selected.body.cards.some((x:import('@orchestra/schema/board').NativeCardRead)=>x.issue.id===foreign.id)).toBe(false)
          const first=yield* request(journal);expect(first.status).toBe(200);expect(first.body.entries).toHaveLength(64);expect(first.body.entries[0]).toMatchObject({seq:0,kind:'adopt',to:'archie-plan'});expect(first.body.entries[1]).toMatchObject({kind:'message',text:'Explicit Board message 0',toSeat:'archie'});expect(first.body.entries.every((e:{occurredAt:number|null})=>Number.isSafeInteger(e.occurredAt)&&e.occurredAt!>0)).toBe(true);expect(JSON.stringify(first.body)).not.toContain(authority);
          const pinned=first.body.through;const after=first.body.next;expect(after).toBeGreaterThan(62)
          yield* board.nativeCommand({project:'NAT',number:card.number,commandID:'read-message-late',expectedRevision:66,action:{kind:'message',toSeat:'archie',text:'Later message'}},writer)
          const next=yield* request(journal+'?after='+after+'&through='+pinned);expect(next.status).toBe(200);expect(next.body.entries).toHaveLength(3);expect(next.body.entries.at(-1).text).toBe('Explicit Board message 65');expect(next.body.next).toBeNull();expect((yield* request(journal+'?through=999')).status).toBe(409)
          expect((yield* request(routeB+'/issue/'+card.id+'/journal')).status).toBe(404);expect((yield* request(routeA+'/issue/'+foreign.id+'/journal')).status).toBe(404)
          expect((yield* request(routeB)).body.cards).toHaveLength(1);expect((yield* request('/api/board/native/project/global')).body.kind).toBe('missing');expect((yield* request('/api/board/native/project/unknown')).body.kind).toBe('missing')
          const intent={projectID:selected.body.project.id,commandID:'00000000-0000-4000-8000-000000000001',title:'Captured idea',body:'Full intention\n'+ 'long context '.repeat(30)+'unique suffix',epic:null}; const postIntent=(payload:unknown,route=routeA)=>request(route+'/intent',{method:'POST',body:JSON.stringify(payload)}); const saved=yield* postIntent(intent); expect(saved.status).toBe(200);expect(saved.body.issue).toMatchObject({title:intent.title,body:intent.body,stage:'backlog',sessionID:null});const retry=yield* postIntent({...intent,writer:{kind:'seat',seat:'backend'}});expect(retry.status).toBe(200);expect(retry.body.activity).toBe(saved.body.activity);expect(retry.body.issue.id).toBe(saved.body.issue.id);expect((yield* postIntent({...intent,body:'different'})).status).toBe(409);expect((yield* postIntent({...intent,commandID:'00000000-0000-4000-8000-000000000002'},routeB)).status).toBe(409);const current=yield* request(routeA);expect(current.body.cards).toHaveLength(5);expect(current.body.cards.find((x:import('@orchestra/schema/board').NativeCardRead)=>x.issue.id===saved.body.issue.id)).toMatchObject({kind:'entry',native:null});expect(current.body.through).toBe(pinned+1);const recorded=(yield* request('/api/board/NAT/activity')).body.find((row:{id:string})=>row.id===saved.body.activity);expect(recorded).toMatchObject({actor:'owner',action:'issue.create',after:{nativeIntent:{commandID:intent.commandID,epic:null}}})
          const second={...intent,commandID:'00000000-0000-4000-8000-000000000003',title:'Concurrent intent'}
          const concurrent=yield* Effect.all([postIntent(second),postIntent(second)],{concurrency:2})
          expect(concurrent.map(result=>result.status)).toEqual([200,200]);expect(concurrent[0].body.issue.id).toBe(concurrent[1].body.issue.id);expect(concurrent[0].body.activity).toBe(concurrent[1].body.activity)
          expect((yield* request(routeA)).body.cards).toHaveLength(6)
          expect((yield* request(routeA+'/issue/'+saved.body.issue.id+'/journal')).body.entries).toEqual([])
          expect(yield* request(routeA+'/issue/'+saved.body.issue.id+'/plan?through='+String(pinned))).toMatchObject({status:200,body:{kind:"unsupported",coreProjectID:projA,issueID:saved.body.issue.id,projectID:null,through:pinned}})
          const stageURL=routeA+'/issue/'+saved.body.issue.id+'/planning'
          expect(yield* request(stageURL)).toMatchObject({status:200,body:{availability:'disabled',coreProjectID:projA,issueID:saved.body.issue.id,authorities:[]}})
          expect((yield* request(stageURL,{method:'POST',body:JSON.stringify({projectID:selected.body.project.id,authoritySessionID:authority})})).status).toBe(409)
          expect((yield* request(stageURL+'/reconcile',{method:'POST',body:JSON.stringify({projectID:selected.body.project.id,dispatchEventID:'evt_missing_checkpoint',expectedRevision:0,checkpoint:'admission'})})).status).toBe(409)
          expect((yield* request(routeA+'/issue/'+saved.body.issue.id+'/journal')).body.entries).toEqual([])

          expect((yield* postIntent({...intent,commandID:'bad'})).status).toBe(400)
          const events=Context.get(context,EventV2.Service)
          const projectID=BoardSchema.ProjectID.make(selected.body.project.id)
          const aggregateID='board-native:'+projectID
          const oldHistory=yield* BoardNative.readJournalEntries(db,projectID)
          const oldTail=oldHistory.at(-1)!.seq
          const exactOldPage=(yield* request(journal+'?through='+pinned)).body
          expect(exactOldPage).toEqual(first.body)
          const oldCard=yield* board.nativeState('NAT',card.number)
          const ownerWriter={kind:'owner',seat:null,sessionID:null,messageID:null,callID:null,model:null} as const
          const sprintID=BoardSchema.SprintID.make('bsp_mixed_fixture')
          const scope=(commandID:string,revision:number)=>events.publish(BoardSchema.Event.NativeScopeEvent,{aggregateID,projectID,commandID,actor:ownerWriter,action:{kind:'sprint-set',sprintID,title:'Mixed fixture sprint',memberWPIDs:[card.id],revision}})
          const scopeFirst=yield* scope('mixed-scope',0)
          expect(scopeFirst.durable?.seq).toBe(oldTail+1)
          const atScope=yield* BoardNative.readStateAt(db,projectID,card.id,oldTail+1)
          expect(atScope.state).toEqual(oldCard);expect(atScope.event).toBeUndefined()
          expect((yield* request(routeA)).body.through).toBe(oldTail+1)
          expect((yield* request(journal+'?through='+String(oldTail+1))).body.through).toBe(oldTail+1)
          expect(yield* BoardNative.readJournalEntries(db,projectID,oldTail)).toEqual(oldHistory)
          const collided=yield* Effect.exit(board.nativeCommand({project:'NAT',number:card.number,commandID:'mixed-scope',expectedRevision:oldCard!.revision,action:{kind:'message',toSeat:'archie',text:'Conflict'}},writer))
          expect(collided._tag).toBe('Failure')
          yield* board.nativeCommand({project:'NAT',number:card.number,commandID:'mixed-after-card',expectedRevision:oldCard!.revision,action:{kind:'message',toSeat:'archie',text:'After project scope'}},writer)
          const scopeTail=yield* scope('mixed-tail',1)
          expect(scopeTail.durable?.seq).toBe(oldTail+3)
          const full=yield* BoardNative.readProjectJournalEntries(db,projectID)
          expect(full.map(r=>r.seq)).toEqual(Array.from({length:oldTail+4},(_,i)=>i))
          expect(full.slice(-3).map(r=>r.kind)).toEqual(['scope','card','scope']);expect(full.at(-3)?.event.occurredAt).toBeUndefined();expect(full.at(-2)?.event.occurredAt).toBeGreaterThan(0)
          const sparse=yield* request(journal+'?after='+oldTail+'&through='+(oldTail+3))
          expect(sparse.body.through).toBe(oldTail+3);expect(sparse.body.entries.map((e:{seq:number})=>e.seq)).toEqual([oldTail+2]);expect(sparse.body.entries[0].text).toBe('After project scope')
          expect((yield* request(routeA)).body.through).toBe(oldTail+3)
          expect((yield* BoardNative.readStateAt(db,projectID,card.id,oldTail+3)).event).toBeUndefined()
          expect(yield* BoardNative.readJournalEntries(db,projectID,oldTail)).toEqual(oldHistory)
          expect((yield* request(journal+'?through='+pinned)).body).toEqual(exactOldPage)
          const otherID=BoardSchema.ProjectID.make((yield* request(routeB)).body.project.id)
          const scopeOnly=yield* events.publish(BoardSchema.Event.NativeScopeEvent,{aggregateID:'board-native:'+otherID,projectID:otherID,commandID:'scope-only-other',actor:ownerWriter,action:{kind:'sprint-set',sprintID:BoardSchema.SprintID.make('bsp_scope_only'),title:'Other scope',memberWPIDs:[foreign.id],revision:0}})
          expect(scopeOnly.durable?.seq).toBe(0);expect((yield* request(routeB)).body.through).toBe(0)
          expect((yield* request(routeB+'/issue/'+foreign.id+'/journal')).body).toMatchObject({through:0,entries:[],next:null})
          expect((yield* BoardNative.readStateAt(db,otherID,foreign.id,0)).state).toBeUndefined()
          const projC=Project.ID.make('native-http-c');yield* db.insert(ProjectTable).values({id:projC,worktree:AbsolutePath.make(path.join(directory,'c')),sandboxes:[]}).run().pipe(Effect.orDie)
          expect((yield* Effect.exit(board.project({key:'OTH',repo:projC,name:'Same name',reason:'Scope-only repoint refusal'})))._tag).toBe('Failure')
          const stageModel={providerID:ProviderV2.ID.make('fixture-provider'),id:ModelV2.ID.make('fixture-model')}
          yield* db.update(SessionTable).set({model:stageModel}).where(eq(SessionTable.id,authority)).run().pipe(Effect.orDie)
          const alternate=SessionV2.ID.make('ses_native_http_alternate'),foreignAuthority=SessionV2.ID.make('ses_native_http_foreign')
          yield* db.insert(SessionTable).values([{id:alternate,project_id:projA,slug:alternate,directory:path.join(directory,'a'),title:'Alternative authority',version:'test',agent:'maestro',model:stageModel},{id:foreignAuthority,project_id:projB,slug:foreignAuthority,directory:path.join(directory,'b'),title:'Foreign authority',version:'test',agent:'maestro',model:stageModel}]).run().pipe(Effect.orDie)
          const savedID=BoardSchema.IssueID.make(saved.body.issue.id),otherSavedID=BoardSchema.IssueID.make(concurrent[0].body.issue.id)
          const firstCampaign={kind:'campaign-create',title:'Campaign A',authoritySessionID:authority,memberWPIDs:[savedID,otherSavedID,card.id],acquiredWPIDs:[savedID],budgetUsd:null} as const
          const scopePayload=(action:unknown,commandID=crypto.randomUUID())=>({projectID,commandID,action})
          const campaignPayload=scopePayload(firstCampaign)
          const selectionAB={mode:'local-maestro-linear-named-v1',requiredCases:[{file:'test/wp.test.ts',name:'B',minAssertions:1},{file:'test/wp.test.ts',name:'A',minAssertions:2}]} as const
          const selectionA={...selectionAB,requiredCases:[selectionAB.requiredCases[1]]}
          const setPolicy=(issueID:string,expectedRevision:number,selection:unknown)=>scopePayload({kind:'wp-acceptance-policy-set',issueID,expectedRevision,selection})

          const postScope=(payload:unknown,route=routeA)=>request(route+'/scope',{method:'POST',body:JSON.stringify(payload)})
          const flag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE
          yield* Effect.acquireUseRelease(Effect.sync(()=>{delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE}),()=>Effect.gen(function*(){
            expect((yield* postScope(campaignPayload)).status).toBe(409)
            expect((yield* postScope(setPolicy(savedID,-1,selectionAB))).status).toBe(409)
            expect((yield* request(routeA+'/scope')).body).toMatchObject({availability:'disabled',authorities:[],candidates:[]})
            process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE='1'
            const a=yield* postScope(campaignPayload);expect(a.status).toBe(200)
            const b=yield* postScope(scopePayload({...firstCampaign,title:'Campaign B',authoritySessionID:alternate,memberWPIDs:[savedID,otherSavedID],acquiredWPIDs:[otherSavedID]}));expect(b.status).toBe(200)
            expect((yield* postScope(campaignPayload)).body).toEqual(a.body)
            expect((yield* postScope({...campaignPayload,action:{...firstCampaign,title:'Changed same command'}})).status).toBe(409)
            const scopeBefore=(yield* request(routeA)).body.through
            const rejects=[{...firstCampaign,title:'Conflict title'},
              {...firstCampaign,authoritySessionID:foreignAuthority},
              {...firstCampaign,memberWPIDs:[foreign.id],acquiredWPIDs:[foreign.id]},
              {...firstCampaign,memberWPIDs:[savedID,savedID]},
              {...firstCampaign,memberWPIDs:[otherSavedID],acquiredWPIDs:[savedID]}]
            for(const action of rejects)expect((yield* postScope(scopePayload(action))).status).toBe(409)
            const grouped=(yield* request(routeA)).body
            const opts=(yield* request(routeA+'/scope')).body
            expect(opts.availability).toBe('available');expect(opts.through).toBe(scopeBefore)
            expect(opts.authorities.map((r:{sessionID:string})=>r.sessionID).sort()).toEqual([authority,alternate].sort())
            expect(opts.candidates.find((c:{issueID:string})=>c.issueID===savedID)).toMatchObject({claimable:false,claimCampaignID:a.body.scopeID})
            expect(opts.candidates.find((c:{issueID:string})=>c.issueID===otherSavedID)).toMatchObject({claimable:false,claimCampaignID:b.body.scopeID})
            expect(opts.candidates.find((c:{issueID:string})=>c.issueID===card.id)).toMatchObject({claimable:false,claimCampaignID:null})
            expect(opts.candidates.find((c:{issueID:string})=>c.issueID===entry.id)).toMatchObject({claimable:false,claimCampaignID:null})

            expect(grouped.through).toBe(scopeBefore);expect(grouped.campaigns).toMatchObject([{campaignID:a.body.scopeID,memberWPIDs:firstCampaign.memberWPIDs,acquiredWPIDs:[savedID],activeWPIDs:[savedID]},{campaignID:b.body.scopeID,memberWPIDs:[savedID,otherSavedID],acquiredWPIDs:[otherSavedID],activeWPIDs:[otherSavedID]}])
            expect(grouped.cards.filter((c:{issue:{id:string}})=>c.issue.id===savedID)).toHaveLength(1)
            const altWriter={...writer,sessionID:alternate,model:stageModel},actualWriter={...writer,model:stageModel}
            const cannot=(effect:Effect.Effect<unknown,unknown>)=>Effect.exit(effect).pipe(Effect.map(e=>e._tag==='Failure'))
            expect(yield* cannot(board.nativeCommand({project:'NAT',number:saved.body.issue.number,commandID:'wrong-campaign-authority',expectedRevision:-1,action:{kind:'adopt'}},altWriter))).toBe(true)
            expect((yield* board.nativeCommand({project:'NAT',number:saved.body.issue.number,commandID:'correct-campaign-authority',expectedRevision:-1,action:{kind:'adopt'}},actualWriter)).column).toBe('archie-plan')
            const otherNum=concurrent[0].body.issue.number
            expect(yield* cannot(board.issue({project:'NAT',number:otherNum,title:'Wrong legacy edit',reason:'Fixture'}))).toBe(true)
            expect(yield* cannot(board.move({project:'NAT',number:otherNum,stage:'ready',reason:'Fixture'},altWriter))).toBe(true)
            expect(yield* cannot(board.steps({project:'NAT',number:otherNum,steps:[],reason:'Fixture'}))).toBe(true)
            expect(yield* cannot(board.requestMove({project:'NAT',number:otherNum,stage:'ready',reason:'Fixture'},altWriter))).toBe(true)
            yield* board.hold('NAT',otherNum,{hold:true});yield* board.hold('NAT',otherNum,{hold:false})
            expect((yield* request(routeA)).body.campaigns.find((c:{campaignID:string})=>c.campaignID===b.body.scopeID).activeWPIDs).toEqual([otherSavedID])
            const cappedCapture=yield* postIntent({...intent,commandID:crypto.randomUUID(),title:'Capped acquisition'})
            const capID=BoardSchema.IssueID.make(cappedCapture.body.issue.id)
            expect((yield* request(routeA+'/scope')).body.candidates.find((c:{issueID:string})=>c.issueID===capID)).toMatchObject({claimable:true,claimCampaignID:null})

            const cap=yield* postScope(scopePayload({...firstCampaign,title:'Capped campaign',memberWPIDs:[capID],acquiredWPIDs:[capID],budgetUsd:0}));expect(cap.status).toBe(200)
            expect(yield* cannot(board.nativeCommand({project:'NAT',number:cappedCapture.body.issue.number,commandID:'blocked-capped-adopt',expectedRevision:-1,action:{kind:'adopt'}},actualWriter))).toBe(true)
            expect(yield* board.nativeState('NAT',cappedCapture.body.issue.number)).toBeUndefined()
            const sprintPayload=scopePayload({kind:'sprint-set',sprintID:null,expectedRevision:-1,title:'New flow sprint',memberWPIDs:[savedID,otherSavedID]})
            const created=yield* postScope(sprintPayload);expect(created.status).toBe(200)
            const revision=scopePayload({kind:'sprint-set',sprintID:created.body.scopeID,expectedRevision:0,title:'Revised flow sprint',memberWPIDs:[otherSavedID]})
            const rev=yield* postScope(revision);expect(rev.status).toBe(200)
            expect((yield* postScope({...revision,commandID:crypto.randomUUID()})).status).toBe(409)
            expect((yield* postScope(sprintPayload)).body).toEqual(created.body)
            expect((yield* postScope(revision)).body).toEqual(rev.body)
            const editedCapture=yield* postIntent({...intent,commandID:crypto.randomUUID(),title:'Edited capture'})
            yield* board.issue({project:'NAT',number:editedCapture.body.issue.number,body:'Changed legacy text',reason:'Fixture'})
            expect((yield* request(routeA+'/scope')).body.candidates.find((c:{issueID:string})=>c.issueID===editedCapture.body.issue.id)).toMatchObject({claimable:false,claimCampaignID:null})
            const competition=yield* postIntent({...intent,commandID:crypto.randomUUID(),title:'Concurrent acquisition'})
            const competitionID=BoardSchema.IssueID.make(competition.body.issue.id)
            const competing=(title:string,authoritySessionID:string)=>scopePayload({kind:'campaign-create',title,authoritySessionID,memberWPIDs:[competitionID],acquiredWPIDs:[competitionID],budgetUsd:null})
            const results=yield* Effect.all([postScope(competing('First competitor',authority)),postScope(competing('Second competitor',alternate))],{concurrency:2})
            expect(results.map(r=>r.status).sort()).toEqual([200,409])
            const end=(yield* request(routeA)).body
            expect(end.campaigns.filter((c:{activeWPIDs:string[]})=>c.activeWPIDs.includes(competitionID))).toHaveLength(1)
            expect(end.sprints).toContainEqual({sprintID:created.body.scopeID,title:'Revised flow sprint',memberWPIDs:[otherSavedID],revision:1})
            const policyOptions=(id:string)=>request(routeA+'/scope').pipe(Effect.map(r=>{expect(r.status).toBe(200);return r.body.candidates.find((c:{issueID:string})=>c.issueID===id)?.wpPolicy}))
            expect(yield* policyOptions(savedID)).toEqual({canSet:true,canRevoke:false,reason:null})
            expect(yield* policyOptions(foreign.id)).toBeUndefined()
            for(const id of [entry.id,editedCapture.body.issue.id])expect(yield* policyOptions(id)).toMatchObject({canSet:false,canRevoke:false,reason:expect.any(String)})
            const cardState=yield* board.nativeState('NAT',saved.body.issue.number)
            const cardEvents=yield* BoardNative.readJournalEntries(db,projectID)
            const policyPayload=setPolicy(savedID,-1,selectionAB),policy0=yield* postScope(policyPayload)
            expect(yield* policyOptions(savedID)).toEqual({canSet:true,canRevoke:true,reason:null})
            expect(policy0.status).toBe(200);expect(policy0.body).toMatchObject({kind:'wp-acceptance-policy',policyRevision:0,scopeID:savedID});expect(policy0.body.eventID).toMatch(/^evt_board_wp_policy_[a-f0-9]{64}$/)
            expect((yield* postScope(policyPayload)).body).toEqual(policy0.body)
            const reserveLegacy=yield* Effect.exit(board.nativeCommand({project:'NAT',number:saved.body.issue.number,commandID:'wrong-policy-method',expectedRevision:cardState!.revision,action:{kind:'reserve-seat',seat:'archie',sessionID:BoardNative.planningSessionID(projectID,savedID,authority),captureActivityID:saved.body.activity,model:stageModel,prompt:BoardNative.planningPrompt(saved.body.issue.title,saved.body.issue.body,'legacy-v1')}},actualWriter));expect(reserveLegacy._tag).toBe('Failure');if(reserveLegacy._tag==='Failure')expect(String(reserveLegacy.cause)).toContain('Owner WP policy requires exact Task execution plan')
            const genericArchie=SessionV2.ID.make('ses_native_http_generic_archie'),genericArchie2=SessionV2.ID.make('ses_native_http_generic_archie_2')
            yield* db.insert(SessionTable).values([genericArchie,genericArchie2].map(id=>({id,project_id:projA,parent_id:authority,slug:id,directory:path.join(directory,'a'),title:'Archie fixture',version:'test',agent:'archie',model:stageModel}))).run().pipe(Effect.orDie)
            const invalidBind=yield* Effect.exit(board.nativeCommand({project:'NAT',number:saved.body.issue.number,commandID:'wrong-policy-generic-bind',expectedRevision:cardState!.revision,action:{kind:'bind',seat:'archie',sessionID:genericArchie,model:stageModel}},actualWriter));expect(invalidBind._tag).toBe('Failure');if(invalidBind._tag==='Failure')expect(String(invalidBind.cause)).toContain('Owner WP acceptance policy requires tasks-v3 binding')

            expect((yield* postScope({...policyPayload,action:{...(policyPayload.action as object),selection:selectionA}})).status).toBe(409)
            expect((yield* postScope(setPolicy(savedID,0,selectionAB))).status).toBe(409)
            expect((yield* postScope(setPolicy(savedID,-1,selectionA))).status).toBe(409)
            expect((yield* postScope(setPolicy(savedID,0,selectionA),routeB)).status).toBe(409)
            for(const id of [foreign.id,entry.id,editedCapture.body.issue.id])expect((yield* postScope(setPolicy(id,-1,selectionAB))).status).toBe(409)
            for(const selection of [{...selectionAB,requiredCases:[{file:'../outside.test.ts',name:'A',minAssertions:1}]},{...selectionAB,requiredCases:[selectionAB.requiredCases[0],selectionAB.requiredCases[0]]}])expect((yield* postScope(setPolicy(savedID,0,selection))).status).toBe(409)
            const selected=(yield* request(routeA+'/scope')).body.wpPolicies.find((p:{issueID:string})=>p.issueID===savedID)
            expect(selected).toEqual({issueID:savedID,revision:0,eventID:policy0.body.eventID,selection:{...selectionAB,requiredCases:[selectionAB.requiredCases[1],selectionAB.requiredCases[0]]}})
            const prefix=yield* BoardNative.readProjectJournalEntries(db,projectID,policy0.body.through)
            const pin0=BoardNative.ownerWPAcceptancePolicy(BoardNative.projectedProject(prefix),savedID)!
            expect(pin0.policyRef).toBe(policy0.body.eventID)
            const row=prefix.at(-1)!;expect(row).toMatchObject({kind:'scope',event:{actor:ownerWriter,action:{kind:'wp-acceptance-policy-set',issueID:savedID,revision:0}}})
            if(row.kind!=='scope'||row.event.action.kind!=='wp-acceptance-policy-set')return yield* Effect.die('Missing actual owner policy row')
            expect(()=>BoardNative.projectedProject([...prefix.slice(0,-1),{...row,id:EventV2.ID.make('evt_board_wp_policy_'+'f'.repeat(64))}])).toThrow()
            const p1=yield* postScope(setPolicy(savedID,0,selectionA)),p2=yield* postScope(setPolicy(savedID,1,selectionAB));expect([p1.status,p2.status]).toEqual([200,200]);expect([p1.body.policyRevision,p2.body.policyRevision]).toEqual([1,2]);expect(new Set([policy0.body.eventID,p1.body.eventID,p2.body.eventID]).size).toBe(3)
            expect((yield* postScope(policyPayload)).body).toEqual(policy0.body)
            const current=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,projectID))
            expect(BoardNative.ownerWPAcceptancePolicy(current,savedID)?.policyRef).toBe(p2.body.eventID)
            const revoke=yield* postScope(setPolicy(savedID,2,null));expect(revoke.status).toBe(200);expect(revoke.body.policyRevision).toBe(3)
            expect(BoardNative.ownerWPAcceptancePolicy(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,projectID)),savedID)).toBeUndefined()
            expect(BoardNative.ownerWPAcceptancePolicy(BoardNative.projectedProject(prefix),savedID)).toEqual(pin0)
            expect((yield* postScope(setPolicy(savedID,3,null))).status).toBe(409)
            expect(yield* policyOptions(savedID)).toEqual({canSet:true,canRevoke:false,reason:null})
            const capPolicy=yield* postScope(setPolicy(capID,-1,selectionAB));expect(capPolicy.status).toBe(200);expect(yield* board.nativeState('NAT',cappedCapture.body.issue.number)).toBeUndefined()
            expect(yield* policyOptions(capID)).toEqual({canSet:true,canRevoke:true,reason:null})
            const policyRace=yield* Effect.all([postScope(setPolicy(competitionID,-1,selectionAB)),postScope(setPolicy(competitionID,-1,selectionA))],{concurrency:2});expect(policyRace.map(r=>r.status).sort()).toEqual([200,409])
            expect(yield* board.nativeState('NAT',saved.body.issue.number)).toEqual(cardState);expect(yield* BoardNative.readJournalEntries(db,projectID)).toEqual(cardEvents)
            expect((yield* request(routeA)).body.campaigns).toEqual(end.campaigns);expect((yield* postScope(revision)).body).toEqual(rev.body)
            const unclaimed=yield* postIntent({...intent,commandID:crypto.randomUUID(),title:'Unclaimed protected policy'}),unclaimedID=BoardSchema.IssueID.make(unclaimed.body.issue.id)
            expect(yield* policyOptions(unclaimedID)).toEqual({canSet:true,canRevoke:false,reason:null})
            const protectedPayload=setPolicy(unclaimedID,-1,selectionAB),protectedPolicy=yield* postScope(protectedPayload);expect(protectedPolicy.status).toBe(200);expect(yield* policyOptions(unclaimedID)).toEqual({canSet:true,canRevoke:true,reason:null})
            expect(yield* cannot(board.issue({project:'NAT',number:unclaimed.body.issue.number,title:'Legacy edit',reason:'Fixture'}))).toBe(true)
            expect(yield* cannot(board.move({project:'NAT',number:unclaimed.body.issue.number,stage:'cut',reason:'Fixture'},actualWriter))).toBe(true)
            expect(yield* cannot(board.steps({project:'NAT',number:unclaimed.body.issue.number,steps:[],reason:'Fixture'}))).toBe(true)
            expect(yield* board.nativeState('NAT',unclaimed.body.issue.number)).toBeUndefined();expect((yield* BoardNative.readJournalEntries(db,projectID)).filter(r=>r.event.issueID===unclaimedID)).toHaveLength(0)
            expect((yield* postScope(setPolicy(unclaimedID,0,null))).status).toBe(200);expect((yield* postScope(protectedPayload)).body).toEqual(protectedPolicy.body)
            expect(yield* policyOptions(unclaimedID)).toEqual({canSet:true,canRevoke:false,reason:null})
            yield* board.issue({project:'NAT',number:unclaimed.body.issue.number,title:'Legacy edit after revocation',reason:'Fixture'})
            expect(yield* policyOptions(unclaimedID)).toMatchObject({canSet:false,canRevoke:false,reason:expect.any(String)})
            const legacyCaptured=yield* postIntent({...intent,commandID:crypto.randomUUID(),title:'Already bound legacy capture'})
            const legacyAdopted=yield* board.nativeCommand({project:'NAT',number:legacyCaptured.body.issue.number,commandID:'legacy-adopt-before-policy',expectedRevision:-1,action:{kind:'adopt'}},actualWriter)
            yield* board.nativeCommand({project:'NAT',number:legacyCaptured.body.issue.number,commandID:'legacy-bind-before-policy',expectedRevision:legacyAdopted.revision,action:{kind:'bind',seat:'archie',sessionID:genericArchie2,model:stageModel}},actualWriter)
            expect((yield* postScope(setPolicy(legacyCaptured.body.issue.id,-1,selectionAB))).status).toBe(409)
            expect(yield* policyOptions(legacyCaptured.body.issue.id)).toEqual({canSet:false,canRevoke:false,reason:'Owner WP policy requires exact Task execution plan'})
            const exactOptions=yield* request(routeA+'/scope');expect((yield* request(routeA+'/scope')).body).toEqual(exactOptions.body);expect((yield* request(routeA)).body.through).toBe(exactOptions.body.through)



          }),()=>Effect.sync(()=>{if(flag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE=flag}))
          yield* board.project({key:'DUP',name:'Ambiguous',repo:projA,reason:'Fixture'})
          expect((yield* request(routeA)).body.kind).toBe('conflict');expect((yield* request(journal)).status).toBe(409)

        }),
      ),
    ))
})


test("native owner answer records and resolves the exact blocking question atomically", () => Effect.runPromise(Effect.scoped(Effect.gen(function* () {
  const directory = yield* Effect.acquireRelease(Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), "native-owner-answer-"))), directory => Effect.promise(() => fs.rm(directory, { recursive: true, force: true })))
  const oldFlag = process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE
  yield* Effect.acquireRelease(Effect.void, () => Effect.sync(() => { if (oldFlag === undefined) delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE; else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE = oldFlag }))
  const context = yield* Layer.build(AppNodeBuilder.build(LayerNode.group([Board.node, Database.node, EventV2.node]), [[Database.node, Database.layerFromPath(":memory:")], [Global.node, Global.layerWith({ config: directory })], [Board.node, testBoard], [AppProcess.node, processNode]]))
  const routes = HttpApiBuilder.layer(api).pipe(Layer.provide(BoardHandler), Layer.provide(Layer.succeedContext(context)), Layer.provide(authorizationLayer), Layer.provide(schemaErrorLayer), Layer.provide(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.some("secret") })), Layer.provide(HttpServer.layerServices))
  const web = yield* Effect.acquireRelease(Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })), web => Effect.promise(() => web.dispose()))
  const request = (pathname: string, body?: object, authenticated = true) => Effect.promise(async () => {
    const response = await web.handler(new Request(new URL(pathname, "http://orchestra.test"), { method: body ? "POST" : "GET", ...(body ? { body: JSON.stringify(body) } : {}), headers: { ...(authenticated ? auth : {}), "content-type": "application/json" } }))
    return { status: response.status, body: await response.json().catch(() => null) }
  })
  const board = Context.get(context, Board.Service), db = Context.get(context, Database.Service).db
  const coreID = Project.ID.make("native-answer-core"), otherCoreID = Project.ID.make("native-answer-other")
  yield* db.insert(ProjectTable).values([{ id: coreID, worktree: AbsolutePath.make(path.join(directory, "a")), sandboxes: [] }, { id: otherCoreID, worktree: AbsolutePath.make(path.join(directory, "b")), sandboxes: [] }]).run().pipe(Effect.orDie)
  yield* board.project({ key: "NAT", name: "Native", repo: coreID, reason: "Fixture" })
  yield* board.project({ key: "OTH", name: "Other", repo: otherCoreID, reason: "Fixture" })
  const authority = SessionV2.ID.make("ses_native_answer_authority"), model = { providerID: ProviderV2.ID.make("fixture-provider"), id: ModelV2.ID.make("fixture-model") }
  yield* db.insert(SessionTable).values({ id: authority, project_id: coreID, slug: authority, directory: path.join(directory, "a"), title: "Authority", version: "test", agent: "maestro", model }).run().pipe(Effect.orDie)
  const writer = { kind: "seat", seat: "maestro", sessionID: authority, messageID: null, callID: null, model } as const
  const setup = (suffix: string) => Effect.gen(function* () {
    const card = (yield* board.issue({ project: "NAT", title: "Decision " + suffix, reason: "Fixture" })).issue!
    const seat = SessionV2.ID.make("ses_native_answer_" + suffix)
    yield* db.insert(SessionTable).values({ id: seat, parent_id: authority, project_id: coreID, slug: seat, directory: path.join(directory, "a"), title: "Planning seat", version: "test", agent: "archie", model }).run().pipe(Effect.orDie)
    yield* board.nativeCommand({ project: "NAT", number: card.number, commandID: "adopt-" + suffix, expectedRevision: -1, action: { kind: "adopt" } }, writer)
    yield* board.nativeCommand({ project: "NAT", number: card.number, commandID: "bind-" + suffix, expectedRevision: 0, action: { kind: "bind", seat: "archie", sessionID: seat, model } }, writer)
    yield* board.question({ action: "ask", project: "NAT", issue: card.number, text: "Choose delivery path " + suffix, options: [{ id: "a", label: "A", consequence: "Use A" }, { id: "b", label: "B", consequence: "Use B" }], recommended: "a", blocking: true, reason: "Explicit exception" })
    const snapshot = yield* board.snapshot("NAT"), question = snapshot.questions.find(q => q.issue === card.number)!
    yield* board.nativeCommand({ project: "NAT", number: card.number, commandID: "question-" + suffix, expectedRevision: 1, action: { kind: "decision-request", questionID: question.id, text: question.text } }, { ...writer, seat: "archie", sessionID: seat })
    return { card, question, input: { projectID: snapshot.project.id, questionID: question.id, expectedRevision: 2, option: "b", text: "Owner choice B" }, route: "/api/board/native/project/" + coreID + "/issue/" + card.id + "/decision" }
  })
  const first = yield* setup("first"), second = yield* setup("second")
  const snapshotBefore = yield* board.nativeProject(coreID), journalBefore = yield* board.nativeJournal(coreID, first.card.id)
  const sessionsBefore = yield* db.select().from(SessionTable).all(), inputsBefore = yield* db.select().from(SessionInputTable).all()
  delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE
  expect((yield* request(first.route, first.input)).status).toBe(409)
  process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE = "1"
  expect((yield* request(first.route, first.input, false)).status).toBe(401)
  expect((yield* request(first.route, { ...first.input, projectID: "foreign" })).status).toBe(409)
  expect((yield* request(first.route, { ...first.input, questionID: second.question.id })).status).toBe(409)
  expect((yield* request(first.route, { ...first.input, expectedRevision: 1 })).status).toBe(409)
  expect((yield* request(first.route, { ...first.input, option: "unoffered" })).status).toBe(409)
  expect((yield* request(first.route.replace(coreID, otherCoreID), first.input)).status).toBe(409)
  // Force the existing native command to refuse after the canonical answer write would occur. The outer event transaction must roll it all back.
  yield* db.update(BoardIssueTable).set({ stage: "shipped" }).where(eq(BoardIssueTable.id, first.card.id)).run().pipe(Effect.orDie)
  expect((yield* request(first.route, first.input)).status).toBe(409)
  yield* db.update(BoardIssueTable).set({ stage: first.card.stage }).where(eq(BoardIssueTable.id, first.card.id)).run().pipe(Effect.orDie)
  expect(yield* board.nativeProject(coreID)).toEqual(snapshotBefore)
  expect(yield* board.nativeJournal(coreID, first.card.id)).toEqual(journalBefore)
  expect(yield* board.decisions("NAT")).toHaveLength(0)
  const answer = yield* request(first.route, first.input)
  expect(answer.status).toBe(200)
  const receipt = Schema.decodeUnknownSync(BoardSchema.NativeDecisionAnswerReceipt)(answer.body)
  expect(receipt).toMatchObject({ kind: "decision-resolved", coreProjectID: coreID, projectID: first.input.projectID, issueID: first.card.id, questionID: first.question.id, revision: 3 })
  expect((yield* board.nativeState("NAT", first.card.number))).toMatchObject({ column: "archie-plan", revision: 3, resolvedDecisionID: receipt.decisionID })
  expect((yield* board.nativeState("NAT", first.card.number))?.decisionID).toBeUndefined()
  const journalAfter = yield* board.nativeJournal(coreID, first.card.id)
  expect(journalAfter.entries.slice(0, -1)).toEqual([...journalBefore.entries])
  expect(journalAfter.entries.at(-1)).toMatchObject({ id: receipt.eventID, seq: receipt.through, kind: "decision-resolve", from: "archie-plan", to: "archie-plan", actor: { kind: "owner", seat: null }, questionID: first.question.id, decisionID: receipt.decisionID, text: "Owner choice B" })
  expect((yield* board.decisions("NAT"))).toHaveLength(1)
  expect(yield* request(first.route, first.input)).toEqual(answer)
  expect((yield* request(first.route, { ...first.input, option: "a" })).status).toBe(409)
  expect(yield* board.nativeJournal(coreID, first.card.id)).toEqual(journalAfter)
  // Recover an answer already recorded by the existing owner endpoint, without a second answer or an invented verdict.
  yield* board.answer("NAT", second.question.id, { option: second.input.option, text: second.input.text })
  const legacyDecision = (yield* board.decisions("NAT")).find(d => d.issue === second.card.number)!
  expect((yield* board.nativeState("NAT", second.card.number))?.decisionID).toBe(second.question.id)
  const recovered = yield* request(second.route, second.input)
  expect(recovered).toMatchObject({ status: 200, body: { kind: "decision-resolved", decisionID: legacyDecision.id, questionID: second.question.id } })
  expect(yield* board.decisions("NAT")).toHaveLength(2)
  expect((yield* board.nativeState("NAT", second.card.number))?.decisionID).toBeUndefined()
  expect(yield* db.select().from(SessionTable).all()).toEqual(sessionsBefore)
  expect(yield* db.select().from(SessionInputTable).all()).toEqual(inputsBefore)
}))))

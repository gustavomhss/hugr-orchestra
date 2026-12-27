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
import { SessionTable } from "@orchestra/core/session/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { eq } from "drizzle-orm"
import { BoardIssueTable } from "@orchestra/core/board/sql"

import { BoardGroup } from "@orchestra/protocol/groups/board"
import { Authorization } from "@orchestra/protocol/middleware/authorization"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { Context, Effect, Layer, Option, Stream } from "effect"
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
            AppNodeBuilder.build(LayerNode.group([Board.node,Database.node]), [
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
          const first=yield* request(journal);expect(first.status).toBe(200);expect(first.body.entries).toHaveLength(64);expect(first.body.entries[0]).toMatchObject({seq:0,kind:'adopt',to:'archie-plan'});expect(first.body.entries[1]).toMatchObject({kind:'message',text:'Explicit Board message 0',toSeat:'archie'});expect(JSON.stringify(first.body)).not.toContain(authority);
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
          expect((yield* request(routeA+'/issue/'+saved.body.issue.id+'/journal')).body.entries).toEqual([])

          expect((yield* postIntent({...intent,commandID:'bad'})).status).toBe(400)
          yield* board.project({key:'DUP',name:'Ambiguous',repo:projA,reason:'Fixture'})
          expect((yield* request(routeA)).body.kind).toBe('conflict');expect((yield* request(journal)).status).toBe(409)

        }),
      ),
    ))
})

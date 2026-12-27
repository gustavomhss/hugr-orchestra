import fs from "node:fs/promises"
import path from "node:path"
import {expect} from "bun:test"
import {Effect,Exit} from "effect"
import {eq} from "drizzle-orm"
import type {GitCli} from "@orchestra/core/git-cli"
import {EventV2} from "@orchestra/core/event"
import {SessionInputTable} from "@orchestra/core/session/sql"
import {GovernanceRecordsV2} from "../src/v2/governance/records"
import {BoardNativeValidation} from "../src/v2/board-native-validation"
import {BoardNativeMandate} from "../src/v2/board-native-mandate"
import type {Prepared as PriorPrepared} from "./v2-board-formal-plan"

export const runProof=(__incoming:PriorPrepared,svcTask:BoardNativeMandate.Services,base:{planRef:string;validationRef:string})=>Effect.gen(function*(){
 const {tasksV3,delegated,newValidation,db,board,cap,coreProjectID,directory,cli}=__incoming
 if(!tasksV3||!delegated||!newValidation.contextRecordID||!("reviewBaseSHA" in newValidation))return yield* Effect.die("Expected exact native V3 proof fixture")
 const ctx=yield* GovernanceRecordsV2.readContext(db,newValidation.contextRecordID)
 const contextRow=yield* GovernanceRecordsV2.row(db,newValidation.contextRecordID)
 const validationRow=yield* GovernanceRecordsV2.row(db,newValidation.id)
 if(!ctx||ctx.mode!=="GROUNDED"||!contextRow||!validationRow)return yield* Effect.die("Exact retained proof rows missing")
 const stateBefore=yield* board.nativeState("PLN",cap.issue!.number)
 const journalBefore=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
 const inputsBefore=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
 const drainsBefore=__incoming.repairDrains
 const withGit=(git:GitCli.Interface)=>({...svcTask,atlas:{...svcTask.atlas,git}})
 const fails=Effect.fnUntraced(function*(op:Effect.Effect<unknown,unknown,never>,text:string){
   const e=yield* Effect.exit(op)
   expect(Exit.isFailure(e)).toBe(true)
   if(Exit.isFailure(e))expect(String(e.cause)).toContain(text)
 })
 const git=Effect.fnUntraced(function*(args:string[]){
   const r=yield* cli.run(args,{cwd:directory})
   if(r.exitCode!==0||r.truncated)return yield* Effect.die("Fixture Git control failed: "+r.stderr.toString())
   return r.text().trim()
 })
 const verify=(g:GitCli.Interface)=>BoardNativeValidation.verify(withGit(g),base.planRef,base.validationRef)
 const combined=(g:GitCli.Interface)=>BoardNativeValidation.verifyForMandate(withGit(g),base.planRef,base.validationRef,newValidation,ctx)
 const load=(g:GitCli.Interface)=>BoardNativeMandate.loadTaskPlan(withGit(g),base.planRef,base.validationRef)
 expect(yield* verify(cli)).toEqual(newValidation)
 expect(yield* combined(cli)).toEqual(newValidation)

 // Real working-tree mutation immediately after Native verifier's merge-base:
 // early clean observation succeeded; combined path must still do its last physical fence.
 const dirty=path.join(directory,"__board_native_currency_fixture__.txt")
 let made=false,mergeTrips=0
 const dirtyGit:GitCli.Interface={...cli,mergeBase:(...args)=>cli.mergeBase(...args).pipe(Effect.tap(result=>Effect.promise(async()=>{
   expect(result).toBe(newValidation.reviewBaseSHA)
   mergeTrips++
   await fs.writeFile(dirty,"must survive refusal\n",{flag:"wx"})
   made=true
 })))}
 yield* Effect.gen(function*(){
   yield* fails(load(dirtyGit),"Grounded context is no longer current")
   expect(mergeTrips).toBe(1)
   expect(yield* Effect.promise(()=>fs.readFile(dirty,"utf8"))).toBe("must survive refusal\n")
 }).pipe(Effect.ensuring(Effect.promise(async()=>{if(made)await fs.unlink(dirty)})))
 expect((yield* load(cli)).validation).toEqual(newValidation)

 // Row A -> structurally valid different B -> A while proof runs. Use actual EventTable,
 // not a replacement DB. A same-ID read at the end alone would wrongly see A.
 const replaceRow=(row:typeof contextRow,data:typeof contextRow.data)=>db.update(EventV2.EventTable).set({data}).where(eq(EventV2.EventTable.id,row.id)).run().pipe(Effect.orDie)
 const aba=Effect.fnUntraced(function*(row:typeof contextRow,body:typeof contextRow.data){
   let restores=0
   const restore=replaceRow(row,row.data).pipe(Effect.asVoid)
   const restoringGit:GitCli.Interface={...cli,defaultBranch:(cwd)=>restore.pipe(Effect.tap(()=>Effect.sync(()=>{restores++})),Effect.andThen(cli.defaultBranch(cwd)))}
   yield* Effect.gen(function*(){
    yield* replaceRow(row,body)
    expect((yield* GovernanceRecordsV2.row(db,row.id))?.data).toEqual(body)
    yield* fails(combined(restoringGit),"Current grounded validation required")
    // Current implementation compares checked q/v after currency, so restores===1.
    // If stronger implementation compares before currency, restores===0 is valid fail-closed earlier.
    expect(restores).toBe(1)
   }).pipe(Effect.ensuring(restore))
   expect((yield* GovernanceRecordsV2.row(db,row.id))?.data).toEqual(row.data)
 })
 yield* aba(contextRow,{...contextRow.data,createdAt:ctx.createdAt+1})
 yield* aba(validationRow,{...validationRow.data,rosterHash:"fixture-different-retained-roster"})
 expect(yield* combined(cli)).toEqual(newValidation)

 // Standalone verifier must keep merge-base AFTER currency. Move fixture's main (not
 // the checked-out repair branch) at the third status, after both currency samples.
 const oldMain=yield* git(["rev-parse","refs/heads/main"])
 const head=yield* git(["rev-parse","HEAD"])
 expect(oldMain).toBe(newValidation.reviewBaseSHA)
 expect(head).not.toBe(oldMain)
 expect(yield* git(["symbolic-ref","--short","HEAD"])).toBe("repair-fixture")
 let statusReads=0,refMoved=false
 const baseGit:GitCli.Interface={...cli,status:(cwd)=>cli.status(cwd).pipe(Effect.tap(()=>Effect.gen(function*(){
   statusReads++
   if(statusReads===3){
    yield* git(["update-ref","refs/heads/main",head,oldMain]);refMoved=true
   }
 })))}
 yield* Effect.gen(function*(){
   yield* fails(verify(baseGit),"Review base changed")
   expect(statusReads).toBe(3)
   expect(refMoved).toBe(true)
   expect(yield* git(["rev-parse","refs/heads/main"])).toBe(head)
 }).pipe(Effect.ensuring(Effect.gen(function*(){if(refMoved)yield* git(["update-ref","refs/heads/main",oldMain,head])})))
 expect(yield* verify(cli)).toEqual(newValidation)
 expect(yield* board.nativeState("PLN",cap.issue!.number)).toEqual(stateBefore)
 expect(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).toEqual(journalBefore)
 expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputsBefore)
 expect(__incoming.repairDrains).toBe(drainsBefore)
 return
})

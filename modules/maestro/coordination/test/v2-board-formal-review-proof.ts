import fs from "node:fs/promises"
import path from "node:path"
import {expect} from "bun:test"
import {Effect,Exit} from "effect"
import {eq} from "drizzle-orm"
import {EventV2} from "@orchestra/core/event"
import {SessionInputTable} from "@orchestra/core/session/sql"
import {GovernanceRecordsV2} from "../src/v2/governance/records"
import {BoardNativeValidation} from "../src/v2/board-native-validation"
import {BoardNativeMandate} from "../src/v2/board-native-mandate"
import {WorkflowRecordsV2} from "../src/v2/workflow/records"
import {MaestroReviewRecords} from "../src/v2/tools/review-records"
import type {Prepared} from "./v2-board-formal-plan"

export const runReviewProof=(incoming:Prepared,services:BoardNativeMandate.Services)=>Effect.gen(function*(){
 const {db,board,cap,coreProjectID,directory,newValidation,nextRevision,approved,cli}=incoming
 if(!incoming.tasksV3||!incoming.delegated||!newValidation.contextRecordID)return yield* Effect.die("Exact approved native plan fixture required")
 const context=yield* GovernanceRecordsV2.readContext(db,newValidation.contextRecordID)
 const ctxRow=yield* GovernanceRecordsV2.row(db,newValidation.contextRecordID)
 const valRow=yield* GovernanceRecordsV2.row(db,newValidation.id)
 if(!context||context.mode!=="GROUNDED"||!ctxRow||!valRow)return yield* Effect.die("Exact proof rows missing")
 const stateBefore=yield* board.nativeState("PLN",cap.issue!.number)
 const journalBefore=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
 const inputsBefore=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
 const drainsBefore=incoming.repairDrains
 let calls=0
 // Retained real review ID and context, never a fabricated review/result or authority action.
 // The full host path (initial native plan reconciliation) has already run in the fixture.
 const observe=Effect.gen(function*(){
   calls++
   const receipt=yield* WorkflowRecordsV2.review(db,approved.receiptID)
   const latest=yield* MaestroReviewRecords.findReview(services,newValidation.sessionID,newValidation.id,newValidation.workCardHash)
   const observed=yield* GovernanceRecordsV2.readContext(db,context.id)
   if(!receipt||receipt.verdict!=="APPROVE"||latest?.id!==approved.receiptID||!observed)return yield* Effect.die("Exact actual review receipt missing")
   return {context:observed,canonical:approved.receiptID}
 })
 const verify=(readOnly:typeof observe)=>BoardNativeValidation.verifyForPlanReview(services,nextRevision,newValidation,readOnly)
 const fail=Effect.fnUntraced(function*(op:Effect.Effect<unknown,unknown>,message:string){
   const result=yield* Effect.exit(op)
   expect(Exit.isFailure(result)).toBe(true)
   if(Exit.isFailure(result))expect(String(result.cause)).toContain(message)
 })
 const replaceRow=(row:typeof ctxRow,data:typeof ctxRow.data)=>db.update(EventV2.EventTable).set({data}).where(eq(EventV2.EventTable.id,row.id)).run().pipe(Effect.orDie,Effect.asVoid)
 expect(yield* verify(observe)).toEqual({context,canonical:approved.receiptID})
 expect(calls).toBe(1)
 // Actual clean Git identity changes (same commit, different branch). No review callback may run.
 const git=Effect.fnUntraced(function*(args:string[]){
   const result=yield* cli.run(args,{cwd:directory})
   if(result.exitCode!==0||result.truncated)return yield* Effect.die("Fixture Git control failed: "+result.stderr.toString())
   return result.text().trim()
 })
 const original=yield* git(["symbolic-ref","--short","HEAD"])
 yield* git(["checkout","-b","wrong-review-currency-fixture"])
 yield* Effect.gen(function*(){
   yield* fail(verify(observe),"Grounded context is no longer current")
   expect(calls).toBe(1)
 }).pipe(Effect.ensuring(git(["checkout",original]).pipe(Effect.andThen(git(["branch","-D","wrong-review-currency-fixture"])),Effect.orDie)))
 // The reviewed context can become stale after the selected/checked/base observation.
 const dirty=path.join(directory,"__board_review_currency_fixture__.txt")
 let made=false
 yield* Effect.gen(function*(){
   yield* fail(verify(observe.pipe(Effect.tap(()=>Effect.promise(async()=>{
     await fs.writeFile(dirty,"must survive refusal\n",{flag:"wx"});made=true
   })))),"Grounded context is no longer current")
   expect(yield* Effect.promise(()=>fs.readFile(dirty,"utf8"))).toBe("must survive refusal\n")
 }).pipe(Effect.ensuring(Effect.promise(async()=>{if(made)await fs.unlink(dirty)})))
 expect(calls).toBe(2)
 // A -> B -> A within the read-only review observation cannot combine checked A with observed B.
 const changedContext={...ctxRow.data,createdAt:context.createdAt+1}
 yield* fail(verify(replaceRow(ctxRow,changedContext).pipe(Effect.andThen(observe),Effect.ensuring(replaceRow(ctxRow,ctxRow.data)))),"Current grounded validation required")
 expect(calls).toBe(3)
 expect((yield* GovernanceRecordsV2.row(db,ctxRow.id))?.data).toEqual(ctxRow.data)
 // Even when review observes A, a later same-ID validation replacement before return is rejected.
 yield* Effect.gen(function*(){
   yield* fail(verify(observe.pipe(Effect.tap(()=>replaceRow(valRow,{...valRow.data,rosterHash:"fixture-different-retained-roster"})))),"Current grounded validation required")
 }).pipe(Effect.ensuring(replaceRow(valRow,valRow.data)))
 expect(calls).toBe(4)
 expect(yield* verify(observe)).toEqual({context,canonical:approved.receiptID})
 expect(calls).toBe(5)
 expect(yield* board.nativeState("PLN",cap.issue!.number)).toEqual(stateBefore)
 expect(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).toEqual(journalBefore)
 expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputsBefore)
 expect(incoming.repairDrains).toBe(drainsBefore)
})

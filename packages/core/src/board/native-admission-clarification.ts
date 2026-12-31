import { Effect, Schema } from "effect"
import { eq } from "drizzle-orm"
import { Board } from "@orchestra/schema/board"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { Database } from "../database/database"
import { EventV2 } from "../event"
import { Prompt } from "../session/prompt"
import { SessionSchema } from "../session/schema"
import { SessionTable, SessionInputTable, SessionMessageTable } from "../session/sql"
import { BoardProjectTable, BoardIssueTable, BoardActivityTable, BoardDependencyTable } from "./sql"
import { admissionReceiptID, clarificationCommandID, equal, ownerWPAcceptancePolicy, planningMethod, refused, wpPromptID } from "./native-contracts"
import type { NativeInput, NativeState, NativeHostPorts } from "./native-contracts"
import { cardJournalEntries, planningDispatches, projectedProject, readProjectJournalEntries } from "./native-state"
import type { ProjectJournalEntry } from "./native-state"
import type { RefusedError } from "./shared"

/** The old queued Archie input remains historical. Only a genuine recorded
 * CLARIFY may retire this unstarted native planning generation. */
export function validateAdmissionClarification(ports:{
  db:Database.Interface["db"];input:NativeInput;writer:Board.Writer;state:NativeState;
  project:typeof BoardProjectTable.$inferSelect;issue:typeof BoardIssueTable.$inferSelect;
  history:readonly ProjectJournalEntry[];verify:NonNullable<NativeHostPorts["verifyAdmissionClarification"]>
}):Effect.Effect<void,RefusedError>{
 return Effect.gen(function*(){
  const {db,input,writer,state:s,project,issue}=ports
  const a=input.action;if(a.kind!=="admission-clarified")return yield* refused("Exact clarification command required")
  const projection=projectedProject(ports.history),campaignID=projection.claims.get(issue.id),campaign=campaignID?projection.campaigns.get(campaignID):undefined
  const session=(id:string)=>db.select().from(SessionTable).where(eq(SessionTable.id,SessionSchema.ID.make(id))).get().pipe(Effect.orDie)
  const reserved=s.reservedSeats.archie,rows=cardJournalEntries(ports.history),latest=rows.findLast(r=>r.event.issueID===issue.id)
  if(writer.kind!=='owner'||writer.seat!==null||writer.sessionID!==null||writer.messageID!==null||writer.callID!==null||writer.model!==null||s.column!=='archie-plan'||s.template!=='standard'||s.planRef||s.taskGraph||s.mandate||s.decisionID||Object.keys(s.bindings).length!==1||Object.keys(s.reservedSeats).length!==1||!reserved||reserved.sessionID!==a.priorSessionID||s.bindings.archie!==a.priorSessionID||!latest||latest.id!==a.priorDispatchEventID||latest.event.action.kind!=='bind'||latest.event.action.seat!=='archie'||latest.event.action.sessionID!==reserved.sessionID||a.priorReceiptID!==admissionReceiptID(latest.id)||input.commandID!==clarificationCommandID(project.id,issue.id,s.revision,a.priorReceiptID)||!a.clarification.trim()||a.clarification!==a.clarification.trim()||a.clarification.length>4096||(s.admissionReframe?.rounds.length??0)>=16)return yield* refused('Exact current unstarted CLARIFY checkpoint required')
  const parent=yield* session(s.authoritySessionID),child=yield* session(reserved.sessionID)
  if(!parent||!child||parent.parent_id!==null||parent.agent!=='maestro'||parent.time_archived!==null||!equal(parent.model,latest.event.actor.model)||child.time_archived!==null||child.parent_id!==parent.id||child.agent!=='archie'||!equal(child.model,reserved.model)||child.project_id!==parent.project_id||child.directory!==parent.directory||child.workspace_id!==parent.workspace_id||project.repo_project_id!==parent.project_id||project.budget_usd!==null||(campaignID&&!campaign)||(campaign&&(campaign.authoritySessionID!==parent.id||campaign.budgetUsd!==null)))return yield* refused('Clarification authority or resources changed')
  const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,parent.project_id)).limit(2).all().pipe(Effect.orDie)
  if(associations.length!==1||associations[0]!.id!==project.id)return yield* refused('Selected Board association changed')
  const cap=yield* db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,reserved.captureActivityID)).get().pipe(Effect.orDie)
  if(!cap||cap.project_id!==project.id||cap.issue_id!==issue.id||cap.actor!=='owner'||cap.action!=='issue.create'||cap.undone_by!==null||cap.after?.title!==issue.title||cap.after?.body!==issue.body||!planningMethod(issue.title,issue.body,reserved.prompt)||(ownerWPAcceptancePolicy(projection,issue.id)&&planningMethod(issue.title,issue.body,reserved.prompt)!=='tasks-v3'))return yield* refused('Retained capture or planning method changed')
  const dispatch=planningDispatches(rows,issue.id,reserved.sessionID).at(-1)
  const inputs=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,child.id)).limit(2).all().pipe(Effect.orDie)
  const messages=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,child.id)).limit(1).get().pipe(Effect.orDie)
  if(!dispatch||dispatch.eventID!==latest.id||inputs.length!==1||inputs[0]!.id!==wpPromptID(latest.id,child.id)||inputs[0]!.delivery!=='queue'||inputs[0]!.promoted_seq!==null||inputs[0]!.wake_requested||!equal(inputs[0]!.prompt,Schema.encodeSync(Prompt)(Prompt.make({text:dispatch.body})))||messages)return yield* refused('Old planning input is not pristine no-wake work')
  const deps=yield* db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,issue.id)).all().pipe(Effect.orDie)
  for(const dep of deps){const upstream=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,dep.depends_on_id)).get().pipe(Effect.orDie);if(!upstream||(projectedProject(yield* readProjectJournalEntries(db,upstream.project_id)).cards.get(upstream.id))?.column!=='finished')return yield* refused('Required native dependency not officially closed')}
  const receipt=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(a.priorReceiptID))).get().pipe(Effect.orDie)
  if(!receipt||receipt.aggregate_id!==parent.id||receipt.type!==EventV2.versionedType(MaestroEvent.Admission.BoardDecided.type,1))return yield* refused('Exact prior admission missing')
  const decision=Schema.decodeUnknownSync(MaestroEvent.Admission.BoardDecided.data)(receipt.data)
  if(decision.outcome!=='CLARIFY'||decision.sessionID!==parent.id||decision.boardProjectID!==project.id||decision.issueID!==issue.id||decision.dispatchEventID!==latest.id||decision.captureActivityID!==reserved.captureActivityID)return yield* refused('Prior admission is not this CLARIFY')
  yield* ports.verify(input,writer)
 })
}

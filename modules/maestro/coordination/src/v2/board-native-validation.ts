export * as BoardNativeValidation from "./board-native-validation"
import { isDeepStrictEqual } from "node:util"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import { EventV2 } from "@orchestra/core/event"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { ToolFailure } from "@orchestra/llm"
import { BoardNative } from "@orchestra/core/board/native"
import { BoardNativeAdmission } from "./board-native-admission"
import { GovernanceRecordsV2 } from "./governance/records"
import { GovernanceEvidenceV2 } from "./governance/evidence"
import { WorkflowAdmissionV2 } from "./governance/workflow-admission"
import { MaestroPlanningTools } from "./tools/planning"
import { MaestroReviewRecords } from "./tools/review-records"
import type { MaestroChainTools } from "./tools/chain"

const refuse = (message: string) => new ToolFailure({ message: "Board plan qualification HOLD: " + message })
export const version = "board-plan-gate-v1"
type HistoricalServices=Pick<MaestroChainTools.Services,"db"|"store"|"events">
type ReadInput={services:HistoricalServices;current:false;createContext:false}|{services:MaestroChainTools.Services;current:true;createContext:boolean;deferCurrency?:boolean;planReviewCurrency?:boolean}
const read = Effect.fn("BoardNativeValidation.read")(function* (input:ReadInput,planID:string) {
  const s=input.services
  const plan = yield* GovernanceRecordsV2.readWorkflowRevision(s.db, planID).pipe(
    Effect.mapError((e) => refuse(e.reason)),
  )
  if (plan.revision !== "v4" || !BoardNative.isPlanningSession(plan.upstreamAttribution.authorSessionID))
    return yield* refuse("Reserved native plan required")
  const admission = yield* BoardNativeAdmission.verifyForDispatch(
    s,
    plan.upstreamAttribution.dispatch.eventID,
    plan.admissionMessageID,
  )
  if (admission.record.sessionID !== plan.sessionID) return yield* refuse("Admission authority mismatch")
  yield* WorkflowAdmissionV2.upstream(s, plan)
  const definition=yield* MaestroPlanningTools.readBoardDefinition(s,plan)
  const workCard=definition.workCard
  const session = yield* s.store.get(plan.upstreamAttribution.parentSessionID)
  if (
    !session ||
    session.agent !== "maestro" ||
    session.parentID ||
    session.id !== plan.sessionID ||
    session.projectID !== plan.workflowBinding.publication.projectID ||
    (input.current && session.time.archived !== undefined)
  )
    return yield* refuse("Plan authority mismatch")
  let earlyEvidenceIdentity: string | undefined
  if (input.current) {
    const evidence = yield* GovernanceEvidenceV2.current(input.services.atlas.git, session.location.directory)
    if (
      !evidence ||
      evidence.changedPaths.length ||
      evidence.untrackedFiles.length ||
      evidence.diffSHA256 !== createHash("sha256").update(Buffer.alloc(0)).digest("hex")
    )
      return yield* refuse("Native qualification requires clean observed Git evidence")
    if (input.planReviewCurrency) earlyEvidenceIdentity=GovernanceRecordsV2.hash(evidence)
  }
  const contextID =
    "evt_maestro_context_" + GovernanceRecordsV2.hash({ sessionID: session.id, planRevisionID: plan.id })
  const context = input.current&&input.createContext
    ? yield* MaestroPlanningTools.recordContext(input.services, plan.id, session.id)
    : yield* GovernanceRecordsV2.readContext(s.db, contextID)
  if (
    !context ||
    context.mode !== "GROUNDED" ||
    context.id !== contextID ||
    context.planRevisionID !== plan.id ||
    context.planRevisionHash !== plan.revisionHash ||
    context.sessionID !== session.id ||
    context.projectID !== session.projectID ||
    context.sourceIdentityHash !== plan.grounding?.sourceIdentityHash ||
    context.changedPaths.length !== 0
  )
    return yield* refuse("Exact grounded context required")
  if (input.current && input.planReviewCurrency && earlyEvidenceIdentity!==context.currentEvidenceIdentityHash)
    return yield* refuse("Grounded context is no longer current")
  const contextRow=yield* GovernanceRecordsV2.row(s.db,contextID)
  if(!contextRow||contextRow.type!==EventV2.versionedType(MaestroEvent.Context.RecordedV2.type,2)||contextRow.aggregate_id!==session.id)return yield* refuse("Exact context event scope required")
  if (input.current && !input.deferCurrency && !(yield* GovernanceEvidenceV2.contextIsCurrent(input.services, context)))
    return yield* refuse("Grounded context is no longer current")
  const checks: MaestroReviewRecords.Check[] = [
    { id: "admission", status: "PASS", detail: "Exact native READY record " + admission.id },
    { id: "atlas-context", status: "PASS", detail: "Grounded context " + context.id + " / " + context.contextHash },
    {
      id: "author-provenance",
      status: "PASS",
      detail:
        "Retained dispatch " +
        plan.upstreamAttribution.dispatch.eventID +
        " / " +
        plan.upstreamAttribution.dispatch.proposalHash,
    },
    {
      id: "contract-sections",
      status: "PASS",
      detail: "Five required nonempty sections; exact WorkCard " + MaestroReviewRecords.workCardHash(workCard),
    },
    ...(definition.tasks!==null?[{id:"task-contracts",status:"PASS" as const,detail:"Exact Task contracts and acyclic dependencies "+GovernanceRecordsV2.hash(definition.tasks)}]:[]),
    ...(plan.taskWorkflowBindings&&definition.tasks?.every(t=>"execution" in t)?[{id:"task-execution-bindings",status:"PASS" as const,detail:"Exact independently materialized Task workflow bindings "+GovernanceRecordsV2.hash(plan.taskWorkflowBindings)}]:[]),
    {
      id: "workflow-binding",
      status: "PASS",
      detail: "Immutable published workflow binding " + GovernanceRecordsV2.hash(plan.workflowBinding),
    },
    ...(plan.wpAcceptancePin?[BoardNative.wpAcceptanceCheck(plan.wpAcceptancePin)]:[]),
  ]
  const workCardID = "board-wp-" + plan.revisionHash
  return { plan, session, context, workCard, workCardID, checks }
})
/** Native readiness checks only: no implementation pass, no caller-defined PASS statuses. */
export const qualify = Effect.fn("BoardNativeValidation.qualify")(function* (
  s: MaestroChainTools.Services,
  planID: string,
  guard: Effect.Effect<void>,
) {
  yield* guard
  const q = yield* read({services:s,current:true,createContext:true},planID)
  yield* guard
  const validation = yield* MaestroReviewRecords.recordValidation(s, {
    sessionID: q.session.id,
    projectID: q.session.projectID,
    planRevisionID: q.plan.id,
    contextRecordID: q.context.id,
    contextHash: q.context.contextHash,
    workCardID: q.workCardID,
    workCard: q.workCard,
    routedMemberID: "backend",
    validatorVersion: version,
    checks: q.checks,
  })
  yield* guard
  return yield* verify(s, planID, validation.id, true)
})
const storedValidation=Effect.fn("BoardNativeValidation.storedValidation")(function*(s:HistoricalServices,q:Effect.Success<ReturnType<typeof read>>,validationID:string){
  const expectedID = "evt_maestro_validation_" + MaestroReviewRecords.hash([q.session.id, q.workCardID])
  if (validationID !== expectedID) return yield* refuse("Wrong native validation identity")
  const v = yield* GovernanceRecordsV2.readValidation(s.db, validationID)
  const row=yield* GovernanceRecordsV2.row(s.db,expectedID)
  if (
    !v ||
    !row || row.type!==EventV2.versionedType(MaestroEvent.Validation.RecordedV3.type,3) || row.aggregate_id!==q.session.id ||
    v.id !== expectedID ||
    v.sessionID !== q.session.id ||
    v.projectID !== q.session.projectID ||
    v.planRevisionID !== q.plan.id ||
    v.contextRecordID !== q.context.id ||
    v.contextHash !== q.context.contextHash ||
    v.workCard !== q.workCard ||
    v.workCardHash !== MaestroReviewRecords.workCardHash(q.workCard) ||
    v.routedMemberID !== "backend" ||
    v.validatorVersion !== version ||
    v.outcome !== "VALID" ||
    !isDeepStrictEqual(v.checks, q.checks) ||
    !("reviewBaseSHA" in v) ||
    !v.reviewBaseSHA ||
    v.validatorID!=="maestro" || !isDeepStrictEqual(v.actor,MaestroReviewRecords.actor(q.session,"maestro"))
  )
    return yield* refuse("Exact host-derived validation receipt required")
  return v
})
/** Historical readiness proof without model, Git, or Atlas acquisition. */
export const verifyHistorical=Effect.fn("BoardNativeValidation.verifyHistorical")(function*(s:HistoricalServices,planID:string,validationID:string){
  const q=yield* read({services:s,current:false,createContext:false},planID)
  return yield* storedValidation(s,q,validationID)
})
const verifyCurrent=Effect.fn("BoardNativeValidation.verifyCurrent")(function*(
  s:MaestroChainTools.Services,planID:string,validationID:string,lateCurrency:boolean,
){
  const q=yield* read({services:s,current:true,createContext:false,deferCurrency:lateCurrency},planID)
  const v=yield* storedValidation(s,q,validationID)
  const base=yield* s.atlas.git.defaultBranch(q.session.location.directory)
  const merge=base?yield* s.atlas.git.mergeBase(q.session.location.directory,base.ref):undefined
  if(!merge||v.reviewBaseSHA!==merge)return yield* refuse("Review base changed")
  if(lateCurrency&&!(yield* GovernanceEvidenceV2.contextIsCurrent(s,q.context)))
    return yield* refuse("Grounded context is no longer current")
  return {validation:v,context:q.context}
})
/** Native validator identity and exact observed readiness receipt. */
export const verify=Effect.fn("BoardNativeValidation.verify")(function*(s:MaestroChainTools.Services,planID:string,validationID:string,current=true){
  if(!current)return yield* verifyHistorical(s,planID,validationID)
  return (yield* verifyCurrent(s,planID,validationID,false)).validation
})
/** Combined mandate verification preserves the final physical currency observation after merge-base. */
export const verifyForMandate=Effect.fn("BoardNativeValidation.verifyForMandate")(function*(
  s:MaestroChainTools.Services,planID:string,validationID:string,
  selectedValidation:NonNullable<Effect.Success<ReturnType<typeof GovernanceRecordsV2.readValidation>>>,
  selectedContext:NonNullable<Effect.Success<ReturnType<typeof GovernanceRecordsV2.readContext>>>,
){
  const proof=yield* verifyCurrent(s,planID,validationID,true)
  if(!isDeepStrictEqual(proof.validation,selectedValidation)||!isDeepStrictEqual(proof.context,selectedContext)||
    !isDeepStrictEqual(yield* GovernanceRecordsV2.readValidation(s.db,validationID),selectedValidation)||
    !isDeepStrictEqual(yield* GovernanceRecordsV2.readContext(s.db,selectedContext.id),selectedContext))
    return yield* refuse("Current grounded validation required")
  return proof.validation
})

/** Plan result qualification only. No authority is returned between the initial exact
 * Git identity and the final complete currency check; review acquisition in between
 * is a read-only retained receipt/origin check, never a dispatch or artifact action. */
export const verifyForPlanReview=Effect.fn("BoardNativeValidation.verifyForPlanReview")(function*<A,E,R>(
  s:MaestroChainTools.Services,
  selectedPlan:Effect.Success<ReturnType<typeof GovernanceRecordsV2.readWorkflowRevision>>,
  selectedValidation:NonNullable<Effect.Success<ReturnType<typeof GovernanceRecordsV2.readValidation>>>,
  readOnlyReview:Effect.Effect<{context:NonNullable<Effect.Success<ReturnType<typeof GovernanceRecordsV2.readContext>>>;canonical:A},E,R>,
){
  const selectedContext=selectedValidation.contextRecordID
    ? yield* GovernanceRecordsV2.readContext(s.db,selectedValidation.contextRecordID)
    : undefined
  if(!selectedContext||selectedContext.mode!=="GROUNDED")return yield* refuse("Current grounded validation required")
  const q=yield* read({services:s,current:true,createContext:false,deferCurrency:true,planReviewCurrency:true},selectedPlan.id)
  const v=yield* storedValidation(s,q,selectedValidation.id)
  if(!isDeepStrictEqual(q.plan,selectedPlan)||!isDeepStrictEqual(v,selectedValidation)||
     !isDeepStrictEqual(q.context,selectedContext))return yield* refuse("Current grounded validation required")
  const base=yield* s.atlas.git.defaultBranch(q.session.location.directory)
  const merge=base?yield* s.atlas.git.mergeBase(q.session.location.directory,base.ref):undefined
  if(!merge||v.reviewBaseSHA!==merge)return yield* refuse("Review base changed")
  const proof=yield* readOnlyReview
  if(!isDeepStrictEqual(proof.context,q.context))return yield* refuse("Current grounded validation required")
  if(!(yield* GovernanceEvidenceV2.contextIsCurrent(s,q.context)))return yield* refuse("Grounded context is no longer current")
  const currentPlan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,selectedPlan.id).pipe(Effect.mapError(e=>refuse(e.reason)))
  if(!isDeepStrictEqual(currentPlan,selectedPlan)||
     !isDeepStrictEqual(yield* GovernanceRecordsV2.readValidation(s.db,selectedValidation.id),selectedValidation)||
     !isDeepStrictEqual(yield* GovernanceRecordsV2.readContext(s.db,selectedContext.id),selectedContext))
    return yield* refuse("Current grounded validation required")
  return proof
})

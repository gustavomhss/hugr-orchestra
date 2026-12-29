export * as GovernanceDispatchV2 from "./dispatch"

import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { ToolFailure } from "@orchestra/llm"
import { and, eq } from "drizzle-orm"
import { BoardNative } from "@orchestra/core/board/native"
import { Board as BoardSchema } from "@orchestra/schema/board"
import type { Board } from "@orchestra/core/board/board"
import { BoardProjectTable, BoardIssueTable, BoardQuestionTable, BoardDecisionTable, BoardDependencyTable } from "@orchestra/core/board/sql"
import { Cause, Effect, Schema } from "effect"
import { EventV2 } from "@orchestra/core/event"
import { SessionSchema } from "@orchestra/core/session"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { GovernanceEvidenceV2 } from "./evidence"
import { GovernanceRecordsV2 } from "./records"

// Authorized dispatch. An
// authorization reserves exactly one child Session, write-once, with the permission snapshot it runs under; the
// reservation and its refusals are the earlier runtime's records and wording, so a dispatch reserved by it replays here unchanged.

/** A permission rule as the reservation records it (the earlier runtime's field names). */
export type Rule = { readonly permission: string; readonly pattern: string; readonly action: "allow" | "deny" | "ask" }

export type Services = GovernanceEvidenceV2.Services & {
  readonly events: EventV2.Interface
  /** Reads a seat id recorded before the backend seat's rename as `backend`. */
  readonly canonical: (id: string) => string
}

export const CHILD_PREFIX = "ses_maestro_dispatch_"

// An authorization reserves exactly one dispatch, so a broken binding needs a new approval and authorization.
const nextSteps: Record<string, string> = {
  "authorization-not-found": "Pass the authorizationID returned by maestro_grant_authorization in this Session.",
  "session-mismatch": "Dispatch only with an authorization granted in this Session.",
  "authorization-evidence-mismatch":
    "The authorization no longer matches its validation or context; restart from a new validation with a new workCardID.",
  "context-not-current":
    "HEAD, the working tree or the Own source changed since the context was recorded; keep the tree untouched from context until the task returns, and restart from a new plan revision.",
  "reservation-missing-permission-snapshot":
    "An older runtime reserved this authorization; present again with a new methodVersion to get a new approval and authorization.",
  "reservation-binding-mismatch":
    "This authorization is already reserved with a different permission snapshot (an earlier dispatch named another seat, or permissions changed); present again with a new methodVersion to get a new approval and authorization.",
}

export function rejected(reason: string) {
  const next = nextSteps[reason]
  return new ToolFailure({
    message: next ? `MaestroDispatchRejected: ${reason}. ${next}` : `MaestroDispatchRejected: ${reason}`,
  })
}

export function taskIntentHash(input: { subagentType: string; prompt: string; model?: string }) {
  return sha256(`${input.subagentType}\0${input.prompt}\0${input.model ?? ""}`)
}

/** Why an authorized Task in this Session does not dispatch the approved seat and intent, worded for the model to retry. */
export function mismatch(
  authorization: { sessionID: string; routedMemberID: string; taskIntentHash: string } | undefined,
  task: { sessionID: string; memberID: string; subagentType: string; prompt: string; model?: string },
) {
  if (authorization?.sessionID !== task.sessionID) return undefined
  if (authorization.routedMemberID !== task.memberID)
    return `Authorized Task denied: routed-seat-mismatch. This authorization dispatches only ${authorization.routedMemberID}; retry with exactly the approved seat, prompt and model.`
  if (authorization.taskIntentHash !== taskIntentHash(task))
    return "Authorized Task denied: task-intent-mismatch. subagent_type, prompt and model must match the approved intent byte for byte; retry with exactly what was presented and approved."
  return undefined
}

/** The one child an authorization reserves, derived from the authorization alone. */
export function childSessionID(authorizationID: string) {
  return SessionSchema.ID.make(`${CHILD_PREFIX}${sha256(authorizationID)}`)
}

export function reservationID(authorizationID: string) {
  return EventV2.ID.make(`evt_maestro_dispatch_${sha256(authorizationID)}`)
}

/**
 * Reserve the authorization's one dispatch, or replay the reservation already recorded with the same binding. A
 * replay that is about to run work (`requireCurrent`) also requires the recorded context to still describe the tree.
 */
type ReserveInput = {
  sessionID: string
  authorizationID: string
  permission: ReadonlyArray<Rule>
  requireCurrent?: boolean
}
type BoardWPOrigin = Schema.Schema.Type<typeof MaestroEvent.Dispatch.ReservedV3.data.fields.boardOrigin>
type BoardTaskOrigin = Schema.Schema.Type<typeof MaestroEvent.Dispatch.ReservedV4.data.fields.boardOrigin>
type BoardOrigin = BoardWPOrigin|BoardTaskOrigin
type BoardOriginGuard = { data: BoardOrigin; current: Effect.Effect<void, ToolFailure> }
export const reserve = (services: Services, input: ReserveInput) => reserveNative(services, input)
const reserveNative = Effect.fn("GovernanceDispatchV2.reserve")(function* (
  services: Services,
  input: ReserveInput,
  origin?: BoardOriginGuard,
) {
  const authorization = yield* (origin&&'taskID' in origin.data?GovernanceRecordsV2.readTaskAuthorization(services.db,input.authorizationID,services.canonical):GovernanceRecordsV2.readAuthorization(services.db,input.authorizationID,services.canonical))
  if (!authorization) return yield* rejected("authorization-not-found")
  if (authorization.sessionID !== input.sessionID) return yield* rejected("session-mismatch")
  const validation = yield* GovernanceRecordsV2.readValidation(services.db, authorization.validationRecordID)
  const planRow = validation?.planRevisionID
    ? yield* GovernanceRecordsV2.row(services.db, validation.planRevisionID)
    : undefined
  const isBoard = planRow?.type === EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type, 4)
  if (isBoard && !origin) return yield* rejected("board-native-mandate-required")
  if (origin && (!isBoard || validation?.planRevisionID !== origin.data.planRevisionID))
    return yield* rejected("board-native-plan-mismatch")
  if (origin) yield* origin.current
  const id = reservationID(input.authorizationID)
  const wanted = {
    sessionID: authorization.sessionID,
    authorizationID: input.authorizationID,
    childSessionID: childSessionID(input.authorizationID),
    projectID: authorization.projectID,
    routedMemberID: authorization.routedMemberID,
    taskIntentHash: authorization.taskIntentHash,
    permission: input.permission.map((rule) => ({ ...rule })),
    ...(origin ? { boardOrigin: origin.data } : {}),
  }
  const existing = yield* GovernanceRecordsV2.row(services.db, id)
  const replay = existing ? yield* replayed(services, existing, wanted) : undefined
  // Replaying a child result does not execute work against the original repository snapshot.
  if (replay && !input.requireCurrent) return replay
  const context = validation?.contextRecordID
    ? yield* GovernanceRecordsV2.readContext(services.db, validation.contextRecordID)
    : undefined
  if (
    !validation ||
    !context ||
    validation.sessionID !== authorization.sessionID ||
    context.sessionID !== authorization.sessionID ||
    context.projectID !== authorization.projectID ||
    context.planRevisionID !== validation.planRevisionID ||
    validation.contextHash !== context.contextHash
  )
    return yield* rejected("authorization-evidence-mismatch")
  if (context.changedPaths.length > 0 || !(yield* GovernanceEvidenceV2.contextIsCurrent(services, context)))
    return yield* rejected("context-not-current")
  if (replay) return replay
  const publish: Effect.Effect<
    Schema.Schema.Type<typeof MaestroEvent.Dispatch.ReservedV2.data> & { id: string; boardOrigin?: BoardOrigin },
    ToolFailure
  > = origin
    ? services.events
        .transact(
          Effect.gen(function* () {
            yield* origin.current
            if('taskID' in origin.data)return yield* services.events.publish(MaestroEvent.Dispatch.ReservedV4,{...wanted,boardOrigin:origin.data},{id})
            return yield* services.events.publish(
              MaestroEvent.Dispatch.ReservedV3,
              { ...wanted, boardOrigin: origin.data },
              { id },
            )
          }),
        )
        .pipe(Effect.map((event) => ({ id: event.id, ...event.data })))
    : services.events
        .publish(MaestroEvent.Dispatch.ReservedV2, wanted, { id })
        .pipe(Effect.map((event) => ({ id: event.id, ...event.data })))
  return yield* publish.pipe(
    // A concurrent dispatch of the same authorization won the insert: the stored reservation decides.
    Effect.catchCause((cause) =>
      Effect.gen(function* () {
        if (!duplicate(cause)) return yield* Effect.failCause(cause)
        const stored = yield* GovernanceRecordsV2.row(services.db, id)
        if (!stored) return yield* Effect.failCause(cause)
        return yield* replayed(services, stored, wanted)
      }),
    ),
  )
})

/** Host-only Board origin. The legacy Task path cannot supply this capability. */
export const reserveBoard = (
  services: Services & { board: Pick<Board.Interface, "nativeState"> },
  input: ReserveInput & { boardOrigin: BoardWPOrigin },
) => {
  const o = input.boardOrigin
  const current = Effect.gen(function* () {
    const revision = yield* GovernanceRecordsV2.readWorkflowRevision(services.db, o.planRevisionID).pipe(
      Effect.mapError((error) => rejected(error.reason)),
    )
    if (
      revision.revision !== "v4" ||
      revision.upstreamAttribution.dispatch.boardProjectID !== o.boardProjectID ||
      revision.upstreamAttribution.dispatch.issueID !== o.issueID
    )
      return yield* rejected("board-native-plan-mismatch")
    const project = yield* services.db
      .select()
      .from(BoardProjectTable)
      .where(eq(BoardProjectTable.id, revision.upstreamAttribution.dispatch.boardProjectID))
      .get()
      .pipe(Effect.orDie)
    const issue = yield* services.db
      .select()
      .from(BoardIssueTable)
      .where(
        and(
          eq(BoardIssueTable.id, revision.upstreamAttribution.dispatch.issueID),
          eq(BoardIssueTable.project_id, revision.upstreamAttribution.dispatch.boardProjectID),
        ),
      )
      .get()
      .pipe(Effect.orDie)
    if (
      !project ||
      !issue ||
      project.status !== "active" ||
      project.github_repo !== null ||
      issue.paused ||
      issue.hold_before_merge ||
      ["intake", "queue", "shipped", "cut"].includes(issue.stage)
    )
      return yield* rejected("board-native-card-held")
    const state = yield* services.board
      .nativeState(project.key, issue.number)
      .pipe(Effect.mapError((error) => rejected(error.message)))
    if (
      !state ||
      state.authoritySessionID !== input.sessionID ||
      state.column !== "backend" ||
      state.planRef !== o.planRevisionID ||
      !state.mandate ||
      state.mandate.revoked ||
      state.mandate.id !== o.mandateID ||
      state.decisionID ||
      (state.mandate.authorizationID && state.mandate.authorizationID !== input.authorizationID)
    )
      return yield* rejected("board-native-mandate-stale")
    const auth = yield* GovernanceRecordsV2.readAuthorization(services.db, input.authorizationID, services.canonical)
    if (
      !auth ||
      auth.sessionID !== input.sessionID ||
      auth.projectID !== revision.workflowBinding.publication.projectID ||
      auth.validationRecordID !== state.mandate.validationRef ||
      auth.routedMemberID !== "backend" ||
      auth.taskIntentHash !==
        taskIntentHash({
          subagentType: "backend",
          prompt: state.mandate.prompt,
          model: `${state.mandate.model.providerID}/${state.mandate.model.id}`,
        })
    )
      return yield* rejected("board-native-grant-mismatch")
    const q = yield* services.db
      .select()
      .from(BoardQuestionTable)
      .where(
        and(
          eq(BoardQuestionTable.issue_id, issue.id),
          eq(BoardQuestionTable.status, "open"),
          eq(BoardQuestionTable.blocking, true),
        ),
      )
      .get()
      .pipe(Effect.orDie)
    if (q) return yield* rejected("board-native-owner-question")
    if (state.resolvedDecisionID) {
      const d = yield* services.db
        .select()
        .from(BoardDecisionTable)
        .where(eq(BoardDecisionTable.id, state.resolvedDecisionID))
        .get()
        .pipe(Effect.orDie)
      if (!d || d.overturned_by_id !== null) return yield* rejected("board-native-decision-superseded")
    }
  })
  return reserveNative(services, input, { data: o, current })
}

/** The skill content a GROUNDED context bound to the authorization carries, as prompt text for the child. */
export const groundedSkills = Effect.fn("GovernanceDispatchV2.groundedSkills")(function* (
  services: Services,
  authorizationID: string,
) {
  const authorization = yield* GovernanceRecordsV2.readAuthorization(services.db, authorizationID, services.canonical)
  const validation = authorization
    ? yield* GovernanceRecordsV2.readValidation(services.db, authorization.validationRecordID)
    : undefined
  const context = validation?.contextRecordID
    ? yield* GovernanceRecordsV2.readContext(services.db, validation.contextRecordID)
    : undefined
  return context?.mode === "GROUNDED"
    ? context.skills.map((skill) => `<skill_content name="${skill.name}">\n${skill.content}\n</skill_content>`)
    : []
})

const replayed = Effect.fnUntraced(function* (
  services: Services,
  existing: { readonly id: string; readonly type: string; readonly data: unknown },
  wanted: Omit<Schema.Schema.Type<typeof MaestroEvent.Dispatch.ReservedV2.data>, "id"> & { boardOrigin?: BoardOrigin },
) {
  if (existing.type !== EventV2.versionedType(MaestroEvent.Dispatch.ReservedV2.type, wanted.boardOrigin ? ("taskID" in wanted.boardOrigin?4:3) : 2))
    return yield* rejected("reservation-missing-permission-snapshot")
  const data = wanted.boardOrigin
    ? "taskID" in wanted.boardOrigin?Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV4.data)(existing.data):Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV3.data)(existing.data)
    : Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV2.data)(existing.data)
  const recorded = { id: existing.id, ...data, routedMemberID: services.canonical(data.routedMemberID) }
  if (!isDeepStrictEqual(recorded, { id: existing.id, ...wanted }))
    return yield* rejected("reservation-binding-mismatch")
  return recorded
})

function duplicate(cause: Cause.Cause<unknown>) {
  const message = String(Cause.squash(cause))
  return message.includes("already exists") || message.includes("UNIQUE constraint failed")
}

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

/** Exact host-only task origin. Its reservation is not permission to run a child. */
export const reserveBoardTask=(services:Services&{board:Pick<Board.Interface,'nativeState'>},input:ReserveInput&{boardOrigin:BoardTaskOrigin})=>{
 const o=input.boardOrigin
 const current=Effect.gen(function*(){
  const revision=yield* GovernanceRecordsV2.readWorkflowRevision(services.db,o.planRevisionID).pipe(Effect.mapError(e=>rejected(e.reason)))
  if(revision.revision!=='v4'||revision.upstreamAttribution.dispatch.boardProjectID!==o.boardProjectID||revision.upstreamAttribution.dispatch.issueID!==o.issueID)return yield* rejected('board-native-task-plan-mismatch')
  const db=services.db,project=yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.id,BoardSchema.ProjectID.make(o.boardProjectID))).get().pipe(Effect.orDie)
  if(!project||!project.repo_project_id||project.status!=='active'||project.github_repo!==null||project.budget_usd!==null||project.repo_project_id!==revision.workflowBinding.publication.projectID)return yield* rejected('board-native-task-resource-hold')
  const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie)
  if(associations.length!==1||associations[0]!.id!==project.id)return yield* rejected('board-native-task-project-mismatch')
  const issue=yield* db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.project_id,project.id),eq(BoardIssueTable.id,BoardSchema.IssueID.make(o.issueID)))).get().pipe(Effect.orDie)
  if(!issue||issue.paused||issue.hold_before_merge||['intake','queue','shipped','cut'].includes(issue.stage))return yield* rejected('board-native-task-card-held')
  const history=yield* BoardNative.readProjectJournalEntries(db,project.id)
  const p=BoardNative.projectedProject(history),state=p.cards.get(issue.id),run=state?.taskRuns?.[o.taskID],def=state?.taskGraph?.tasks.find(t=>t.id===o.taskID),claim=p.claims.get(issue.id),campaign=claim?p.campaigns.get(claim):undefined
  if(revision.taskWorkflowBindings?!BoardNative.activeOwnerWPPolicyPin(p,issue.id,revision.wpAcceptancePin):!!BoardNative.ownerWPAcceptancePolicy(p,issue.id))return yield* rejected('board-native-task-policy-stale')
  if(!state||state.column!=='backend'||state.authoritySessionID!==input.sessionID||state.planRef!==o.planRevisionID||state.planReviewRef!==o.reviewRef||state.taskGraph?.validationRef!==o.validationRef||state.decisionID||!def||def.definitionHash!==o.definitionHash||!run||(run.phase!=='proposed'&&run.phase!=='placed'&&run.phase!=='authorized'&&run.phase!=='bound'&&run.phase!=='queued')||run.mandateID!==o.mandateID||run.mandateRevision!==o.taskMandateRevision||run.planRef!==o.planRevisionID||run.definitionHash!==o.definitionHash||run.campaignID!==o.campaignID||(claim??null)!==o.campaignID||(campaign&&(campaign.authoritySessionID!==input.sessionID||campaign.budgetUsd!==null))||(run.authorizationID!==undefined&&run.authorizationID!==input.authorizationID))return yield* rejected('board-native-task-mandate-stale')
  const parent=yield* services.store.get(SessionSchema.ID.make(input.sessionID))
  if(!parent||parent.parentID||parent.agent!=='maestro'||parent.projectID!==project.repo_project_id||parent.time.archived!==undefined)return yield* rejected('board-native-task-authority-mismatch')
  const placement=BoardNative.taskPlacementOrigin(history,issue.id,o.taskID,run)
  const basis=yield* Effect.try({try:()=>BoardNative.taskDependencyBasis(state,history,issue.id,o.taskID),catch:()=>rejected('board-native-task-prerequisite-unclosed')})
  if(!isDeepStrictEqual(basis,run.basis)||basis&&placement?.baseSHA!==basis.commitSHA)return yield* rejected('board-native-task-predecessor-basis-mismatch')

  if((revision.taskWorkflowBindings&&!placement)||!isDeepStrictEqual(placement,o.placement))return yield* rejected('board-native-task-placement-mismatch')
  if(placement)yield* BoardNative.verifyTaskPlacementRegistration(db,parent.projectID,placement).pipe(Effect.mapError(e=>rejected(e.message)))
  const auth=yield* GovernanceRecordsV2.readTaskAuthorization(db,input.authorizationID,services.canonical),validation=yield* GovernanceRecordsV2.readValidation(db,o.validationRef)
  if(!auth||!validation||validation.sessionID!==parent.id||validation.projectID!==parent.projectID||validation.planRevisionID!==o.planRevisionID||validation.outcome!=='VALID'||validation.workCardHash!==state.taskGraph.workCardHash||auth.sessionID!==parent.id||auth.projectID!==parent.projectID||auth.validationRecordID!==o.validationRef||auth.routedMemberID!=='backend'||auth.workCardHash!==validation.workCardHash||auth.rosterHash!==validation.rosterHash||auth.grantHash!==validation.grantHash||auth.reviewPolicyHash!==validation.reviewPolicyHash||auth.reviewerID!=='lucy'||!isDeepStrictEqual(auth.actor,validation.actor)||auth.taskIntentHash!==taskIntentHash({subagentType:'backend',prompt:run.prompt,model:`${run.model.providerID}/${run.model.id}`}))return yield* rejected('board-native-task-grant-mismatch')
  yield* BoardNative.readTaskGrantSource(db,{authorizationID:input.authorizationID,authoritySessionID:input.sessionID,origin:o,history,prompt:run.prompt,model:run.model}).pipe(Effect.mapError(e=>rejected(e.message)))
  const q=yield* db.select().from(BoardQuestionTable).where(and(eq(BoardQuestionTable.project_id,project.id),eq(BoardQuestionTable.issue_id,issue.id),eq(BoardQuestionTable.status,'open'),eq(BoardQuestionTable.blocking,true))).get().pipe(Effect.orDie)
  if(q)return yield* rejected('board-native-owner-question')
  if(state.resolvedDecisionID){const d=yield* db.select().from(BoardDecisionTable).where(eq(BoardDecisionTable.id,state.resolvedDecisionID)).get().pipe(Effect.orDie);if(!d||d.overturned_by_id!==null)return yield* rejected('board-native-decision-superseded')}
  const deps=yield* db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,issue.id)).all().pipe(Effect.orDie)
  for(const dep of deps){const prior=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,dep.depends_on_id)).get().pipe(Effect.orDie);if(!prior||BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,prior.project_id)).cards.get(prior.id)?.column!=='finished')return yield* rejected('board-native-task-prerequisite-unclosed')}
 })
 return reserveNative(services,input,{data:o,current})
}

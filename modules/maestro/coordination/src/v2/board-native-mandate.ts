import {BoardNativeTaskPlan} from "./board-native-task-plan"
import { BoardNativeValidation } from "./board-native-validation"
export * as BoardNativeMandate from "./board-native-mandate"
import { isDeepStrictEqual } from "node:util"
import { and, eq } from "drizzle-orm"
import { BoardNative } from "@orchestra/core/board/native"
import { Effect, Schema } from "effect"
import { ToolFailure } from "@orchestra/llm"
import { Board } from "@orchestra/core/board/board"
import { Board as BoardSchema } from "@orchestra/schema/board"
import { AgentV2 } from "@orchestra/core/agent"
import { SessionV2, SessionSubagentModels, SessionInput } from "@orchestra/core/session"
import { NativeSession } from "@orchestra/core/board/native-session"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { SessionInputTable } from "@orchestra/core/session/sql"
import { LogicalTaskV2 } from "./governance/logical-task"
import { WorkflowRecordsV2 } from "./workflow/records"
import type { MaestroWorkflowHostV2 } from "./workflow/host"
import { BoardProjectTable, BoardIssueTable, BoardQuestionTable, BoardDecisionTable } from "@orchestra/core/board/sql"
import { EventV2 } from "@orchestra/core/event"
import type { Location } from "@orchestra/core/location"
import { TaskTool } from "@orchestra/core/tool/task"
import type { Model } from "@orchestra/schema/model"
import type { NativeAction, Writer } from "@orchestra/schema/board"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { MaestroApprovalTools } from "./tools/approval"
import {MaestroPlanningTools} from "./tools/planning"
import type { MaestroChainTools } from "./tools/chain"
import { MaestroReviewRecords } from "./tools/review-records"
import { GovernanceRecordsV2 } from "./governance/records"
import { GovernanceEvidenceV2 } from "./governance/evidence"
import { GovernanceDispatchV2 } from "./governance/dispatch"
import { WorkflowAdmissionV2 } from "./governance/workflow-admission"
import { WriteRootsV2 } from "./governance/write-roots"
export type Services = MaestroChainTools.Services & {
  readonly board: Pick<Board.Interface, "nativeState" | "nativeCommand">
  readonly location: Location.Interface
  readonly canonical: (id: string) => string
}
const refuse = (message: string) => new ToolFailure({ message: `Board mandate HOLD: ${message}` })
const load = Effect.fn("BoardNativeMandate.load")(function* (
  services: Services,
  planRef: string,
  validationRef: string,
  mode:"wp"|"task"="wp",
) {
  const revision = yield* GovernanceRecordsV2.readWorkflowRevision(services.db, planRef).pipe(
    Effect.mapError((error) => refuse(error.reason)),
  )
  if (revision.revision !== "v4") return yield* refuse("Board-authored plan revision required")
  const scope = revision.upstreamAttribution.dispatch
  let method:BoardNative.PlanningMethod|undefined
  if(BoardNative.isPlanningSession(revision.upstreamAttribution.authorSessionID)){
    method=yield* BoardNativeTaskPlan.methodAt(services,scope.eventID,BoardSchema.ProjectID.make(scope.boardProjectID),BoardSchema.IssueID.make(scope.issueID),revision.upstreamAttribution.authorSessionID)
  }
  if(mode==="wp"&&(method==="tasks-v2"||method==="tasks-v3"))return yield* refuse("Native Task acceptance execution is not qualified yet")
  if(mode==="task"&&method!=="tasks-v2"&&method!=="tasks-v3")return yield* refuse("Exact reviewed Task plan required")
  const project = yield* services.db
    .select()
    .from(BoardProjectTable)
    .where(eq(BoardProjectTable.id, scope.boardProjectID))
    .get()
    .pipe(Effect.orDie)
  const issue = yield* services.db
    .select()
    .from(BoardIssueTable)
    .where(and(eq(BoardIssueTable.id, scope.issueID), eq(BoardIssueTable.project_id, scope.boardProjectID)))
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
    return yield* refuse("Card unavailable or held")
  const state = yield* services.board
    .nativeState(project.key, issue.number)
    .pipe(Effect.mapError((error) => refuse(error.message)))
  if (
    !state ||
    state.column !== "backend" ||
    !state.mandateRequired ||
    state.planRef !== revision.id ||
    !state.planReviewRef ||
    state.decisionID ||
    state.authoritySessionID !== revision.sessionID
  )
    return yield* refuse("Current reviewed Board plan required")
  const blocking = yield* services.db
    .select()
    .from(BoardQuestionTable)
    .where(
      and(
        eq(BoardQuestionTable.issue_id, issue.id),
        eq(BoardQuestionTable.project_id, project.id),
        eq(BoardQuestionTable.status, "open"),
        eq(BoardQuestionTable.blocking, true),
      ),
    )
    .get()
    .pipe(Effect.orDie)
  if (blocking) return yield* refuse("Owner decision pending")
  if (state.resolvedDecisionID) {
    const d = yield* services.db
      .select()
      .from(BoardDecisionTable)
      .where(eq(BoardDecisionTable.id, state.resolvedDecisionID))
      .get()
      .pipe(Effect.orDie)
    if (!d || d.overturned_by_id !== null) return yield* refuse("Owner decision superseded")
  }
  const parent = yield* services.store.get(revision.upstreamAttribution.parentSessionID)
  if (
    !parent ||
    parent.agent !== "maestro" ||
    parent.time.archived !== undefined ||
    parent.id !== state.authoritySessionID ||
    parent.projectID !== revision.workflowBinding.publication.projectID ||
    parent.location.directory !== services.location.directory ||
    parent.projectID !== services.location.project.id
  )
    return yield* refuse("Authority placement mismatch")
  if(mode==='task'&&method==='tasks-v3'){if(!revision.wpAcceptancePin||!BoardNative.isOwnerWPPolicyRef(revision.wpAcceptancePin.policy.policyRef))return yield* refuse('Exact owner-authorized WP policy required');yield* MaestroPlanningTools.verifyCurrentWPPolicyPin(services,revision).pipe(Effect.mapError(e=>refuse(e.message)))}
  yield* WorkflowAdmissionV2.upstream(services, revision)
  const validation = yield* GovernanceRecordsV2.readValidation(services.db, validationRef)
  const context = validation?.contextRecordID
    ? yield* GovernanceRecordsV2.readContext(services.db, validation.contextRecordID)
    : undefined
  if (
    !validation ||
    validation.sessionID !== parent.id ||
    validation.projectID !== parent.projectID ||
    validation.planRevisionID !== revision.id ||
    validation.outcome !== "VALID" ||
    services.canonical(validation.routedMemberID) !== "backend" ||
    !context ||
    context.mode !== "GROUNDED" ||
    context.sessionID !== parent.id ||
    context.projectID !== parent.projectID ||
    context.planRevisionID !== revision.id ||
    context.contextHash !== validation.contextHash ||
    context.changedPaths.length
  )
    return yield* refuse("Current grounded validation required")
  if(BoardNative.isPlanningSession(revision.upstreamAttribution.authorSessionID)) {
    yield* BoardNativeValidation.verifyForMandate(services,revision.id,validationRef,validation,context)
  } else if(!(yield* GovernanceEvidenceV2.contextIsCurrent(services,context))) {
    return yield* refuse("Current grounded validation required")
  }
  const review = yield* MaestroReviewRecords.findReview(services, parent.id, validation.id, validation.workCardHash)
  if (
    !review ||
    review.id !== state.planReviewRef ||
    review.verdict !== "APPROVE" ||
    review.reviewerID !== "lucy" ||
    review.projectID !== parent.projectID ||
    review.sessionID !== parent.id ||
    review.validationRecordID !== validation.id ||
    review.workCardHash !== validation.workCardHash ||
    review.rosterHash !== validation.rosterHash ||
    review.grantHash !== validation.grantHash ||
    review.reviewPolicyHash !== validation.reviewPolicyHash ||
    review.routedMemberID !== validation.routedMemberID ||
    !isDeepStrictEqual(review.actor, MaestroReviewRecords.actor(parent, "lucy"))
  )
    return yield* refuse("Exact independent plan review required")
  const planOrigin = yield* MaestroReviewRecords.boardOrigin(services.db, review.id)
  if (!planOrigin) return yield* refuse("Native plan review lead missing")
  yield* MaestroReviewRecords.verifyBoardOrigin(services, review.id, {
    sessionID: parent.id,
    boardProjectID: project.id,
    issueID: issue.id,
    stage: "plan",
    validationRecordID: validation.id,
    candidateRef: revision.id,
    reviewerSessionID: planOrigin.reviewerSessionID,
    model: planOrigin.model,
  })
  if(mode==="task"){
    const expected=yield* Effect.try({try:()=>BoardNative.taskGraphFromWorkCard(project.id,issue.id,validation.id,validation.workCard),catch:()=>refuse("Exact reviewed Task graph invalid")})
    if(!expected||!isDeepStrictEqual(expected,state.taskGraph))return yield* refuse("Exact reviewed Task graph missing")
    yield* Effect.try({try:()=>BoardNative.taskWorkflowBinding(revision,expected,expected.tasks[0]!.id),catch:()=>refuse("Exact Task workflow binding differs")})
  }
  return { project, issue, state, parent, revision, validation, review }
})
export const loadTaskPlan=(s:Services,planRef:string,validationRef:string)=>load(s,planRef,validationRef,"task")
const frozen = (v: Effect.Success<ReturnType<typeof load>>, model: Model.Ref, revision: number) => {
  const scope = {
    boardProjectID: v.project.id,
    issueID: v.issue.id,
    mandateRevision: revision,
    planRevisionID: v.revision.id,
    validationRecordID: v.validation.id,
    planReviewID: v.review.id,
    model: { providerID: model.providerID, id: model.id, variant: model.variant ?? null },
    goal: v.revision.goal.value,
    acceptance: v.revision.acceptance.map((field) => field.value),
    scope: v.revision.scope.map((field) => field.value),
    constraints: v.revision.constraints.map((field) => field.value),
    workflow: {
      documentID: v.revision.workflowBinding.publication.documentID,
      versionID: v.revision.workflowBinding.publication.activeVersionID,
      materialization: v.revision.workflowBinding.materialization.digest,
      parameters: v.revision.workflowBinding.parameters,
      writePaths: v.revision.workflowBinding.writePaths,
    },
    workCard: v.validation.workCard,
  }
  const prompt = `Execute only this approved Board mandate, within the authorized plan and write paths.\n${GovernanceRecordsV2.stable(scope)}`
  const id = `mandate-${GovernanceRecordsV2.hash(scope)}`
  const intent = { subagentType: "backend", prompt, model: `${model.providerID}/${model.id}` }
  const action = {
    kind: "mandate",
    planRef: v.revision.id,
    validationRef: v.validation.id,
    reviewRef: v.review.id,
    model,
    prompt,
  } satisfies Extract<NativeAction, { kind: "mandate" }>
  return { id, intent, action }
}
const writer = (parent: Effect.Success<ReturnType<typeof load>>["parent"]): Writer => ({
  kind: "seat",
  seat: "maestro",
  sessionID: parent.id,
  messageID: null,
  callID: null,
  model: parent.model ?? null,
})
export const propose = Effect.fn("BoardNativeMandate.propose")(function* (
  services: Services,
  input: { planRef: string; validationRef: string; model: Model.Ref },
) {
  const v = yield* load(services, input.planRef, input.validationRef)
  if (!input.model.providerID || !input.model.id) return yield* refuse("Exact model required")
  const current = v.state.mandate,
    prepared = frozen(v, input.model, current && !current.revoked ? current.revision : v.state.revision + 1)
  if (current && !current.revoked) {
    if (
      current.id !== prepared.id ||
      current.prompt !== prepared.intent.prompt ||
      !isDeepStrictEqual(current.model, input.model)
    )
      return yield* refuse("Revoke prior mandate before changing intent")
    return prepared
  }
  yield* services.board
    .nativeCommand(
      {
        project: v.project.key,
        number: v.issue.number,
        commandID: prepared.id,
        expectedRevision: v.state.revision,
        action: prepared.action,
      },
      writer(v.parent),
    )
    .pipe(Effect.mapError((error) => refuse(error.message)))
  return prepared
})
const grant = Effect.fn("BoardNativeMandate.grant")(function* (
  services: Services,
  planRef: string,
  validationRef: string,
  mandateID: string,
  authorizationID: string,
) {
  const v = yield* load(services, planRef, validationRef),
    mandate = v.state.mandate
  if (!mandate || mandate.revoked || mandate.id !== mandateID)
    return yield* refuse("Current mandate missing or revoked")
  const expected = frozen(v, mandate.model, mandate.revision)
  if (
    expected.id !== mandate.id ||
    expected.intent.prompt !== mandate.prompt ||
    mandate.planRef !== planRef ||
    mandate.validationRef !== validationRef ||
    mandate.reviewRef !== v.review.id
  )
    return yield* refuse("Frozen mandate mismatch")
  const authorization = yield* GovernanceRecordsV2.readAuthorization(services.db, authorizationID, services.canonical)
  if (
    !authorization ||
    authorization.sessionID !== v.parent.id ||
    authorization.projectID !== v.parent.projectID ||
    authorization.validationRecordID !== v.validation.id ||
    authorization.routedMemberID !== "backend" ||
    authorization.workCardHash !== v.validation.workCardHash ||
    authorization.rosterHash !== v.validation.rosterHash ||
    authorization.grantHash !== v.validation.grantHash ||
    authorization.reviewPolicyHash !== v.validation.reviewPolicyHash ||
    authorization.reviewerID !== "lucy" ||
    authorization.taskIntentHash !== GovernanceDispatchV2.taskIntentHash(expected.intent) ||
    !isDeepStrictEqual(authorization.actor, v.validation.actor)
  )
    return yield* refuse("Authorization does not bind this exact mandate")
  if (mandate.authorizationID && mandate.authorizationID !== authorization.id)
    return yield* refuse("Mandate already authorized differently")
  const base = TaskTool.inheritedPermissions(
    yield* services.store.permissions(v.parent.id),
    TaskTool.primaryTools(yield* services.atlas.config.entries()),
  )
  const permissions = yield* WriteRootsV2.bind(
    services.atlas.fs,
    services.location,
    v.revision.workflowBinding.writePaths,
    base,
  )
  const permission = permissions.map((rule) => ({
    permission: rule.action,
    pattern: rule.resource,
    action: rule.effect,
  }))
  const sessionID = GovernanceDispatchV2.childSessionID(authorization.id)
  const action = {
    kind: "mandate-authorize",
    mandateID,
    authorizationID: authorization.id,
    sessionID,
  } satisfies Extract<NativeAction, { kind: "mandate-authorize" }>
  return { v, mandate, authorization, permission, action }
})
/** Reuse native reservation. No Session creation or prompt until dedicated Board WorkflowBound admission is installed. */
export const reserve = Effect.fn("BoardNativeMandate.reserve")(function* (
  services: Services,
  input: { planRef: string; validationRef: string; mandateID: string; authorizationID: string },
) {
  const found = yield* grant(services, input.planRef, input.validationRef, input.mandateID, input.authorizationID)
  const existing = yield* GovernanceRecordsV2.row(
    services.db,
    GovernanceDispatchV2.reservationID(found.authorization.id),
  )
  if (!existing) {
    const approval = yield* MaestroApprovalTools.recordApproval(services, found.v.parent.id)
    if (
      approval.status !== "APPROVED" ||
      approval.decision.approvalMessageID !== found.authorization.approvalMessageID ||
      approval.decision.planRevisionID !== found.v.revision.id ||
      approval.decision.validationRecordID !== found.v.validation.id
    )
      return yield* refuse("Owner approval no longer current")
  }
  const reservation = yield* GovernanceDispatchV2.reserveBoard(services, {
    sessionID: found.v.parent.id,
    authorizationID: found.authorization.id,
    permission: found.permission,
    requireCurrent: true,
    boardOrigin: {
      boardProjectID: found.v.project.id,
      issueID: found.v.issue.id,
      planRevisionID: found.v.revision.id,
      mandateID: found.mandate.id,
    },
  })
  if (reservation.childSessionID !== found.action.sessionID) return yield* refuse("Reservation child mismatch")
  return {
    action: found.action,
    reservation,
    project: found.v.project.key,
    number: found.v.issue.number,
    revision: found.v.state.revision,
    writer: writer(found.v.parent),
  }
})
/** Read-only verifier for the Board's authorize transition: native grant AND exact durable reservation, not a model claim. */
export const verifyAuthorization = Effect.fn("BoardNativeMandate.verifyAuthorization")(function* (
  services: Services,
  input: Parameters<Board.Interface["nativeCommand"]>[0],
) {
  if (input.action.kind !== "mandate-authorize")
    return yield* new Board.RefusedError({ message: "Not a mandate authorization" })
  const state = yield* services.board
    .nativeState(input.project, input.number)
    .pipe(Effect.mapError((error) => new Board.RefusedError({ message: error.message })))
  if (!state?.planRef || !state.mandate || state.revision !== input.expectedRevision)
    return yield* new Board.RefusedError({ message: "Stale mandate authorization" })
  const found = yield* grant(
    services,
    state.planRef,
    state.mandate.validationRef,
    input.action.mandateID,
    input.action.authorizationID,
  ).pipe(Effect.mapError((error) => new Board.RefusedError({ message: error.message })))
  const row = yield* GovernanceRecordsV2.row(services.db, GovernanceDispatchV2.reservationID(found.authorization.id))
  if (!row || row.type !== EventV2.versionedType(MaestroEvent.Dispatch.ReservedV3.type, 3))
    return yield* new Board.RefusedError({ message: "Missing native dispatch reservation" })
  const data = Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV3.data)(row.data)
  if (
    !isDeepStrictEqual(found.action, input.action) ||
    !isDeepStrictEqual(data.boardOrigin, {
      boardProjectID: found.v.project.id,
      issueID: found.v.issue.id,
      planRevisionID: found.v.revision.id,
      mandateID: found.mandate.id,
    }) ||
    data.sessionID !== found.v.parent.id ||
    data.projectID !== found.v.parent.projectID ||
    data.authorizationID !== found.authorization.id ||
    data.childSessionID !== found.action.sessionID ||
    data.routedMemberID !== "backend" ||
    data.taskIntentHash !== found.authorization.taskIntentHash ||
    !isDeepStrictEqual(data.permission, found.permission)
  )
    return yield* new Board.RefusedError({ message: "Native reservation differs from mandate" })
  return found.action
})

/** Only the frozen Board mandate can be presented for the user's authorization. */
export const verifyPresentation = Effect.fn("BoardNativeMandate.verifyPresentation")(function* (
  services: Services,
  input: {
    planRef: string
    validationRef: string
    intent: { subagentType: string; prompt: string; model?: string; taskID?: string }
  },
) {
  const v = yield* load(services, input.planRef, input.validationRef).pipe(Effect.mapError(error => error instanceof ToolFailure ? error : refuse(error.message)))
  const m = v.state.mandate
  if (!m || m.revoked) return yield* refuse("Current mandate required before presentation")
  const expected = frozen(v, m.model, m.revision)
  if (expected.id !== m.id || expected.intent.prompt !== m.prompt || !isDeepStrictEqual(expected.intent, input.intent))
    return yield* refuse("Presentation must match frozen mandate exactly")
})

/** Prepare exact reserved Session, permission snapshot and immutable Board bind. No prompt until real native arm binding. */
export const prepareExecution = Effect.fn("BoardNativeMandate.prepareExecution")(function* (
  services: Services & {
    readonly sessions: Pick<SessionV2.Interface, "create" | "setPermission">
    readonly models: Pick<SessionSubagentModels.Interface, "assertChild" | "assert">
  },
  input: { planRef: string; validationRef: string; mandateID: string; authorizationID: string },
) {
  const found = yield* grant(services, input.planRef, input.validationRef, input.mandateID, input.authorizationID)
  const m = found.mandate,
    id = SessionV2.ID.make(found.action.sessionID)
  if (m.authorizationID !== input.authorizationID || m.sessionID !== id)
    return yield* refuse("Board has not committed the exact native grant")
  const reserved = yield* reserve(services, input)
  yield* services.models.assertChild(found.v.parent.id, m.model).pipe(Effect.mapError((error) => refuse(String(error))))
  const existingBound = yield* WorkflowRecordsV2.read(services.db, id).pipe(
    Effect.mapError((error) => refuse(error.reason)),
  )
  if (
    existingBound &&
    (!("origin" in existingBound) ||
      existingBound.origin.mandateID !== m.id ||
      existingBound.origin.authorizationID !== m.authorizationID)
  )
    return yield* refuse("Reserved Session already holds another workflow")
  if (!existingBound) {
    const pending = yield* services.db
      .select({ id: SessionInputTable.id })
      .from(SessionInputTable)
      .where(eq(SessionInputTable.session_id, id))
      .limit(1)
      .get()
      .pipe(Effect.orDie)
    if (pending) return yield* refuse("Reserved Session ran or received input before native binding")
  }
  const guard = Effect.gen(function* () {
    const state = yield* services.board.nativeState(found.v.project.key, found.v.issue.number).pipe(Effect.orDie)
    const project = yield* services.db
      .select()
      .from(BoardProjectTable)
      .where(eq(BoardProjectTable.id, found.v.project.id))
      .get()
      .pipe(Effect.orDie)
    const issue = yield* services.db
      .select()
      .from(BoardIssueTable)
      .where(eq(BoardIssueTable.id, found.v.issue.id))
      .get()
      .pipe(Effect.orDie)
    if (
      !state ||
      !project ||
      !issue ||
      project.status !== "active" ||
      issue.paused ||
      issue.hold_before_merge ||
      state.column !== "backend" ||
      state.decisionID ||
      state.mandate?.id !== m.id ||
      state.mandate.revoked ||
      state.mandate.authorizationID !== m.authorizationID ||
      state.mandate.sessionID !== id
    )
      return yield* Effect.die("Board mandate changed before Session create")
  })
  yield* guard
  const child = yield* services.sessions
    .create(
      {
        id,
        parentID: found.v.parent.id,
        agent: AgentV2.ID.make("backend"),
        model: m.model,
        location: found.v.parent.location,
      },
      { inheritParentPlacement: true, beforeCommit: guard },
    )
    .pipe(Effect.mapError((error) => refuse(String(error))))
  if (
    child.id !== id ||
    child.parentID !== found.v.parent.id ||
    child.projectID !== found.v.parent.projectID ||
    child.agent !== "backend" ||
    !isDeepStrictEqual(child.location, found.v.parent.location) ||
    !isDeepStrictEqual(child.model, m.model) ||
    child.time.archived !== undefined
  )
    return yield* refuse("Reserved Session identity mismatch")
  const desired = reserved.reservation.permission.map((rule) => ({
    action: rule.permission,
    resource: rule.pattern,
    effect: rule.action,
  }))
  if (!isDeepStrictEqual(yield* services.store.permissions(id), desired)) {
    if (existingBound) return yield* refuse("Bound Session permission snapshot changed")
    // Pristine, no input; native reservation is the only authorized permission source.
    yield* services.sessions
      .setPermission({ sessionID: id, permission: reserved.reservation.permission })
      .pipe(Effect.mapError((error) => refuse(String(error))))
  }
  if (!isDeepStrictEqual(yield* services.store.permissions(id), desired))
    return yield* refuse("Reserved permission snapshot differs")
  yield* services.models.assert(id, m.model).pipe(Effect.mapError((error) => refuse(String(error))))
  const logical = yield* LogicalTaskV2.ensure(services, {
    executionSessionID: id,
    authoritySessionID: found.v.parent.id,
    projectID: found.v.parent.projectID,
    memberID: "backend",
    ...LogicalTaskV2.origin(id, false),
  })
  yield* guard
  const state = yield* services.board
    .nativeState(found.v.project.key, found.v.issue.number)
    .pipe(Effect.mapError((error) => refuse(error.message)))
  if (!state) return yield* refuse("Board card missing")
  const commandID = `bind-${m.id}`
  if (state.bindings.backend !== id)
    yield* services.board
      .nativeCommand(
        {
          project: found.v.project.key,
          number: found.v.issue.number,
          commandID,
          expectedRevision: state.revision,
          action: { kind: "bind", seat: "backend", sessionID: id, model: m.model },
        },
        writer(found.v.parent),
      )
      .pipe(Effect.mapError((error) => refuse(error.message)))
  const rows = yield* services.db
    .select()
    .from(EventV2.EventTable)
    .where(
      and(
        eq(EventV2.EventTable.aggregate_id, `board-native:${found.v.project.id}`),
        eq(EventV2.EventTable.type, EventV2.versionedType(BoardSchema.Event.NativeEvent.type, 1)),
      ),
    )
    .all()
    .pipe(Effect.orDie)
  const event = rows.find((row) => row.data.commandID === commandID)
  if (!event) return yield* refuse("Exact committed reserved Board bind missing")
  const route = yield* NativeSession.committedDelivery(services.db, services.board, services.store, event.id).pipe(
    Effect.catchDefect(() => Effect.fail(refuse("Reserved Board bind stale"))),
  )
  if (route.intent.binding.id !== id || route.intent.body !== m.prompt || route.intent.mandateID !== m.id)
    return yield* refuse("Board prompt differs from approved intent")
  const bound = Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV2.data)({
    executionSessionID: id,
    token: `board-${GovernanceRecordsV2.hash([m.id, m.authorizationID, id])}`,
    binding: {
      definition: found.v.revision.workflowBinding,
      planRevisionID: found.v.revision.id,
      executionSessionID: id,
      authoritySessionID: found.v.parent.id,
      logicalTaskID: logical.taskId,
    },
    origin: {
      kind: "board-native",
      boardProjectID: found.v.project.id,
      issueID: found.v.issue.id,
      mandateID: m.id,
      authorizationID: m.authorizationID,
      validationRecordID: found.v.validation.id,
      reservationID: reserved.reservation.id,
      bindEventID: event.id,
      promptID: NativeSession.promptID(route.intent),
    },
  })
  yield* BoardWorkflowMandate.current(services.db, bound).pipe(Effect.mapError((error) => refuse(error.reason)))
  return { bound, route, child }
})
/** Host only: the native arm must exist before the exact committed queue input can be admitted. */
export const startExecution = Effect.fn("BoardNativeMandate.startExecution")(function* (
  services: Parameters<typeof prepareExecution>[0] & {
    readonly sessions: SessionV2.Interface
    readonly workflow: Pick<MaestroWorkflowHostV2.Interface, "admitBoard">
  },
  input: Parameters<typeof prepareExecution>[1],
  options?: { readonly resume?: boolean },
) {
  const prepared = yield* prepareExecution(services, input)
  yield* services.workflow.admitBoard(prepared.bound).pipe(Effect.mapError((error) => refuse(error.reason)))
  const admitted = yield* NativeSession.admitBoard(
    services.db,
    services.sessions,
    services.store,
    prepared.route.intent,
    prepared.route.guard,
    options,
  ).pipe(Effect.mapError((error) => refuse(String(error))))
  return { ...prepared, admitted }
})

/** Rework is a new exact Board-origin input, never a new Session, grant or Relay arm. */
export const resumeExecution = Effect.fn("BoardNativeMandate.resumeExecution")(function* (
  services: Pick<Services, "db" | "store" | "board"> & {
    sessions: SessionV2.Interface
    workflow: Pick<MaestroWorkflowHostV2.Interface, "current">
  },
  input: { eventID: string; executionSessionID: SessionV2.ID },
  options?: { resume?: boolean },
) {
  const bound = yield* WorkflowRecordsV2.read(services.db, input.executionSessionID).pipe(
    Effect.mapError((e) => refuse(e.reason)),
  )
  if (!bound || !("origin" in bound)) return yield* refuse("Board workflow binding required")
  const w = yield* BoardWorkflowMandate.current(services.db, bound).pipe(Effect.mapError((e) => refuse(e.reason)))
  const list = yield* BoardWorkflowMandate.dispatches(services.db, bound, w).pipe(
    Effect.mapError((e) => refuse(e.reason)),
  )
  const d = list.at(-1)
  if (!d || !d.expected || d.eventID !== input.eventID) return yield* refuse("Exact committed rework required")
  const route = yield* NativeSession.committedDelivery(services.db, services.board, services.store, input.eventID).pipe(
    Effect.catchDefect(() => Effect.fail(refuse("Rework dispatch stale"))),
  )
  if (
    route.intent.binding.id !== bound.executionSessionID ||
    route.intent.mandateID !== bound.origin.mandateID ||
    NativeSession.promptID(route.intent) !== d.promptID ||
    route.intent.body !== d.prompt.text
  )
    return yield* refuse("Rework dispatch mismatch")
  const prior = yield* SessionInput.find(services.db, d.promptID)
  if (prior?.promotedSeq !== undefined) {
    if (!SessionInput.equivalent(prior, { sessionID: input.executionSessionID, prompt: d.prompt, delivery: "queue" }))
      return yield* refuse("Rework input mismatch")
    return { bound, route, admitted: prior }
  }
  const active = yield* services.workflow.current(bound).pipe(Effect.mapError((e) => refuse(e.reason)))
  if (
    active.token !== bound.token ||
    !isDeepStrictEqual(active.binding, bound.binding) ||
    active.view.state !== "active" ||
    active.view.pending ||
    !isDeepStrictEqual(
      { position: active.view.position, attempt: active.view.attempt, ledgerSeq: active.view.ledgerSeq },
      d.expected,
    )
  )
    return yield* refuse("Original arm no longer at authorized repair cursor")
  const admitted = yield* NativeSession.admitBoard(
    services.db,
    services.sessions,
    services.store,
    route.intent,
    route.guard,
    options,
  ).pipe(Effect.mapError((e) => refuse(String(e))))
  return { bound, route, admitted }
})

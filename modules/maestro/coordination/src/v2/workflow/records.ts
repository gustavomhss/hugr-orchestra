export * as WorkflowRecordsV2 from "./records"

import { createHash, randomBytes } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, desc, eq, inArray, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import type { Database } from "@orchestra/core/database/database"
import type { SessionSchema } from "@orchestra/core/session"
import { EventV2 } from "@orchestra/core/event"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import type { Event } from "@orchestra/schema/event"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { RelayArm } from "@orchestra/schema/relay-arm"
import { GovernanceDispatchV2 } from "../governance/dispatch"
import { GovernanceRecordsV2 } from "../governance/records"
import { WorkflowGateV2 } from "../governance/workflow"
import { MaestroReviewRecords } from "../tools/review-records"

// Durable workflow Task records: the binding a Task
// stored for its execution Session, a settlement that held for a code review, the grade of a held reply, and the move of
// an arm to the child that took it. Their ids are the earlier runtime's, so a retried write records nothing new.

type Db = Database.Interface["db"]
type Services = { readonly db: Db; readonly events: EventV2.Interface }
type Bound = Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowBound.data>
type PackageProof = Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowPackageVerifiedV2.data>
type PackagePosition = Pick<PackageProof, "executionSessionID" | "token" | "expected">

/** The workflow binding stored for an execution Session, or undefined; a row that is not one holds. */
export const read = Effect.fn("WorkflowRecordsV2.read")(function* (db: Db, executionSessionID: string) {
  const found = yield* GovernanceRecordsV2.row(db, WorkflowGateV2.eventID(executionSessionID))
  if (!found) return undefined
  const bound =
    found.type === EventV2.versionedType(MaestroEvent.Task.WorkflowBound.type, 1)
      ? Option.getOrUndefined(Schema.decodeUnknownOption(MaestroEvent.Task.WorkflowBound.data)(found.data))
      : undefined
  if (!bound || bound.executionSessionID !== executionSessionID || bound.binding.executionSessionID !== executionSessionID)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_TASK_BINDING_MISMATCH" })
  return bound
})

/** Read the validation the durable authorization reserved for this child, independently of later plan reviews. */
export const dispatchValidation = Effect.fn("WorkflowRecordsV2.dispatchValidation")(function* (
  db: Db,
  bound: Bound,
  projectID: string,
) {
  const unavailable = () => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_DISPATCH_VALIDATION_UNVERIFIED" })
  const child = bound.executionSessionID
  const stored = yield* read(db, child)
  if (!stored || stored.token !== bound.token || !isDeepStrictEqual(stored.binding, bound.binding))
    return yield* unavailable()
  const authority = stored.binding.authoritySessionID
  const dispatchType = EventV2.versionedType(MaestroEvent.Dispatch.ReservedV2.type, 2)
  const approvalType = EventV2.versionedType(MaestroEvent.Approval.ReservedV2.type, 2)
  const reservations = yield* db.select({ id: EventV2.EventTable.id, type: EventV2.EventTable.type, data: EventV2.EventTable.data })
    .from(EventV2.EventTable)
    .where(and(eq(EventV2.EventTable.aggregate_id, authority), inArray(EventV2.EventTable.type, [dispatchType, approvalType]),
      sql`json_extract(${EventV2.EventTable.data}, '$.childSessionID') = ${child}`))
    .limit(2).all().pipe(Effect.orDie)
  if (reservations.length !== 1) return yield* unavailable()
  const reservation = reservations[0]!
  if (reservation.type === dispatchType) {
    const record = Option.getOrUndefined(Schema.decodeUnknownOption(MaestroEvent.Dispatch.ReservedV2.data)(reservation.data))
    if (!record || record.sessionID !== authority || record.childSessionID !== child || record.projectID !== projectID ||
      GovernanceDispatchV2.reservationID(record.authorizationID) !== reservation.id ||
      GovernanceDispatchV2.childSessionID(record.authorizationID) !== child)
      return yield* unavailable()
    const grant = yield* GovernanceRecordsV2.readAuthorization(db, record.authorizationID, (id) => id)
    if (!grant || grant.sessionID !== authority || grant.projectID !== projectID || grant.taskIntentHash !== record.taskIntentHash ||
      grant.routedMemberID !== record.routedMemberID) return yield* unavailable()
    return grant.validationRecordID
  }
  const record = Option.getOrUndefined(Schema.decodeUnknownOption(MaestroEvent.Approval.ReservedV2.data)(reservation.data))
  if (!record || record.sessionID !== authority || record.parentSessionID !== authority || record.childSessionID !== child ||
    record.projectID !== projectID || record.callID !== stored.authorityCallID || record.planRevisionID !== stored.binding.planRevisionID)
    return yield* unavailable()
  return record.validationRecordID
})

/** Records that one settlement held for a code review before the arm graded it; the same reply at the same position records once. */
export const recordReviewHeld = Effect.fn("WorkflowRecordsV2.recordReviewHeld")(function* (
  services: Services,
  input: {
    readonly executionSessionID: SessionSchema.ID
    readonly token: RelayArm.Token
    readonly settlement: RelayArm.WorkflowSettlement
    readonly target?: RelayArm.WorkflowReviewTarget
  },
) {
  const expected = input.settlement.expected
  const id = `evt_maestro_workflow_review_held_${digest([input.executionSessionID, input.token, input.settlement.assistantMessageID, expected.position, expected.attempt, expected.ledgerSeq])}`
  const record = {
    executionSessionID: input.executionSessionID,
    token: input.token,
    assistantMessageID: input.settlement.assistantMessageID,
    expected,
  }
  if (input.target) {
    const bound = `evt_maestro_workflow_review_target_${digest([input.executionSessionID, input.token, expected.position, expected.attempt, expected.ledgerSeq])}`
    if (input.target.hostedProofRequired)
      yield* write(services, MaestroEvent.Task.WorkflowReviewHeldV3, {
        ...record, target: input.target, challenge: randomBytes(16).toString("hex"),
      }, bound)
    else
      yield* write(services, MaestroEvent.Task.WorkflowReviewHeldV2, { ...record, target: input.target }, bound)
    const found = yield* GovernanceRecordsV2.row(services.db, bound)
    const schema = input.target.hostedProofRequired ? MaestroEvent.Task.WorkflowReviewHeldV3.data : MaestroEvent.Task.WorkflowReviewHeldV2.data
    const stored = found ? Option.getOrUndefined(Schema.decodeUnknownOption(schema)(found.data)) : undefined
    if (!stored || stored.assistantMessageID !== record.assistantMessageID || !isDeepStrictEqual(stored.target, input.target))
      return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_CODE_REVIEW_TARGET_MISMATCH" })
    return
  }
  yield* write(services, MaestroEvent.Task.WorkflowReviewHeld, record, id)
})

/** Records that a code review graded the held reply, leaving the step at `expected`; one record per step attempt. */
export const recordReviewFindings = Effect.fn("WorkflowRecordsV2.recordReviewFindings")(function* (
  services: Services,
  input: Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowReviewFindings.data>,
) {
  yield* write(
    services,
    MaestroEvent.Task.WorkflowReviewFindings,
    input,
    `evt_maestro_workflow_review_findings_${digest([input.executionSessionID, input.token, input.expected.position, input.expected.attempt, input.expected.ledgerSeq])}`,
  )
})

/** Accept exactly one proof for a hold checkpoint, including records written under the earlier proof-derived ID. */
export const packageVerifiedAt = Effect.fn("WorkflowRecordsV2.packageVerifiedAt")(function* (db: Db, position: PackagePosition) {
  const definition = MaestroEvent.Task.WorkflowPackageVerifiedV2
  const current = EventV2.versionedType(definition.type, 2)
  const data = EventV2.EventTable.data
  const matches = yield* db.select({ type: EventV2.EventTable.type, data }).from(EventV2.EventTable)
    .where(and(eq(EventV2.EventTable.aggregate_id, position.executionSessionID),
      inArray(EventV2.EventTable.type, [EventV2.versionedType(definition.type, 1), current]),
      sql`json_extract(${data}, '$.token') = ${position.token}`,
      sql`json_extract(${data}, '$.expected.position') = ${position.expected.position}`,
      sql`json_extract(${data}, '$.expected.attempt') = ${position.expected.attempt}`,
      sql`json_extract(${data}, '$.expected.ledgerSeq') = ${position.expected.ledgerSeq}`,
    )).limit(2).all().pipe(Effect.orDie)
  if (!matches.length) return
  const match = matches[0]!
  const proof = match.type === current ? Option.getOrUndefined(Schema.decodeUnknownOption(definition.data)(match.data)) : undefined
  if (matches.length !== 1 || !proof || proof.executionSessionID !== position.executionSessionID)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PACKAGE_PROOF_CONFLICT" })
  return proof
})

export const recordPackageVerified = Effect.fn("WorkflowRecordsV2.recordPackageVerified")(function* (
  services: Services,
  input: PackageProof,
  fence: {
    readonly verify: Effect.Effect<void, RelayWorkflowBinding.Held>
    readonly boundary: EventV2.CommitBoundary<void, RelayWorkflowBinding.Held, never, RelayWorkflowBinding.Held>
  },
) {
  yield* services.events.transact(Effect.gen(function* () {
    const existing = yield* packageVerifiedAt(services.db, input)
    if (!existing) {
      const { position, attempt, ledgerSeq } = input.expected
      const id = `evt_maestro_workflow_package_position_${digest([input.executionSessionID, input.token, position, attempt, ledgerSeq])}`
      yield* fence.verify
      yield* write(services, MaestroEvent.Task.WorkflowPackageVerifiedV2, input, id)
    }
    const recorded = existing ?? (yield* packageVerifiedAt(services.db, input))
    if (!isDeepStrictEqual(recorded, input))
      return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PACKAGE_PROOF_CONFLICT" })
  }), fence.boundary)
})

/** Pin the index once at admission; a resumed arm must still hold those exact bytes. */
export const verifyIndex = Effect.fn("WorkflowRecordsV2.verifyIndex")(function* (
  services: Services,
  input: Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowIndexPinned.data>,
  initialize: boolean,
) {
  const definition = MaestroEvent.Task.WorkflowIndexPinned
  const id = `evt_maestro_workflow_index_pinned_${digest([input.executionSessionID, input.token])}`
  if (initialize) yield* write(services, definition, input, id)
  const found = yield* GovernanceRecordsV2.row(services.db, id)
  const pinned = found?.type === EventV2.versionedType(definition.type, 1)
    ? Option.getOrUndefined(Schema.decodeUnknownOption(definition.data)(found.data))
    : undefined
  if (!pinned) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_INDEX_PIN_MISSING" })
  if (!isDeepStrictEqual(pinned, input))
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_INDEX_BYTES_CHANGED" })
})

/** Records that an arm moved from an execution Session that never ran a provider turn to the child that took it. */
export const recordMove = Effect.fn("WorkflowRecordsV2.recordMove")(function* (
  services: Services,
  input: Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowRebound.data>,
) {
  yield* write(
    services,
    MaestroEvent.Task.WorkflowRebound,
    input,
    `evt_maestro_workflow_rebound_${digest([input.token, input.from, input.executionSessionID])}`,
  )
})

/**
 * Who holds an arm as Orchestra recorded it: the one Session a binding or move named that no later move left, and every
 * Session an arm moved away from. Relay's own holder may be ahead of this when a move never got recorded.
 */
export const holders = Effect.fn("WorkflowRecordsV2.holders")(function* (db: Db, token: RelayArm.Token) {
  const found = yield* db
    .select({ type: EventV2.EventTable.type, data: EventV2.EventTable.data })
    .from(EventV2.EventTable)
    .where(
      and(
        inArray(EventV2.EventTable.type, [
          EventV2.versionedType(MaestroEvent.Task.WorkflowBound.type, 1),
          EventV2.versionedType(MaestroEvent.Task.WorkflowRebound.type, 1),
        ]),
        sql`json_extract(${EventV2.EventTable.data}, '$.token') = ${token}`,
      ),
    )
    .all()
    .pipe(Effect.orDie)
  const moves = found.flatMap((row) =>
    row.type === EventV2.versionedType(MaestroEvent.Task.WorkflowRebound.type, 1)
      ? Option.toArray(Schema.decodeUnknownOption(MaestroEvent.Task.WorkflowRebound.data)(row.data))
      : [],
  )
  const movedFrom = new Set<string>(moves.map((move) => move.from))
  const named = [
    ...found.flatMap((row) =>
      row.type === EventV2.versionedType(MaestroEvent.Task.WorkflowBound.type, 1)
        ? Option.toArray(Schema.decodeUnknownOption(MaestroEvent.Task.WorkflowBound.data)(row.data)).map(
            (bound) => bound.executionSessionID,
          )
        : [],
    ),
    ...moves.map((move) => move.executionSessionID),
  ].filter((id) => !movedFrom.has(id))
  const unique = [...new Set<string>(named)]
  return { holder: unique.length === 1 ? unique[0] : undefined, movedFrom }
})

/** The execution Session's held settlements, newest first. */
export const reviewHolds = Effect.fn("WorkflowRecordsV2.reviewHolds")(function* (db: Db, executionSessionID: string) {
  const type = MaestroEvent.Task.WorkflowReviewHeld.type
  const result = yield* rows(db, executionSessionID, type, [1, 2, 3])
  return result.flatMap((data) => {
    const challenged = Schema.decodeUnknownOption(MaestroEvent.Task.WorkflowReviewHeldV3.data)(data)
    if (Option.isSome(challenged)) return [{ ...challenged.value, target: challenged.value.target as RelayArm.WorkflowReviewTarget | undefined,
      challenge: challenged.value.challenge as string | undefined }]
    const bound = Schema.decodeUnknownOption(MaestroEvent.Task.WorkflowReviewHeldV2.data)(data)
    if (Option.isSome(bound)) return [{ ...bound.value, target: bound.value.target, challenge: undefined }]
    return Option.toArray(Schema.decodeUnknownOption(MaestroEvent.Task.WorkflowReviewHeld.data)(data))
      .map((legacy) => ({ ...legacy, target: undefined, challenge: undefined }))
  })
})

export const reviewHoldAt = Effect.fn("WorkflowRecordsV2.reviewHoldAt")(function* (
  db: Db,
  input: { readonly executionSessionID: string; readonly token: RelayArm.Token; readonly expected: RelayArm.WorkflowPosition },
) {
  return (yield* reviewHolds(db, input.executionSessionID)).find(
    (record) => record.token === input.token && isDeepStrictEqual(record.expected, input.expected),
  )
})

/** The execution Session's graded holds, newest first. */
export const findingsRecords = Effect.fn("WorkflowRecordsV2.findingsRecords")(function* (db: Db, executionSessionID: string) {
  return (yield* rows(db, executionSessionID, MaestroEvent.Task.WorkflowReviewFindings.type)).flatMap((data) =>
    Option.toArray(Schema.decodeUnknownOption(MaestroEvent.Task.WorkflowReviewFindings.data)(data)),
  )
})

/** The review the newest grade of this step names: its findings ride every later attempt until a new review decides. */
export const graded = Effect.fn("WorkflowRecordsV2.graded")(function* (
  db: Db,
  input: { readonly executionSessionID: string; readonly token: RelayArm.Token; readonly position: string },
) {
  return (yield* findingsRecords(db, input.executionSessionID)).find(
    (record) => record.token === input.token && record.expected.position === input.position,
  )?.reviewID
})

/** A code-stage review receipt by id, or undefined when the id names none. */
export const review = Effect.fn("WorkflowRecordsV2.review")(function* (db: Db, reviewID: string) {
  const found = yield* GovernanceRecordsV2.row(db, reviewID)
  if (!found || found.type !== EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type, 2)) return undefined
  return Option.getOrUndefined(Schema.decodeUnknownOption(MaestroEvent.Review.ReceivedV2.data)(found.data))
})

/**
 * The findings of the code review that graded an earlier attempt at this step, as the text that rides after the step's
 * own instructions; undefined while no review that did not approve graded it.
 */
export const stepFindings = Effect.fn("WorkflowRecordsV2.stepFindings")(function* (
  db: Db,
  input: { readonly executionSessionID: string; readonly token: RelayArm.Token; readonly position: string },
) {
  const reviewID = yield* graded(db, input)
  const found = reviewID ? yield* review(db, reviewID) : undefined
  if (!found || found.stage !== "code" || found.verdict === "APPROVE") return undefined
  return [
    `Orchestra's code review of an earlier attempt at this step is ${found.verdict} (${reviewID}). Fix the defects its findings describe in this attempt, inside the approved writePaths, and leave the result uncommitted; the new result is reviewed again.`,
    ...MaestroReviewRecords.renderFindings(found.findings),
  ].join("\n")
})

// A write that loses a race to the same id still holds the record; only a record that is still absent fails.
const write = <D extends Event.Definition>(
  services: Services, definition: D, data: Event.Data<D>, id: string,
) =>
  Effect.gen(function* () {
    if (yield* GovernanceRecordsV2.row(services.db, id)) return
    yield* services.events.publish(definition, data, { id: EventV2.ID.make(id) }).pipe(
      Effect.catchCause((cause) =>
        GovernanceRecordsV2.row(services.db, id).pipe(Effect.flatMap((row) => (row ? Effect.void : Effect.failCause(cause)))),
      ),
    )
  })

const rows = (db: Db, executionSessionID: string, type: string, versions: readonly number[] = [1]) =>
  db
    .select({ data: EventV2.EventTable.data })
    .from(EventV2.EventTable)
    .where(and(eq(EventV2.EventTable.aggregate_id, executionSessionID), inArray(
      EventV2.EventTable.type,
      versions.map((version) => EventV2.versionedType(type, version)),
    )))
    .orderBy(desc(EventV2.EventTable.seq))
    .limit(1024)
    .all()
    .pipe(
      Effect.orDie,
      Effect.map((found) => found.map((row) => row.data)),
    )

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex")

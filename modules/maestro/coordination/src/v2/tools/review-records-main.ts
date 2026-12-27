import { isDeepStrictEqual } from "node:util"

import { and, desc, eq, sql } from "drizzle-orm"

import { Effect, Option, Schema } from "effect"

import { EventV2 } from "@orchestra/core/event"

import { ProjectTable } from "@orchestra/core/project/sql"

import { SessionSchema } from "@orchestra/core/session"

import { Tool } from "@orchestra/core/tool/tool"

import { MaestroEvent } from "@orchestra/schema/maestro-event"

import { GovernanceEvidenceV2 } from "../governance/evidence"

import { GovernanceRecordsV2 } from "../governance/records"

import { WorkflowReviewV2 } from "../workflow/review"

import type { MaestroChainTools } from "./chain"

import { ReviewRoundV2 } from "./review-round"

import { validationRejected, actor, hash, requireText, requireChecks, workCardHash, behavior, reviewRejected } from "./review-records-primitives"

import type { ValidationInput, ValidationData, ReviewInput, ReviewData } from "./review-records-primitives"

import { samePath, containsPath, requireTaskArtifact, REVIEW_ARTIFACT_MAX_BYTES, requireArtifact } from "./review-records-artifact"

import { requireCurrentTaskReviewSettings, taskReviewID, requireTaskReviewIdentity, readTaskReview, boardOriginID } from "./review-records-origin"

import { requireMethod, requireFindings, blocking, requireBinding } from "./review-records-findings"



const ROSTER_V2 = "maestro-roster-v2"

const REVIEW_POLICY_V2 = "maestro-review-policy-v2"

export const recordValidation = Effect.fn("MaestroReviewRecords.recordValidation")(function* (
  services: MaestroChainTools.Services,
  input: ValidationInput,
) {
  const trusted = yield* resolveSession(services, input.sessionID, input.projectID).pipe(
    Effect.mapError((reason) => validationRejected(reason)),
  )
  const git = services.atlas.git
  const base = yield* git.defaultBranch(trusted.session.location.directory)
  const reviewBaseSHA = base ? yield* git.mergeBase(trusted.session.location.directory, base.ref) : undefined
  if (!reviewBaseSHA) return yield* validationRejected("review-base-unavailable")
  const wanted: ValidationData = {
    ...(yield* validation(input)),
    reviewBaseSHA,
    projectID: trusted.session.projectID,
    actor: actor(trusted.session, "maestro"),
  }
  const id = EventV2.ID.make(`evt_maestro_validation_${hash([input.sessionID, input.workCardID])}`)
  const existing = yield* GovernanceRecordsV2.readValidation(services.db, id)
  if (existing) {
    const { id: _, ...recorded } = existing
    if (isDeepStrictEqual(recorded, wanted)) return existing
    return yield* new Tool.Failure({
      message: `MaestroValidationConflict: workCardID ${input.workCardID} is already recorded in this Session with different content. Record this validation under a new workCardID.`,
    })
  }
  const recorded = yield* services.events.publish(MaestroEvent.Validation.RecordedV3, wanted, { id })
  return { id, ...recorded.data }
})

const validation = Effect.fn("MaestroReviewRecords.validation")(function* (input: ValidationInput) {
  const sessionID = yield* requireText(input.sessionID, "malformed-session-id")
  const projectID = yield* requireText(input.projectID, "malformed-project-id")
  const workCardID = yield* requireText(input.workCardID, "malformed-work-card-id")
  const workCard = yield* requireText(input.workCard, "malformed-work-card")
  // The roster reads the seats, which load lazily.
  const loaded = yield* Effect.tryPromise(() => Promise.all([import("../../roster"), import("../../route-grant")])).pipe(
    Effect.orDie,
  )
  const roster = loaded[0]
  const member = roster.lookupRosterMember(input.routedMemberID)
  if (member.status === "HOLD") return yield* validationRejected(member.reason)
  if (member.member.memberId === "maestro") return yield* validationRejected("maestro-member")
  // The reviewer never reviews its own work, so no card is ever routed to it (E8).
  if (member.member.memberId === "lucy") return yield* validationRejected("reviewer-member")
  const grant = loaded[1].lookupRouteGrant(input.routedMemberID)
  if (grant.status === "HOLD") return yield* validationRejected(grant.reason)
  const validatorVersion = yield* requireText(input.validatorVersion, "malformed-validator-version")
  const checks = yield* requireChecks(input.checks).pipe(Effect.mapError((error) => validationRejected(error.reason, error.detail)))
  const outcome = checks.some((check) => check.status === "HOLD")
    ? ("HOLD" as const)
    : checks.some((check) => check.status === "FAIL")
      ? ("INVALID" as const)
      : ("VALID" as const)
  const reviewer = roster.roster.find((candidate) => candidate.memberId === "lucy")
  if (!reviewer?.nativeProfile) return yield* validationRejected("reviewer-policy-missing")
  return {
    sessionID,
    planRevisionID: yield* requireText(input.planRevisionID, "malformed-plan-revision-id"),
    contextRecordID: yield* requireText(input.contextRecordID, "malformed-context-record-id"),
    contextHash: yield* requireText(input.contextHash, "malformed-context-hash"),
    projectID,
    workCardID,
    workCard,
    workCardHash: workCardHash(workCard),
    routedMemberID: member.member.memberId,
    rosterHash: hash({ version: ROSTER_V2, members: roster.roster.map(behavior) }),
    grantHash: hash(grant.grant),
    reviewPolicyHash: hash({
      version: REVIEW_POLICY_V2,
      reviewer: behavior(reviewer),
      profile: roster.nativeProfiles[reviewer.nativeProfile],
    }),
    validatorID: "maestro" as const,
    validatorVersion,
    checks,
    outcome,
  }
})

/**
 * The Session that records, bound to its project: the Session's Git root must be the project worktree or one of its
 * sandboxes, and contain the Session's directory. Fails with the earlier runtime's rejection reason.
 */
export const resolveSession = Effect.fn("MaestroReviewRecords.resolveSession")(function* (
  services: MaestroChainTools.Services,
  sessionID: string,
  projectID: string,
) {
  if (!Schema.is(SessionSchema.ID)(sessionID)) return yield* Effect.fail("session-not-found")
  const session = yield* services.store.get(sessionID)
  if (!session) return yield* Effect.fail("session-not-found")
  if (session.projectID !== projectID) return yield* Effect.fail("project-mismatch")
  const project = yield* services.db
    .select()
    .from(ProjectTable)
    .where(eq(ProjectTable.id, session.projectID))
    .get()
    .pipe(Effect.orDie)
  if (!project) return yield* Effect.fail("session-project-absent")
  const toplevel = yield* services.atlas.git.run(["rev-parse", "--show-toplevel"], {
    cwd: session.location.directory,
  })
  if (toplevel.exitCode !== 0 || !toplevel.text().trim()) return yield* Effect.fail("session-location-mismatch")
  const roots = [project.worktree, ...project.sandboxes]
  const matches = yield* Effect.forEach(roots, (root) => samePath(root, toplevel.text().trim()))
  const root = roots[matches.findIndex(Boolean)]
  if (!root || !(yield* containsPath(root, session.location.directory)))
    return yield* Effect.fail("session-location-mismatch")
  return { session, root }
})

/**
 * A review receipt, recorded as the earlier runtime records it: once per validation for the plan stage, and once per result tree for
 * the code stage, which covers the workers' uncommitted result from the APPROVE plan review's head.
 */
export const recordReview = Effect.fn("MaestroReviewRecords.recordReview")(function* (
  services: MaestroChainTools.Services,
  input: ReviewInput,
) {
  const record = yield* GovernanceRecordsV2.readValidation(services.db, input.validationRecordID)
  if (!record) return yield* reviewRejected("validation-not-found")
  if (record.sessionID !== input.sessionID) return yield* reviewRejected("session-mismatch")
  if (record.outcome !== "VALID") return yield* reviewRejected("validation-not-valid")
  if (record.routedMemberID === "lucy") return yield* reviewRejected("self-review")
  const trusted = yield* resolveSession(services, input.sessionID, record.projectID).pipe(
    Effect.mapError((reason) => reviewRejected(reason)),
  )
  if (workCardHash(input.workCard) !== record.workCardHash) return yield* reviewRejected("work-card-mismatch")
  const stage = input.stage ?? "plan"
  const task=input.boardOrigin?.task
  if(task){
   const origin=input.boardOrigin!
   if(stage!=='code'||!input.hostRouting||origin.authority.dispatchEventID!==task.scope.candidateEventID||origin.authority.candidateRef!==task.artifactRef||origin.authority.reviewerSessionID!==task.leadSessionID)return yield* reviewRejected('task-review-origin-mismatch')
   yield* origin.guard
   yield* requireCurrentTaskReviewSettings(services.db,origin.authority.boardProjectID,record.projectID,task.reviewSettings)
   if(!isDeepStrictEqual(input.artifact,{baseSHA:task.baseSHA,headSHA:task.headSHA,worktree:task.worktree,changedPaths:task.changedPaths,sha256:task.sha256}))return yield* reviewRejected('task-review-artifact-mismatch')
  }

  const planned = stage === "code" ? yield* findReview(services, input.sessionID, input.validationRecordID) : undefined
  if (stage === "code" && planned?.verdict !== "APPROVE") return yield* reviewRejected("code-review-base-mismatch")
  // A validation recorded without its plan revision cannot scope a code review's write paths.
  const planRevisionID = record.planRevisionID
  if (planned && !planRevisionID) return yield* reviewRejected("plan-revision-missing")
  const code = task?yield* requireTaskArtifact(services.atlas.git,task,record.workCardHash):planned && planRevisionID
    ? yield* WorkflowReviewV2.verify({ db: services.db, git: services.atlas.git }, input.artifact, {
        worktree: trusted.root,
        base: planned.artifact.headSHA,
        planRevisionID,
        workCardHash: record.workCardHash,
        maxOutputBytes: REVIEW_ARTIFACT_MAX_BYTES,
      })
    : undefined
  if (code && "reason" in code) return yield* reviewRejected(code.reason ?? "malformed-artifact-evidence")
  const reviewed =
    code ??
    (yield* requireArtifact(
      services.atlas.git,
      input.artifact,
      record.workCardHash,
      trusted.session.location.directory,
      trusted.root,
    ))
  const artifact = reviewed.artifact
  if (record.contextRecordID) {
    const context = yield* GovernanceRecordsV2.readContext(services.db, record.contextRecordID)
    // Workers move HEAD after approval, so only the plan stage needs the recorded context to still be current.
    if (stage === "plan" && context?.mode === "GROUNDED" && !(yield* GovernanceEvidenceV2.contextIsCurrent(services, context)))
      return yield* reviewRejected("artifact-context-mismatch")
    if (
      !context ||
      context.sessionID !== trusted.session.id ||
      context.projectID !== trusted.session.projectID ||
      context.directory !== trusted.session.location.directory ||
      context.planRevisionID !== record.planRevisionID ||
      context.contextHash !== record.contextHash ||
      context.changedPaths.length > 0 ||
      (stage === "plan" &&
        (artifact.headSHA !== context.headSHA ||
          !("reviewBaseSHA" in record) ||
          artifact.baseSHA !== record.reviewBaseSHA))
    )
      return yield* reviewRejected("artifact-context-mismatch")
  }
  const checks = yield* requireChecks(input.checks).pipe(Effect.mapError(() => reviewRejected("malformed-check-evidence")))
  if (input.reviewMethodVersion.length === 0) return yield* reviewRejected("malformed-review-method-version")
  const routed = yield* requireMethod(input.reviewMethodVersion, stage)
  const findings = yield* requireFindings(input.findings, artifact.changedPaths, reviewed.diff, routed !== undefined)
  // R6: APPROVE carries only P2 and P3; FIX_FIRST and REJECT stand on at least one confirmed P0 or P1.
  if (input.verdict === "APPROVE" && findings.some(blocking)) return yield* reviewRejected("approval-has-findings")
  if (
    input.verdict !== "APPROVE" &&
    !findings.some((finding) => blocking(finding) && finding.status !== "dismissed" && finding.status !== "resolved")
  )
    return yield* reviewRejected("findings-required")
  // Recheck evidence must exactly match validation's named checks, not reviewer prose.
  if (!isDeepStrictEqual(checks, record.checks)) return yield* reviewRejected("check-evidence-mismatch")
  const binding = yield* requireBinding(input, routed !== undefined)
  const round = input.hostRouting
    ? ReviewRoundV2.publish(input.hostRouting, {
        reviewMethodVersion: input.reviewMethodVersion,
        routingDigest: input.routingDigest,
        catalogDigest: input.catalogDigest,
        executionTier: input.hostExecutionTier,
      })
    : undefined
  if (round?.status === "corrupt") return yield* reviewRejected("malformed-host-routing")
  if (round?.status === "mismatch") return yield* reviewRejected("host-round-mismatch")
  if (round?.status === "too-large") return yield* reviewRejected("host-round-too-large")
  const wanted: ReviewData = {
    sessionID: input.sessionID,
    projectID: record.projectID,
    validationRecordID: input.validationRecordID,
    workCardHash: record.workCardHash,
    routedMemberID: record.routedMemberID,
    rosterHash: record.rosterHash,
    grantHash: record.grantHash,
    reviewPolicyHash: record.reviewPolicyHash,
    actor: actor(trusted.session, "lucy"),
    reviewerID: "lucy",
    reviewMethodVersion: input.reviewMethodVersion,
    artifact,
    verdict: input.verdict,
    findings,
    stage,
    ...binding,
    ...(round?.status === "ok" ? { hostRound: round.hostRound } : {}),
  }
  if(task){
   const origin=input.boardOrigin!,body={...wanted,taskOrigin:{...origin.authority,task:task.scope,reviewSettings:task.reviewSettings}},id=EventV2.ID.make(taskReviewID(body))
   return yield* services.events.transact(Effect.gen(function*(){
    yield* origin.guard
    yield* requireCurrentTaskReviewSettings(services.db,origin.authority.boardProjectID,record.projectID,task.reviewSettings)
    yield* requireTaskReviewIdentity(services.db,body.sessionID,task.scope.candidateEventID,id)
    const old=yield* GovernanceRecordsV2.row(services.db,id)
    if(old){const saved=yield* readTaskReview(services.db,id);if(!saved)return yield* reviewRejected('task-review-identity');const {id:_,...data}=saved;if(!isDeepStrictEqual(data,body))return yield* reviewRejected('task-review-conflict');return saved}
    const row=yield* services.events.publish(MaestroEvent.Review.TaskReceived,body,{id});return {id,...row.data}
   }))
  }
  const key = [input.sessionID, input.validationRecordID]
  const id = EventV2.ID.make(
    `evt_maestro_review_${hash(stage === "code" ? [...key, "code", artifact.headSHA] : key)}`,
  )
  const origin=input.boardOrigin
  const persist=Effect.gen(function*(){
    if(origin)yield* origin.guard
    const wantedOrigin=origin?{...origin.authority,sessionID:input.sessionID,reviewReceiptID:id,validationRecordID:input.validationRecordID,stage}:undefined
    const originID=boardOriginID(id)
    const sidecar=origin?yield* GovernanceRecordsV2.row(services.db,originID):undefined
    const existing=yield* readReview(services,id)
    if(existing){
      if(origin&&(!sidecar||sidecar.type!==EventV2.versionedType(MaestroEvent.Review.BoardOriginRecorded.type,1)||!isDeepStrictEqual(Schema.decodeUnknownSync(MaestroEvent.Review.BoardOriginRecorded.data)(sidecar.data),wantedOrigin)))return yield* new Tool.Failure({message:"Board review receipt has no matching fresh lead origin"})
      const {id:_,...recorded}=existing
      if(isDeepStrictEqual({stage:"plan",...recorded},wanted))return existing
      return yield* new Tool.Failure({message:`MaestroReviewConflict: validation ${input.validationRecordID} already has a different review receipt. The first receipt stands; a new review needs a new validation with a new workCardID.`})
    }
    if(sidecar)return yield* new Tool.Failure({message:"Unexpected Board review origin without native receipt"})
    const recorded=yield* services.events.publish(MaestroEvent.Review.ReceivedV2,wanted,{id})
    if(wantedOrigin)yield* services.events.publish(MaestroEvent.Review.BoardOriginRecorded,wantedOrigin,{id:originID})
    return {id,...recorded.data}
  })
  return yield* (origin?services.events.transact(persist):persist)

})

const readReview = Effect.fn("MaestroReviewRecords.readReview")(function* (
  services: MaestroChainTools.Services,
  id: string,
) {
  const found = yield* GovernanceRecordsV2.row(services.db, id)
  return found ? decodeReview(found) : undefined
})

// Version 1 receipts carried the reviewed diff bytes; both versions bind the same digest.
function decodeReview(row: { readonly id: string; readonly type: string; readonly data: unknown }) {
  if (row.type === EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type, 2))
    return { id: row.id, ...Schema.decodeUnknownSync(MaestroEvent.Review.ReceivedV2.data)(row.data) }
  if (row.type !== EventV2.versionedType(MaestroEvent.Review.Received.type, 1)) return undefined
  const legacy = Schema.decodeUnknownSync(MaestroEvent.Review.Received.data)(row.data)
  const { bytes: _, ...artifact } = legacy.artifact
  return { id: row.id, ...legacy, artifact }
}

/** The newest plan-stage receipt for a validation: a later verdict on the same tree supersedes an earlier one. */
export const findReview = Effect.fn("MaestroReviewRecords.findReview")(function* (
  services: Pick<MaestroChainTools.Services, "db">,
  sessionID: string,
  validationRecordID: string,
  cardHash?: string,
) {
  const rows = yield* services.db
    .select({ id: EventV2.EventTable.id, type: EventV2.EventTable.type, data: EventV2.EventTable.data })
    .from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.aggregate_id, sessionID))
    .orderBy(desc(EventV2.EventTable.seq))
    .all()
    .pipe(Effect.orDie)
  return rows
    .flatMap((row) => {
      const review = decodeReview(row)
      return review ? [review] : []
    })
    .find(
      (review) =>
        review.validationRecordID === validationRecordID &&
        (cardHash === undefined || review.workCardHash === cardHash) &&
        (("stage" in review ? review.stage : undefined) ?? "plan") === "plan",
    )
})

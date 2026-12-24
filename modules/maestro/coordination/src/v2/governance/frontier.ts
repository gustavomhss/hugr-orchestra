export * as MaestroFrontierFacts from "./frontier"

import { isDeepStrictEqual } from "node:util"
import { and, desc, eq, gt, gte, inArray, isNotNull, lt, lte, sql } from "drizzle-orm"
import { Cause, Effect, Option, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import type { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import type { Location } from "@orchestra/core/location"
import { SessionInput, SessionSchema } from "@orchestra/core/session"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionContextEpochTable, SessionInputTable, SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import type { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { decideAdmission } from "../../admit-request"
import { MaestroAdmissionTools } from "../tools/admission"
import { MaestroReviewRecords } from "../tools/review-records"
import { GovernanceRecordsV2 } from "./records"

type FactProvider = NonNullable<TaskGovernance.Interface["frontier"]>
type Query = Parameters<FactProvider>[0]
type FactRecord = Effect.Success<ReturnType<FactProvider>>[number]
type Db = Database.Interface["db"]

const LIMIT = 32
const MAX_BYTES = 64 * 1024
const table = EventV2.EventTable
const strict = { onExcessProperty: "error" } as const
const version = EventV2.versionedType
const admissionType = version(MaestroEvent.Admission.Decided.type, 1)
const planV2 = version(MaestroEvent.PlanRevision.Recorded.type, 2)
const planV3 = version(MaestroEvent.PlanRevision.Recorded.type, 3)
const contextV2 = version(MaestroEvent.Context.Recorded.type, 2)
const validationV3 = version(MaestroEvent.Validation.Recorded.type, 3)
const json = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)
const hex = (value: string) => /^[a-f0-9]{64}$/.test(value) && value.length === 64
const integer = (value: number) => Number.isSafeInteger(value) && value >= 0
const bounded = (value: string) => typeof value === "string" && value.length > 0 && Buffer.byteLength(value, "utf8") <= 4096

type Header = { id: EventV2.ID; aggregate: string; seq: number; type: string; bytes: number }
const headers = {
  id: table.id, aggregate: table.aggregate_id, seq: table.seq, type: table.type,
  bytes: sql<number>`length(cast(${table.data} as blob))`,
}
type Budget = { left: number }

/** No Git, tool lookup/execution, Atlas, review, approval, or provider work here.
 * This is a read-only view of a bounded, exact already-recorded canonical chain,
 * not a new issuer of trust or a proof that the worktree remains current. */
export function make(input: { readonly db: Db; readonly location: Location.Interface }): FactProvider {
  return (query) => Effect.gen(function* () {
    if (!(yield* current(input, query))) return []
    const facts = yield* recordFacts(input.db, query)
    // A newer input/placement/epoch, pending steer, or appended event during
    // acquisition invalidates all observations before they leave this boundary.
    return (yield* current(input, query)) ? facts : []
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed([])))
}

function current(input: { readonly db: Db; readonly location: Location.Interface }, query: Query) {
  return Effect.gen(function* () {
    const { cut, through } = query
    if (cut.agentID !== AgentV2.defaultID || ![cut.sessionID, cut.inputID, cut.projectID, cut.directory, cut.attemptID].every(bounded) ||
      !integer(cut.inputSeq) || !integer(cut.epochSeq) || !integer(through) || through < cut.inputSeq || through < cut.epochSeq ||
      cut.projectID !== input.location.project.id || cut.directory !== input.location.directory ||
      cut.workspaceID !== input.location.workspaceID) return false
    const sessionID = SessionSchema.ID.make(cut.sessionID)
    const session = yield* input.db.select({
      id: SessionTable.id, parent: SessionTable.parent_id, project: SessionTable.project_id,
      directory: SessionTable.directory, workspace: SessionTable.workspace_id, agent: SessionTable.agent,
      archived: SessionTable.time_archived,
    }).from(SessionTable).where(eq(SessionTable.id, sessionID)).get()
    if (!session || session.parent !== null || session.archived !== null || session.project !== cut.projectID ||
      session.directory !== cut.directory || (session.workspace ?? undefined) !== cut.workspaceID ||
      (session.agent ?? AgentV2.defaultID) !== cut.agentID) return false
    const promoted = yield* input.db.select({ id: SessionInputTable.id, seq: SessionInputTable.promoted_seq })
      .from(SessionInputTable).where(and(eq(SessionInputTable.session_id, sessionID), isNotNull(SessionInputTable.promoted_seq)))
      .orderBy(desc(SessionInputTable.promoted_seq)).limit(1).get()
    const direct = yield* input.db.select({ id: SessionMessageTable.id, seq: SessionMessageTable.seq })
      .from(SessionMessageTable).where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "user")))
      .orderBy(desc(SessionMessageTable.seq)).limit(1).get()
    if (promoted?.id !== cut.inputID || direct?.id !== cut.inputID || promoted.seq !== cut.inputSeq ||
      direct.seq !== cut.inputSeq || (yield* SessionInput.hasPending(input.db, sessionID, "steer"))) return false
    // Verify canonical direct promotion, not a synthetic history message.
    // SQL reads only the two identities; never materialize the prompt itself.
    const prompt = yield* input.db.select({
      session: sql<string | null>`case when json_valid(${table.data}) then json_extract(${table.data}, '$.sessionID') end`,
      message: sql<string | null>`case when json_valid(${table.data}) then json_extract(${table.data}, '$.messageID') end`,
    }).from(table).where(and(eq(table.aggregate_id, cut.sessionID), eq(table.seq, cut.inputSeq),
      eq(table.type, version(SessionEvent.Prompted.type, 1)))).get()
    if (prompt?.session !== cut.sessionID || prompt.message !== cut.inputID) return false
    const epoch = yield* input.db.select({ seq: SessionContextEpochTable.baseline_seq }).from(SessionContextEpochTable)
      .where(eq(SessionContextEpochTable.session_id, sessionID)).get()
    if (epoch?.seq !== cut.epochSeq) return false
    // A relocation/agent switch (even a move back) invalidates this narrow
    // same-input profile. More complicated historic chains remain manual.
    const change = yield* input.db.select({ id: table.id }).from(table).where(and(eq(table.aggregate_id, cut.sessionID),
      gt(table.seq, cut.inputSeq), lte(table.seq, through), inArray(table.type, [
        version(SessionEvent.Moved.type, 1), version(SessionEvent.AgentSwitched.type, 1),
      ]))).limit(1).get()
    return !change && (yield* EventV2.latestSequence(input.db, cut.sessionID)) === through
  })
}

/** Query the indexed aggregate/type/sequence interval before decoding anything.
 * All version suffixes are included: malformed, competing, or future-version
 * records cannot disappear through an optimistic JSON/known-version filter. */
function unique(db: Db, query: Query, type: string) {
  return Effect.gen(function* () {
    const found = yield* db.select(headers).from(table).where(and(
      eq(table.aggregate_id, query.cut.sessionID), gte(table.type, type + "."), lt(table.type, type + "/"),
      gt(table.seq, query.cut.inputSeq), lte(table.seq, query.through),
    )).limit(LIMIT + 1).all()
    return found.length === 1 ? found[0] : undefined
  })
}

function readBounded(db: Db, h: Header, budget: Budget) {
  return Effect.gen(function* () {
    if (!integer(h.bytes) || h.bytes < 1 || h.bytes > budget.left) return undefined
    const row = yield* db.select({
      // Do not retrieve a large JSON row even if it changed after header read.
      data: sql<string | null>`case when length(cast(${table.data} as blob)) <= ${budget.left} then cast(${table.data} as text) end`,
    }).from(table).where(and(eq(table.id, h.id), eq(table.aggregate_id, h.aggregate), eq(table.seq, h.seq), eq(table.type, h.type))).get()
    if (typeof row?.data !== "string" || Buffer.byteLength(row.data, "utf8") !== h.bytes) return undefined
    budget.left -= h.bytes
    const decoded = json(row.data)
    return Option.isSome(decoded) ? decoded.value : undefined
  })
}
const exactHeader = (db: Db, id: EventV2.ID) => db.select(headers).from(table).where(eq(table.id, id)).get()
const inCut = (h: Header, query: Query, after: number) =>
  h.aggregate === query.cut.sessionID && integer(h.seq) && h.seq > after && h.seq <= query.through
function fact(h: Header, value: FactRecord["fact"], tool: FactRecord["tool"]): FactRecord {
  return { fact: value, eventSeq: h.seq, eventID: h.id, tool }
}

function recordFacts(db: Db, query: Query) {
  return Effect.gen(function* () {
    const result: FactRecord[] = []
    const budget = { left: MAX_BYTES }
    const { cut } = query
    const admission = yield* exactHeader(db, MaestroAdmissionTools.eventID({
      sessionID: cut.sessionID, messageID: cut.inputID, methodVersion: MaestroAdmissionTools.methodVersion,
    }))
    if (!admission || admission.type !== admissionType || !inCut(admission, query, cut.inputSeq)) return result
    const stored = Schema.decodeUnknownOption(MaestroEvent.Admission.Decided.data)(yield* readBounded(db, admission, budget), strict)
    if (Option.isNone(stored)) return result
    const a = stored.value
    const outcome = decideAdmission(a.assessment)
    if (a.sessionID !== cut.sessionID || a.messageID !== cut.inputID || a.methodVersion !== MaestroAdmissionTools.methodVersion ||
      a.outcome !== outcome.outcome || a.reason !== (outcome.outcome === "CLARIFY" ? outcome.reason : undefined)) return result
    result.push(fact(admission, { gate: "admission-recorded", state: a.outcome }, "maestro_record_admission"))
    if (a.outcome !== "READY_TO_DRAFT") return result

    const revision = yield* unique(db, query, MaestroEvent.PlanRevision.Recorded.type)
    if (!revision || !inCut(revision, query, admission.seq) || (revision.type !== planV2 && revision.type !== planV3)) return result
    const rawPlan = yield* readBounded(db, revision, budget)
    const decodedPlan = revision.type === planV2 ? Schema.decodeUnknownOption(MaestroEvent.PlanRevision.RecordedV2.data)(rawPlan, strict)
      : Schema.decodeUnknownOption(MaestroEvent.PlanRevision.RecordedV3.data)(rawPlan, strict)
    if (decodedPlan._tag === "None") return result
    const plan = decodedPlan.value
    const { id, revisionHash, createdAt, ...body } = plan
    if (id !== revision.id || id !== `evt_maestro_plan_revision_${revisionHash}` || !hex(revisionHash) ||
      GovernanceRecordsV2.hash(body) !== revisionHash || plan.sessionID !== cut.sessionID || plan.admissionMessageID !== cut.inputID ||
      !bounded(plan.methodVersion) || !plan.grounding ||
      (plan.revision === "v3" && (plan.workflowBinding !== undefined || !plan.upstreamAttribution ||
        plan.upstreamAttribution.parentSessionID !== cut.sessionID || plan.upstreamAttribution.projectID !== cut.projectID))) return result
    result.push(fact(revision, { gate: "plan-recorded", state: "PROPOSED" }, "maestro_record_plan_revision"))

    const validation = yield* unique(db, query, MaestroEvent.Validation.Recorded.type)
    if (!validation || validation.type !== validationV3 || !inCut(validation, query, revision.seq)) return result
    const decoded = Schema.decodeUnknownOption(MaestroEvent.Validation.RecordedV3.data)(
      yield* readBounded(db, validation, budget), strict)
    if (Option.isNone(decoded)) return result
    const v = decoded.value
    // Canonical validation reduces recorded (potentially model-supplied)
    // check statuses. This is not an attestation that live tests passed.
    const state = v.checks.some((check) => check.status === "HOLD") ? "HOLD"
      : v.checks.some((check) => check.status === "FAIL") ? "INVALID" : "VALID"
    if (v.sessionID !== cut.sessionID || v.projectID !== cut.projectID || v.planRevisionID !== id ||
      validation.id !== `evt_maestro_validation_${MaestroReviewRecords.hash([cut.sessionID, v.workCardID])}` ||
      v.workCardHash !== MaestroReviewRecords.workCardHash(v.workCard) || v.outcome !== state ||
      !isDeepStrictEqual(v.actor, MaestroReviewRecords.actor({ id: cut.sessionID, projectID: cut.projectID }, "maestro")) ||
      v.routedMemberID === "maestro" || v.routedMemberID === "lucy" ||
      ![v.rosterHash, v.grantHash, v.reviewPolicyHash, v.contextHash].every(hex) ||
      v.checks.some((check, index) => index > 0 && v.checks[index - 1]!.id.localeCompare(check.id) >= 0)) return result
    const contextID = EventV2.ID.make(`evt_maestro_context_${GovernanceRecordsV2.hash({ sessionID: cut.sessionID, planRevisionID: id })}`)
    if (v.contextRecordID !== contextID) return result
    const context = yield* unique(db, query, MaestroEvent.Context.Recorded.type)
    if (!context || context.id !== contextID || context.type !== contextV2 || !inCut(context, query, revision.seq) || context.seq >= validation.seq) return result
    const decodedContext = Schema.decodeUnknownOption(MaestroEvent.Context.RecordedV2.data)(
      yield* readBounded(db, context, budget), strict)
    if (Option.isNone(decodedContext)) return result
    const c = decodedContext.value
    const { hash, ...toolPlan } = c.toolPlan
    // contextHash includes live evidence not durably stored in its entirety.
    // We corroborate the exact persisted context/plan/source link and tool-plan
    // body, not recompute missing evidence or claim currentness. No new reads.
    if (c.id !== context.id || c.sessionID !== cut.sessionID || c.projectID !== cut.projectID || c.directory !== cut.directory ||
      c.planRevisionID !== id || c.planRevisionHash !== revisionHash || c.contextHash !== v.contextHash ||
      c.sourceIdentityHash !== plan.grounding.sourceIdentityHash || !hex(c.currentEvidenceIdentityHash) ||
      c.changedPaths.length !== 0 || hash !== MaestroReviewRecords.hash(toolPlan) ||
      toolPlan.actor.memberId !== "maestro" || toolPlan.actor.projectId !== cut.projectID || toolPlan.actor.sessionId !== cut.sessionID ||
      toolPlan.actorBytes !== JSON.stringify({ memberId: "maestro", projectId: cut.projectID, sessionId: cut.sessionID, version: "maestro-actor-v1" }) ||
      toolPlan.planRevision.id !== id || toolPlan.planRevision.hash !== revisionHash ||
      toolPlan.catalogVersion !== plan.grounding.catalogVersion || toolPlan.headSnapshot !== plan.grounding.snapshot ||
      toolPlan.sourceRevision !== plan.grounding.sourceRevision ||
      !isDeepStrictEqual(toolPlan.territories, plan.scope.map((field) => field.value)) ||
      !isDeepStrictEqual(toolPlan.actions.map((action) => action.unit), plan.grounding.units) ||
      c.skills.length !== toolPlan.actions.length || c.skills.some((skill, index) => {
        const action = toolPlan.actions[index]!
        return skill.unit !== action.unit || skill.name !== action.skillName ||
          skill.contentHash !== action.contentHash || skill.receiptHash !== action.receiptHash
      })) return result
    result.push(fact(validation, { gate: "validation-recorded", state: v.outcome }, "maestro_record_validation"))
    return result
  })
}

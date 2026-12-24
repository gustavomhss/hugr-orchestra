export * as Frontier from "./frontier"

import { LLM, SystemPart, type LLMRequest } from "@orchestra/llm"
import { and, desc, eq, gt, isNotNull, lte, sql } from "drizzle-orm"
import { Cause, Context, Effect, Option, Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import type { AgentV2 } from "../../agent"
import type { Database } from "../../database/database"
import { EventV2 } from "../../event"
import { Flag } from "../../flag/flag"
import type { Location } from "../../location"
import { SessionTrace } from "../../observability/session"
import { PermissionV2 } from "../../permission"
import { FrontierRead } from "../../tool/frontier-read"
import type { ToolRegistry } from "../../tool/registry"
import type { ContextBudget } from "../context-budget"
import type { FrontierContract } from "../frontier-contract"
import { FrontierResidency } from "../frontier-residency"
import { SessionInput } from "../input"
import { SessionExecutionAttemptTable, SessionExecutionToolTable } from "../recovery.sql"
import { SessionMessage } from "../message"
import type { SessionSchema } from "../schema"
import { SessionContextEpochTable, SessionInputTable, SessionMessageTable } from "../sql"
import type { SessionStore } from "../store"
import { supportsDiscovery } from "./maestro-instructions"
import { toLLMMessages } from "./to-llm-message"

type Enabled = { readonly mode: "shadow" | "facts"; readonly tracker: FrontierContract.ResidencyTracker }
const Current = Context.Reference<Enabled | undefined>("@orchestra/Frontier/drain", { defaultValue: () => undefined })

/** A drain owns volatile receipts. No reopen, no cross-session storage, and no allocation in the default mode. */
export function drain<A, E, R>(effect: Effect.Effect<A, E, R>, continuity: boolean) {
  return Effect.suspend(() => {
    const mode = Flag.ORCHESTRA_RIVET_DECISION_CONTEXT
    if (mode === "off" || !continuity) return effect
    const tracker = FrontierResidency.make()
    return effect.pipe(Effect.provideService(Current, { mode, tracker }), Effect.ensuring(Effect.sync(() => tracker.clear())))
  })
}
export function withCapture<A, E, R>(capture: FrontierContract.ReadCapture | undefined, effect: Effect.Effect<A, E, R>) {
  return capture && Flag.ORCHESTRA_RIVET_DECISION_CONTEXT !== "off" ? effect.pipe(Effect.provideService(FrontierRead.Current, capture)) : effect
}

type Input = {
  readonly wire: LLMRequest | undefined
  readonly eligible: boolean
  readonly session: SessionSchema.Info
  readonly agent: AgentV2.Selection
  readonly location: Location.Interface
  readonly plan: ContextBudget.Plan
  readonly epochSeq: number
  readonly attemptID: string
  readonly db: Database.Interface["db"]
  readonly agents: AgentV2.Interface
  readonly store: SessionStore.Interface
  readonly permissions: PermissionV2.Interface
  readonly rules: PermissionV2.Ruleset
  readonly registry: ToolRegistry.Interface
  readonly materialization?: ToolRegistry.Materialization
  readonly provider?: FrontierContract.FactProvider
  /** Existing enabled CCP membership only; no new archive or recall mechanism. */
  readonly maskedResult?: (callID: string) => true | undefined
  readonly nativeCurrent: (session: SessionSchema.Info) => Effect.Effect<boolean>
}
type Applied = { readonly wire: LLMRequest | undefined; readonly capture?: FrontierContract.ReadCapture }

/** An exact direct promoted input, not a synthetic/compacted user-role rendering. */
const activeCut = Effect.fnUntraced(function* (input: Input) {
  const sessionID = input.session.id
  const owner = yield* input.db.select({ id: SessionInputTable.id, seq: SessionInputTable.promoted_seq })
    .from(SessionInputTable).where(and(eq(SessionInputTable.session_id, sessionID), isNotNull(SessionInputTable.promoted_seq)))
    .orderBy(desc(SessionInputTable.promoted_seq)).limit(1).get().pipe(Effect.orDie)
  const user = yield* input.db.select({ id: SessionMessageTable.id, seq: SessionMessageTable.seq }).from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "user")))
    .orderBy(desc(SessionMessageTable.seq)).limit(1).get().pipe(Effect.orDie)
  if (!owner || owner.seq === null || !Number.isSafeInteger(owner.seq) || owner.seq < 0 || user?.id !== owner.id || user.seq !== owner.seq) return
  const epoch = yield* input.db.select({ seq: SessionContextEpochTable.baseline_seq }).from(SessionContextEpochTable)
    .where(eq(SessionContextEpochTable.session_id, sessionID)).get().pipe(Effect.orDie)
  if (epoch?.seq !== input.epochSeq || !Number.isSafeInteger(epoch.seq) || epoch.seq < 0) return
  const attempt = yield* input.db.select({ id: SessionExecutionAttemptTable.id, terminal: SessionExecutionAttemptTable.terminal })
    .from(SessionExecutionAttemptTable).where(and(eq(SessionExecutionAttemptTable.session_id, sessionID),
      eq(SessionExecutionAttemptTable.phase, "dispatching"))).get().pipe(Effect.orDie)
  if (attempt?.id !== input.attemptID || attempt.terminal || (yield* SessionInput.hasPending(input.db, sessionID, "steer"))) return
  return { sessionID, inputID: owner.id, inputSeq: owner.seq, agentID: input.agent.id, projectID: input.location.project.id,
    directory: input.location.directory, workspaceID: input.location.workspaceID, epochSeq: epoch.seq, attemptID: attempt.id } satisfies FrontierContract.Cut
})

const live = Effect.fnUntraced(function* (input: Input, cut: FrontierContract.Cut, mode: Enabled["mode"], through: number) {
  if (Flag.ORCHESTRA_RIVET_DECISION_CONTEXT !== mode) return false
  const fresh = yield* input.store.get(input.session.id)
  if (!fresh || fresh.revert || fresh.projectID !== cut.projectID || fresh.parentID !== input.session.parentID ||
      fresh.agent !== input.session.agent || !isDeepStrictEqual(fresh.model, input.session.model) ||
      fresh.location.directory !== cut.directory || fresh.location.workspaceID !== cut.workspaceID ||
      (yield* input.store.scope(input.session.id)) || !(yield* input.nativeCurrent(fresh))) return false
  const selected = yield* input.agents.select(fresh.agent)
  if (!selected.info?.native || selected.id !== cut.agentID || selected.info.system !== input.agent.info?.system ||
      selected.info.steps !== input.agent.info?.steps || selected.info.mode !== input.agent.info?.mode || !supportsDiscovery(selected)) return false
  const rules = [...selected.info.permissions.map((rule) => ({ ...rule })), ...(yield* input.store.permissions(fresh.id))]
  if (!isDeepStrictEqual(rules, input.rules) || !isDeepStrictEqual(yield* activeCut(input), cut) ||
      !(yield* FrontierResidency.ownerUnchanged(input.db, cut))) return false
  return (yield* EventV2.latestSequence(input.db, fresh.id)) === through && Flag.ORCHESTRA_RIVET_DECISION_CONTEXT === mode
})

function registration(input: Input, name: string) {
  const token = input.materialization?.registrationIdentity(name)
  return token && input.materialization?.definition(name)?.name === name && token === input.registry.currentRegistrationIdentity(name) ? token : undefined
}
const factRegistration = (input: Input, name: string) => {
  const token = registration(input, name)
  return token && token === input.registry.currentFrontierRegistration?.(name) ? token : undefined
}
const readRegistration = (input: Input) => {
  const token = registration(input, "read")
  return token && FrontierRead.canonical(token) ? token : undefined
}
const gateTools = {
  "admission-recorded": "maestro_record_admission",
  "plan-recorded": "maestro_record_plan_revision",
  "validation-recorded": "maestro_record_validation",
} as const
function validRecords(records: readonly FrontierContract.FactRecord[], cut: FrontierContract.Cut, through: number) {
  const keys = (value: object, fields: readonly string[]) => Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field))
  if (!Array.isArray(records) || records.length > 3) return false
  const gates = new Set<string>(), ids = new Set<string>()
  for (const record of records) {
    if (!record || typeof record !== "object" || !keys(record, ["fact", "eventID", "eventSeq", "tool"]) ||
        !record.fact || typeof record.fact !== "object" || !keys(record.fact, ["gate", "state"]) ||
        typeof record.eventID !== "string" || !record.eventID || record.eventID.length > 256 ||
        !Number.isSafeInteger(record.eventSeq) || record.eventSeq <= cut.inputSeq || record.eventSeq > through ||
        gates.has(record.fact.gate) || ids.has(record.eventID)) return false
    const fact = record.fact
    if (fact.gate === "admission-recorded" ? !["ORIENT", "CLARIFY", "READY_TO_DRAFT"].includes(fact.state) :
        fact.gate === "plan-recorded" ? fact.state !== "PROPOSED" :
        fact.gate === "validation-recorded" ? !["VALID", "INVALID", "HOLD"].includes(fact.state) : true) return false
    const expectedTool = fact.gate === "admission-recorded" ? gateTools["admission-recorded"] :
      fact.gate === "plan-recorded" ? gateTools["plan-recorded"] : gateTools["validation-recorded"]
    if (record.tool !== expectedTool) return false
    gates.add(fact.gate); ids.add(record.eventID)
  }
  return true
}

/** Suppression only, not authorization or assignment of a fact to arbitrary text. */
const alreadyVisible = Effect.fnUntraced(function* (input: Input, cut: FrontierContract.Cut, through: number, wire: LLMRequest, tool: string) {
  if (wire.messages.length > 4096) return true
  let parts = 0, matching = 0
  for (const message of wire.messages) {
    parts += message.content.length
    if (parts > 16384) return true
    if (message.role !== "assistant" || !message.id) continue
    for (const part of message.content) {
      if (part.type !== "tool-call" || part.name !== tool || part.providerExecuted === true) continue
      if (++matching > 32) return true
      const binding = { assistantMessageID: message.id, callID: part.id, tool }
      const value = FrontierResidency.wireResult(wire, binding)
      const rows = yield* input.db.select({ id: SessionExecutionToolTable.call_id,
        body: sql<string | null>`case when length(cast(${SessionMessageTable.data} as blob)) <= 262144 then cast(${SessionMessageTable.data} as text) else null end` })
        .from(SessionExecutionToolTable)
        .innerJoin(SessionExecutionAttemptTable, eq(SessionExecutionAttemptTable.id, SessionExecutionToolTable.attempt_id))
        .innerJoin(SessionMessageTable, eq(SessionMessageTable.id, SessionExecutionToolTable.assistant_message_id))
        .where(and(eq(SessionExecutionAttemptTable.session_id, input.session.id), eq(SessionExecutionAttemptTable.phase, "settled"),
          eq(SessionExecutionToolTable.call_id, part.id), eq(SessionExecutionToolTable.name, tool),
          eq(SessionExecutionToolTable.executor, "orchestra"), eq(SessionExecutionToolTable.outcome, "succeeded"),
          eq(SessionExecutionToolTable.source, "runtime"), eq(SessionMessageTable.id, SessionMessage.ID.make(message.id)),
          eq(SessionMessageTable.session_id, input.session.id), eq(SessionMessageTable.type, "assistant"),
          gt(SessionMessageTable.seq, cut.inputSeq), lte(SessionMessageTable.seq, through)))
        .limit(2).all().pipe(Effect.orDie)
      if (!rows.length) continue
      // A settled matching tool call can be present as a Continuity stub.
      // Compare the final normalized value to canonical lowered storage, not
      // a summary/recall-shaped text. Ambiguous mismatch suppresses conservatively.
      if (rows.length !== 1 || !value || value.type === "error") return true
      const body = rows[0]?.body
      if (typeof body !== "string" || Buffer.byteLength(body, "utf8") > 262144) return true
      const stored = Schema.decodeUnknownOption(SessionMessage.Message)({ ...JSON.parse(body), id: message.id, type: "assistant" })
      if (Option.isNone(stored) || stored.value.type !== "assistant") return true
      const canonical = FrontierResidency.wireResult(LLM.updateRequest(wire, { messages: toLLMMessages([stored.value], wire.model) }), binding)
      if (!canonical || canonical.type === "error" || isDeepStrictEqual(value, canonical) || input.maskedResult?.(part.id) !== true) return true
      // Existing CCP membership and exact mismatch are evidence that the real
      // original is not established in this wire; allow a closed record only.
    }
  }
  return false
})

const visibleRecords = Effect.fnUntraced(function* (input: Input, cut: FrontierContract.Cut, through: number, wire: LLMRequest,
  records: readonly FrontierContract.FactRecord[]) {
  const selected: { record: FrontierContract.FactRecord; token: object }[] = []
  for (const record of records) {
    const token = factRegistration(input, record.tool)
    if (!token || PermissionV2.evaluate(record.tool, "*", input.rules).effect !== "allow" || (yield* input.permissions.evaluate({ action: record.tool, resources: ["*"], save: [],
      sessionID: input.session.id, agent: input.agent.id })) !== "allow") continue
    if (!(yield* alreadyVisible(input, cut, through, wire, record.tool))) selected.push({ record, token })
  }
  return selected
})
const envelope = (wire: LLMRequest) => ({ system: wire.system, messages: wire.messages, tools: wire.tools })
const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8")
function lower(wire: LLMRequest, plan: ContextBudget.Plan, facts: readonly FrontierContract.Fact[]) {
  if (!facts.length || !plan.inputKnown) return wire
  const route = wire.model.route.defaults, model = wire.model.defaults
  const positive = (value: number | undefined): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0
  const minimum = (a: number | undefined, b: number | undefined) => positive(a) && positive(b) ? Math.min(a, b) : positive(a) ? a : positive(b) ? b : undefined
  const context = minimum(model?.limits?.context, route?.limits?.context), input = minimum(model?.limits?.input, route?.limits?.input)
  const output = wire.generation?.maxTokens ?? model?.generation?.maxTokens ?? route?.generation?.maxTokens ?? minimum(model?.limits?.output, route?.limits?.output)
  if (!positive(context) || !positive(input) || !positive(output) || !positive(plan.target)) return wire
  const text = "Rivet: records for this active input only; not current worktree state, original evidence, approval, authorization or execution proof. " +
    JSON.stringify(facts.map(({ gate, state }) => ({ gate, state })))
  const selected = LLM.updateRequest(wire, { system: [...wire.system, SystemPart.make(text)] })
  const added = size(selected.system) - size(wire.system)
  const limit = Math.min(input, context - output)
  // The existing estimate is advisory; byte bound adds a conservative check
  // against explicit model input/context limits, not a billed-token claim.
  if (added <= 0 || Math.max(added, size(JSON.stringify(selected.system)) - size(JSON.stringify(wire.system))) > 512 || plan.estimate(envelope(selected)) > plan.target || limit <= 0 || size(envelope(selected)) > limit) return wire
  return selected
}

/** Apply only to the actual final normalized request; no source/tool execution,
 * history rewriting, provider work, compaction or authority. */
export const apply = Effect.fnUntraced(function* (input: Input): Effect.fn.Return<Applied> {
  const baseline: Applied = { wire: input.wire }
  const state = yield* Current
  if (!state) return baseline
  const refuse = () => { state.tracker.clear(); return baseline }
  if (state.mode !== Flag.ORCHESTRA_RIVET_DECISION_CONTEXT || !input.eligible || !input.wire || !input.materialization || !input.maskedResult ||
      !input.agent.info?.native || !["maestro", "backend"].includes(input.agent.id) || !supportsDiscovery(input.agent)) return refuse()
  const wire = input.wire
  return yield* Effect.gen(function* () {
    const cut = yield* activeCut(input)
    const through = yield* EventV2.latestSequence(input.db, input.session.id)
    if (!cut || !(yield* live(input, cut, state.mode, through))) return refuse()
    const token = readRegistration(input)
    // Each observer recheck sees the actual current native registration, not
    // an earlier snapshot. Never promote a replacement to this materialization.
    const currentReadRegistration = () => readRegistration(input) === token ? token : undefined
    let selected = wire
    let selectedRecords: readonly { record: FrontierContract.FactRecord; token: object }[] = []
    if (state.mode === "facts" && input.provider && input.agent.id === "maestro" && !input.session.parentID) {
      const raw = yield* input.provider({ cut, through })
      if (!validRecords(raw, cut, through)) return refuse()
      const records = raw.map((record) => ({ ...record, fact: { ...record.fact } }))
      const first = yield* visibleRecords(input, cut, through, wire, records)
      if (first.length) {
        // Re-observe the actual bounded source snapshot and every relevant live
        // registration/permission. No stale record survives a concurrent change.
        const again = yield* input.provider({ cut, through })
        if (!validRecords(again, cut, through) || !isDeepStrictEqual(records, again)) return refuse()
        const checked = yield* visibleRecords(input, cut, through, wire, again)
        if (first.length !== checked.length || first.some((item, index) =>
            item.token !== checked[index]?.token || !isDeepStrictEqual(item.record, checked[index]?.record))) return refuse()
        selected = lower(wire, input.plan, checked.map((item) => item.record.fact))
        if (selected !== wire) selectedRecords = checked
      }
    }
    if (!(yield* live(input, cut, state.mode, through))) return refuse()
    for (const item of selectedRecords) if (PermissionV2.evaluate(item.record.tool, "*", input.rules).effect !== "allow" || (yield* input.permissions.evaluate({ action: item.record.tool, resources: ["*"], save: [],
      sessionID: input.session.id, agent: input.agent.id })) !== "allow") return refuse()
    if (!(yield* live(input, cut, state.mode, through)) || token !== readRegistration(input) ||
        selectedRecords.some((item) => item.token !== factRegistration(input, item.record.tool))) return refuse()
    // Observe the exact final wire only after all async fact-source reads and
    // their permission/live checks. The observer rechecks its candidate access
    // and native registration; do not carry old counts across source awaits.
    const counts = yield* state.tracker.observe({ cut, wire: selected, db: input.db, permissions: input.permissions,
      currentReadRegistration, configuredRules: input.rules, maskedResult: input.maskedResult })
    // Independent effects do not establish an atomic authorization snapshot.
    // Recheck the selected fact resources and cut, then synchronous tokens as
    // the last boundary; any detected change discards both facts and telemetry.
    for (const item of selectedRecords) if (PermissionV2.evaluate(item.record.tool, "*", input.rules).effect !== "allow" || (yield* input.permissions.evaluate({ action: item.record.tool, resources: ["*"], save: [],
      sessionID: input.session.id, agent: input.agent.id })) !== "allow") return refuse()
    if (!(yield* live(input, cut, state.mode, through)) || token !== readRegistration(input) ||
        selectedRecords.some((item) => item.token !== factRegistration(input, item.record.tool)) ||
        Flag.ORCHESTRA_RIVET_DECISION_CONTEXT !== state.mode) return refuse()
    // Telemetry contains counts only, never source, path, identifier or record values.
    yield* Effect.annotateCurrentSpan(SessionTrace.attributes({
      "orchestra.frontier.issued": counts.issued, "orchestra.frontier.original_visible": counts.originalVisible,
      "orchestra.frontier.projection_visible": counts.projectionVisible, "orchestra.frontier.reference_visible": counts.referenceVisible,
      "orchestra.frontier.not_visible": counts.notVisible, "orchestra.frontier.unknown": counts.unknown,
      "orchestra.frontier.access_unavailable": counts.accessUnavailable, "orchestra.frontier.known_masked": counts.knownMasked,
      "orchestra.frontier.fact_bytes": selected === wire ? 0 : size(selected.system) - size(wire.system),
    }))
    const capture = state.tracker.capture(cut)
    if (Flag.ORCHESTRA_RIVET_DECISION_CONTEXT !== state.mode) return refuse()
    return { wire: selected, capture: (proof: FrontierContract.ReadProof) => { if (Flag.ORCHESTRA_RIVET_DECISION_CONTEXT === state.mode) capture(proof) } }
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.sync(refuse)))
})

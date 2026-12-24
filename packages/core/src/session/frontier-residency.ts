export * as FrontierResidency from "./frontier-residency"

import path from "node:path"
import { types } from "node:util"
import { and, desc, eq, gt, gte, isNotNull, isNull, lt, sql } from "drizzle-orm"
import { Cause, Effect } from "effect"
import type { LLMRequest, ToolResultValue } from "@orchestra/llm"
import { AgentV2 } from "../agent"
import { EventV2 } from "../event"
import { PermissionV2 } from "../permission"
import { FrontierRead } from "../tool/frontier-read"
import type { FrontierContract } from "./frontier-contract"
import { SessionEvent } from "./event"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionContextEpochTable, SessionInputTable, SessionMessageTable, SessionTable } from "./sql"
import { SessionExecutionAttemptTable, SessionExecutionToolTable } from "./recovery.sql"

const MAX_RECEIPTS = 32
const MAX_MESSAGES = 4096
const MAX_PARTS = 16384
const MAX_JSON_NODES = 4096
const ident = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 512 && !/[\u0000-\u001f\u007f]/.test(value)
const sha = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value)
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0

/** Normalized requests/messages are actual schema class instances. Inspect
 * own data only; never traverse arbitrary getter, proxy or inherited result. */
function own(value: unknown, name: string): unknown {
  if (!value || typeof value !== "object" || types.isProxy(value)) return
  const prop = Object.getOwnPropertyDescriptor(value, name)
  return prop && "value" in prop ? prop.value : undefined
}
function array(value: unknown, limit: number): readonly unknown[] | undefined {
  if (!Array.isArray(value) || types.isProxy(value) || value.length > limit) return
  const result: unknown[] = []
  for (let i = 0; i < value.length; i++) {
    const prop = Object.getOwnPropertyDescriptor(value, String(i))
    if (!prop || !("value" in prop)) return
    result.push(prop.value)
  }
  return result
}

/** C also correlates small closed JSON record results. Strict bounded
 * detached data; no media, error, provider metadata or arbitrary carrier. */
function safeJSON(value: unknown, remaining = { nodes: MAX_JSON_NODES, bytes: FrontierRead.MAX_RESULT_BYTES }, depth = 0): unknown {
  if (--remaining.nodes < 0 || depth > 12) throw new Error("Frontier result bound")
  if (value === null || typeof value === "boolean") return value
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string") {
    if (value.length > remaining.bytes || (remaining.bytes -= Buffer.byteLength(value, "utf8")) < 0)
      throw new Error("Frontier result bound")
    return value
  }
  if (!value || typeof value !== "object" || types.isProxy(value)) throw new Error("Frontier result data")
  if (Array.isArray(value)) {
    const items = array(value, MAX_JSON_NODES)
    if (!items || Object.keys(value).length !== items.length || Reflect.ownKeys(value).length !== items.length + 1)
      throw new Error("Frontier result array")
    return items.map((item) => safeJSON(item, remaining, depth + 1))
  }
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) throw new Error("Frontier result object")
  const entries = Object.getOwnPropertyDescriptors(value)
  const keys = Reflect.ownKeys(entries)
  if (keys.length > 128) throw new Error("Frontier result object bound")
  return Object.fromEntries(keys.map((key) => {
    if (typeof key !== "string" || key.length > remaining.bytes || (remaining.bytes -= Buffer.byteLength(key, "utf8")) < 0 ||
      !entries[key]?.enumerable || !("value" in entries[key]!)) throw new Error("Frontier result property")
    return [key, safeJSON(entries[key]!.value, remaining, depth + 1)]
  }))
}
function normalizedResult(value: unknown): ToolResultValue | undefined {
  const text = FrontierRead.textResult(value)
  if (text && FrontierRead.resultDigest(text)) return text
  if (own(value, "type") !== "json" || !value || typeof value !== "object" || Reflect.ownKeys(value).length !== 2) return
  try {
    const result = { type: "json" as const, value: safeJSON(own(value, "value")) }
    return Buffer.byteLength(JSON.stringify(result), "utf8") <= FrontierRead.MAX_RESULT_BYTES ? result : undefined
  } catch { return undefined }
}

type WireInspection = { readonly kind: "matched"; readonly result: ToolResultValue } |
  { readonly kind: "absent" } | { readonly kind: "invalid" }
function inspectWire(wire: LLMRequest, expected: FrontierContract.NativeCall): WireInspection {
  const invalid = { kind: "invalid" } as const
  const assistantID = own(expected, "assistantMessageID"), callID = own(expected, "callID"), tool = own(expected, "tool")
  if (!ident(assistantID) || !ident(callID) || !ident(tool)) return invalid
  const messages = array(own(wire, "messages"), MAX_MESSAGES)
  if (!messages) return invalid
  let calls = 0, results = 0, partsSeen = 0, assistants = 0
  let callAt = -1, resultAt = -1
  let result: ToolResultValue | undefined
  for (const [position, message] of messages.entries()) {
    const role = own(message, "role")
    const parts = array(own(message, "content"), MAX_PARTS - partsSeen)
    if (!ident(role) || !parts) return invalid
    if (own(message, "id") === assistantID && (role !== "assistant" || ++assistants !== 1)) return invalid
    partsSeen += parts.length
    for (const part of parts) {
      const type = own(part, "type")
      if (!ident(type)) return invalid
      if (type !== "tool-call" && type !== "tool-result") continue
      const id = own(part, "id")
      if (!ident(id)) return invalid
      if (id !== callID) continue
      // Index ALL roles, not just valid pairs, so any duplicate or misplaced
      // same ID is ambiguity even when a genuine pair is also present.
      if (own(part, "name") !== tool || own(part, "providerExecuted") !== false) return invalid
      if (type === "tool-call") {
        if (++calls !== 1 || role !== "assistant" || own(message, "id") !== assistantID) return invalid
        callAt = position
      } else {
        if (++results !== 1 || role !== "tool") return invalid
        resultAt = position
        result = normalizedResult(own(part, "result"))
        if (!result) return invalid
      }
    }
  }
  if (results === 0) return { kind: "absent" }
  if (calls !== 1 || assistants !== 1 || resultAt <= callAt || !result) return invalid
  return { kind: "matched", result }
}

export const wireResult: FrontierContract.WireResult = (wire, call) => {
  const checked = inspectWire(wire, call)
  return checked.kind === "matched" ? checked.result : undefined
}

function cutOf(value: FrontierContract.Cut): FrontierContract.Cut | undefined {
  const fields = ["sessionID", "inputID", "agentID", "projectID", "attemptID"] as const
  if (!fields.every((name) => ident(own(value, name))) || !count(own(value, "inputSeq")) ||
    !count(own(value, "epochSeq"))) return
  const directory = own(value, "directory"), workspace = own(value, "workspaceID")
  if (typeof directory !== "string" || directory.length > 4096 || !path.isAbsolute(directory) ||
    /[\u0000-\u001f\u007f]/.test(directory) || (workspace !== undefined && !ident(workspace))) return
  return Object.freeze({ sessionID: own(value, "sessionID"), inputID: own(value, "inputID"), inputSeq: own(value, "inputSeq"),
    agentID: own(value, "agentID"), projectID: own(value, "projectID"), directory, workspaceID: workspace,
    epochSeq: own(value, "epochSeq"), attemptID: own(value, "attemptID") }) as FrontierContract.Cut
}
const sameOwner = (a: FrontierContract.Cut, b: FrontierContract.Cut) =>
  a.sessionID === b.sessionID && a.inputID === b.inputID && a.inputSeq === b.inputSeq &&
  a.agentID === b.agentID && a.projectID === b.projectID && a.directory === b.directory &&
  a.workspaceID === b.workspaceID && a.epochSeq === b.epochSeq

function proofOf(value: FrontierContract.ReadProof, cut: FrontierContract.Cut): FrontierContract.ReadProof | undefined {
  const registration = own(value, "registration")
  const resource = own(value, "resource"), canonical = own(value, "canonical")
  const revision = own(value, "revision"), resultSHA256 = own(value, "resultSHA256"), resultBytes = own(value, "resultBytes")
  const kind = own(value, "kind")
  const assistantMessageID = own(value, "assistantMessageID"), callID = own(value, "callID")
  if (own(value, "sessionID") !== cut.sessionID || own(value, "agentID") !== cut.agentID ||
    !FrontierRead.canonical(registration) || !ident(assistantMessageID) || !ident(callID) ||
    !sha(revision) || !sha(resultSHA256) || !count(resultBytes) || resultBytes > FrontierRead.MAX_RESULT_BYTES ||
    (kind !== "original" && kind !== "projection" && kind !== "reference" && kind !== "unknown") ||
    typeof resource !== "string" || !resource || resource.length > 4096 || /[\u0000-\u001f\u007f]/.test(resource) || path.isAbsolute(resource) ||
    typeof canonical !== "string" || canonical.length > 4096 || /[\u0000-\u001f\u007f]/.test(canonical) || path.resolve(cut.directory, resource) !== canonical) return
  const relative = path.relative(cut.directory, canonical)
  if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative) ||
    relative.replaceAll("\\", "/") !== resource) return
  return Object.freeze({ sessionID: cut.sessionID, agentID: cut.agentID, assistantMessageID, callID, registration,
    resource, canonical, revision, resultSHA256, resultBytes, kind })
}

type Slot = { readonly cut: FrontierContract.Cut; readonly proof: FrontierContract.ReadProof } | "ambiguous" | undefined
type Active = { readonly cut: FrontierContract.Cut; readonly slots: Map<string, Slot> }
const empty = () => ({ issued: 0, originalVisible: 0, projectionVisible: 0, referenceVisible: 0, notVisible: 0,
  unknown: 0, accessUnavailable: 0, knownMasked: 0 })
type ObservationInput = Parameters<FrontierContract.ResidencyTracker["observe"]>[0]

/** A returned-to-identical owner/location/model snapshot is not continuous
 * ownership. Check only indexed event headers, including unknown versions
 * of the same event family; never decode or materialize event payloads. */
export function ownerUnchanged(db: ObservationInput["db"], cut: FrontierContract.Cut): Effect.Effect<boolean> {
  return Effect.gen(function* () {
    if (!ident(cut.sessionID) || !count(cut.inputSeq)) return false
    const events = EventV2.EventTable
    for (const type of [SessionEvent.Moved.type, SessionEvent.AgentSwitched.type, SessionEvent.ModelSwitched.type]) {
      const changed = yield* db.select({ exists: sql<number>`1` }).from(events).where(and(
        eq(events.aggregate_id, cut.sessionID), gt(events.seq, cut.inputSeq),
        gte(events.type, type), lt(events.type, type + "/"),
      )).limit(1).get()
      if (changed) return false
    }
    return true
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))
}

/** Reconfirm the actual direct input, seat/placement, context epoch, and live
 * dispatching attempt. No prompt, transcript body or arbitrary journal note. */
const currentScope = Effect.fnUntraced(function* (input: ObservationInput, cut: FrontierContract.Cut) {
  const db = input.db
  if (!(yield* ownerUnchanged(db, cut))) return
  const session = yield* db.select({ project: SessionTable.project_id, directory: SessionTable.directory,
    workspace: SessionTable.workspace_id, agent: SessionTable.agent }).from(SessionTable)
    .where(sql`${SessionTable.id} = ${cut.sessionID}`).get().pipe(Effect.orDie)
  if (!session || session.project !== cut.projectID || session.directory !== cut.directory ||
    (session.workspace ?? undefined) !== cut.workspaceID || (session.agent ?? AgentV2.defaultID) !== cut.agentID) return
  const latest = yield* db.select({ id: SessionInputTable.id, seq: SessionInputTable.promoted_seq }).from(SessionInputTable)
    .where(and(sql`${SessionInputTable.session_id} = ${cut.sessionID}`, isNotNull(SessionInputTable.promoted_seq)))
    .orderBy(desc(SessionInputTable.promoted_seq)).limit(1).get().pipe(Effect.orDie)
  if (latest?.id !== cut.inputID || latest.seq !== cut.inputSeq) return
  const steer = yield* db.select({ exists: sql<number>`1` }).from(SessionInputTable)
    .where(and(sql`${SessionInputTable.session_id} = ${cut.sessionID}`, isNull(SessionInputTable.promoted_seq),
      eq(SessionInputTable.delivery, "steer"))).limit(1).get().pipe(Effect.orDie)
  if (steer) return
  const epoch = yield* db.select({ seq: SessionContextEpochTable.baseline_seq }).from(SessionContextEpochTable)
    .where(sql`${SessionContextEpochTable.session_id} = ${cut.sessionID}`).get().pipe(Effect.orDie)
  if (epoch?.seq !== cut.epochSeq) return
  const attempt = yield* db.select({ id: SessionExecutionAttemptTable.id }).from(SessionExecutionAttemptTable)
    .where(and(eq(SessionExecutionAttemptTable.id, cut.attemptID), sql`${SessionExecutionAttemptTable.session_id} = ${cut.sessionID}`,
      eq(SessionExecutionAttemptTable.phase, "dispatching"), eq(SessionExecutionAttemptTable.terminal, false)))
    .get().pipe(Effect.orDie)
  if (!attempt) return
  const checkpoint = yield* db.select({ seq: SessionMessageTable.seq }).from(SessionMessageTable)
    .where(and(sql`${SessionMessageTable.session_id} = ${cut.sessionID}`, eq(SessionMessageTable.type, "compaction")))
    .orderBy(desc(SessionMessageTable.seq)).limit(1).get().pipe(Effect.orDie)
  return { checkpoint: checkpoint?.seq ?? -1 }
})

const journal = (db: ObservationInput["db"], slot: Exclude<Slot, string | undefined>) => {
  const { cut, proof } = slot
  return db.select({ seq: SessionMessageTable.seq }).from(SessionExecutionAttemptTable)
    .innerJoin(SessionExecutionToolTable, eq(SessionExecutionToolTable.attempt_id, SessionExecutionAttemptTable.id))
    .innerJoin(SessionMessageTable, eq(SessionMessageTable.id, SessionExecutionToolTable.assistant_message_id))
    .where(and(eq(SessionExecutionAttemptTable.id, cut.attemptID),
      sql`${SessionExecutionAttemptTable.session_id} = ${cut.sessionID}`, eq(SessionExecutionAttemptTable.phase, "settled"),
      isNull(SessionExecutionAttemptTable.reason), eq(SessionExecutionAttemptTable.terminal, false),
      eq(SessionExecutionToolTable.call_id, proof.callID), eq(SessionExecutionToolTable.name, "read"),
      eq(SessionExecutionToolTable.executor, "orchestra"), eq(SessionExecutionToolTable.outcome, "succeeded"),
      eq(SessionExecutionToolTable.source, "runtime"), sql`${SessionExecutionToolTable.assistant_message_id} = ${proof.assistantMessageID}`,
      sql`${SessionMessageTable.session_id} = ${cut.sessionID}`, eq(SessionMessageTable.type, "assistant"),
      sql`${SessionMessageTable.seq} > ${cut.inputSeq}`)).get().pipe(Effect.orDie)
}

/** Per-drain, same-input native issuer ledger. Retired call IDs are bounded
 * tombstones; no proof survives denied access or registration revocation. */
export function make(): FrontierContract.ResidencyTracker {
  let active: Active | undefined
  const clear = () => { active = undefined }
  const capture: FrontierContract.ResidencyTracker["capture"] = (value) => {
    const cut = cutOf(value)
    if (!cut) { clear(); return () => {} }
    if (!active || !sameOwner(active.cut, cut)) active = { cut, slots: new Map() }
    const owner = active
    return (value) => {
      if (active !== owner) return
      const proof = proofOf(value, cut)
      if (!proof) return
      if (owner.slots.has(proof.callID)) {
        if (owner.slots.get(proof.callID) !== undefined) owner.slots.set(proof.callID, "ambiguous")
        return
      }
      if (owner.slots.size < MAX_RECEIPTS) owner.slots.set(proof.callID, { cut, proof })
    }
  }
  const observe: FrontierContract.ResidencyTracker["observe"] = (input) => Effect.gen(function* () {
    const cut = cutOf(input.cut)
    const owner = active
    if (!cut || !owner || !sameOwner(owner.cut, cut)) { clear(); return empty() }
    const scope = yield* currentScope(input, cut)
    if (!scope || active !== owner) { if (active === owner) clear(); return empty() }
    const result = empty()
    type Eligible = Exclude<Slot, string | undefined>
    type Positive = "originalVisible" | "projectionVisible" | "referenceVisible" | "masked"
    const pending: Array<{ callID: string; slot: Eligible; kind: Positive }> = []
    // A live check may observe a registration change while another receipt is
    // being checked. Permanently retire *all* proofs of the displaced token.
    const checkRegistration = () => {
      const current = input.currentReadRegistration?.()
      for (const [id, slot] of owner.slots)
        if (slot && slot !== "ambiguous" && (slot.proof.registration !== current || !FrontierRead.canonical(current)))
          owner.slots.set(id, undefined)
    }
    const live = (id: string, slot: Eligible) => {
      checkRegistration()
      return active === owner && owner.slots.get(id) === slot
    }
    const retire = (id: string) => { owner.slots.set(id, undefined); result.accessUnavailable++ }
    const policy = { sessionID: SessionSchema.ID.make(cut.sessionID), agent: AgentV2.ID.make(cut.agentID),
      action: "read", save: [] }
    const evaluate = (resources: string[], source?: { type: "tool"; messageID: SessionMessage.ID; callID: string }) =>
      input.permissions.evaluate({ ...policy, resources, ...(source ? { source } : {}) })
        .pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed("deny" as const)))
    for (const [callID, slot] of [...owner.slots]) {
      if (!slot) continue
      if (active !== owner) return empty()
      result.issued++
      if (slot === "ambiguous") { owner.slots.set(callID, undefined); result.unknown++; continue }
      const proof = slot.proof
      if (!live(callID, slot)) { retire(callID); continue }
      const row = yield* journal(input.db, slot)
      if (!live(callID, slot)) { retire(callID); continue }
      if (!row) { owner.slots.set(callID, undefined); result.unknown++; continue }
      if (scope.checkpoint >= row.seq) { owner.slots.set(callID, undefined); result.notVisible++; continue }
      // First profile: a saved-only grant is insufficient for a positive
      // residency claim. Require the existing configured rules to permit
      // this exact resource as well as the fresh live evaluator.
      if (PermissionV2.evaluate("read", proof.resource, input.configuredRules).effect !== "allow") {
        retire(callID)
        continue
      }
      const access = yield* evaluate([proof.resource], { type: "tool",
        messageID: SessionMessage.ID.make(proof.assistantMessageID), callID: proof.callID })
      if (!live(callID, slot) || access !== "allow") { retire(callID); continue }
      const visible = inspectWire(input.wire, { assistantMessageID: proof.assistantMessageID, callID: proof.callID, tool: "read" })
      if (visible.kind === "invalid") { result.unknown++; continue }
      const digest = visible.kind === "matched" ? FrontierRead.resultDigest(visible.result) : undefined
      if (visible.kind === "absent" || !digest || digest.bytes !== proof.resultBytes || digest.sha256 !== proof.resultSHA256) {
        // Known masking is only a possible classification of an original
        // receipt; membership cannot certify a projection/reference/unknown.
        if (proof.kind === "original" && input.maskedResult) pending.push({ callID, slot, kind: "masked" })
        else result.notVisible++
        continue
      }
      const kind = proof.kind === "original" ? "originalVisible" : proof.kind === "projection" ? "projectionVisible"
        : proof.kind === "reference" ? "referenceVisible" : undefined
      if (kind) pending.push({ callID, slot, kind })
      else result.unknown++
    }
    const fresh = yield* currentScope(input, cut)
    if (!fresh || active !== owner || fresh.checkpoint !== scope.checkpoint) {
      if (active === owner) clear()
      return empty()
    }
    checkRegistration()
    const candidates = pending.filter(({ callID, slot }) => {
      if (owner.slots.get(callID) === slot) return true
      retire(callID)
      return false
    })
    if (candidates.length) {
      // One final coherent policy observation of all still eligible resources.
      // The aggregate is not an invocation, so no tool-call source is forged.
      const access = yield* evaluate([...new Set(candidates.map(({ slot }) => slot.proof.resource))])
      checkRegistration()
      const final = yield* currentScope(input, cut)
      if (!final || active !== owner || final.checkpoint !== fresh.checkpoint) {
        if (active === owner) clear()
        return empty()
      }
      checkRegistration()
      for (const { callID, slot, kind } of candidates) {
        if (access !== "allow" || owner.slots.get(callID) !== slot ||
          PermissionV2.evaluate("read", slot.proof.resource, input.configuredRules).effect !== "allow") {
          retire(callID)
          continue
        }
        if (kind === "masked") {
          result.notVisible++
          if (input.maskedResult?.(callID) === true) result.knownMasked++
        } else result[kind]++
      }
    }
    return result
  }).pipe(Effect.catchCauseIf((cause) => !Cause.hasInterrupts(cause), () => Effect.sync(() => { clear(); return empty() })))
  return { capture, observe, clear }
}

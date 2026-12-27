export * as SessionWorkingMemoryHost from "./working-memory-host"

import { eq, sql } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"
import { Permission } from "@orchestra/schema/permission"
import { SessionSubagentModels } from "@orchestra/schema/session-subagent-models"
import { Snapshot } from "../system-context/algebra"
import type { Database } from "../database/database"
import { EventV2 } from "../event"
import { SessionEvent } from "./event"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionScope } from "./scope"
import { SessionTable } from "./sql"
import { anchorState, physicalAnchor, pointer, type Pointer, checkpointFits } from "./working-memory-anchor"
import { ownerReceipt as ownedInput, opaqueLegacyOwner as legacyInput, toolReceipt as nativeTool, providerToolReceipt as providerTool, recheckGovernedChild as recheckChild, recheckTaskChild as recheckSelectedChild, type GovernedChildBinding, type TaskChildIdentity } from "./working-memory-receipts"
import { closureReceipt as nativeClosure } from "./working-memory-closures"
import { delegationReceipt as nativeDelegation } from "./working-memory-delegations"
import { WorkingMemoryView } from "./working-memory-view"
import { workingMemoryMalformedSequenceIndex, workingMemoryMalformedSequencePredicate } from "./working-memory-fence"
import { type Db, type ReadBudget, type Limits, type Locator, type Row, type Range, RAW_LIMITS, MARKER_LIMITS, boundedRows, locator, rangeRows, retainedRows, refused, safeInteger, signed, utf8Bytes } from "./working-memory-rows"

export { Refusal, RAW_LIMITS } from "./working-memory-rows"
export type { Limits, ReadBudget, Locator, Row, Range } from "./working-memory-rows"
export type { Anchor, Pointer } from "./working-memory-anchor"

type Native = { id: string; projectID: string; workspaceID: string | null; directory: string; parentID: string | null;
  agent: string | null; model: string | null; metadata: string | null; permission: string | null; revert: string | null;
  archived: number | null; subagentModels: string | null }
type Attempt = { id: string; phase: string; terminal: number; step: number; reason: string | null }
const decodeMetadata = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))
const decodePermission = Schema.decodeUnknownOption(Schema.fromJsonString(Permission.SessionRuleset))
const decodeSessionScope = Schema.decodeUnknownOption(SessionScope.State)
const decodeScope = Schema.decodeUnknownOption(SessionWorkingMemory.Scope)
const decodeSubagentModels = Schema.decodeUnknownOption(Schema.fromJsonString(SessionSubagentModels.Policy))
const decodeEpoch = Schema.decodeUnknownOption(Schema.fromJsonString(Snapshot))

export const range = (db: Db, sessionID: string, input: Range, budget?: ReadBudget) =>
  db.transaction((tx) => rangeRows(tx, sessionID, input, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
export const retained = (db: Db, sessionID: string, locators: readonly Locator[], limits: Limits, budget?: ReadBudget) =>
  db.transaction((tx) => retainedRows(tx, sessionID, locators, limits, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
/** Cheap single indexed local-revision/pointer snapshot for an already validated cache entry. */
export const fence = (db: Db, sessionID: string) => pointer(db, sessionID)
export const anchor = (db: Db, sessionID: string) => db.transaction((tx) => anchorState(tx, sessionID)).pipe(Effect.catchTag("SqlError", Effect.die))
/** Model-facing marker class, including genuine old plain revert and
 * typed-inactive refusal semantics; no marker payload is returned. */
export const markerKind = (db: Db, sessionID: string) =>
  db.transaction((tx) => WorkingMemoryView.classify(tx, sessionID)).pipe(
    Effect.catchTag("SqlError", Effect.die), Effect.map((marker) => marker.kind))

/** Rare terminal cleanup/recovery receipt, not checkpoint activation.
 * With an actual Started, exactly one matching durable terminal wins even
 * if the projected pointer was subsequently invalidated. Ambiguous or
 * malformed events never authorize a second terminal. No payload crosses SQL. */
export const compactionLifecycle = Effect.fnUntraced(function* (db: Db, sessionID: string, messageID: string, reason: "auto" | "manual") {
  if (!locator(sessionID) || !locator(messageID)) return yield* refused("invalid-request")
  const valid = sql`case when length(cast(data as blob)) <= ${MARKER_LIMITS.bytes} then json_valid(data) else 0 end`
  const json = (path: string) => sql`case when ${valid} then json_extract(data, ${"$." + path}) end`
  const small = (value: ReturnType<typeof sql>) => sql`case when length(cast(${value} as blob)) <= 160 then ${value} end`
  const rows = yield* boundedRows<{ id: string; seq: number; type: string; sessionID: string; messageID: string; reason: string; valid: number }>(db,
    sql`${small(sql`id`)} as id, ${safeInteger(sql`seq`)} as seq, ${small(sql`type`)} as type,
      ${small(json("sessionID"))} as sessionID, ${small(json("messageID"))} as messageID, ${small(json("reason"))} as reason,
      case when ${valid} then case when json_type(data,'$.timestamp') = 'integer' and (
        type = 'session.next.compaction.started.1'
        or (type = 'session.next.compaction.failed.1' and json_type(data,'$.error') = 'object')
        or (type in ('session.next.compaction.ended.1','session.next.compaction.ended.2')
          and json_type(data,'$.text') = 'text' and json_type(data,'$.recent') = 'text'))
        then 1 else 0 end else 0 end as valid`,
    sql`from event indexed by event_aggregate_type_seq_idx where aggregate_id = ${sessionID}
      and (type glob 'session.next.compaction.started.*' or type glob 'session.next.compaction.ended.*' or type glob 'session.next.compaction.failed.*')
      and case when ${valid} then json_extract(data,'$.messageID') = ${messageID}
        or json_type(data,'$.messageID') is not 'text' else 1 end order by seq`,
    sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`type`)} + 512`, { rows: 2, bytes: 2048 })
  if (!rows.length) return { kind: "none" } as const
  if (rows.some((row) => !locator(row.id) || !signed(row.seq) || row.seq < 0 || row.valid !== 1 ||
    row.sessionID !== sessionID || row.messageID !== messageID || row.reason !== reason) ||
    rows[0].type !== "session.next.compaction.started.1") return yield* refused("invalid-anchor")
  if (rows.length === 1) return { kind: "started" } as const
  const terminal = rows[1]
  if (terminal.seq <= rows[0].seq || terminal.type !== "session.next.compaction.failed.1" &&
    terminal.type !== "session.next.compaction.ended.1" && terminal.type !== "session.next.compaction.ended.2")
    return yield* refused("invalid-anchor")
  return { kind: "terminal", eventID: terminal.id, seq: terminal.seq,
    typed: terminal.type === "session.next.compaction.ended.2" } as const
})

/** Only explicit authorized legacy transcript queries use this scoped list.
 * The caller holds the same read transaction as its transcript; typed and
 * stripped/unknown markers never become original history evidence. */
export const legacySummaryIDs = Effect.fnUntraced(function* (db: Db, sessionID: string) {
  if (!locator(sessionID)) return yield* refused("invalid-request")
  const rows = yield* boundedRows<{ id: string }>(db, sql`m.id`,
    sql`from session_message m indexed by session_message_session_type_seq_idx
      left join event e on e.aggregate_id = m.session_id and e.seq = m.seq
      where m.session_id = ${sessionID} and m.type = 'compaction'
        and typeof(m.seq) = 'integer' and m.seq between -9007199254740991 and 9007199254740991
        and case when length(cast(m.data as blob)) <= ${MARKER_LIMITS.bytes} and json_valid(m.data)
        then json_type(m.data,'$.workingMemory') is null and (m.seq < 0 or (
          e.type = 'session.next.compaction.ended.1' and case when length(cast(e.data as blob)) <= ${MARKER_LIMITS.bytes} and json_valid(e.data) then
            json_extract(e.data,'$.sessionID') = m.session_id and json_extract(e.data,'$.messageID') = m.id
            and json_type(e.data,'$.workingMemory') is null
            and json_extract(e.data,'$.text') = json_extract(m.data,'$.summary')
            and json_extract(e.data,'$.recent') = json_extract(m.data,'$.recent')
            and json_extract(e.data,'$.reason') = json_extract(m.data,'$.reason')
            and json_extract(e.data,'$.timestamp') = json_extract(m.data,'$.time.created')
          else 0 end)) else 0 end`, utf8Bytes(sql`m.id`), { rows: RAW_LIMITS.rows, bytes: RAW_LIMITS.rows * 160 })
  if (rows.some((row) => !locator(row.id))) return yield* refused("invalid-row")
  return rows.map((row) => row.id)
})
export const ownerReceipt = (db: Db, sessionID: string, inputID: string, budget?: ReadBudget) =>
  db.transaction((tx) => ownedInput(tx, sessionID, inputID, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
export const toolReceipt = (db: Db, sessionID: string, messageID: string, callID: string, name: string, budget?: ReadBudget) =>
  db.transaction((tx) => nativeTool(tx, sessionID, messageID, callID, name, budget)).pipe(Effect.catchTag("SqlError", Effect.die))

export const opaqueLegacyOwner = (db: Db, sessionID: string, inputID: string, budget?: ReadBudget) =>
  db.transaction((tx) => legacyInput(tx, sessionID, inputID, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
export const delegationReceipt = (db: Db, parentID: string, projectID: string, taskID: string, member: string, budget?: ReadBudget) =>
  db.transaction((tx) => nativeDelegation(tx, parentID, projectID, taskID, member, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
export type { GovernedChildBinding, TaskChildIdentity }
export const recheckGovernedChild = (db: Db, binding: GovernedChildBinding, budget: ReadBudget) =>
  db.transaction((tx) => recheckChild(tx, binding, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
export const recheckTaskChild = (db: Db, identity: TaskChildIdentity, causal: readonly GovernedChildBinding[], budget: ReadBudget) =>
  db.transaction((tx) => recheckSelectedChild(tx, identity, causal, budget)).pipe(Effect.catchTag("SqlError", Effect.die))

export const closureReceipt = (db: Db, sessionID: string, messageID: string, budget?: ReadBudget) =>
  db.transaction((tx) => nativeClosure(tx, sessionID, messageID, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
export const providerToolReceipt = (db: Db, sessionID: string, messageID: string, callID: string, name: string, budget?: ReadBudget) =>
  db.transaction((tx) => providerTool(tx, sessionID, messageID, callID, name, budget)).pipe(Effect.catchTag("SqlError", Effect.die))

// Scoped placement, current native owner, permission metadata, epoch and attempt are one consistent
// capture. This is a read of persisted host facts, not a permission decision or producer invocation.
const captureScope = Effect.fnUntraced(function* (db: Db, sessionID: string, resolvedAgentID?: string, budget: ReadBudget = { ...RAW_LIMITS }) {
  const before = { ...budget }
  if (!locator(sessionID)) return yield* refused("invalid-request")
  const found = yield* boundedRows<Native>(db,
    sql`id, project_id as projectID, workspace_id as workspaceID, directory, parent_id as parentID,
      agent, model, metadata, permission, revert, ${safeInteger(sql`time_archived`)} as archived, subagent_models as subagentModels`,
    sql`from session where id = ${sessionID}`,
    sql.join(["id","project_id","workspace_id","directory","parent_id","agent","model","metadata","permission","revert","subagent_models"].map((column) =>
      utf8Bytes(sql.raw(column))), sql` + `), { rows: 1, bytes: 512 * 1024 }, budget)
  const session = found[0]
  const selectedAgent = session?.agent ?? resolvedAgentID
  if (!session || !locator(selectedAgent) || resolvedAgentID !== undefined && resolvedAgentID !== selectedAgent ||
    !locator(session.projectID) || session.archived !== null ||
    session.workspaceID !== null && !locator(session.workspaceID) ||
    session.parentID !== null && !locator(session.parentID) || !session.directory ||
    session.revert !== null) return yield* refused("invalid-scope")
  // Drizzle's directory codec converts normalized storage separators/drive letters to native placement.
  const directoryBytes = Buffer.byteLength(session.directory, "utf8")
  if (budget.rows < 1 || budget.bytes < directoryBytes) return yield* refused("limit-exceeded")
  budget.rows--
  budget.bytes -= directoryBytes
  const native = yield* db.select({ directory: SessionTable.directory }).from(SessionTable)
    .where(eq(SessionTable.id, SessionSchema.ID.make(sessionID))).get().pipe(Effect.orDie)
  const placement = yield* db.get<{ valid: number }>(sql`
    select exists(select 1 from project where id = ${session.projectID})
      and (${session.workspaceID} is null or exists(select 1 from workspace where id = ${session.workspaceID}
        and project_id = ${session.projectID})) as valid`).pipe(Effect.orDie)
  const scope = native && Option.getOrUndefined(decodeScope({ agentID: selectedAgent, projectID: session.projectID,
    location: { directory: native.directory, ...(session.workspaceID === null ? {} : { workspaceID: session.workspaceID }) } }))
  if (!scope || placement?.valid !== 1) return yield* refused("invalid-scope")
  const metadata = session.metadata === null ? {} : Option.getOrUndefined(decodeMetadata(session.metadata))
  const permission = session.permission === null ? [] : Option.getOrUndefined(decodePermission(session.permission))
  if (!metadata || !permission || session.subagentModels !== null && Option.isNone(decodeSubagentModels(session.subagentModels)))
    return yield* refused("invalid-scope")
  const scoped = metadata[SessionScope.KEY] === undefined ? undefined : Option.getOrUndefined(decodeSessionScope(metadata[SessionScope.KEY]))
  if (metadata[SessionScope.KEY] !== undefined && scoped === undefined) return yield* refused("invalid-scope")
  const latest = yield* db.get<{ id: string | null; seq: number }>(sql`
    select case when length(cast(id as blob)) <= 160 then id else null end as id, ${safeInteger(sql`promoted_seq`)} as seq
      from session_input where session_id = ${sessionID} and promoted_seq is not null order by promoted_seq desc limit 1`).pipe(Effect.orDie)
  const direct = yield* db.get<{ id: string | null; seq: number }>(sql`
    select case when length(cast(id as blob)) <= 160 then id else null end as id, ${safeInteger(sql`seq`)} as seq from session_message
      where session_id = ${sessionID} and type = 'user' order by session_message.seq desc limit 1`).pipe(Effect.orDie)
  if (!latest || !locator(latest.id) || !signed(latest.seq) || latest.seq < 0 ||
    direct?.id !== latest.id || direct.seq !== latest.seq) return yield* refused("invalid-owner")
  const current = yield* ownedInput(db, sessionID, latest.id, budget)
  const epochs = yield* boundedRows<{ seq: number; baseline: string; snapshot: string }>(db,
    sql`${safeInteger(sql`baseline_seq`)} as seq, baseline, snapshot`,
    sql`from session_context_epoch where session_id = ${sessionID}`,
    sql`${utf8Bytes(sql`baseline`)} + ${utf8Bytes(sql`snapshot`)}`, { rows: 1, bytes: 4 * 1024 * 1024 }, budget)
  const epoch = epochs[0]
  if (!epoch || !signed(epoch.seq) || typeof epoch.baseline !== "string" || Option.isNone(decodeEpoch(epoch.snapshot)))
    return yield* refused("invalid-scope")
  const pending = yield* db.get<{ pending: number }>(sql`select exists(select 1 from session_input where session_id = ${sessionID}
    and promoted_seq is null and delivery = 'steer') as pending`).pipe(Effect.orDie)
  if (!pending || pending.pending !== 0 && pending.pending !== 1) return yield* refused("invalid-scope")
  const attempts = yield* boundedRows<Attempt>(db, sql`a.id, a.phase, ${safeInteger(sql`a.terminal`)} as terminal, ${safeInteger(sql`a.step`)} as step, a.reason`,
    sql`from session_execution_state s join session_execution_attempt a on a.id = s.attempt_id and a.session_id = s.session_id
      where s.session_id = ${sessionID}`,
    sql`${utf8Bytes(sql`a.id`)} + ${utf8Bytes(sql`a.phase`)} + ${utf8Bytes(sql`a.reason`)}`, { rows: 1, bytes: 64 * 1024 }, budget)
  const attempt = attempts[0]
  const state = yield* db.get<{ bound: number }>(sql`select exists(select 1 from session_execution_state where session_id = ${sessionID}
    and attempt_id is not null) as bound`).pipe(Effect.orDie)
  if (!state || state.bound !== 0 && state.bound !== 1) return yield* refused("invalid-scope")
  if (state.bound === 1 && (!attempt || !locator(attempt.id) || !signed(attempt.step) ||
    !["preparing","dispatching","settled","held","resolved"].includes(attempt.phase) ||
    attempt.terminal !== 0 && attempt.terminal !== 1)) return yield* refused("invalid-scope")
  const local = yield* anchorState(db, sessionID, budget)
  if (local.anchor.kind === "bound" && !isDeepStrictEqual(local.anchor.checkpoint.scope, scope)) return yield* refused("invalid-anchor")
  return { sessionID, scope, readCost: { rows: before.rows - budget.rows, bytes: before.bytes - budget.bytes }, revision: local.revision, current, epochSeq: epoch.seq, epoch, pendingSteer: pending?.pending === 1,
    anchor: local.anchor, attempt, permission, scoped, placement: { parentID: session.parentID, storedAgent: session.agent, model: session.model,
      directory: session.directory, subagentModels: session.subagentModels } }
})

// When no seat is persisted, the trusted native caller supplies its actual resolved seat (never a guessed default).
export const scope = (db: Db, sessionID: string, resolvedAgentID?: string, budget?: ReadBudget) => db.transaction((tx) => captureScope(tx, sessionID, resolvedAgentID, budget)).pipe(Effect.catchTag("SqlError", Effect.die))
export type Capture = Effect.Success<ReturnType<typeof scope>>

/** Candidate selection has no model authority. Transfer only bounded scalar
 * physical suffix metadata; prepareNativeWorkingMemory still reads and
 * proves the complete actual prefix, including every unresolved row. */
export const candidates = Effect.fnUntraced(function* (db: Db, capture: Capture, budget: ReadBudget) {
  const sessionID = capture.sessionID
  const after = capture.anchor.kind === "bound" ? capture.anchor.pointer.cutSeq : null
  const malformed = yield* db.get<{ found: number }>(sql`select exists(select 1 from session_message m indexed by
    ${sql.raw(workingMemoryMalformedSequenceIndex)} where m.session_id = ${sessionID}
      and ${sql.raw(workingMemoryMalformedSequencePredicate("m"))}) as found`).pipe(Effect.orDie)
  if (malformed?.found !== 0) return yield* refused("invalid-row")
  // Scalar metadata and subsequent raw evidence must share the budget.
  // Scan only a bounded ascending physical prefix; a longer remaining
  // lifetime cannot prevent selecting an earlier complete cut.
  const limit = Math.floor(budget.rows / 3)
  if (limit < 1 || budget.bytes <= 0) return yield* refused("limit-exceeded")
  const rowBytes = sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`session_id`)} + ${utf8Bytes(sql`type`)} + ${utf8Bytes(sql`data`)}`
  const relation = sql`from (select id, seq, type, ${rowBytes} as bytes from session_message indexed by
    session_message_session_seq_idx where session_id = ${sessionID} ${after === null ? sql`` : sql`and seq > ${after}`}
    order by seq limit ${limit})`
  const metadata = yield* boundedRows<{ id: string; seq: number; type: string; bytes: number }>(db,
    sql`case when ${utf8Bytes(sql`id`)} <= 160 then id end as id, ${safeInteger(sql`seq`)} as seq,
      case when ${utf8Bytes(sql`type`)} <= 32 then type end as type, bytes`,
    sql`${relation} order by seq`, sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`type`)} + 16`, RAW_LIMITS, budget)
  if (metadata.some((row, i) => !locator(row.id) || typeof row.type !== "string" || !signed(row.seq) || !signed(row.bytes)
    || row.bytes < 0 || i > 0 && metadata[i-1].seq >= row.seq)) return yield* refused("invalid-row")
  // Only inspect JSON for locators in the prefix whose *combined*
  // raw extent fits the remaining source budget. A large later row cannot
  // force parsing all historical output or make an earlier cut unavailable.
  let extent = 0
  const inspectedIDs: string[] = []
  for (const row of metadata) {
    extent += row.bytes
    if (extent > budget.bytes) break
    inspectedIDs.push(row.id)
  }
  type Hints = { id: string; closed: number; blocked: number; tools: number; tailChars: number }
  const hints = new Map<string, Hints>()
  const textLength = (path: string) => sql`coalesce(length(json_extract(data, ${path})),0)`
  for (let offset = 0; offset < inspectedIDs.length; offset += 256) {
    const ids = inspectedIDs.slice(offset, offset + 256)
    const inspected = yield* boundedRows<Hints>(db,
      sql`id,
        case when json_valid(data) and type = 'assistant' and seq >= 0 then case when json_type(data,'$.time.completed') = 'integer'
          and json_type(data,'$.content') = 'array' and exists(select 1 from json_each(data,'$.content') as part where case
            when json_valid(part.value) and part.type = 'object' then
              (json_extract(part.value,'$.type') = 'text' and length(trim(json_extract(part.value,'$.text'), char(9) || char(10) || char(13) || ' ')) > 0)
              or (json_extract(part.value,'$.type') = 'tool' and coalesce(json_extract(part.value,'$.provider.executed'),0) = 0
                and json_extract(part.value,'$.state.status') in ('completed','error')
                and json_type(part.value,'$.state.content') = 'array' and json_array_length(part.value,'$.state.content') <= 1
                and not exists(select 1 from json_each(part.value,'$.state.content') as item where case when item.type = 'object' then json_extract(item.value,'$.type') is not 'text' else 1 end)
                and (json_extract(part.value,'$.state.status') = 'error' or json_type(part.value,'$.state.attachments') is null
                  or json_array_length(part.value,'$.state.attachments') = 0))
            else 0 end) then 1 else 0 end else 0 end as closed,
        case when json_valid(data) then case
          when type in ('assistant','shell') and json_type(data,'$.time.completed') is null then 1
          when type = 'assistant' and exists(select 1 from json_each(data,'$.content') as part where case
            when part.type = 'object' then json_extract(part.value,'$.type') = 'tool' and
              json_extract(part.value,'$.state.status') in ('pending','running') else 0 end) then 1
          else 0 end else 0 end as blocked,
        case when json_valid(data) and type = 'assistant' then
          (select count(*) from json_each(data,'$.content') as part where case when part.type = 'object'
            then json_extract(part.value,'$.type') = 'tool' else 0 end) else 0 end as tools,
        case when json_valid(data) then case
          when type in ('user','system','synthetic') then ${textLength("$.text")}
          when type = 'shell' then ${textLength("$.command")} + min(2000,${textLength("$.output")})
          when type = 'assistant' then (select coalesce(sum(case when part.type = 'object' then case
            when json_extract(part.value,'$.type') in ('text','reasoning') then coalesce(length(json_extract(part.value,'$.text')),0)
            when json_extract(part.value,'$.type') = 'tool' then coalesce(length(json_extract(part.value,'$.state.input')),0) +
              coalesce(length(json_extract(part.value,'$.state.error.message')),0) +
              min(2000,(select coalesce(sum(case when item.type = 'object' then case when json_extract(item.value,'$.type') = 'text'
                then coalesce(length(json_extract(item.value,'$.text')),0) else 0 end else 0 end),0)
                from json_each(part.value,'$.state.content') as item))
            else 0 end else 0 end),0) from json_each(data,'$.content') as part)
          else 0 end else 0 end as tailChars`,
      sql`from session_message where session_id = ${sessionID} and id in (${sql.join(ids.map((id) => sql`${id}`), sql`,`)})`,
      sql`${utf8Bytes(sql`id`)} + 32`, RAW_LIMITS, budget)
    if (inspected.length !== ids.length || inspected.some((row) => !ids.includes(row.id) || row.closed !== 0 && row.closed !== 1 || row.blocked !== 0 && row.blocked !== 1 ||
      !signed(row.tools) || row.tools < 0 || !signed(row.tailChars) || row.tailChars < 0))
      return yield* refused("invalid-row")
    for (const row of inspected) hints.set(row.id, row)
  }
  // No uninspected later data is counted as visible retained tail, nor can
  // it become a cut. Estimate only; actual closure/receipt proof is separate.
  const rows = metadata.map((row) => ({ ...row, closed: hints.get(row.id)?.closed ?? 0,
    blocked: hints.get(row.id)?.blocked ?? 0, tools: hints.get(row.id)?.tools ?? 0, tailChars: hints.get(row.id)?.tailChars ?? 0 }))
  return rows
})

export type OwnerReceipt = Effect.Success<ReturnType<typeof ownerReceipt>>
export type ToolReceipt = Effect.Success<ReturnType<typeof toolReceipt>>
export type LegacyOwnerReceipt = Effect.Success<ReturnType<typeof opaqueLegacyOwner>>
export type DelegationReceipt = Effect.Success<ReturnType<typeof delegationReceipt>>
export type ClosureReceipt = Effect.Success<ReturnType<typeof closureReceipt>>
export type ProviderToolReceipt = Effect.Success<ReturnType<typeof providerToolReceipt>>
export type CommitInput = {
  readonly capture: Capture
  readonly fresh: { readonly range: Range; readonly rows: readonly Row[] }
  readonly retained: { readonly locators: readonly Locator[]; readonly limits: Limits; readonly rows: readonly Row[] }
  /** The suffix is never evidence, but its ordinal count must remain physical and exact. */
  readonly suffix?: { readonly range: Range; readonly rows: readonly Row[] }
  readonly sourceLimits?: Limits
  readonly legacyOwners?: readonly LegacyOwnerReceipt[]
  readonly owners: readonly OwnerReceipt[]
  readonly tools: readonly ToolReceipt[]
  readonly delegations: readonly DelegationReceipt[]
  /** Native adapter supplies every actual positive assistant/shell closure and
   * provider tool terminal; storage-only fixture inputs exercise custody shape. */
  readonly closures?: readonly ClosureReceipt[]
  readonly providerTools?: readonly ProviderToolReceipt[]
  readonly checkpoint: SessionWorkingMemory.Checkpoint
  readonly render: string
  readonly reason: "auto" | "manual"
  readonly messageID?: SessionMessage.ID
}

function artifactRefs(artifact: SessionWorkingMemory.Artifact) {
  const exact = (item: SessionWorkingMemory.Item) => Object.values(item.exact).flatMap((location) => location ? [location.source] : [])
  return [artifact.owner, ...artifact.items.flatMap((item) => [...item.src, ...exact(item)]), ...artifact.now.src,
    ...artifact.retired.flatMap((item) => [...item.src, ...(item.quote ? [item.quote.source] : [])]), ...artifact.proofRefs]
}

function locatorsMatch(artifact: SessionWorkingMemory.Artifact, available: readonly Row[], current: OwnerReceipt,
  owners: readonly OwnerReceipt[], tools: readonly ToolReceipt[]) {
  const rows = new Map(available.map((row) => [row.id, row]))
  const direct = new Map([current, ...owners].map((receipt) => [receipt.id, receipt]))
  const native = new Map(tools.map((receipt) => [JSON.stringify([receipt.row.id, receipt.call.id]), receipt]))
  return artifactRefs(artifact).every((ref) => {
    const row = rows.get(ref.messageID)
    if (!row || row.sessionID !== artifact.sessionID || ref.sessionID !== row.sessionID || ref.seq !== row.seq) return false
    if (ref.kind === "human" || ref.kind === "delegator") {
      const owner = direct.get(ref.messageID)
      return ref.partID === undefined && row.decoded.type === "user" && ref.status === "closed" &&
        owner?.id === ref.messageID && owner.seq === ref.seq && owner.kind === ref.kind
    }
    if (ref.kind === "tool" || ref.kind === "answer") {
      const receipt = native.get(JSON.stringify([ref.messageID, ref.partID]))
      if (!ref.partID || !receipt || row.decoded.type !== "assistant" || receipt.row.seq !== ref.seq) return false
      const parts = row.decoded.content.filter((part) => part.id === ref.partID)
      if (parts.length !== 1 || parts[0].type !== "tool" || !isDeepStrictEqual(parts[0], receipt.call)) return false
      if (ref.reservedAnswerAlias !== undefined && (receipt.call.name !== "question" ||
        receipt.call.state.status !== "completed" || receipt.answer !== undefined)) return false
      return ref.kind === "answer" ? ref.status === "closed" && receipt.call.name === "question" &&
        receipt.call.state.status === "completed" && receipt.answer !== undefined
        : ref.status === receipt.call.state.status
    }
    if (ref.kind === "assistant") {
      if (ref.status !== "closed" || row.decoded.type !== "assistant" || row.decoded.time.completed === undefined) return false
      if (ref.partID === undefined) return row.decoded.content.some((part) => part.type === "text" && part.text.trim().length > 0)
      const parts = row.decoded.content.filter((part) => part.id === ref.partID)
      return parts.length === 1 && parts[0].type === "text" && parts[0].text.trim().length > 0
    }
    // Noncitable carriers are still physical custody, not proof of an owner or a native settlement.
    if (ref.alias !== undefined) return false
    if (ref.kind === "system" || ref.kind === "synthetic") return row.decoded.type === ref.kind
    return ref.kind === "other"
  })
}

const rowSize = (row: Row) => [row.id, row.sessionID, row.type, row.data].reduce((total, data) => total + Buffer.byteLength(data, "utf8"), 0)
const bytes = (value: string | null | undefined) => value == null ? 0 : Buffer.byteLength(value, "utf8")
type CustodyInput = Omit<CommitInput, "checkpoint" | "render" | "reason" | "messageID">
function captureLimits(input: CustodyInput) {
  const freshBytes = input.fresh.rows.reduce((sum, row) => sum + rowSize(row), 0)
  const retainedBytes = input.retained.rows.reduce((sum, row) => sum + rowSize(row), 0)
  const suffixBytes = input.suffix?.rows.reduce((sum, row) => sum + rowSize(row), 0) ?? 0
  const ownerBytes = input.owners.reduce((sum, owner) => sum + rowSize(owner.row) + bytes(owner.input.prompt) +
    bytes(owner.input.context) + bytes(owner.admitted.data) + bytes(owner.promoted.data) + bytes(JSON.stringify(owner.parent)), 0)
  const toolBytes = input.tools.reduce((sum, tool) => sum + rowSize(tool.row) + bytes(tool.called.data) + bytes(tool.terminal.data) +
    bytes(tool.journal.evidence), 0)
  if (input.fresh.rows.length + input.retained.rows.length + (input.suffix?.rows.length ?? 0) > RAW_LIMITS.rows ||
    input.owners.length + input.tools.length + input.delegations.length + (input.legacyOwners?.length ?? 0) +
    (input.closures?.length ?? 0) + (input.providerTools?.length ?? 0) > RAW_LIMITS.rows ||
    freshBytes + retainedBytes + suffixBytes > RAW_LIMITS.bytes || ownerBytes + toolBytes > RAW_LIMITS.bytes ||
    new Set([...input.owners, ...(input.legacyOwners ?? [])].map((owner) => owner.id)).size !== input.owners.length + (input.legacyOwners?.length ?? 0) ||
    new Set(input.delegations.map((item) => item.taskID)).size !== input.delegations.length ||
    new Set([...input.tools, ...(input.providerTools ?? [])].map((tool) => JSON.stringify([tool.row.id, tool.call.id]))).size !==
      input.tools.length + (input.providerTools?.length ?? 0) ||
    new Set((input.closures ?? []).map((closure) => closure.row.id)).size !== (input.closures?.length ?? 0)) return
  // Tighten the re-read budget to the previously captured extent; a grown record is refused
  // before re-materialization. Empty retained captures need a positive API limit but return no rows.
  return {
    suffix: input.suffix ? { rows: Math.min(input.suffix.range.limits.rows, Math.max(1, input.suffix.rows.length)),
      bytes: Math.min(input.suffix.range.limits.bytes, Math.max(1, suffixBytes)) } : undefined,
    fresh: { rows: Math.min(input.fresh.range.limits.rows, Math.max(1, input.fresh.rows.length)),
      bytes: Math.min(input.fresh.range.limits.bytes, Math.max(1, freshBytes)) },
    retained: { rows: Math.min(input.retained.limits.rows, Math.max(1, input.retained.rows.length)),
      bytes: Math.min(input.retained.limits.bytes, Math.max(1, retainedBytes)) },
  }
}

// Each already-captured receipt can consume no more than its actual prior
// preflight extent, and all rereads share the remaining capture budget.
const exactReceipt = Effect.fnUntraced(function* <A extends { readCost: Limits }>(
  receipt: A, available: ReadBudget, read: (limit: ReadBudget) => Effect.Effect<A, import("./working-memory-rows").Refusal>,
) {
  if (!signed(receipt.readCost.rows) || receipt.readCost.rows < 0 ||
    !signed(receipt.readCost.bytes) || receipt.readCost.bytes < 0 ||
    receipt.readCost.rows > available.rows || receipt.readCost.bytes > available.bytes) return yield* refused("limit-exceeded")
  const within = { ...receipt.readCost }
  const actual = yield* read(within)
  if (!isDeepStrictEqual(receipt, actual)) return yield* refused("stale-capture")
  available.rows -= receipt.readCost.rows - within.rows
  available.bytes -= receipt.readCost.bytes - within.bytes
})
const recheckSources = Effect.fnUntraced(function* (db: Db, actual: Capture, input: CustodyInput, limits: NonNullable<ReturnType<typeof captureLimits>>, budget: ReadBudget) {
  const fresh = yield* rangeRows(db, actual.sessionID, { ...input.fresh.range, limits: limits.fresh }, budget)
  const old = yield* retainedRows(db, actual.sessionID, input.retained.locators, limits.retained, budget)
  if (!isDeepStrictEqual(fresh, input.fresh.rows) || !isDeepStrictEqual(old, input.retained.rows))
    return yield* refused("stale-capture")
  const suffix = input.suffix ? yield* rangeRows(db, actual.sessionID, { ...input.suffix.range, limits: limits.suffix! }, budget) : []
  if (input.suffix && !isDeepStrictEqual(suffix, input.suffix.rows)) return yield* refused("stale-capture")
  const sources = new Map([...old, ...fresh, ...suffix, actual.current.row].map((row) => [row.id, row]))
  for (const owner of input.owners) {
    if (sources.get(owner.id)?.seq !== owner.seq) return yield* refused("stale-capture")
    yield* exactReceipt(owner, budget, (within) => ownedInput(db, actual.sessionID, owner.id, within))
  }
  for (const receipt of input.legacyOwners ?? []) {
    if (sources.get(receipt.id)?.seq !== receipt.row.seq) return yield* refused("stale-capture")
    yield* exactReceipt(receipt, budget, (within) => legacyInput(db, actual.sessionID, receipt.id, within))
  }
  for (const receipt of input.tools) {
    if (sources.get(receipt.row.id)?.seq !== receipt.row.seq) return yield* refused("stale-capture")
    yield* exactReceipt(receipt, budget, (within) => nativeTool(db, actual.sessionID, receipt.row.id, receipt.call.id, receipt.call.name, within))
  }
  for (const receipt of input.closures ?? []) {
    if (!isDeepStrictEqual(sources.get(receipt.row.id), receipt.row)) return yield* refused("stale-capture")
    yield* exactReceipt(receipt, budget, (within) => nativeClosure(db, actual.sessionID, receipt.row.id, within))
  }
  for (const receipt of input.providerTools ?? []) {
    if (!isDeepStrictEqual(sources.get(receipt.row.id), receipt.row)) return yield* refused("stale-capture")
    yield* exactReceipt(receipt, budget, (within) => providerTool(db, actual.sessionID, receipt.row.id, receipt.call.id, receipt.call.name, within))
  }
  for (const receipt of input.delegations) {
    if (receipt.parentID !== actual.sessionID || receipt.projectID !== actual.scope.projectID) return yield* refused("stale-capture")
    yield* exactReceipt(receipt, budget, (within) => nativeDelegation(db, actual.sessionID, actual.scope.projectID, receipt.taskID, receipt.member, within))
  }
  return { fresh, old }
})

function sameLiveScope(a: Capture, b: Capture) {
  const { anchor: _a, revision: _ar, readCost: _ac, ...left } = a
  const { anchor: _b, revision: _br, readCost: _bc, ...right } = b
  return isDeepStrictEqual(left, right)
}

const checkCapture = Effect.fnUntraced(function* (db: Db, input: CustodyInput) {
  const captured = input.capture
  const limits = captureLimits(input)
  if (!limits) return yield* refused("limit-exceeded")
  const capacity = input.sourceLimits ?? RAW_LIMITS
  if (!signed(capacity.rows) || capacity.rows <= 0 || capacity.rows > RAW_LIMITS.rows ||
    !signed(capacity.bytes) || capacity.bytes <= 0 || capacity.bytes > RAW_LIMITS.bytes) return yield* refused("limit-exceeded")
  const budget = { ...capacity }
  if (!signed(captured.readCost.rows) || captured.readCost.rows < 0 || captured.readCost.rows > budget.rows ||
    !signed(captured.readCost.bytes) || captured.readCost.bytes < 0 || captured.readCost.bytes > budget.bytes)
    return yield* refused("limit-exceeded")
  // Scope/current/anchor were independently captured before the producer. Keep
  // their combined exact raw transfer ceiling during this initial recheck.
  const local = yield* pointer(db, captured.sessionID)
  if (local.revision !== captured.revision ||
    !isDeepStrictEqual(local.pointer, captured.anchor.kind === "bound" ? captured.anchor.pointer : undefined))
    return yield* refused("stale-capture")
  const scopeBudget = { ...captured.readCost }
  const actual = yield* captureScope(db, captured.sessionID, captured.scope.agentID, scopeBudget)
  if (!isDeepStrictEqual(captured, actual) || actual.pendingSteer) return yield* refused("stale-capture")
  budget.rows -= actual.readCost.rows
  budget.bytes -= actual.readCost.bytes
  return { actual, limits, capacity, budget }
})

/** Revalidate exactly the previously prepared physical inputs before a
 * provider dispatch/retry. No candidate reselection or new carrier. */
export const recheck = (db: Db, input: CustodyInput, publicationCurrent?: Effect.Effect<boolean>) =>
  db.transaction((tx) => Effect.gen(function* () {
    const { actual, limits, budget } = yield* checkCapture(tx, input)
    yield* recheckSources(tx, actual, input, limits, budget)
    if (publicationCurrent) {
      // Policy/owner/recall are observed after the awaited physical source
      // receipts in the same read snapshot. No second full source proof,
      // provider resolution or network action is used here.
      if (!(yield* publicationCurrent)) return yield* refused("stale-capture")
      const local = yield* pointer(tx, actual.sessionID)
      const owner = yield* WorkingMemoryView.currentOwner(tx, actual.sessionID)
      if (local.revision !== actual.revision ||
        !isDeepStrictEqual(local.pointer, actual.anchor.kind === "bound" ? actual.anchor.pointer : undefined) ||
        owner.id !== actual.current.id || owner.seq !== actual.current.seq) return yield* refused("stale-capture")
    }
  })).pipe(Effect.catchTag("SqlError", Effect.die))

// Internal trusted continuity seam. Shape is independently parsed and the host rechecks every
// captured physical input. Semantic reducer/render approval and live authorization are distinct
// prerequisites of the future caller, not inferred here from a seal, checkpoint or commit result.
export const commit = Effect.fnUntraced(function* (database: Database.Interface, events: EventV2.Interface, input: CommitInput,
  publicationCurrent?: Effect.Effect<boolean>, registrationCurrent?: () => boolean) {
  // EventV2 intentionally flattens nested batches. This custody seam MUST own the outer SQL
  // transaction so an outer caller catching a refusal cannot accidentally commit a partial marker.
  if (!database.inTransaction || (yield* database.inTransaction)) return yield* refused("unbound-transaction")
  return yield* events.transact(Effect.gen(function* () {
    if (!database.inTransaction || !(yield* database.inTransaction)) return yield* refused("unbound-transaction")
    const db = database.db
    if (publicationCurrent && !(yield* publicationCurrent)) return yield* refused("stale-capture")
    const { actual, limits, budget, capacity } = yield* checkCapture(db, input)
    const typed = Option.getOrUndefined(SessionWorkingMemory.decodeCheckpoint(input.checkpoint))
    if (!typed || !checkpointFits(typed, input.render) || !isDeepStrictEqual(typed.scope, actual.scope) ||
      typed.artifact.sessionID !== actual.sessionID || typed.artifact.inputID !== actual.current.id ||
      typed.artifact.owner.messageID !== actual.current.id || typed.artifact.owner.seq !== actual.current.seq ||
      typed.artifact.ownerKind !== actual.current.kind) return yield* refused("invalid-checkpoint")
    const prior = actual.anchor.kind === "bound" ? actual.anchor.pointer.cutSeq : null
    if (input.fresh.range.after !== prior || input.fresh.range.through !== typed.artifact.boundary.seq ||
      prior === null && input.retained.locators.length !== 0) return yield* refused("invalid-checkpoint")
    const outside = actual.current.seq > typed.artifact.boundary.seq
    if (outside !== (input.suffix !== undefined) || input.suffix &&
      (input.suffix.range.after !== typed.artifact.boundary.seq || input.suffix.range.through !== actual.current.seq ||
        !isDeepStrictEqual(input.suffix.rows.at(-1), actual.current.row))) return yield* refused("invalid-checkpoint")
    for (const entry of typed.artifact.inventory) if (entry.kind === "delegation" &&
      !input.delegations.some((receipt) => receipt.taskID === entry.taskID && receipt.member === entry.member && receipt.status === entry.status))
      return yield* refused("invalid-checkpoint")
    const { fresh, old } = yield* recheckSources(db, actual, input, limits, budget)
    const boundary = fresh.at(-1)
    if (!boundary || boundary.id !== typed.artifact.boundary.messageID || boundary.seq !== typed.artifact.boundary.seq ||
      !locatorsMatch(typed.artifact, [...old, ...fresh, actual.current.row], actual.current, input.owners, input.tools)) return yield* refused("invalid-checkpoint")
    if (boundary.decoded.type === "assistant" || input.sourceLimits !== undefined ||
      input.closures !== undefined || input.providerTools !== undefined) {
      if (!input.sourceLimits || !input.closures || !input.providerTools || boundary.seq < 0 || boundary.decoded.type !== "assistant")
        return yield* refused("invalid-checkpoint")
      const neededClosures = new Set([...old, ...fresh].filter((row) => row.seq >= 0 &&
        (row.decoded.type === "assistant" || row.decoded.type === "shell")).map((row) => row.id))
      if (neededClosures.size !== input.closures.length || input.closures.some((receipt) => !neededClosures.has(receipt.row.id)))
        return yield* refused("invalid-checkpoint")
      const providerKeys = new Set(input.providerTools.map((receipt) => JSON.stringify([receipt.row.id, receipt.call.id])))
      const nativeKeys = new Set(input.tools.map((receipt) => JSON.stringify([receipt.row.id, receipt.call.id])))
      const requiredNative = new Set<string>()
      // Prior exact active/retirement/proof locators are independently anchored.
      // Recheck all requested historical native evidence even if the candidate
      // retires it, not arbitrary noncited tools in an old assistant row.
      if (actual.anchor.kind === "bound") for (const ref of artifactRefs(actual.anchor.checkpoint.artifact)) {
        if ((ref.kind === "tool" || ref.kind === "answer") && ref.partID)
          requiredNative.add(JSON.stringify([ref.messageID, ref.partID]))
      }
      let providers = 0
      for (const row of fresh) if (row.seq >= 0 && row.decoded.type === "assistant") {
        for (const part of row.decoded.content) if (part.type === "tool") {
          const key = JSON.stringify([row.id, part.id])
          if (part.provider?.executed === true) {
            providers++
            if (!providerKeys.has(key)) return yield* refused("invalid-checkpoint")
          } else requiredNative.add(key)
        }
      }
      if (providers !== providerKeys.size || requiredNative.size !== nativeKeys.size ||
        [...requiredNative].some((key) => !nativeKeys.has(key))) return yield* refused("invalid-checkpoint")
    }
    const messageID = input.messageID ?? SessionMessage.ID.create()
    const event = yield* events.publish(SessionEvent.Compaction.EndedV2, {
      sessionID: SessionSchema.ID.make(actual.sessionID), messageID, timestamp: yield* DateTime.now,
      reason: input.reason, text: input.render, recent: "", workingMemory: typed,
    })
    if (!event.durable || event.durable.version !== 2 || event.durable.aggregateID !== actual.sessionID || !signed(event.durable.seq))
      return yield* refused("invalid-anchor")
    const wanted: Pointer = { eventID: event.id, messageID, cutSeq: typed.artifact.boundary.seq,
      ownerMessageID: actual.current.id, ownerSeq: actual.current.seq }
    const physical = yield* physicalAnchor(db, actual.sessionID, wanted)
    if (physical.row.seq !== event.durable.seq || !isDeepStrictEqual(physical.checkpoint, typed) || physical.render !== input.render)
      return yield* refused("invalid-anchor")
    const unbound = yield* pointer(db, actual.sessionID)
    if (unbound.pointer || unbound.revision !== actual.revision + 1) return yield* refused("stale-capture")
    // A second projector running within the same event transaction must not replace a captured
    // row or owner during the append. This bounded reread is compaction-only, never ordinary-turn work.
    if (publicationCurrent && !(yield* publicationCurrent)) return yield* refused("stale-capture")
    const afterBudget = { ...capacity }
    const after = yield* captureScope(db, actual.sessionID, actual.scope.agentID, afterBudget)
    if (!sameLiveScope(actual, after)) return yield* refused("stale-capture")
    yield* recheckSources(db, after, input, limits, afterBudget)
    // Last read-only authority observation follows the physical source
    // reread. A policy revoke during receipt transfer cannot bind a marker.
    if (publicationCurrent && !(yield* publicationCurrent)) return yield* refused("stale-capture")
    if (registrationCurrent && !registrationCurrent()) return yield* refused("stale-capture")
    // A native compaction insertion invalidates the old local pointer. Bind only after BOTH exact
    // physical records exist inside the same enclosing SQL transaction. Do not touch activity timestamps.
    const updated = yield* db.get<{ id: string }>(sql`
      update session set wm_event_id = ${wanted.eventID}, wm_message_id = ${wanted.messageID}, wm_cut_seq = ${wanted.cutSeq},
        wm_owner_message_id = ${wanted.ownerMessageID}, wm_owner_seq = ${wanted.ownerSeq}
        where id = ${actual.sessionID} and wm_revision = ${unbound.revision} and wm_event_id is null returning id`).pipe(Effect.orDie)
    if (updated?.id !== actual.sessionID) return yield* refused("stale-capture")
    const stored = yield* anchorState(db, actual.sessionID)
    if (stored.anchor.kind !== "bound" || stored.anchor.eventID !== wanted.eventID) return yield* refused("invalid-anchor")
    return stored
  }))
})

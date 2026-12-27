import { Effect } from "effect"
import type { Database } from "../database/database"
import { workingMemoryProgressIndex, workingMemoryProgressPredicate, workingMemoryProgressKey } from "../event/sql"

export const MAX_REVISION = Number.MAX_SAFE_INTEGER
// One usually-empty integrity index makes malformed SQLite sequences a separate bounded
// lookup, rather than an OR predicate that walks every covered row on an incremental cut.
export const workingMemoryMalformedSequenceIndex = "session_wm_invalid_seq_idx"
export const workingMemoryMalformedSequencePredicate = (alias = "") => {
  const seq = alias ? alias + ".seq" : "seq"
  return `NOT (typeof(${seq}) = 'integer' AND ${seq} BETWEEN -9007199254740991 AND 9007199254740991)`
}
const pointerFields = ["wm_event_id", "wm_message_id", "wm_cut_seq", "wm_owner_message_id", "wm_owner_seq"] as const
const saturated = `not (typeof(wm_revision) = 'integer' and wm_revision >= 0 and wm_revision < ${MAX_REVISION})`
const nextRevision = `case when ${saturated} then ${MAX_REVISION} else wm_revision + 1 end`
const clear = pointerFields.map((field) => `${field} = null`).join(", ")

// Only these static, owned predicates and identifiers are interpolated into trigger DDL.
// A saturated or invalid local revision cannot be rebound by any future source mutation.
function change(where: string, invalidate: string = "1") {
  return `update session set ${pointerFields.map((field) =>
    `${field} = case when (${saturated}) or (${invalidate}) then null else ${field} end`).join(", ")},
    wm_revision = ${nextRevision} where ${where};`
}

type Mutation = "insert" | "update" | "delete"
type Side = "old" | "new"
const mutations: readonly Mutation[] = ["insert", "update", "delete"]
function trigger(table: string, suffix: string, action: string, body: string) {
  const name = `rivet_wm_${table}_${suffix}`
  return [name, `CREATE TRIGGER ${name} AFTER ${action} ON ${table} BEGIN ${body} END`] as const
}

function perRow(table: string, body: (ref: Side, mutation: Mutation) => string, updateFields?: string) {
  return mutations.map((mutation) => trigger(table, mutation,
    mutation === "update" && updateFields ? `UPDATE OF ${updateFields}` : mutation.toUpperCase(),
    (mutation === "insert" ? ["new"] as const : mutation === "delete" ? ["old"] as const : ["old", "new"] as const)
      .map((ref) => body(ref, mutation)).join(" ")))
}

const owned = (ref: Side) => `id = ${ref}.session_id`
const messageCovered = (ref: Side) => `(${ref}.seq <= wm_cut_seq or ${ref}.id = wm_message_id or
  ${ref}.id = wm_owner_message_id or ${ref}.seq = wm_owner_seq)`
const eventCovered = (ref: Side) => `(case when wm_event_id is not null then (${ref}.seq <= wm_cut_seq or ${ref}.seq <= wm_owner_seq or ${ref}.id = wm_event_id or
  exists (select 1 from session_message m where m.id = session.wm_message_id and m.session_id = session.id and m.seq = ${ref}.seq) or
  (json_valid(${ref}.data) and exists (select 1 from session_message m where m.session_id = session.id and m.seq <= session.wm_cut_seq
    and m.id = case when json_valid(${ref}.data) then coalesce(json_extract(${ref}.data, '$.assistantMessageID'), json_extract(${ref}.data, '$.messageID')) end))) else 0 end)`
const eventScope = (ref: Side) => `(${ref}.type glob 'session.next.agent.switched.*' or ${ref}.type glob 'session.next.moved.*' or
  ${ref}.type glob 'session.next.permission.changed.*' or ${ref}.type glob 'session.next.model.switched.*' or
  ${ref}.type glob 'session.next.revert.*')`
const eventOwner = (ref: Side) => `(${ref}.type glob 'session.next.prompted.*' or ${ref}.type glob 'session.next.prompt.admitted.*')`
const json = (source: string, path: string) => `case when json_valid(${source}) then json_extract(${source}, '$.${path}') end`
const parentProgress = (parent: string, assistant: string, call?: string) => `exists (
  select 1 from event p indexed by ${workingMemoryProgressIndex}
    where p.aggregate_id = ${parent} and ${workingMemoryProgressPredicate("p")}
      and (${workingMemoryProgressKey("p","child")}) = session.id
      and (${workingMemoryProgressKey("p","assistant")}) = ${assistant}
      ${call === undefined ? "" : `and (${workingMemoryProgressKey("p","call")}) = ${call}`})`
const affectedChildEvent = (ref: Side) => `wm_event_id is not null and parent_id = ${ref}.aggregate_id and ${ref}.type glob 'session.next.tool.*' and
  ((${json(`${ref}.data`,"structured.sessionId")}) = id or
    ${parentProgress(`${ref}.aggregate_id`, json(`${ref}.data`,"assistantMessageID"), json(`${ref}.data`,"callID"))})`
const affectedChildRow = (ref: Side) => `wm_event_id is not null and parent_id = ${ref}.session_id and ${ref}.type = 'assistant'
  and ${parentProgress(`${ref}.session_id`, `${ref}.id`)}`
const scopeMetadata = (ref: Side, key: string) => `case when json_valid(${ref}.metadata)
  then json_extract(${ref}.metadata, '$.scope.${key}') else ${ref}.metadata end`
const scopeType = (ref: Side) => `case when json_valid(${ref}.metadata) then json_type(${ref}.metadata, '$.scope') else ${ref}.metadata end`
const ownerInput = (ref: Side) => `(${ref}.id = wm_owner_message_id or ${ref}.promoted_seq = wm_owner_seq or
  (${ref}.promoted_seq is not null and ${ref}.promoted_seq <= wm_cut_seq))`
const taskParent = (ref: Side) => `wm_event_id is not null and parent_id in (select session_id from session_execution_attempt where id = ${ref}.attempt_id)
  and ${parentProgress("session.parent_id", `${ref}.assistant_message_id`, `${ref}.call_id`)}`
const coveredToolJournal = (ref: Side) => `id in (select a.session_id from session_execution_attempt a
  join session_message m on m.session_id = a.session_id and m.id = ${ref}.assistant_message_id
  where a.id = ${ref}.attempt_id and m.seq <= session.wm_cut_seq)`

const definitions = new Map([
  ...perRow("session_message", (ref, mutation) =>
    change(`${owned(ref)} and (${messageCovered(ref)} or ${ref}.type in ('user', 'compaction'))`,
      `(${messageCovered(ref)} or ${ref}.type = 'compaction')`) +
    (mutation === "insert" ? "" : change(affectedChildRow(ref))),
    "id, session_id, seq, type, data"),
  ...perRow("event", (ref) =>
    change(`id = ${ref}.aggregate_id and (${eventCovered(ref)} or ${eventScope(ref)} or ${eventOwner(ref)})`,
      `(${eventCovered(ref)} or ${eventScope(ref)})`) +
    change(affectedChildEvent(ref)),
    "id, aggregate_id, seq, type, data, seal_version, seal_prev, seal_hash"),
  ...perRow("session_input", (ref) =>
    change(`${owned(ref)} and (${ownerInput(ref)} or ${ref}.delivery = 'steer' or ${ref}.promoted_seq is not null)`, ownerInput(ref)),
    "id, session_id, prompt, prompt_context, delivery, admitted_seq, promoted_seq, time_created"),
  trigger("session_context_epoch", "insert", "INSERT", change(owned("new"))),
  trigger("session_context_epoch", "delete", "DELETE", change(owned("old"))),
  // A snapshot-only advance changes current authority and cache generation, not
  // the historical covered boundary. Baseline/location identity changes do.
  trigger("session_context_epoch", "update", "UPDATE OF session_id, baseline, baseline_seq, snapshot",
    change("id in (old.session_id, new.session_id)",
      "(old.session_id is not new.session_id or old.baseline is not new.baseline or old.baseline_seq is not new.baseline_seq)")),
  ...perRow("session_execution_tool", (ref) =>
    change(`((wm_event_id is not null and ${coveredToolJournal(ref)}) or ${taskParent(ref)})`),
    "attempt_id, call_id, name, executor, assistant_message_id, outcome, source, evidence"),
  trigger("session_execution_attempt", "delete", "DELETE",
    change("((id = old.session_id and wm_event_id is not null) or parent_id = old.session_id)")),
  trigger("session_execution_attempt", "identity", "UPDATE OF id, session_id",
    change("((id in (old.session_id, new.session_id) and wm_event_id is not null) or parent_id in (old.session_id, new.session_id))")),
  trigger("session", "scope", "UPDATE OF id, project_id, workspace_id, parent_id, directory, path, agent, model, permission, metadata, revert, time_archived, subagent_models",
    change(`id = new.id and (old.id is not new.id or old.project_id is not new.project_id or
      old.workspace_id is not new.workspace_id or old.parent_id is not new.parent_id or old.directory is not new.directory or
      old.path is not new.path or old.agent is not new.agent or old.model is not new.model or old.permission is not new.permission or
      old.revert is not new.revert or old.time_archived is not new.time_archived or old.subagent_models is not new.subagent_models or (${scopeType("old")}) is not (${scopeType("new")}) or (${scopeMetadata("old", "scope")}) is not (${scopeMetadata("new", "scope")}) or
      (${scopeMetadata("old", "prStage")}) is not (${scopeMetadata("new", "prStage")}))`)),
  trigger("session", "parent_scope", "UPDATE OF id, project_id",
    change("wm_event_id is not null and parent_id in (old.id, new.id) and (old.id is not new.id or old.project_id is not new.project_id)")),
  trigger("session", "parent_delete", "DELETE",
    change("wm_event_id is not null and parent_id = old.id")),
  ...perRow("permission", (ref) => change(`project_id = ${ref}.project_id`), "id, project_id, action, resource"),
  ...perRow("project_directory", (ref) => change(`project_id = ${ref}.project_id`), "project_id, directory, registration_id, type, strategy"),
  trigger("workspace", "placement", "UPDATE OF id, directory, project_id, type, branch, extra",
    change("workspace_id in (old.id, new.id)")),
  trigger("workspace", "delete", "DELETE", change("workspace_id = old.id")),
  trigger("project", "placement", "UPDATE OF id, worktree",
    change("project_id in (old.id, new.id)")),
])

// SQLite stores the definition without a trailing semicolon. Do not normalize the body or accept
// similarly named triggers. A missing or changed definition invalidates every existing proof.
const exact = (sql: string | null) => sql?.trim().replace(/;$/, "")
const layout = `select name, sql from sqlite_master where type = 'trigger' and name glob 'rivet_wm_*'`
type TriggerRow = { name: string; sql: string | null }
function matches(rows: readonly TriggerRow[]) {
  return rows.length === definitions.size && rows.every((row) => definitions.has(row.name) && exact(row.sql) === definitions.get(row.name))
}

type IndexReceipt = { partial: number; ddl: string | null }
type IndexColumn = { name: string | null; cid: number; descending: number; coll: string }
type Plan = { detail: string }

// The generator may change layout/case/identifier quotes, but not the partial predicate itself.
// Preserve single-quoted SQL literals (JSON paths and GLOB values are case-sensitive).
function canonicalPredicate(text: string) {
  let result = text.trim().replace(/;$/, "").split(/('(?:''|[^'])*')/).map((part, index) =>
    index % 2 === 1 ? part : part.replace(/["`\[\]]/g, "").replace(/\s+/g, "").toLowerCase()).join("")
  while (result.startsWith("(") && result.endsWith(")")) result = result.slice(1, -1)
  return result
}

function selective(plan: readonly Plan[], index: string, keys: readonly string[], expressions = 0) {
  const lookup = plan.find((row) => row.detail.includes(index) && row.detail.includes("SEARCH"))
  return lookup !== undefined && keys.every((key) => lookup.detail.includes(key)) &&
    (lookup.detail.match(/<expr>\s*=\s*\?/g) ?? []).length >= expressions
}

function verifyGeneratedIndex(db: Pick<Database.Interface["db"], "get" | "all">, table: string, name: string,
  predicate: string, columns: readonly (string | null)[]) {
  return Effect.gen(function* () {
    // All names here come from fixed schema source constants, not runtime input or a data row.
    const receipt = yield* db.get<IndexReceipt>(`select l.partial, case when length(cast(m.sql as blob)) <= 32768 then m.sql end as ddl
      from pragma_index_list('${table}') l join sqlite_master m on m.type = 'index' and m.name = l.name where l.name = '${name}'`)
    const where = receipt?.ddl && /\bwhere\s+([\s\S]+)$/i.exec(receipt.ddl)?.[1]
    if (receipt?.partial !== 1 || !where || canonicalPredicate(where) !== canonicalPredicate(predicate))
      return yield* Effect.die(`Working-memory generated index invalid: ${name}`)
    const keys = yield* db.all<IndexColumn>(`select name, cid, "desc" as descending, coll from pragma_index_xinfo('${name}') where "key" = 1 order by seqno`)
    if (keys.length !== columns.length || keys.some((key, idx) => key.name !== columns[idx] || key.descending !== 0 ||
      key.coll !== "BINARY" || (key.name === null ? key.cid !== -2 : key.cid < 0)))
      return yield* Effect.die(`Working-memory generated index layout invalid: ${name}`)
  })
}

function verifyGeneratedIndexes(db: Pick<Database.Interface["db"], "get" | "all">) {
  return Effect.gen(function* () {
    yield* verifyGeneratedIndex(db, "event", workingMemoryProgressIndex, workingMemoryProgressPredicate(),
      ["aggregate_id", null, null, null, "type", "seq"])
    yield* verifyGeneratedIndex(db, "session_message", workingMemoryMalformedSequenceIndex, workingMemoryMalformedSequencePredicate(), ["session_id"])
    const taskPrefix = `EXPLAIN QUERY PLAN select p.id from event p indexed by ${workingMemoryProgressIndex}
      where p.aggregate_id = 'ses_wm_probe' and ${workingMemoryProgressPredicate("p")}
        and (${workingMemoryProgressKey("p","child")}) = 'ses_wm_child'`
    const assistantPrefix = taskPrefix + ` and (${workingMemoryProgressKey("p","assistant")}) = 'msg_wm_parent'`
    // A full tuple lookup cannot distinguish reordered expression keys. Verify
    // the actual shorter prefixes used by the host receipt and parent-row fence.
    const child = yield* db.all<Plan>(taskPrefix)
    const assistant = yield* db.all<Plan>(assistantPrefix)
    const task = yield* db.all<Plan>(assistantPrefix + ` and (${workingMemoryProgressKey("p","call")}) = 'call_wm'`)
    const malformed = yield* db.all<Plan>(`EXPLAIN QUERY PLAN select 1 from session_message m indexed by ${workingMemoryMalformedSequenceIndex}
      where m.session_id = 'ses_wm_probe' and ${workingMemoryMalformedSequencePredicate("m")}`)
    const delta = yield* db.all<Plan>(`EXPLAIN QUERY PLAN select m.id from session_message m indexed by session_message_session_seq_idx
      where m.session_id = 'ses_wm_probe' and m.seq > 10 and m.seq <= 20 order by m.seq`)
    if (!selective(child, workingMemoryProgressIndex, ["aggregate_id=?"], 1) ||
      !selective(assistant, workingMemoryProgressIndex, ["aggregate_id=?"], 2) ||
      !selective(task, workingMemoryProgressIndex, ["aggregate_id=?"], 3) ||
      !selective(malformed, workingMemoryMalformedSequenceIndex, ["session_id=?"]) ||
      !selective(delta, "session_message_session_seq_idx", ["session_id=?"]) ||
      !delta.some((row) => row.detail.includes("session_message_session_seq_idx") &&
        /seq\s*>\s*=?\s*\?/.test(row.detail) && /seq\s*<\s*=?\s*\?/.test(row.detail)))
      return yield* Effect.die("Working-memory generated indexes are not selective")
  })
}

export function installWorkingMemoryFence(db: Database.Interface["db"]) {
  return db.transaction((tx) => Effect.gen(function* () {
    yield* verifyGeneratedIndexes(tx)
    const rows = yield* tx.all<TriggerRow>(layout)
    if (matches(rows)) return
    // A prefix is reserved for this fence. Unexpected names are not arbitrary DROP targets.
    if (rows.some((row) => !definitions.has(row.name))) return yield* Effect.die("Unrecognized working-memory trigger")
    // Never execute unverified trigger bodies while clearing custody. The write reservation
    // covers removal, invalidation and exact reinstallation with no externally visible gap.
    for (const name of definitions.keys()) yield* tx.run(`DROP TRIGGER IF EXISTS ${name}`)
    yield* tx.run(`update session set ${clear}, wm_revision = ${nextRevision}`)
    for (const ddl of definitions.values()) yield* tx.run(ddl)
    if (!matches(yield* tx.all<TriggerRow>(layout))) return yield* Effect.die("Working-memory trigger verification failed")
  }), { behavior: "immediate" })
}

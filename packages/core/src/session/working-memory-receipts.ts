import { sql } from "drizzle-orm"
import { DateTime, Effect, Option, Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import { PromptContext } from "@orchestra/schema/prompt-context"
import { Question } from "@orchestra/schema/question"
import { workingMemoryProgressIndex, workingMemoryProgressKey, workingMemoryProgressPredicate } from "../event/sql"
import { SessionEvent } from "./event"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { Prompt } from "./prompt"
import { boundedRows, eventData, type Db, type ReadBudget, RAW_LIMITS, locator, messageByID, readEvents, refused, safeInteger, signed, utf8Bytes } from "./working-memory-rows"

const INPUT_BYTES = 4 * 1024 * 1024
const inputLimits = { rows: 1, bytes: INPUT_BYTES }
const rawEventsLimits = { rows: 2, bytes: INPUT_BYTES * 2 }
const maxScalarRows = { rows: 256, bytes: 256 * 1024 }
const decodePrompt = Schema.decodeUnknownOption(Schema.fromJsonString(Prompt))
const decodeContext = Schema.decodeUnknownOption(Schema.fromJsonString(PromptContext.Info))
const encodePrompt = Schema.encodeSync(Prompt)
const encodeContext = Schema.encodeSync(PromptContext.Info)
type Input = { id: string; admittedSeq: number; promotedSeq: number | null; prompt: string; context: string | null; delivery: string; created: number }
type Journal = { attemptID: string; messageID: string | null; callID: string; name: string; executor: string; source: string | null; outcome: string }
type Progress = { id: string; seq: number; type: string; messageID: string | null; callID: string | null; sessionID: string | null; parent: string | null; agent: string | null; seal: string | null }
type Call = { id: string; seq: number; type: string; sessionID: string | null; messageID: string | null; callID: string | null;
  name: string | null; target: string | null; executed: number | null; seal: string | null }
// Only static aliases/JSON paths are interpolated into SQL syntax here.
const jsonField = (alias: string, path: string) => sql.raw(`case when json_valid(${alias}.data) then json_extract(${alias}.data, '$.${path}') end`)
const journalColumns = sql`a.id as attemptID, j.assistant_message_id as messageID, j.call_id as callID,
  j.name, j.executor, j.source, j.outcome`
const journalBytes = sql.join(["a.id","j.assistant_message_id","j.call_id","j.name","j.executor","j.source","j.outcome"].map((column) =>
  utf8Bytes(sql.raw(column))), sql` + `)
const journalRelation = (parentID: string, where: import("drizzle-orm").SQL) => sql`
  from session_execution_tool j join session_execution_attempt a on a.id = j.attempt_id where a.session_id = ${parentID} and (${where})`
const validJournalIdentity = (row: Journal) => locator(row.attemptID) && locator(row.messageID) && locator(row.callID)
const nativeTaskJournal = (row: Journal) => validJournalIdentity(row) && row.name === "task" && row.executor === "orchestra" &&
  (row.outcome === "unknown" && row.source === null || ["succeeded","failed"].includes(row.outcome) && row.source === "runtime")

const exactTaskCall = Effect.fnUntraced(function* (db: Db, parentID: string, childAgent: string, progress: Progress, budget: ReadBudget) {
  const journals = yield* boundedRows<Journal>(db, journalColumns,
    journalRelation(parentID, sql`j.assistant_message_id = ${progress.messageID} and j.call_id = ${progress.callID}`), journalBytes, { rows: 2, bytes: 64 * 1024 }, budget)
  if (journals.length !== 1 || !nativeTaskJournal(journals[0])) return yield* refused("invalid-owner")
  // All physical called candidates precede favorable filters; a conflicting record is a refusal.
  const called = yield* boundedRows<Call>(db,
    sql`c.id, ${safeInteger(sql`c.seq`)} as seq, c.type,
      ${jsonField("c","sessionID")} as sessionID, ${jsonField("c","assistantMessageID")} as messageID, ${jsonField("c","callID")} as callID,
      ${jsonField("c","tool")} as name, ${jsonField("c","input.subagent_type")} as target,
      case when json_valid(c.data) then case when json_type(c.data, '$.provider.executed') = 'false' then 0 end end as executed,
      c.seal_hash as seal`,
    sql`from event c where c.aggregate_id = ${parentID} and c.type glob 'session.next.tool.called.*'
      and ${jsonField("c","assistantMessageID")} = ${progress.messageID} and ${jsonField("c","callID")} = ${progress.callID}
      order by c.seq`,
    sql.join([utf8Bytes(sql`c.id`), utf8Bytes(sql`c.type`), utf8Bytes(sql`c.seal_hash`),
      ...["sessionID","assistantMessageID","callID","tool","input.subagent_type"].map((path) => utf8Bytes(jsonField("c",path)))], sql` + `),
    { rows: 2, bytes: 64 * 1024 }, budget)
  const call = called[0]
  if (called.length !== 1 || !call || !locator(call.id) || !signed(call.seq) || call.seq >= progress.seq ||
    call.type !== "session.next.tool.called.1" || call.sessionID !== parentID || call.messageID !== progress.messageID ||
    call.callID !== progress.callID || call.name !== "task" || call.target !== childAgent || call.executed !== 0)
    return yield* refused("invalid-owner")
  const projected = yield* db.get<{ count: number }>(sql`
    select count(*) as count from session_message m
      where m.session_id = ${parentID} and m.id = ${progress.messageID} and m.type = 'assistant'
      and typeof(m.seq) = 'integer' and m.seq between 0 and ${call.seq}
      and (select count(*) = 1 and min(case when json_valid(part.value) then json_extract(part.value,'$.name') end) = 'task'
        from json_each(case when json_valid(m.data) then m.data else '{}' end, '$.content') part
        where case when json_valid(part.value) then json_extract(part.value,'$.type') end = 'tool'
          and case when json_valid(part.value) then json_extract(part.value,'$.id') end = ${progress.callID}) = 1`).pipe(Effect.orDie)
  if (projected?.count !== 1) return yield* refused("invalid-owner")
  return { journal: journals[0], call }
})

const delegatedReceipt = Effect.fnUntraced(function* (db: Db, childID: string, parentID: string, inputID: string, childAgent: string | null, projectID: string, budget: ReadBudget) {
  const parent = yield* db.get<{ found: number }>(sql`
    select exists(select 1 from session where id = ${parentID} and project_id = ${projectID}) as found`).pipe(Effect.orDie)
  if (parent?.found !== 1) return yield* refused("invalid-owner")
  // Positive proof starts from the indexed complete child-specific progress set. Unrelated
  // historical Task intents (even unresolved ones) cannot crowd a child's positive proof out.
  const progress = yield* boundedRows<Progress>(db,
    sql`p.id, ${safeInteger(sql`p.seq`)} as seq, p.type, ${sql.raw(workingMemoryProgressKey("p","assistant"))} as messageID,
      ${sql.raw(workingMemoryProgressKey("p","call"))} as callID, ${jsonField("p","sessionID")} as sessionID,
      ${jsonField("p","structured.parentSessionId")} as parent, ${jsonField("p","structured.agentId")} as agent, p.seal_hash as seal`,
    sql`from event p indexed by ${sql.raw(workingMemoryProgressIndex)} where p.aggregate_id = ${parentID}
      and ${sql.raw(workingMemoryProgressPredicate("p"))} and (${sql.raw(workingMemoryProgressKey("p","child"))}) = ${childID} order by p.seq`,
    sql.join([utf8Bytes(sql`p.id`), utf8Bytes(sql`p.type`), utf8Bytes(sql`p.seal_hash`),
      ...["assistantMessageID","callID","sessionID","structured.parentSessionId","structured.agentId"].map((path) => utf8Bytes(jsonField("p",path)))], sql` + `), maxScalarRows, budget)
  const { TaskTool } = yield* Effect.promise(() => import("../tool/task"))
  const taskPromptID = (row: { messageID: string | null; callID: string }) => TaskTool.taskPromptID({
    sessionID: SessionSchema.ID.make(parentID), assistantMessageID: SessionMessage.ID.make(row.messageID!),
    toolCallID: row.callID,
  }, SessionSchema.ID.make(childID))
  type Proof = Effect.Success<ReturnType<typeof exactTaskCall>>
  const proofs = new Map<string, { native: Proof; progress: Progress[] }>()
  for (const row of progress) {
    if (!locator(childAgent) || row.type !== "session.next.tool.progress.1" || !locator(row.id) || !signed(row.seq) ||
      !locator(row.messageID) || !locator(row.callID) || row.sessionID !== parentID || row.parent !== parentID || row.agent !== childAgent)
      return yield* refused("invalid-owner")
    const key = JSON.stringify([row.messageID, row.callID])
    const previous = proofs.get(key)
    if (previous) previous.progress.push(row)
    else proofs.set(key, { native: yield* exactTaskCall(db, parentID, childAgent, row, budget), progress: [row] })
  }
  const matches = [...proofs.values()].filter((proof) => taskPromptID(proof.native.journal) === inputID)
  if (matches.length > 1) return yield* refused("invalid-owner")
  if (matches.length === 1) return { parentID, journal: matches[0].native.journal, called: matches[0].native.call, proof: matches[0].progress }
  // A fresh native generated message ID has 12 lower-case hex timestamp chars plus
  // 14 alphanumeric entropy chars. TaskPromptID instead uses a 64-hex SHA. These
  // identities cannot coincide, so a copied native fork needs no all-parent journal absence scan.
  if (!/^msg_[0-9a-f]{12}[0-9A-Za-z]{14}(?![\s\S])/.test(inputID)) return yield* refused("invalid-owner")
  const copied = yield* db.get<{ copied: number }>(sql`
    select exists(select 1 from session_message where session_id = ${childID} and typeof(seq) = 'integer' and seq < 0) as copied`).pipe(Effect.orDie)
  if (copied?.copied !== 1) return yield* refused("invalid-owner")
  return undefined
})

export const ownerReceipt = Effect.fnUntraced(function* (db: Db, sessionID: string, inputID: string, budget: ReadBudget = { ...RAW_LIMITS }) {
  const before = { ...budget }
  if (!locator(sessionID) || !locator(inputID)) return yield* refused("invalid-request")
  const sessions = yield* boundedRows<{ parentID: string | null; agent: string | null; projectID: string }>(db,
    sql`parent_id as parentID, agent, project_id as projectID`, sql`from session where id = ${sessionID}`,
    sql`${utf8Bytes(sql`parent_id`)} + ${utf8Bytes(sql`agent`)} + ${utf8Bytes(sql`project_id`)}`, { rows: 1, bytes: 1024 }, budget)
  const session = sessions[0]
  if (!session || !locator(session.projectID) || session.agent !== null && !locator(session.agent) ||
    session.parentID !== null && !locator(session.parentID)) return yield* refused("invalid-owner")
  const inputs = yield* boundedRows<Input>(db,
    sql`id, ${safeInteger(sql`admitted_seq`)} as admittedSeq, ${safeInteger(sql`promoted_seq`)} as promotedSeq,
      prompt, prompt_context as context, delivery, ${safeInteger(sql`time_created`)} as created`,
    sql`from session_input where session_id = ${sessionID} and id = ${inputID}`,
    sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`prompt`)} + ${utf8Bytes(sql`prompt_context`)} + ${utf8Bytes(sql`delivery`)}`, inputLimits, budget)
  const input = inputs[0]
  // Lazily synthesized historical admissions and copied negative-sequence messages cannot
  // create owner authority: require the distinct native admission and promotion records.
  if (!input || !signed(input.admittedSeq) || input.admittedSeq < 0 || !signed(input.promotedSeq) ||
    input.promotedSeq <= input.admittedSeq || !signed(input.created) || typeof input.prompt !== "string") return yield* refused("invalid-owner")
  const prompt = Option.getOrUndefined(decodePrompt(input.prompt))
  const context = input.context === null ? undefined : Option.getOrUndefined(decodeContext(input.context))
  if (!prompt || input.context !== null && !context) return yield* refused("invalid-owner")
  const row = yield* messageByID(db, sessionID, inputID, inputLimits, budget)
  const events = yield* readEvents(db, sessionID, sql`seq in (${input.admittedSeq}, ${input.promotedSeq})`, rawEventsLimits, budget)
  const admitted = events[0], promoted = events[1]
  if (!admitted || !promoted || admitted.seq !== input.admittedSeq || promoted.seq !== input.promotedSeq ||
    admitted.type !== "session.next.prompt.admitted.1" || promoted.type !== "session.next.prompted.1" ||
    row.seq !== input.promotedSeq || row.decoded.type !== "user") return yield* refused("invalid-owner")
  const admitData = eventData(SessionEvent.PromptAdmitted.data, admitted.data)
  const promptData = eventData(SessionEvent.Prompted.data, promoted.data)
  const matches = (data: typeof admitData) => data && data.sessionID === sessionID && data.messageID === inputID &&
    data.delivery === input.delivery && DateTime.toEpochMillis(data.timestamp) === input.created &&
    isDeepStrictEqual(encodePrompt(data.prompt), encodePrompt(prompt)) &&
    isDeepStrictEqual(data.promptContext && encodeContext(data.promptContext), context && encodeContext(context))
  if (!matches(admitData) || !matches(promptData) || DateTime.toEpochMillis(row.decoded.time.created) !== input.created ||
    !isDeepStrictEqual(encodePrompt(Prompt.fromUserMessage(row.decoded)), encodePrompt(prompt)) ||
    !isDeepStrictEqual(row.decoded.promptContext && encodeContext(row.decoded.promptContext), context && encodeContext(context)))
    return yield* refused("invalid-owner")
  const parent = session.parentID === null ? undefined : yield* delegatedReceipt(db, sessionID, session.parentID, inputID, session.agent, session.projectID, budget)
  // "human" means the native direct prompt case, not cryptographic identification of a person.
  return { id: inputID, seq: input.promotedSeq, kind: parent ? "delegator" as const : "human" as const,
    input, row, admitted, promoted, parent, readCost: { rows: before.rows - budget.rows, bytes: before.bytes - budget.bytes } }
})

/** Historical native Prompted-only row: explicitly prove missing admission, never
 * treat a failing modern owner receipt as permission to cite the original text. */
export const opaqueLegacyOwner = Effect.fnUntraced(function* (db: Db, sessionID: string, inputID: string, budget: ReadBudget = { ...RAW_LIMITS }) {
  const before = { ...budget }
  const row = yield* messageByID(db, sessionID, inputID, inputLimits, budget)
  if (row.seq < 0 || row.decoded.type !== "user") return yield* refused("invalid-owner")
  const admission = yield* db.get<{ present: number }>(sql`select exists(select 1 from event
    where aggregate_id = ${sessionID} and type glob 'session.next.prompt.admitted.*' and
    (not json_valid(data) or ${jsonField("event","messageID")} = ${inputID})) as present`).pipe(Effect.orDie)
  if (admission?.present !== 0) return yield* refused("invalid-owner")
  const events = yield* readEvents(db, sessionID, sql`type glob 'session.next.prompted.*'
    and (seq = ${row.seq} or ${jsonField("event","messageID")} = ${inputID})`, rawEventsLimits, budget)
  const promoted = events[0]
  if (events.length !== 1 || promoted?.seq !== row.seq || promoted.type !== "session.next.prompted.1") return yield* refused("invalid-owner")
  const data = eventData(SessionEvent.Prompted.data, promoted.data)
  if (!data || data.messageID !== inputID || data.sessionID !== sessionID ||
    !isDeepStrictEqual(encodePrompt(data.prompt), encodePrompt(Prompt.fromUserMessage(row.decoded))) ||
    !isDeepStrictEqual(data.promptContext && encodeContext(data.promptContext),
      row.decoded.promptContext && encodeContext(row.decoded.promptContext)) ||
    DateTime.toEpochMillis(data.timestamp) !== DateTime.toEpochMillis(row.decoded.time.created)) return yield* refused("invalid-owner")
  const inputs = yield* boundedRows<Input>(db,
    sql`id, ${safeInteger(sql`admitted_seq`)} as admittedSeq, ${safeInteger(sql`promoted_seq`)} as promotedSeq,
      prompt, prompt_context as context, delivery, ${safeInteger(sql`time_created`)} as created`,
    sql`from session_input where session_id = ${sessionID} and id = ${inputID}`,
    sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`prompt`)} + ${utf8Bytes(sql`prompt_context`)} + ${utf8Bytes(sql`delivery`)}`, inputLimits, budget)
  const input = inputs[0]
  if (input) {
    const prompt = Option.getOrUndefined(decodePrompt(input.prompt))
    const context = input.context === null ? undefined : Option.getOrUndefined(decodeContext(input.context))
    if (input.admittedSeq !== row.seq || input.promotedSeq !== row.seq || !prompt ||
      input.context !== null && !context || input.delivery !== data.delivery ||
      input.created !== DateTime.toEpochMillis(data.timestamp) ||
      !isDeepStrictEqual(encodePrompt(prompt), encodePrompt(data.prompt)) ||
      !isDeepStrictEqual(context && encodeContext(context), data.promptContext && encodeContext(data.promptContext)))
      return yield* refused("invalid-owner")
  }
  return { id: inputID, row, input, promoted, readCost: { rows: before.rows - budget.rows, bytes: before.bytes - budget.bytes } }
})

// Task's private projector may enrich exactly root structured.metadata. It is
// not part of the native output contract and never evidence for a selected child.
const withoutTaskMetadata = (value: Record<string, unknown>) => {
  const { metadata: ignored, ...output } = value
  return output
}

type SelectedChild = { id: string; parentID: string; projectID: string; member: string; archived: number | null }
type ChildInput = { id: string; admittedSeq: number; promotedSeq: number | null; delivery: string; created: number }
type ChildEvent = { id: string; seq: number; type: string; seal: string | null; matches: number }
type ChildProjection = { id: string; seq: number; type: string; matches: number }

// All raw child prompt/context comparisons stay inside SQLite. Return only
// exact identity, event versions, ordered sequence receipts and scalar matches.
const childAdmissionProof = Effect.fnUntraced(function* (db: Db, childID: string, inputID: string, budget: ReadBudget) {
  const inputs = yield* boundedRows<ChildInput>(db,
    sql`id, ${safeInteger(sql`admitted_seq`)} as admittedSeq, ${safeInteger(sql`promoted_seq`)} as promotedSeq,
      delivery, ${safeInteger(sql`time_created`)} as created`,
    sql`from session_input where session_id = ${childID} and id = ${inputID}`,
    sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`delivery`)}`, { rows: 1, bytes: 1024 }, budget)
  const input = inputs[0]
  if (!input || input.id !== inputID || !signed(input.admittedSeq) || input.admittedSeq < 0 ||
    !signed(input.created) || !["queue", "steer"].includes(input.delivery) ||
    input.promotedSeq !== null && (!signed(input.promotedSeq) || input.promotedSeq <= input.admittedSeq))
    return yield* refused("invalid-tool")
  const events = yield* boundedRows<ChildEvent>(db,
    sql`e.id, ${safeInteger(sql`e.seq`)} as seq, e.type, e.seal_hash as seal,
      case when length(cast(e.data as blob)) <= ${INPUT_BYTES} and length(cast(i.prompt as blob)) <= ${INPUT_BYTES}
        and coalesce(length(cast(i.prompt_context as blob)),0) <= ${INPUT_BYTES}
        and json_valid(e.data) and typeof(i.prompt) = 'text' and json_valid(i.prompt)
        and (i.prompt_context is null or (typeof(i.prompt_context) = 'text' and json_valid(i.prompt_context)))
      then json_extract(e.data,'$.sessionID') = i.session_id and json_extract(e.data,'$.messageID') = i.id
        and json_type(e.data,'$.timestamp') = 'integer' and json_extract(e.data,'$.timestamp') = i.time_created
        and json_extract(e.data,'$.delivery') = i.delivery and json_type(i.prompt,'$.text') = 'text'
        and json_extract(e.data,'$.prompt') = json(i.prompt)
        and json_extract(e.data,'$.promptContext') is
          case when i.prompt_context is not null then json(i.prompt_context) end
      else 0 end as matches`,
    sql`from event e join session_input i on i.session_id = e.aggregate_id and i.id = ${inputID}
      where e.aggregate_id = ${childID} and (e.type glob 'session.next.prompt.admitted.*' or e.type glob 'session.next.prompted.*')
      and (e.seq = i.admitted_seq or e.seq = i.promoted_seq or ${jsonField("e","messageID")} = i.id) order by e.seq`,
    sql`${utf8Bytes(sql`e.id`)} + ${utf8Bytes(sql`e.type`)} + ${utf8Bytes(sql`e.seal_hash`)}`, { rows: 2, bytes: 4096 }, budget)
  const [admitted, promoted] = events
  if (events.length !== (input.promotedSeq === null ? 1 : 2) || !admitted || admitted.seq !== input.admittedSeq ||
    admitted.type !== "session.next.prompt.admitted.1" ||
    events.some((e) => !locator(e.id) || !signed(e.seq) || e.matches !== 1) ||
    input.promotedSeq !== null && (!promoted || promoted.seq !== input.promotedSeq || promoted.type !== "session.next.prompted.1"))
    return yield* refused("invalid-tool")
  const projected = yield* boundedRows<ChildProjection>(db,
    sql`m.id, ${safeInteger(sql`m.seq`)} as seq, m.type,
      case when length(cast(m.data as blob)) <= ${INPUT_BYTES} and length(cast(i.prompt as blob)) <= ${INPUT_BYTES}
        and coalesce(length(cast(i.prompt_context as blob)),0) <= ${INPUT_BYTES}
        and typeof(m.data) = 'text' and json_valid(m.data) and typeof(i.prompt) = 'text' and json_valid(i.prompt)
        and (i.prompt_context is null or (typeof(i.prompt_context) = 'text' and json_valid(i.prompt_context)))
      then json_type(m.data,'$.time.created') = 'integer' and json_extract(m.data,'$.time.created') = i.time_created
        and json_extract(m.data,'$.text') = json_extract(i.prompt,'$.text')
        and json_extract(m.data,'$.files') is json_extract(i.prompt,'$.files')
        and json_extract(m.data,'$.agents') is json_extract(i.prompt,'$.agents')
        and json_extract(m.data,'$.promptContext') is
          case when i.prompt_context is not null then json(i.prompt_context) end
      else 0 end as matches`,
    sql`from session_message m join session_input i on i.session_id = m.session_id and i.id = m.id
      where m.session_id = ${childID} and m.id = ${inputID}`,
    sql`${utf8Bytes(sql`m.id`)} + ${utf8Bytes(sql`m.type`)}`, { rows: 1, bytes: 1024 }, budget)
  if (input.promotedSeq === null ? projected.length !== 0 : projected.length !== 1 ||
    projected[0].id !== inputID || projected[0].seq !== input.promotedSeq || projected[0].type !== "user" || projected[0].matches !== 1)
    return yield* refused("invalid-tool")
  return { input, admitted, promoted, projected: projected[0] }
})

const selectedChild = Effect.fnUntraced(function* (db: Db, parentID: string, childID: string, member: string, budget: ReadBudget) {
  const children = yield* boundedRows<SelectedChild>(db,
    sql`c.id, c.parent_id as parentID, c.project_id as projectID, c.agent as member, ${safeInteger(sql`c.time_archived`)} as archived`,
    sql`from session c join session p on p.id = c.parent_id and p.project_id = c.project_id where c.id = ${childID}
      and c.parent_id = ${parentID}`,
    sql`${utf8Bytes(sql`c.id`)} + ${utf8Bytes(sql`c.parent_id`)} + ${utf8Bytes(sql`c.project_id`)} + ${utf8Bytes(sql`c.agent`)}`,
    { rows: 1, bytes: 4096 }, budget)
  const child = children[0]
  if (!child || child.id !== childID || child.parentID !== parentID || child.member !== member ||
    !locator(child.projectID) || child.archived !== null) return yield* refused("invalid-tool")
  return child
})

type AdmissionEvent = Pick<ChildEvent, "id" | "seq" | "seal">
const eventIdentity = (event: ChildEvent): AdmissionEvent => ({ id: event.id, seq: event.seq, seal: event.seal })

/** Minimal immutable external causal binding for a previously validated parent
 * Task receipt. Parent event/row custody is fenced by the caller; neither the
 * child's prompt nor any native tool output is retained in this binding. */
export type TaskChildIdentity = {
  readonly parentID: string; readonly projectID: string; readonly childID: string; readonly member: string
}
export type GovernedChildBinding = TaskChildIdentity & {
  readonly messageID: string; readonly callID: string; readonly calledSeq: number; readonly terminalSeq: number
  readonly calledAt: number; readonly terminalAt: number
  readonly progress: { readonly id: string; readonly seq: number; readonly timestamp: number; readonly seal: string | null }
  readonly inputID: string; readonly created: number; readonly delivery: string
  readonly admitted: AdmissionEvent; readonly promoted?: AdmissionEvent
}

/** Recheck the external child side of a covered parent Task proof in the same
 * caller-owned snapshot. A queued admission may legitimately promote later;
 * already observed event identities cannot be silently replaced. */
const recheckGovernedAdmission = Effect.fnUntraced(function* (db: Db, binding: GovernedChildBinding, budget: ReadBudget) {
  const { parentID, projectID, childID, member, messageID, callID, calledSeq, terminalSeq, calledAt, terminalAt, progress } = binding
  if (![parentID, projectID, childID, member, messageID, callID, binding.inputID, progress.id].every(locator) ||
    ![calledSeq, terminalSeq, calledAt, terminalAt, progress.seq, progress.timestamp, binding.created].every(signed) ||
    calledSeq >= progress.seq || progress.seq >= terminalSeq || calledAt > progress.timestamp ||
    progress.timestamp > binding.created || binding.created > terminalAt) return yield* refused("invalid-tool")
  const { TaskTool } = yield* Effect.promise(() => import("../tool/task"))
  const promptID = TaskTool.taskPromptID({ sessionID: SessionSchema.ID.make(parentID),
    assistantMessageID: SessionMessage.ID.make(messageID), toolCallID: callID }, SessionSchema.ID.make(childID))
  if (promptID !== binding.inputID) return yield* refused("invalid-tool")
  const admission = yield* childAdmissionProof(db, childID, promptID, budget)
  if (admission.input.created !== binding.created || admission.input.delivery !== binding.delivery ||
    !isDeepStrictEqual(eventIdentity(admission.admitted), binding.admitted) ||
    binding.promoted && (!admission.promoted || !isDeepStrictEqual(eventIdentity(admission.promoted), binding.promoted)))
    return yield* refused("invalid-tool")
  return true as const
})

/** Recheck each retained child's exact external identity once, even for
 * historical/idle direct Tasks no longer represented in live inventory.
 * Governed logical resumes additionally retain their own native admission. */
export const recheckTaskChild = Effect.fnUntraced(function* (db: Db, identity: TaskChildIdentity,
  causal: readonly GovernedChildBinding[], budget: ReadBudget) {
  const { parentID, projectID, childID, member } = identity
  if (![parentID, projectID, childID, member].every(locator) || childID === parentID) return yield* refused("invalid-tool")
  const child = yield* selectedChild(db, parentID, childID, member, budget)
  if (child.projectID !== projectID) return yield* refused("invalid-tool")
  const calls = new Set<string>()
  for (const binding of causal) {
    const key = JSON.stringify([binding.messageID, binding.callID])
    if (binding.parentID !== parentID || binding.projectID !== projectID || binding.childID !== childID ||
      binding.member !== member || calls.has(key)) return yield* refused("invalid-tool")
    calls.add(key)
    yield* recheckGovernedAdmission(db, binding, budget)
  }
  return true as const
})
export const recheckGovernedChild = (db: Db, binding: GovernedChildBinding, budget: ReadBudget) =>
  recheckTaskChild(db, binding, [binding], budget)

const selectedTask = Effect.fnUntraced(function* (db: Db, parentID: string, messageID: string, callID: string,
  input: Record<string, unknown>, structured: Record<string, unknown>, calledSeq: number, terminalSeq: number,
  calledAt: number, terminalAt: number, budget: ReadBudget) {
  const { TaskTool } = yield* Effect.promise(() => import("../tool/task"))
  const output = Option.getOrUndefined(Schema.decodeUnknownOption(TaskTool.Output, { onExcessProperty: "error" })(withoutTaskMetadata(structured)))
  if (!output || output.sessionID !== output.sessionId || output.agent !== output.agentId ||
    output.parentSessionId !== parentID || output.agentId !== input.subagent_type ||
    !locator(output.sessionId) || !locator(output.agentId) || output.sessionId === parentID ||
    input.task_id !== undefined && (typeof input.task_id !== "string" || input.task_id.trim() === ""))
    return yield* refused("invalid-tool")
  const child = yield* selectedChild(db, parentID, output.sessionId, output.agentId, budget)
  if (input.task_id === undefined || input.task_id === child.id) return { output, child, causal: undefined }
  // A governance-selected execution child can differ from the logical task ID.
  // This proves only that native call selected and admitted that exact child.
  const progress = yield* boundedRows<Progress & { timestamp: number }>(db,
    sql`p.id, ${safeInteger(sql`p.seq`)} as seq, p.type, ${sql.raw(workingMemoryProgressKey("p","assistant"))} as messageID,
      ${sql.raw(workingMemoryProgressKey("p","call"))} as callID, ${jsonField("p","sessionID")} as sessionID,
      ${jsonField("p","structured.parentSessionId")} as parent, ${jsonField("p","structured.agentId")} as agent, p.seal_hash as seal,
      ${safeInteger(sql`case when json_valid(p.data) then case when json_type(p.data,'$.timestamp') = 'integer'
        then json_extract(p.data,'$.timestamp') end end`)} as timestamp`,
    sql`from event p indexed by ${sql.raw(workingMemoryProgressIndex)} where p.aggregate_id = ${parentID}
      and ${sql.raw(workingMemoryProgressPredicate("p"))} and (${sql.raw(workingMemoryProgressKey("p","child"))}) = ${child.id}
      and (${sql.raw(workingMemoryProgressKey("p","assistant"))}) = ${messageID}
      and (${sql.raw(workingMemoryProgressKey("p","call"))}) = ${callID} order by p.seq`,
    sql.join([utf8Bytes(sql`p.id`), utf8Bytes(sql`p.type`), utf8Bytes(sql`p.seal_hash`),
      ...["assistantMessageID","callID","sessionID","structured.parentSessionId","structured.agentId"].map((path) => utf8Bytes(jsonField("p",path)))], sql` + `),
    maxScalarRows, budget)
  if (!progress.some((event) => event.seq > calledSeq && event.seq < terminalSeq) ||
    progress.some((event) => !locator(event.id) || !signed(event.seq) || !signed(event.timestamp) || event.seq <= calledSeq ||
      event.type !== "session.next.tool.progress.1" || event.sessionID !== parentID || event.parent !== parentID ||
      event.agent !== child.member || event.messageID !== messageID || event.callID !== callID)) return yield* refused("invalid-tool")
  const promptID = TaskTool.taskPromptID({ sessionID: SessionSchema.ID.make(parentID),
    assistantMessageID: SessionMessage.ID.make(messageID), toolCallID: callID }, SessionSchema.ID.make(child.id))
  const admission = yield* childAdmissionProof(db, child.id, promptID, budget)
  // Parent/child aggregate sequences cannot be compared across sessions. The
  // actual native Task must admit its child before reporting success. An exact
  // retry may publish additional progress later, so require an earlier genuine
  // preterminal progress whose wall timestamp brackets admission. Equal times
  // are normal at millisecond resolution; incoherent clocks fail closed.
  const proving = progress.find((event) => event.seq > calledSeq && event.seq < terminalSeq &&
    calledAt <= event.timestamp && event.timestamp <= admission.input.created)
  if (!signed(calledAt) || !signed(terminalAt) || admission.input.created > terminalAt || !proving)
    return yield* refused("invalid-tool")
  const binding: GovernedChildBinding = { parentID, projectID: child.projectID, childID: child.id, member: child.member,
    messageID, callID, calledSeq, terminalSeq, calledAt, terminalAt,
    progress: { id: proving.id, seq: proving.seq, timestamp: proving.timestamp, seal: proving.seal },
    inputID: promptID, created: admission.input.created, delivery: admission.input.delivery,
    admitted: eventIdentity(admission.admitted), ...(admission.promoted ? { promoted: eventIdentity(admission.promoted) } : {}),
  }
  return { output, child, causal: { progress, admission, binding } }
})

// Physical call/terminal custody shared by native and provider-executed tools.
// Provider settlement may not be an Orchestra journal receipt or citable evidence.
const physicalTool = Effect.fnUntraced(function* (db: Db, sessionID: string, messageID: string, callID: string, name: string, budget: ReadBudget) {
  if (![sessionID, messageID, callID, name].every(locator)) return yield* refused("invalid-request")
  const row = yield* messageByID(db, sessionID, messageID, inputLimits, budget)
  if (row.seq < 0 || row.decoded.type !== "assistant") return yield* refused("invalid-tool")
  const calls = row.decoded.content.filter((part) => part.type === "tool" && part.id === callID)
  const call = calls[0]
  if (calls.length !== 1 || call?.type !== "tool" || call.name !== name || !call.time.completed || !call.time.ran ||
    !call.provider || call.state.status !== "completed" && call.state.status !== "error") return yield* refused("invalid-tool")
  const events = yield* readEvents(db, sessionID, sql`(type glob 'session.next.tool.called.*' or type glob 'session.next.tool.success.*' or type glob 'session.next.tool.failed.*')
    and ${jsonField("event","assistantMessageID")} = ${messageID} and ${jsonField("event","callID")} = ${callID}`, rawEventsLimits, budget)
  const called = events[0], terminal = events[1]
  if (events.length !== 2 || !called || !terminal || called.seq <= row.seq ||
    terminal.seq <= called.seq || called.type !== "session.next.tool.called.1") return yield* refused("invalid-tool")
  const callData = eventData(SessionEvent.Tool.Called.data, called.data)
  if (!callData || callData.sessionID !== sessionID || callData.assistantMessageID !== messageID ||
    callData.callID !== callID || callData.tool !== name ||
    DateTime.toEpochMillis(callData.timestamp) !== DateTime.toEpochMillis(call.time.ran) ||
    !isDeepStrictEqual(callData.provider.metadata, call.provider.metadata) ||
    !isDeepStrictEqual(callData.input, call.state.input)) return yield* refused("invalid-tool")
  const succeeded = call.state.status === "completed"
  if (succeeded && terminal.type !== "session.next.tool.success.1" || !succeeded && terminal.type !== "session.next.tool.failed.1")
    return yield* refused("invalid-tool")
  const terminalMatches = (data: { sessionID: string; assistantMessageID: string; callID: string;
    timestamp: typeof call.time.ran; provider: { executed: boolean; metadata?: unknown } }) =>
    data.sessionID === sessionID && data.assistantMessageID === messageID && data.callID === callID &&
    DateTime.toEpochMillis(data.timestamp!) === DateTime.toEpochMillis(call.time.completed!) &&
    (callData.provider.executed || data.provider.executed) === call.provider!.executed &&
    isDeepStrictEqual(data.provider.metadata, call.provider!.resultMetadata)
  let terminalStructured: Record<string, unknown> | undefined
  if (call.state.status === "completed") {
    const data = eventData(SessionEvent.Tool.Success.data, terminal.data)
    const nativeTask = name === "task" && call.provider.executed === false
    if (!data || !terminalMatches(data) ||
      !isDeepStrictEqual(data.content, call.state.content) ||
      !isDeepStrictEqual(nativeTask ? withoutTaskMetadata(data.structured) : data.structured,
        nativeTask ? withoutTaskMetadata(call.state.structured) : call.state.structured) ||
      !isDeepStrictEqual(data.result, call.state.result) || !isDeepStrictEqual(data.outputPaths ?? [], call.state.outputPaths ?? []) ||
      !isDeepStrictEqual(data.metadata, call.state.metadata)) return yield* refused("invalid-tool")
    terminalStructured = data.structured
  } else {
    const data = eventData(SessionEvent.Tool.Failed.data, terminal.data)
    if (!data || !terminalMatches(data) ||
      !isDeepStrictEqual(data.error, call.state.error) || !isDeepStrictEqual(data.result, call.state.result) ||
      !isDeepStrictEqual(data.metadata, call.state.metadata)) return yield* refused("invalid-tool")
  }
  return { row, call, called, terminal, terminalStructured, calledAt: DateTime.toEpochMillis(callData.timestamp),
    terminalAt: DateTime.toEpochMillis(call.time.completed) }
})

export const providerToolReceipt = Effect.fnUntraced(function* (db: Db, sessionID: string, messageID: string, callID: string, name: string, budget: ReadBudget = { ...RAW_LIMITS }) {
  const before = { ...budget }
  const receipt = yield* physicalTool(db, sessionID, messageID, callID, name, budget)
  if (receipt.call.provider?.executed !== true) return yield* refused("invalid-tool")
  return { ...receipt, readCost: { rows: before.rows - budget.rows, bytes: before.bytes - budget.bytes } }
})

export const toolReceipt = Effect.fnUntraced(function* (db: Db, sessionID: string, messageID: string, callID: string, name: string, budget: ReadBudget = { ...RAW_LIMITS }) {
  const before = { ...budget }
  const { row, call, called, terminal, terminalStructured, calledAt, terminalAt } = yield* physicalTool(db, sessionID, messageID, callID, name, budget)
  if (call.provider?.executed !== false) return yield* refused("invalid-tool")
  const succeeded = call.state.status === "completed"
  const journal = yield* boundedRows<Journal & { evidence: string | null }>(db,
    sql`${journalColumns}, j.evidence`, journalRelation(sessionID,
      sql`j.assistant_message_id = ${messageID} and j.call_id = ${callID}`),
    sql`${journalBytes} + ${utf8Bytes(sql`j.evidence`)}`, { rows: 2, bytes: 64 * 1024 }, budget)
  if (journal.length !== 1 || !validJournalIdentity(journal[0]) || journal[0].name !== name || journal[0].executor !== "orchestra" ||
    journal[0].source !== "runtime" || journal[0].outcome !== (succeeded ? "succeeded" : "failed"))
    return yield* refused("invalid-tool")
  const taskSelection = name === "task" && call.state.status === "completed" && terminalStructured
    ? yield* selectedTask(db, sessionID, messageID, callID, call.state.input, terminalStructured, called.seq, terminal.seq, calledAt, terminalAt, budget)
    : undefined
  let answer: { questions: readonly Question.Prompt[]; answers: readonly Question.Answer[] } | undefined
  if (name === "question" && call.state.status === "completed") {
    const questions = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.Array(Question.Prompt))(call.state.input.questions))
    const answers = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.Array(Question.Answer))(call.state.structured.answers))
    if (!questions || !answers || questions.length !== answers.length) return yield* refused("invalid-tool")
    // Only one actual question and one nonempty literal choice are citable as an owner answer.
    // Multiple/unanswered questions remain completed tool evidence, never a guessed uN.
    if (questions.length === 1 && answers[0]?.length === 1 && answers[0][0].trim().length > 0) answer = { questions, answers }
  }
  return { row, call, called, terminal, terminalStructured, journal: journal[0], answer, taskSelection, readCost: { rows: before.rows - budget.rows, bytes: before.bytes - budget.bytes } }
})

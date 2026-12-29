export * as BoardMetricFacts from "./metric-facts"
import { and, inArray, sql, asc, eq } from "drizzle-orm"
import { Effect } from "effect"
import { Board as S } from "@orchestra/schema/board"
import { SessionEvent } from "@orchestra/schema/session-event"
import { EventV2 } from "../event"
import type { Database } from "../database/database"
import { BoardMetricPeriod } from "./metric-period"

const type = (e: { type: string; durable?: { version: number } }) => EventV2.versionedType(e.type, e.durable!.version)
export type Kind = "start" | "end" | "failure" | "tool-called" | "tool-failed"
const types = new Map<string, Kind>([
  [type(SessionEvent.Step.Started), "start"],
  [type(SessionEvent.Step.Ended), "end"],
  [type(SessionEvent.Step.Failed), "failure"],
  [type(SessionEvent.Tool.Called), "tool-called"],
  [type(SessionEvent.Tool.Failed), "tool-failed"],
])
export type Metadata = {
  id: string; aggregateID: string; sessionID: string | null; seq: number; kind: Kind
  at: number | null; assistantID: string | null; seat: string | null; provider: string | null
  model: string | null; variant: string | null; usd: number | null; costSource: string | null
  usageKnown: number | boolean | null; input: number | null; output: number | null
  reasoning: number | null; cacheRead: number | null; cacheWrite: number | null; callID: string | null
}

/** Read durable metadata, never prompt text, tool payloads, or error content. */
export const read = Effect.fnUntraced(function* (db: Pick<Database.Interface["db"], "select">, sessionIDs: readonly string[]) {
  const ids = [...new Set(sessionIDs)], result: Metadata[] = [], E = EventV2.EventTable
  for (let i = 0; i < ids.length; i += 200) {
    const rows = yield* db.select({
      id: E.id, aggregateID: E.aggregate_id, seq: E.seq, type: E.type,
      sessionID: sql<string | null>`json_extract(${E.data},'$.sessionID')`,
      at: sql<number | null>`json_extract(${E.data},'$.timestamp')`,
      assistantID: sql<string | null>`json_extract(${E.data},'$.assistantMessageID')`,
      seat: sql<string | null>`json_extract(${E.data},'$.agent')`,
      provider: sql<string | null>`json_extract(${E.data},'$.model.providerID')`,
      model: sql<string | null>`json_extract(${E.data},'$.model.id')`,
      variant: sql<string | null>`json_extract(${E.data},'$.model.variant')`,
      usd: sql<number | null>`json_extract(${E.data},'$.cost')`,
      costSource: sql<string | null>`json_extract(${E.data},'$.costSource')`,
      usageKnown: sql<number | null>`json_extract(${E.data},'$.usageKnown')`,
      input: sql<number | null>`json_extract(${E.data},'$.tokens.input')`,
      output: sql<number | null>`json_extract(${E.data},'$.tokens.output')`,
      reasoning: sql<number | null>`json_extract(${E.data},'$.tokens.reasoning')`,
      cacheRead: sql<number | null>`json_extract(${E.data},'$.tokens.cache.read')`,
      cacheWrite: sql<number | null>`json_extract(${E.data},'$.tokens.cache.write')`,
      callID: sql<string | null>`json_extract(${E.data},'$.callID')`,
    }).from(E).where(and(inArray(E.aggregate_id, ids.slice(i, i + 200)), inArray(E.type, [...types.keys()])))
      .orderBy(asc(E.aggregate_id), asc(E.seq)).all().pipe(Effect.orDie)
    for (const { type, ...r } of rows) {
      const kind = types.get(type)
      if (!kind) throw Error("Unexpected metric event")
      result.push({ ...r, kind })
    }
  }
  return result
})

export type RootWindow = {sessionID: string; issueID: string; fromSeq: number; toSeq: number | null}
export type Ownership = {direct: ReadonlyMap<string, ReadonlySet<string>>; windows: readonly RootWindow[]}
export type Allocation = {kind: "owned"; issueID: string} | {kind: "unattributed" | "ambiguous"; issueID: null}
export function allocation(o: Ownership, sessionID: string, seq: number): Allocation {
  const direct = o.direct.get(sessionID)
  const windows = o.windows.filter(w => w.sessionID === sessionID && seq > w.fromSeq && (w.toSeq === null || seq < w.toSeq))
  const choices = new Set([...(direct ?? []), ...windows.map(w => w.issueID)])
  if (choices.size > 1 || windows.length > 1 || (direct && windows.length)) return {kind: "ambiguous", issueID: null}
  const id = [...choices][0]
  return id ? {kind: "owned", issueID: id} : {kind: "unattributed", issueID: null}
}

export type Usage = {input: number; output: number; reasoning: number; cacheRead: number; cacheWrite: number}
export type Fact = {
  id: string; sessionID: string; assistantID: string; seat: string; provider: string; model: string; variant: string | null
  allocation: Allocation; start: number; end: number | null; failure: number | null; usd: number | null; usage: Usage | null
  calls: number[]; toolFailures: number[]; unmatchedToolFailures: number[]
}
const validAt = (v: number | null): v is number => v !== null && Number.isSafeInteger(v) && v >= 0
const validSeq = (v: number) => Number.isSafeInteger(v) && v >= 0
const validString = (v: string | null): v is string => typeof v === "string" && v.length > 0
const usage = (r: Metadata | undefined): Usage | null => {
  if (!r || (r.usageKnown !== true && r.usageKnown !== 1)) return null
  const {input, output, reasoning, cacheRead, cacheWrite} = r
  if (!validAt(input) || !validAt(output) || !validAt(reasoning) || !validAt(cacheRead) || !validAt(cacheWrite)) return null
  return {input, output, reasoning, cacheRead, cacheWrite}
}
export function facts(rows: readonly Metadata[], o: Ownership) {
  const groups = new Map<string, Metadata[]>(), seen = new Set<string>()
  let invalid = 0
  for (const r of rows) {
    if (!r.id || seen.has(r.id) || !validString(r.sessionID) || r.aggregateID !== r.sessionID || !validString(r.assistantID) || !validAt(r.at) || !validSeq(r.seq)) { invalid++; continue }
    seen.add(r.id)
    const key = JSON.stringify([r.sessionID, r.assistantID]), list = groups.get(key) ?? []
    list.push(r); groups.set(key, list)
  }
  const found: Fact[] = []
  for (const list of groups.values()) {
    const starts = list.filter(r => r.kind === "start"), ends = list.filter(r => r.kind === "end"), failures = list.filter(r => r.kind === "failure")
    const s = starts[0], end = ends[0], failure = failures[0]
    if (starts.length !== 1 || !s || !validString(s.seat) || !validString(s.provider) || !validString(s.model) || !validAt(s.at) || !validString(s.sessionID) || !validString(s.assistantID)) { invalid++; continue }
    const after = (r: Metadata) => r.seq > s.seq && validAt(r.at) && r.at >= s.at!
    // The runner may settle billing, then fail during cleanup. Count one settlement, not two.
    if (ends.length > 1 || failures.length > 1 || (end && !after(end)) || (failure && !after(failure)) || (end && failure && (failure.seq <= end.seq || failure.at! < end.at!))) { invalid++; continue }
    const calls: number[] = [], toolFailures: number[] = [], unmatchedToolFailures: number[] = []
    const called = new Map<string, Metadata>(), failed = new Set<string>()
    for (const r of list.filter(r => r.kind === "tool-called" || r.kind === "tool-failed").sort((a, b) => a.seq - b.seq)) {
      if (!after(r) || !validString(r.callID)) { invalid++; continue }
      if (r.kind === "tool-called") {
        if (called.has(r.callID) || failed.has(r.callID)) { invalid++; continue }
        called.set(r.callID, r); calls.push(r.at!)
      } else {
        if (failed.has(r.callID)) { invalid++; continue }
        failed.add(r.callID); toolFailures.push(r.at!)
        if (!called.has(r.callID)) unmatchedToolFailures.push(r.at!)
      }
    }
    const usd = end?.costSource === "provider" && s.provider !== "claude-code" && typeof end.usd === "number" && Number.isFinite(end.usd) && end.usd > 0 ? end.usd : null
    found.push({id: s.id, sessionID: s.sessionID, assistantID: s.assistantID, seat: s.seat, provider: s.provider, model: s.model, variant: s.variant, allocation: allocation(o, s.sessionID, s.seq), start: s.at, end: end?.at ?? null, failure: failure?.at ?? null, usd, usage: usage(end), calls, toolFailures, unmatchedToolFailures})
  }
  return {facts: found, invalid}
}

export type Bounds = ReturnType<typeof BoardMetricPeriod.bounds>
export function measure(facts: readonly Fact[], b: Bounds) {
  let started = 0, settled = 0, errors = 0, toolCalls = 0, toolErrors = 0, unmatchedToolErrors = 0, incomplete = 0, knownUsage = 0, knownCost = 0, unknownUsage = 0, unknownCost = 0
  let usd: number | null = null, durationMs: number | null = null, tokens: Usage | null = null
  const seen = new Set<string>(), has = (at: number | null) => at !== null && BoardMetricPeriod.includes(b, at)
  for (const f of facts) {
    if (seen.has(f.id)) continue
    seen.add(f.id)
    const terminal = f.end ?? f.failure
    if (has(f.start)) { started++; if (terminal === null || terminal > b.asOf) incomplete++ }
    if (has(terminal)) {
      settled++; durationMs = (durationMs ?? 0) + terminal! - f.start
      if (f.usd === null) unknownCost++; else { knownCost++; usd = (usd ?? 0) + f.usd }
      if (f.usage === null) unknownUsage++; else {
        knownUsage++; tokens = tokens ?? {input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0}
        for (const key of Object.keys(tokens) as (keyof Usage)[]) tokens[key] += f.usage[key]
      }
    }
    if (has(f.failure)) errors++
    toolCalls += f.calls.filter(has).length; toolErrors += f.toolFailures.filter(has).length; unmatchedToolErrors += f.unmatchedToolFailures.filter(has).length
  }
  return {started, settled, errors, toolCalls, toolErrors, unmatchedToolErrors, incomplete, knownUsage, knownCost, unknownUsage, unknownCost, usd, durationMs, tokens, partial: incomplete > 0 || unknownUsage > 0 || unknownCost > 0}
}

/** Session creation and historical binds, not mutable current seat configuration. */
export const lineage = Effect.fnUntraced(function* (
  db: Pick<Database.Interface["db"], "select">,
  coreProjectID: string,
  boardProjectID: string,
  bindings: ReadonlyMap<string, ReadonlySet<string>>,
  roots: ReadonlySet<string>,
) {
  const E = EventV2.EventTable
  const created = yield* db.select({
    aggregateID: E.aggregate_id,
    sessionID: sql<string | null>`json_extract(${E.data},'$.sessionID')`,
    parentID: sql<string | null>`json_extract(${E.data},'$.parentID')`,
  }).from(E).where(and(eq(E.type, type(SessionEvent.Created)), sql`json_extract(${E.data},'$.projectID') = ${coreProjectID}`)).all().pipe(Effect.orDie)
  const byID = new Map<string, {parentID: string | null}>(), duplicate = new Set<string>(), children = new Map<string, string[]>()
  for (const r of created) {
    if (!r.sessionID || r.sessionID !== r.aggregateID) continue
    if (byID.has(r.sessionID)) { duplicate.add(r.sessionID); continue }
    byID.set(r.sessionID, {parentID: r.parentID})
    if (r.parentID) { const list = children.get(r.parentID) ?? []; list.push(r.sessionID); children.set(r.parentID, list) }
  }
  const direct = new Map<string, Set<string>>()
  let unavailable = 0
  const propagate = (id: string, owners: ReadonlySet<string>) => {
    const set = direct.get(id) ?? new Set<string>()
    for (const wp of owners) set.add(wp)
    direct.set(id, set)
  }
  for (const [id, owners] of bindings) {
    if (!byID.has(id) || duplicate.has(id) || byID.get(id)!.parentID === null || roots.has(id)) { unavailable++; continue }
    const seen = new Set<string>(), stack = [id]
    while (stack.length) {
      const x = stack.pop()!
      if (seen.has(x)) { unavailable++; continue }
      seen.add(x)
      if (duplicate.has(x) || roots.has(x)) { unavailable++; continue }
      propagate(x, owners)
      for (const child of children.get(x) ?? []) stack.push(child)
    }
  }
  const validRoots = new Set<string>()
  for (const id of roots) {
    if (byID.has(id) && !duplicate.has(id) && byID.get(id)!.parentID === null) validRoots.add(id)
    else unavailable++
  }
  // No duplicated expenses across historical Board binds.
  const ids = [...direct.keys(), ...validRoots], foreign = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const hits = yield* db.select({
      sessionID: sql<string | null>`CASE WHEN json_extract(${E.data},'$.action.kind')='task-review-bind' THEN json_extract(${E.data},'$.action.reviewerSessionID') ELSE json_extract(${E.data},'$.action.sessionID') END`,
      projectID: sql<string | null>`json_extract(${E.data},'$.projectID')`,
      issueID: sql<string | null>`json_extract(${E.data},'$.issueID')`,
      aggregateID: E.aggregate_id,
    }).from(E).where(and(eq(E.type, type(S.Event.NativeEvent)), inArray(sql<string>`json_extract(${E.data},'$.action.kind')`,['bind','task-bind','task-review-bind','wp-chain-bind']), inArray(sql<string>`CASE WHEN json_extract(${E.data},'$.action.kind')='task-review-bind' THEN json_extract(${E.data},'$.action.reviewerSessionID') ELSE json_extract(${E.data},'$.action.sessionID') END`, ids.slice(i, i + 200)))).all().pipe(Effect.orDie)
    for (const hit of hits) {
      if (!hit.sessionID) continue
      if (hit.projectID !== boardProjectID || hit.aggregateID !== "board-native:" + boardProjectID || !hit.issueID || validRoots.has(hit.sessionID)) { foreign.add(hit.sessionID); continue }
      direct.get(hit.sessionID)?.add(hit.issueID)
    }
  }
  for (const id of foreign) {
    const stack = [id], seen = new Set<string>()
    while (stack.length) {
      const x = stack.pop()!
      if (seen.has(x)) continue
      seen.add(x)
      if (direct.delete(x)) unavailable++
      if (validRoots.delete(x)) unavailable++
      for (const c of children.get(x) ?? []) stack.push(c)
    }
  }
  return {direct, roots: validRoots, unavailable}
})

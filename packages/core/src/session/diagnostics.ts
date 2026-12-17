export * as SessionDiagnostics from "./diagnostics"

import { and, eq, isNull, sql } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { TokenComponent } from "@orchestra/schema/llm"
import { Database } from "../database/database"
import type { Location } from "../location"
import { SessionSchema } from "./schema"
import { SessionTable } from "./sql"
import { INTERRUPTED_TURN } from "./runner/index"

export const LIMITS = { sessions: 32, turns: 256, tools: 512, groups: 8 } as const
export type Scope = { readonly projectID: Location.Info["project"]["id"] } & Location.Ref

const components = Schema.Array(TokenComponent)
const decodeComponents = Schema.decodeUnknownOption(Schema.fromJsonString(components))
const Accounting = Schema.Struct({
  knownUsageTurns: Schema.Number,
  attribution: Schema.optional(components),
  unknownUsageTurns: Schema.Number,
  tokens: Schema.Struct({ input: Schema.Number, output: Schema.Number, reasoning: Schema.Number,
    cacheRead: Schema.Number, cacheWrite: Schema.Number }),
  costUSD: Schema.Struct({ provider: Schema.Number, catalog: Schema.Number, unknownTurns: Schema.Number }),
})
export const Summary = Schema.Struct({
  sessionID: SessionSchema.ID,
  parentID: Schema.NullOr(SessionSchema.ID),
  coverage: Schema.Struct({
    source: Schema.Literal("v2"),
    turns: Schema.Number,
    tools: Schema.Number,
    turnLimit: Schema.Number,
    toolLimit: Schema.Number,
    turnsTruncated: Schema.Boolean,
    toolsTruncated: Schema.Boolean,
    legacyMessagesExcluded: Schema.Boolean,
    modelGroupsOmitted: Schema.Number,
    toolGroupsOmitted: Schema.Number,
  }),
  turns: Schema.Struct({ completed: Schema.Number, failed: Schema.Number, interrupted: Schema.Number,
    incomplete: Schema.Number }),
  accounting: Accounting,
  completedTurnDurationMs: Schema.Number,
  unknownDurationTurns: Schema.Number,
  observedWindowMs: Schema.NullOr(Schema.Number),
  models: Schema.Array(Schema.Struct({ providerID: Schema.String, modelID: Schema.String,
    turns: Schema.Number, accounting: Accounting })),
  tools: Schema.Array(Schema.Struct({ name: Schema.String, calls: Schema.Number, completed: Schema.Number,
    failed: Schema.Number, incomplete: Schema.Number, completedDurationMs: Schema.Number,
    unknownDurationCalls: Schema.Number })),
})
export type Summary = typeof Summary.Type

function placement(scope: Scope) {
  return and(eq(SessionTable.project_id, scope.projectID), eq(SessionTable.directory, scope.directory),
    scope.workspaceID ? eq(SessionTable.workspace_id, scope.workspaceID) : isNull(SessionTable.workspace_id))
}

/** Metadata only. Callers authorize each target before collecting its measurements. */
export const locate = Effect.fn("SessionDiagnostics.locate")(function* (sessionID: SessionSchema.ID, scope: Scope) {
  const database = yield* Database.Service
  const rows = yield* database.db.select({ sessionID: SessionTable.id, parentID: SessionTable.parent_id })
    .from(SessionTable).where(and(eq(SessionTable.id, sessionID), placement(scope))).limit(1).all().pipe(Effect.orDie)
  return rows[0]
})

/** A foreign placement cannot be a bridge to another descendant. The extra row detects the bound. */
export const children = Effect.fn("SessionDiagnostics.children")(function* (
  sessionID: SessionSchema.ID, scope: Scope, limit: number,
) {
  const database = yield* Database.Service
  return yield* database.db.select({ sessionID: SessionTable.id, parentID: SessionTable.parent_id })
    .from(SessionTable).where(and(eq(SessionTable.parent_id, sessionID), placement(scope)))
    .orderBy(SessionTable.id).limit(bound(limit, LIMITS.sessions, 0) + 1).all().pipe(Effect.orDie)
})

type Turn = {
  id: string; providerID: unknown; modelID: unknown; created: unknown; completed: unknown
  failed: number; interrupted: number; usageKnown: unknown; attribution: unknown; input: unknown; output: unknown
  reasoning: unknown; cacheRead: unknown; cacheWrite: unknown; cost: unknown; costSource: unknown
}
type ToolRow = { name: unknown; status: unknown; started: unknown; completed: unknown }

/** Reads bounded numeric/identity projections, never transcripts, tool arguments, output, or error text. */
export const collect = Effect.fn("SessionDiagnostics.collect")(function* (input: {
  sessionID: SessionSchema.ID; scope: Scope; turnLimit?: number; toolLimit?: number
}) {
  const target = yield* locate(input.sessionID, input.scope)
  if (!target) return undefined
  const database = yield* Database.Service
  const turnLimit = bound(input.turnLimit, LIMITS.turns)
  const toolLimit = bound(input.toolLimit, LIMITS.tools)
  // Recheck placement on every data query: a Session may have moved after authorization/discovery.
  const rows = yield* database.db.all<Turn>(sql`
    SELECT m.id,
      json_extract(m.data, '$.model.providerID') AS providerID, json_extract(m.data, '$.model.id') AS modelID,
      json_extract(m.data, '$.time.created') AS created, json_extract(m.data, '$.time.completed') AS completed,
      CASE WHEN json_type(m.data, '$.error') = 'object' THEN 1 ELSE 0 END AS failed,
      CASE WHEN json_extract(m.data, '$.error.message') = ${INTERRUPTED_TURN} THEN 1 ELSE 0 END AS interrupted,
      CASE WHEN json_array_length(m.data, '$.attribution') BETWEEN 1 AND 7
        THEN substr(json_extract(m.data, '$.attribution'), 1, 2048) END AS attribution,
      json_extract(m.data, '$.usageKnown') AS usageKnown, json_extract(m.data, '$.tokens.input') AS input,
      json_extract(m.data, '$.tokens.output') AS output, json_extract(m.data, '$.tokens.reasoning') AS reasoning,
      json_extract(m.data, '$.tokens.cache.read') AS cacheRead, json_extract(m.data, '$.tokens.cache.write') AS cacheWrite,
      json_extract(m.data, '$.cost') AS cost, json_extract(m.data, '$.costSource') AS costSource
    FROM session_message m JOIN session ON session.id = m.session_id
    WHERE m.session_id = ${input.sessionID} AND m.type = 'assistant' AND ${placement(input.scope)}
    ORDER BY m.seq DESC LIMIT ${turnLimit + 1}
  `).pipe(Effect.orDie)
  const turns = rows.slice(0, turnLimit)
  const ids = turns.map((row) => row.id)
  const toolRows = ids.length === 0 ? [] : yield* database.db.all<ToolRow>(sql`
    SELECT json_extract(part.value, '$.name') AS name, json_extract(part.value, '$.state.status') AS status,
      coalesce(json_extract(part.value, '$.time.ran'), json_extract(part.value, '$.time.created')) AS started,
      json_extract(part.value, '$.time.completed') AS completed
    FROM session_message m JOIN session ON session.id = m.session_id, json_each(m.data, '$.content') part
    WHERE m.session_id = ${input.sessionID} AND ${placement(input.scope)}
      AND m.id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
      AND json_extract(part.value, '$.type') = 'tool'
    ORDER BY m.seq DESC, CAST(part.key AS INTEGER) LIMIT ${toolLimit + 1}
  `).pipe(Effect.orDie)
  const legacy = yield* database.db.all<{ present: number }>(sql`
    SELECT 1 AS present FROM message m JOIN session ON session.id = m.session_id
    WHERE m.session_id = ${input.sessionID} AND ${placement(input.scope)} LIMIT 1
  `).pipe(Effect.orDie)
  if (!(yield* locate(input.sessionID, input.scope))) return undefined
  return summarize(target, turns, toolRows.slice(0, toolLimit), {
    source: "v2", turns: turns.length, tools: Math.min(toolRows.length, toolLimit), turnLimit, toolLimit,
    turnsTruncated: rows.length > turnLimit, toolsTruncated: toolRows.length > toolLimit,
    legacyMessagesExcluded: legacy.length > 0,
  })
})

function summarize(target: { sessionID: SessionSchema.ID; parentID: SessionSchema.ID | null }, turns: Turn[],
  toolRows: ToolRow[], coverage: Omit<Summary["coverage"], "modelGroupsOmitted" | "toolGroupsOmitted">): Summary {
  const accounting = emptyAccounting()
  const status = { completed: 0, failed: 0, interrupted: 0, incomplete: 0 }
  const duration = { total: 0, unknown: 0 }
  const times: number[] = []
  const models = new Map<string, { providerID: string; modelID: string; turns: number; accounting: ReturnType<typeof emptyAccounting> }>()
  turns.forEach((turn) => {
    addAccounting(accounting, turn)
    const providerID = identifier(turn.providerID)
    const modelID = identifier(turn.modelID)
    const key = `${providerID}\0${modelID}`
    const model = models.get(key) ?? { providerID, modelID, turns: 0, accounting: emptyAccounting() }
    model.turns++
    addAccounting(model.accounting, turn)
    models.set(key, model)
    const completed = finite(turn.completed)
    const created = finite(turn.created)
    if (turn.interrupted) status.interrupted++
    else if (turn.failed) status.failed++
    else if (completed !== undefined) status.completed++
    else status.incomplete++
    if (created !== undefined && completed !== undefined && completed >= created) {
      duration.total += completed - created
      times.push(created, completed)
    } else duration.unknown++
  })
  const tools = new Map<string, { name: string; calls: number; completed: number; failed: number; incomplete: number;
    completedDurationMs: number; unknownDurationCalls: number }>()
  toolRows.forEach((row) => {
    const name = identifier(row.name)
    const tool = tools.get(name) ?? { name, calls: 0, completed: 0, failed: 0, incomplete: 0,
      completedDurationMs: 0, unknownDurationCalls: 0 }
    tool.calls++
    if (row.status === "completed") tool.completed++
    else if (row.status === "error") tool.failed++
    else tool.incomplete++
    const started = finite(row.started)
    const completed = finite(row.completed)
    if (started !== undefined && completed !== undefined && completed >= started) tool.completedDurationMs += completed - started
    else tool.unknownDurationCalls++
    tools.set(name, tool)
  })
  return { ...target, coverage: { ...coverage, modelGroupsOmitted: Math.max(0, models.size - LIMITS.groups),
    toolGroupsOmitted: Math.max(0, tools.size - LIMITS.groups) }, turns: status, accounting,
    completedTurnDurationMs: duration.total, unknownDurationTurns: duration.unknown,
    observedWindowMs: times.length ? Math.max(...times) - Math.min(...times) : null,
    models: [...models.values()].sort((a, b) => b.turns - a.turns).slice(0, LIMITS.groups),
    tools: [...tools.values()].sort((a, b) => b.calls - a.calls).slice(0, LIMITS.groups) }
}

function emptyAccounting() {
  return { attribution: undefined as TokenComponent[] | undefined, knownUsageTurns: 0, unknownUsageTurns: 0, tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 },
    costUSD: { provider: 0, catalog: 0, unknownTurns: 0 } }
}

function addAccounting(accounting: ReturnType<typeof emptyAccounting>, turn: Turn) {
  const values = [turn.input, turn.output, turn.reasoning, turn.cacheRead, turn.cacheWrite]
  const known = turn.usageKnown === 1 && values.every((value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
  if (known) {
    accounting.knownUsageTurns++
    accounting.tokens.input += Number(turn.input)
    accounting.tokens.output += Number(turn.output)
    accounting.tokens.reasoning += Number(turn.reasoning)
    accounting.tokens.cacheRead += Number(turn.cacheRead)
    accounting.tokens.cacheWrite += Number(turn.cacheWrite)
    addComponents(accounting, turn)
  } else accounting.unknownUsageTurns++
  const cost = finite(turn.cost)
  if (cost !== undefined && (turn.costSource === "provider" || (turn.costSource === "catalog" && known)))
    accounting.costUSD[turn.costSource] += cost
  else accounting.costUSD.unknownTurns++
}

// Validate each stored row against its own turn before adding it to any aggregate.
// This keeps corrupt detail from borrowing tokens from a different turn.
function addComponents(accounting: ReturnType<typeof emptyAccounting>, turn: Turn) {
  const decoded = decodeComponents(turn.attribution)
  if (decoded._tag === "None" && !accounting.attribution) return
  const { input, output, reasoning, cacheRead, cacheWrite } = accounting.tokens
  const remainder = { component: "unattributed" as const, input: input + cacheRead + cacheWrite,
    output: output + reasoning, cacheRead, cacheWrite }
  const groups = new Map<string, TokenComponent>()
  const add = (row: TokenComponent) => {
    if (row.component === "unattributed") return
    const previous = groups.get(row.component)
    groups.set(row.component, { component: row.component, input: row.input + (previous?.input ?? 0),
      output: row.output + (previous?.output ?? 0), cacheRead: row.cacheRead + (previous?.cacheRead ?? 0),
      cacheWrite: row.cacheWrite + (previous?.cacheWrite ?? 0) })
    remainder.input -= row.input
    remainder.output -= row.output
    remainder.cacheRead -= row.cacheRead
    remainder.cacheWrite -= row.cacheWrite
  }
  accounting.attribution?.forEach(add)
  if (decoded._tag === "Some") {
    const sums = decoded.value.reduce((sum, row) => ({
      input: sum.input + row.input - row.cacheRead - row.cacheWrite, output: sum.output + row.output,
      read: sum.read + row.cacheRead, write: sum.write + row.cacheWrite,
    }), { input: 0, output: 0, read: 0, write: 0 })
    if (sums.input === turn.input && sums.output === Number(turn.output) + Number(turn.reasoning)
      && sums.read === turn.cacheRead && sums.write === turn.cacheWrite
      && decoded.value.every((row) => row.cacheRead + row.cacheWrite <= row.input)) decoded.value.forEach(add)
  }
  if (remainder.input || remainder.output) groups.set(remainder.component, remainder)
  accounting.attribution = [...groups.values()]
}

function finite(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
}

function bound(value: number | undefined, maximum: number, minimum = 1) {
  return value !== undefined && Number.isSafeInteger(value) ? Math.max(minimum, Math.min(maximum, value)) : maximum
}

function identifier(value: unknown) {
  return typeof value === "string" && /^[\w.:/@+-]{1,128}$/.test(value) ? value : "unknown"
}

import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { sql } from "drizzle-orm"
import type { SessionRecovery } from "@orchestra/schema/session-recovery"
import type { SessionSchema } from "./schema"
import type { SessionMessage } from "./message"
import { SessionTable } from "./sql"

export const SessionExecutionStateTable = sqliteTable("session_execution_state", {
  session_id: text().$type<SessionSchema.ID>().primaryKey().references(() => SessionTable.id, { onDelete: "cascade" }),
  attempt_id: text(),
  review_attempt_id: text(),
  next_step: integer(),
  next_terminal: integer({ mode: "boolean" }).notNull().default(false),
})

export const SessionExecutionAttemptTable = sqliteTable("session_execution_attempt", {
  id: text().primaryKey(),
  session_id: text().$type<SessionSchema.ID>().notNull().references(() => SessionTable.id, { onDelete: "cascade" }),
  phase: text().$type<SessionRecovery.Attempt["phase"]>().notNull(),
  step: integer().notNull(),
  terminal: integer({ mode: "boolean" }).notNull().default(false),
  started_at: integer().notNull(),
  dispatched_at: integer(),
  finished_at: integer(),
  reason: text(),
  resolution: text().$type<"stop" | "summarize">(),
  note: text(),
}, (table) => [index("session_execution_attempt_session_idx").on(table.session_id),
  index("session_execution_attempt_phase_idx").on(table.phase, table.session_id),
  uniqueIndex("session_execution_open_attempt_idx").on(table.session_id)
    .where(sql`${table.phase} in ('preparing', 'dispatching', 'held')`),
])

export const SessionExecutionToolTable = sqliteTable("session_execution_tool", {
  attempt_id: text().notNull().references(() => SessionExecutionAttemptTable.id, { onDelete: "cascade" }),
  call_id: text().notNull(),
  name: text().notNull(),
  executor: text().$type<SessionRecovery.Tool["executor"]>().notNull(),
  assistant_message_id: text().$type<SessionMessage.ID>(),
  outcome: text().$type<SessionRecovery.Outcome>().notNull().default("unknown"),
  source: text().$type<"runtime" | "operator">(),
  evidence: text(),
}, (table) => [primaryKey({ columns: [table.attempt_id, table.call_id] })])

import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core"
import { sql } from "drizzle-orm"
import type { EventV2 } from "../event"

export const EventSequenceTable = sqliteTable("event_sequence", {
  aggregate_id: text().notNull().primaryKey(),
  seq: integer().notNull(),
  owner_id: text(),
})

// Single child-specific native Task progress lookup. These strings are static SQL syntax shared
// with the host fence; the unqualified DDL expressions are legal SQLite expression-index columns.
export const workingMemoryProgressIndex = "event_wm_task_progress_idx"
export const workingMemoryProgressPredicate = (alias = "") => `${alias ? alias + "." : ""}type GLOB 'session.next.tool.progress.*'`
export const workingMemoryProgressKey = (alias: string, key: "child" | "assistant" | "call") => {
  const data = alias ? alias + ".data" : "data"
  const path = { child: "structured.sessionId", assistant: "assistantMessageID", call: "callID" }[key]
  return `CASE WHEN json_valid(${data}) THEN json_extract(${data}, '$.${path}') END`
}

export const EventTable = sqliteTable(
  "event",
  {
    id: text().$type<EventV2.ID>().primaryKey(),
    aggregate_id: text()
      .notNull()
      .references(() => EventSequenceTable.aggregate_id, { onDelete: "cascade" }),
    seq: integer().notNull(),
    type: text().notNull(),
    data: text({ mode: "json" }).$type<Record<string, unknown>>().notNull(),
    seal_version: integer(),
    seal_prev: text(),
    seal_hash: text(),
  },
  (table) => [
    uniqueIndex("event_aggregate_seq_idx").on(table.aggregate_id, table.seq),
    index("event_aggregate_type_seq_idx").on(table.aggregate_id, table.type, table.seq),
    index(workingMemoryProgressIndex).on(table.aggregate_id,
      sql.raw(workingMemoryProgressKey("", "child")), sql.raw(workingMemoryProgressKey("", "assistant")),
      sql.raw(workingMemoryProgressKey("", "call")), table.type, table.seq).where(sql.raw(workingMemoryProgressPredicate())),
  ],
)

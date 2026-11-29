import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

export const ActivityStopReservationTable = sqliteTable("activity_stop_reservation", {
  reservation_id: text().primaryKey(),
  owner_id: text().notNull(),
  instance_id: text().notNull(),
  human_id: text().notNull(),
  phase: text({ enum: ["pending", "submitted", "unknown", "not-dispatched"] }).notNull(),
})

export const ActivityStopReservationTargetTable = sqliteTable("activity_stop_reservation_target", {
  reservation_id: text().notNull().references(() => ActivityStopReservationTable.reservation_id),
  target_id: text().notNull(),
  tree_id: text().notNull(),
  generation: text().notNull(),
  members: text({ mode: "json" }).$type<readonly string[]>().notNull(),
}, (table) => [uniqueIndex("activity_stop_reservation_target_idx").on(table.reservation_id, table.target_id)])

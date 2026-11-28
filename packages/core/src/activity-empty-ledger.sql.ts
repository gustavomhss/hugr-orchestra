import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

export const ActivityEmptyBatchTable = sqliteTable("activity_empty_batch", {
  reservation_id: text().primaryKey(),
  preview_id: text().notNull().unique(),
  reserved_at: integer().notNull(),
  phase: text({ enum: ["reserved", "emptied", "unknown", "refused"] }).notNull(),
})

export const ActivityEmptyMemberTable = sqliteTable("activity_empty_member", {
  reservation_id: text().notNull().references(() => ActivityEmptyBatchTable.reservation_id),
  target_id: text().notNull(),
  generation: text().notNull(),
  apply_id: text().notNull(),
  approval_id: text().notNull(),
  source: text().notNull(),
  destination: text().notNull(),
  identity: text().notNull(),
}, (table) => [uniqueIndex("activity_empty_member_reservation_target_idx").on(table.reservation_id, table.target_id)])

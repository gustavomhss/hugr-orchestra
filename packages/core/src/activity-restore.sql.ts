import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

export const ActivityRestoreTable = sqliteTable("activity_restore", {
  preview_id: text().primaryKey(),
  apply_id: text().notNull(),
  approval_id: text().notNull(),
  target_id: text().notNull(),
  generation: text().notNull(),
  confirmed_at: integer().notNull(),
  source: text().notNull(),
  destination: text().notNull(),
  identity: text().notNull(),
  outcome: text({ enum: ["Restored", "Refused", "Unknown"] }).notNull(),
})

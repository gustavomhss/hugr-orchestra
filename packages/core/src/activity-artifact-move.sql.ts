import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

export const ActivityArtifactMoveTable = sqliteTable("activity_artifact_move", {
  id: text().primaryKey(),
  generation: text().notNull(),
  registration_id: text().notNull(),
  hash: text().notNull(),
  bytes: integer().notNull(),
  state: text({ enum: ["Original", "Moved", "Restored", "Unknown"] }).notNull(),
  identity: text(),
  pending_preview_id: text(),
  pending_direction: text({ enum: ["move", "restore"] }),
  pending_source: text(),
  pending_destination: text(),
  last_receipt: text(),
}, (table) => [uniqueIndex("activity_artifact_move_registration_hash_idx").on(table.registration_id, table.hash)])

export const ActivityArtifactMoveAttemptTable = sqliteTable("activity_artifact_move_attempt", {
  preview_id: text().primaryKey(),
  item_id: text().notNull(),
  generation: text().notNull(),
  registration_id: text().notNull(),
  hash: text().notNull(),
  direction: text({ enum: ["move", "restore"] }).notNull(),
  source: text().notNull(),
  destination: text().notNull(),
  identity: text(),
  started_at: integer().notNull(),
  finished_at: integer(),
  outcome: text({ enum: ["Pending", "Unknown", "Refused", "Moved", "Restored"] }).notNull(),
  receipt: text(),
})

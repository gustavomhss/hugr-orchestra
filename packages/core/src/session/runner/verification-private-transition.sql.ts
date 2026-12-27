import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

// Local private protocol journal; never projected to EventV2 or Session transcripts.
// No cascade/reuse of plan IDs on session removal. The independently protected
// anchor, not this table, determines whether an admission has been consumed.
export const VerificationPrivateTransitionTable = sqliteTable("verification_private_transition", {
  owner_session: text().notNull(),
  input_id: text().notNull(),
  ordinal: integer().notNull(),
  plan_id: text().notNull(),
  // Only reservation rows contain this ID. One native parent attempt cannot
  // admit a second plan even when a different input was promoted meanwhile.
  reservation_parent_attempt_id: text(),
  previous: text().notNull(),
  payload: text().notNull(),
  digest: text().notNull(),
  mac: text().notNull(),
}, (table) => [
  primaryKey({ columns: [table.owner_session, table.input_id, table.ordinal] }),
  uniqueIndex("verification_private_plan_ordinal_idx").on(table.plan_id, table.ordinal),
  uniqueIndex("verification_private_parent_attempt_idx").on(table.reservation_parent_attempt_id),
])

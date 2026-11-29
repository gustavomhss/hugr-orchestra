import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import type { ActivityAttestation } from "@orchestra/schema/activity-attestation"

export const ActivityAttestationLedgerTable = sqliteTable("activity_attestation_ledger", {
  receipt_id: text().primaryKey(),
  approval_id: text().notNull(),
  target_id: text().notNull(),
  generation: text().notNull(),
  kind: text().notNull(),
  receipt: text({ mode: "json" }).$type<ActivityAttestation.Receipt>().notNull(),
}, (table) => [uniqueIndex("activity_attestation_ledger_approval_id_idx").on(table.approval_id)])

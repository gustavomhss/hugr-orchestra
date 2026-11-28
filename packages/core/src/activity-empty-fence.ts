export * as ActivityEmptyFence from "./activity-empty-fence"

import { and, eq, inArray, or, type SQLWrapper } from "drizzle-orm"
import { ActivityEmptyBatchTable, ActivityEmptyMemberTable } from "./activity-empty-ledger.sql"
import type { Database } from "./database/database"

type Reader = Pick<Database.Interface["db"], "select">
type Match = {
  targetID: string | SQLWrapper
  source: string | SQLWrapper
  destination: string | SQLWrapper
  identity?: string | SQLWrapper
}

export function unresolved(db: Reader, item: Match) {
  const member = ActivityEmptyMemberTable
  return db.select({ reservationID: member.reservation_id }).from(member)
    .innerJoin(ActivityEmptyBatchTable, eq(ActivityEmptyBatchTable.reservation_id, member.reservation_id))
    .where(and(inArray(ActivityEmptyBatchTable.phase, ["reserved", "unknown"]), or(
      eq(member.target_id, item.targetID),
      eq(member.source, item.source),
      eq(member.destination, item.source),
      eq(member.source, item.destination),
      eq(member.destination, item.destination),
      item.identity === undefined ? undefined : eq(member.identity, item.identity),
    )))
}

export function emptied(db: Reader) {
  const member = ActivityEmptyMemberTable
  return db.select({ applyID: member.apply_id }).from(member)
    .innerJoin(ActivityEmptyBatchTable, eq(ActivityEmptyBatchTable.reservation_id, member.reservation_id))
    .where(eq(ActivityEmptyBatchTable.phase, "emptied"))
}

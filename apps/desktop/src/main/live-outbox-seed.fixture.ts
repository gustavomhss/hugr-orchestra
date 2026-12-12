import { createHash } from "node:crypto"
import type { DatabaseSync } from "node:sqlite"
import type { MeetingSegment } from "./live-meeting-client.ts"

export const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8")
export const digest = (value: MeetingSegment) => createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex")
export const receiptBytes = (recordID: string, item: MeetingSegment) => bytes({ recordID, segmentID: item.id, sha256: digest(item) })

// The exact frozen SQL ports permit boundary setup in one real transaction, not 100000 fsynced public appends.
export function seed(sql: DatabaseSync, recordID: string, items: ReadonlyArray<MeetingSegment>, acknowledged = false) {
  const receipt = sql.prepare("INSERT INTO outbox_receipt(id,record_id,sha256,body_bytes) VALUES(?,?,?,?)")
  const pending = sql.prepare("INSERT INTO outbox_segment(record_id,id,body,body_bytes) VALUES(?,?,?,?)")
  sql.exec("BEGIN IMMEDIATE")
  try {
    items.forEach((item) => {
      receipt.run(item.id, recordID, digest(item), receiptBytes(recordID, item))
      if (!acknowledged) pending.run(recordID, item.id, JSON.stringify(item), bytes(item))
    })
    sql.exec("COMMIT")
  } catch (error) { sql.exec("ROLLBACK"); throw error }
}

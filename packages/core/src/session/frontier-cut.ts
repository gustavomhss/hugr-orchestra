export * as FrontierCut from "./frontier-cut"

import { sql, type SQL } from "drizzle-orm"
import { Effect } from "effect"
import type { Database } from "../database/database"
import { EventV2 } from "../event"
import { SessionEvent } from "./event"
import { SessionExecutionAttemptTable } from "./recovery.sql"
import { SessionContextEpochTable, SessionInputTable, SessionMessageTable } from "./sql"

type Db = Database.Interface["db"]

/** Three separately indexed type ranges, including future versions. Never decode event payloads. */
export function ownerStable(sessionID: string, after: number | SQL) {
  const events = EventV2.EventTable
  return sql.join([SessionEvent.Moved.type, SessionEvent.AgentSwitched.type, SessionEvent.ModelSwitched.type].map((type) =>
    sql`not exists (
      select 1 from ${events} where ${events.aggregate_id} = ${sessionID}
        and ${events.type} >= ${type} and ${events.type} < ${type + "/"} and ${events.seq} > ${after}
    )`), sql` and `)
}

type Snapshot = {
  readonly inputID: string
  readonly inputSeq: number
  readonly epochSeq: number
  readonly attemptID: string
  readonly through: number
}

/** A single read-only SQLite statement is one consistent snapshot. Re-run it at every live boundary;
 * neither the cut nor owner/event sequence is reused across awaited permission/source work. */
export const read = Effect.fnUntraced(function* (db: Db, sessionID: string, epochSeq: number, attemptID: string) {
  const input = SessionInputTable, message = SessionMessageTable, epoch = SessionContextEpochTable
  const attempt = SessionExecutionAttemptTable, sequence = EventV2.EventSequenceTable
  const row = yield* db.get<Snapshot>(sql`
    with owner as (
      select ${input.id} as id, ${input.promoted_seq} as seq from ${input}
        where ${input.session_id} = ${sessionID} and ${input.promoted_seq} is not null
        order by ${input.promoted_seq} desc limit 1
    ), direct_user as (
      select ${message.id} as id, ${message.seq} as seq from ${message}
        where ${message.session_id} = ${sessionID} and ${message.type} = 'user'
        order by ${message.seq} desc limit 1
    )
    select owner.id as inputID, owner.seq as inputSeq,
      ${epoch.baseline_seq} as epochSeq, ${attempt.id} as attemptID,
      coalesce(${sequence.seq}, -1) as through
    from owner inner join direct_user on direct_user.id = owner.id and direct_user.seq = owner.seq
    inner join ${epoch} on ${epoch.session_id} = ${sessionID} and ${epoch.baseline_seq} = ${epochSeq}
    inner join ${attempt} on ${attempt.session_id} = ${sessionID} and ${attempt.id} = ${attemptID}
      and ${attempt.phase} = 'dispatching' and ${attempt.terminal} = 0
    left join ${sequence} on ${sequence.aggregate_id} = ${sessionID}
    where not exists (
      select 1 from ${input} where ${input.session_id} = ${sessionID}
        and ${input.promoted_seq} is null and ${input.delivery} = 'steer'
    ) and ${ownerStable(sessionID, sql`owner.seq`)}
  `).pipe(Effect.orDie)
  if (!row || typeof row.inputID !== "string" || !Number.isSafeInteger(row.inputSeq) || row.inputSeq < 0 ||
    !Number.isSafeInteger(row.epochSeq) || row.epochSeq < 0 || row.epochSeq !== epochSeq ||
    row.attemptID !== attemptID || !Number.isSafeInteger(row.through)) return
  return row
})

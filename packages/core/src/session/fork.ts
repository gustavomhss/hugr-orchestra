import { Effect, Schema } from "effect"
import { asc, eq, sql } from "drizzle-orm"
import type { Database } from "../database/database"
import type { EventV2 } from "../event"
import type { Interface, NotFoundError } from "../session"
import { SessionLifecycle } from "./lifecycle"
import { SessionMessage } from "./message"
import type { makeRead } from "./read"
import { SessionRevert } from "./revert"
import type { SessionSchema } from "./schema"
import { SessionMessageTable } from "./sql"

/** Fork the source's eligible history into a newly admitted Session, never copying typed local custody. */
export function makeFork(input: {
  readonly db: Database.Interface["db"]
  readonly events: EventV2.Interface
  readonly get: Interface["get"]
  readonly create: (source: SessionSchema.Info) => Effect.Effect<SessionSchema.Info, NotFoundError>
  readonly decode: ReturnType<typeof makeRead>["decode"]
}): Interface["fork"] {
  const { db, events, get, create, decode } = input
  const encodeMessage = Schema.encodeSync(SessionMessage.Message)
  return Effect.fn("V2Session.fork")(function* (input: Parameters<Interface["fork"]>[0]) {
    const source = yield* get(input.sessionID)
    const rows = yield* db
      .select()
      .from(SessionMessageTable)
      .where(eq(SessionMessageTable.session_id, source.id))
      .orderBy(asc(SessionMessageTable.seq))
      .all()
      .pipe(Effect.orDie)
    const target = input.messageID ? rows.findIndex((row) => row.id === input.messageID) : rows.length
    if (target < 0) return yield* new SessionRevert.MessageNotFoundError({ sessionID: source.id, messageID: input.messageID! })
    const reverted = source.revert ? rows.findIndex((row) => row.id === source.revert?.messageID) : -1
    const kept = yield* Effect.filter(rows.slice(0, reverted < 0 ? target : Math.min(target, reverted)), (row) =>
      Effect.gen(function* () {
        if (row.type !== "compaction") return true
        // A projected wrapper is never copied into a foreign Session. For
        // nonnegative markers, confirm exact native plain event identity;
        // a stripped .2 or unexplained marker cannot be a legacy summary.
        if (Object.hasOwn(row.data, "workingMemory")) return false
        if (row.seq < 0) return true
        const genuine = yield* db.get<{ found: number }>(sql`select exists(select 1 from event where
          aggregate_id = ${source.id} and seq = ${row.seq} and type = 'session.next.compaction.ended.1'
          and case when json_valid(data) then json_extract(data,'$.sessionID') = ${source.id}
            and json_extract(data,'$.messageID') = ${row.id} and json_type(data,'$.workingMemory') is null
            and json_extract(data,'$.text') = json_extract(${JSON.stringify(row.data)},'$.summary')
            and json_extract(data,'$.recent') = json_extract(${JSON.stringify(row.data)},'$.recent')
            and json_extract(data,'$.reason') = json_extract(${JSON.stringify(row.data)},'$.reason')
            and json_extract(data,'$.timestamp') = json_extract(${JSON.stringify(row.data)},'$.time.created') else 0 end) as found`).pipe(Effect.orDie)
        return genuine?.found === 1
      }))
    const forked = yield* create(source)
    yield* SessionLifecycle.rename(db, events, { sessionID: forked.id, title: forkedTitle(source.title) })
    // As the legacy import does: copied rows take negative sequences below every event the fork will project.
    yield* db
      .transaction(
        () =>
          Effect.forEach(
            kept,
            (row, index) =>
              decode(row).pipe(
                Effect.orDie,
                Effect.flatMap((message) => {
                  const { id, type, ...data } = encodeMessage({
                    ...message,
                    id: SessionMessage.ID.create(),
                    ...(message.type === "synthetic" ? { sessionID: forked.id } : {}),
                  })
                  return db
                    .insert(SessionMessageTable)
                    .values({
                      id: SessionMessage.ID.make(id),
                      session_id: forked.id,
                      type,
                      seq: index - kept.length,
                      time_created: row.time_created,
                      data,
                    })
                    .run()
                }),
              ),
            { discard: true },
          ),
        { behavior: "immediate" },
      )
      .pipe(Effect.orDie)
    return yield* get(forked.id)
  })
}

function forkedTitle(title: string) {
  const match = title.match(/^(.+) \(fork #(\d+)\)$/)
  if (!match) return `${title} (fork #1)`
  return `${match[1]} (fork #${Number(match[2]) + 1})`
}

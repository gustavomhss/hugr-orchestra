import { asc, eq } from "drizzle-orm"
import { DateTime, Effect } from "effect"
import type { Database } from "../../database/database"
import type { EventV2 } from "../../event"
import { SessionEvent } from "../event"
import { SessionMessage } from "../message"
import type { SessionSchema } from "../schema"
import { TodoTable } from "../sql"
import type { ExecutionHost } from "./execution-host"

/** Hosted compaction keeps a durable summary and restores Orchestra-owned todos. */
export const createHostedMemory = (db: Database.Interface["db"], events: EventV2.Interface,
  sessionID: SessionSchema.ID): ExecutionHost.Turn["memory"] => ({
  recall: db.select().from(TodoTable).where(eq(TodoTable.session_id, sessionID)).orderBy(asc(TodoTable.position)).all().pipe(
    Effect.orDie,
    Effect.map((rows) => rows.filter((row) => row.status !== "completed" && row.status !== "cancelled")),
    Effect.map((open) => open.length === 0 ? undefined : ["# Orchestra working memory (after the engine's compaction)",
      "## Todos", ...open.map((row) => `- [${row.status}] ${row.content}`)].join("\n")),
  ),
  archive: (input) => Effect.gen(function* () {
    yield* events.publish(SessionEvent.Synthetic, {
      sessionID, messageID: input.messageID ?? SessionMessage.ID.create(), timestamp: yield* DateTime.now,
      text: `Engine compaction summary (${input.trigger}):\nNative owner: ${input.nativeSessionID}\n\n${input.summary}`,
    })
  }),
})

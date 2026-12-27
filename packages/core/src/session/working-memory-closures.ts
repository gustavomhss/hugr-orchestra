import { sql } from "drizzle-orm"
import { DateTime, Effect } from "effect"
import { isDeepStrictEqual } from "node:util"
import { SessionEvent } from "./event"
import { eventData, messageByID, readEvents, refused, RAW_LIMITS, type Db, type ReadBudget } from "./working-memory-rows"

const messageLimits = { rows: 1, bytes: 4 * 1024 * 1024 }
const eventLimits = { rows: 2, bytes: 8 * 1024 * 1024 }
const millis = DateTime.toEpochMillis
const json = (field: "assistantMessageID" | "messageID" | "callID") =>
  sql.raw(`case when json_valid(data) then json_extract(data, '$.${field}') end`)

/** An actual native Step settlement (not merely the completed projection time,
 * which a newer StepStarted may set), or exact physical shell closure. */
export const closureReceipt = Effect.fnUntraced(function* (
  db: Db, sessionID: string, messageID: string, budget: ReadBudget = { ...RAW_LIMITS },
) {
  const before = { ...budget }
  const row = yield* messageByID(db, sessionID, messageID, messageLimits, budget)
  const message = row.decoded
  if (row.seq < 0 || message.type !== "assistant" && message.type !== "shell" || !message.time.completed)
    return yield* refused("invalid-row")
  const candidates = message.type === "assistant" ? yield* readEvents(db, sessionID,
    sql`(type glob 'session.next.step.started.*' or type glob 'session.next.step.ended.*' or type glob 'session.next.step.failed.*')
      and (seq = ${row.seq} or ${json("assistantMessageID")} = ${messageID})`, eventLimits, budget)
    : yield* readEvents(db, sessionID,
      sql`(type glob 'session.next.shell.started.*' or type glob 'session.next.shell.ended.*')
        and (seq = ${row.seq} or ${json("messageID")} = ${messageID} or ${json("callID")} = ${message.callID})`, eventLimits, budget)
  const [started, terminal] = candidates
  if (candidates.length !== 2 || !started || !terminal || started.seq !== row.seq || terminal.seq <= started.seq)
    return yield* refused("invalid-row")
  if (message.type === "assistant") {
    const start = started.type === "session.next.step.started.1" ? eventData(SessionEvent.Step.Started.data, started.data) : undefined
    if (!start || start.sessionID !== sessionID || start.assistantMessageID !== messageID ||
      millis(start.timestamp) !== millis(message.time.created) || start.agent !== message.agent ||
      !isDeepStrictEqual(start.model, message.model)) return yield* refused("invalid-row")
    const completed = terminal.type === "session.next.step.ended.2" ? eventData(SessionEvent.Step.Ended.data, terminal.data) : undefined
    const failed = terminal.type === "session.next.step.failed.2" ? eventData(SessionEvent.Step.Failed.data, terminal.data) : undefined
    const settled = completed ?? failed
    if (!settled || settled.sessionID !== sessionID || settled.assistantMessageID !== messageID ||
      millis(settled.timestamp) !== millis(message.time.completed) ||
      (completed ? message.finish !== completed.finish || message.error !== undefined ||
        message.cost !== completed.cost || !isDeepStrictEqual(message.tokens, completed.tokens)
        : message.finish !== "error" || !isDeepStrictEqual(message.error, failed?.error)))
      return yield* refused("invalid-row")
  } else {
    const start = started.type === "session.next.shell.started.1" ? eventData(SessionEvent.Shell.Started.data, started.data) : undefined
    const end = terminal.type === "session.next.shell.ended.1" ? eventData(SessionEvent.Shell.Ended.data, terminal.data) : undefined
    if (!start || !end || start.sessionID !== sessionID || end.sessionID !== sessionID || start.messageID !== messageID ||
      start.callID !== message.callID || end.callID !== message.callID || start.command !== message.command ||
      end.output !== message.output || millis(start.timestamp) !== millis(message.time.created) ||
      millis(end.timestamp) !== millis(message.time.completed)) return yield* refused("invalid-row")
  }
  return { row, started, terminal, readCost: { rows: before.rows - budget.rows, bytes: before.bytes - budget.bytes } }
})

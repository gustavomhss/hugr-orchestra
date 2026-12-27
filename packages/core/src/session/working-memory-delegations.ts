import { sql } from "drizzle-orm"
import { Effect } from "effect"
import { boundedRows, locator, RAW_LIMITS, refused, safeInteger, signed, utf8Bytes, type Db, type ReadBudget } from "./working-memory-rows"

type Child = {
  id: string
  parentID: string
  projectID: string
  member: string | null
  archived: number | null
  attemptID: string | null
  reviewID: string | null
  nextStep: number | null
  nextTerminal: number | null
  phase: string | null
  attemptSession: string | null
  step: number | null
  terminal: number | null
  wake: number
}

/** Same direct-child/project recovery snapshot as SessionRecovery.status, without
 * the child's prompt/tool rows or recovery evidence. Not an action grant. */
export const delegationReceipt = Effect.fnUntraced(function* (
  db: Db, parentID: string, projectID: string, taskID: string, member: string, budget: ReadBudget = { ...RAW_LIMITS },
) {
  const before = { ...budget }
  if (![parentID, projectID, taskID, member].every(locator) || parentID === taskID) return yield* refused("invalid-tool")
  const rows = yield* boundedRows<Child>(db,
    sql`c.id, c.parent_id as parentID, c.project_id as projectID, c.agent as member, ${safeInteger(sql`c.time_archived`)} as archived,
      s.attempt_id as attemptID, s.review_attempt_id as reviewID, ${safeInteger(sql`s.next_step`)} as nextStep,
      ${safeInteger(sql`s.next_terminal`)} as nextTerminal, a.phase, a.session_id as attemptSession,
      ${safeInteger(sql`a.step`)} as step, ${safeInteger(sql`a.terminal`)} as terminal,
      exists(select 1 from session_input i where i.session_id = c.id and i.promoted_seq is null and i.wake_requested = 1) as wake`,
    sql`from session c join session p on p.id = c.parent_id and p.project_id = c.project_id
      left join session_execution_state s on s.session_id = c.id
      left join session_execution_attempt a on a.id = s.attempt_id
      where c.id = ${taskID} and c.parent_id = ${parentID} and c.project_id = ${projectID}`,
    sql.join(["c.id", "c.parent_id", "c.project_id", "c.agent", "s.attempt_id", "s.review_attempt_id", "a.phase", "a.session_id"]
      .map((field) => utf8Bytes(sql.raw(field))), sql` + `), { rows: 1, bytes: 4096 }, budget)
  const child = rows[0]
  if (!child || child.member !== member || child.archived !== null ||
    child.wake !== 0 && child.wake !== 1 ||
    child.nextStep !== null && (!signed(child.nextStep) || child.nextStep < 0) ||
    child.nextTerminal !== null && child.nextTerminal !== 0 && child.nextTerminal !== 1 ||
    child.reviewID !== null && !locator(child.reviewID) ||
    child.attemptID !== null && (!locator(child.attemptID) || child.attemptSession !== taskID ||
      child.phase === null || !["preparing", "dispatching", "held", "settled", "resolved"].includes(child.phase) ||
      !signed(child.step) || child.step < 0 || child.terminal !== 0 && child.terminal !== 1))
    return yield* refused("invalid-tool")
  const status = child.phase === "held" ? "waiting" : child.phase === "preparing" || child.phase === "dispatching" ? "running" :
    child.wake === 1 || child.nextStep !== null ? "queued" :
      child.phase === "settled" || child.phase === "resolved" ? "idle" : "unknown"
  return { parentID, projectID, taskID, member, status, child,
    readCost: { rows: before.rows - budget.rows, bytes: before.bytes - budget.bytes } } as const
})

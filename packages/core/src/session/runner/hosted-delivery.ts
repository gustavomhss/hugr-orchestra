export * as HostedDelivery from "./hosted-delivery"

import type { ExecutionHost } from "./execution-host"

type Cursor = { readonly through: number; readonly exceptions: readonly string[] }
const replayed = new Set(["user", "synthetic", "shell", "compaction", "system"])

/** A durable aggregate sequence retires the contiguous delivered prefix; only out-of-order acknowledgements remain. */
export function select(turn: Pick<ExecutionHost.Turn, "history" | "historyEntries">, stored: unknown, label = "Hosted engine") {
  const state = read(stored, label)
  const tail = turn.historyEntries?.slice(afterSequence(turn.historyEntries, state.cursor.through))
  const sequence = tail && new Map<string, number>(tail.map((entry) => [entry.message.id, entry.seq]))
  const messages = tail?.map((entry) => entry.message) ?? turn.history
  const known = new Set(state.ids)
  const pending = messages.flatMap((message) =>
    message.type !== "system" && replayed.has(message.type) && !known.has(message.id) ? [message] : [],
  )
  const unsent = messages.flatMap((message) => message.type === "system" && !known.has(message.id) ? [message] : [])

  const acknowledge = (value: unknown, ids: Iterable<string>) => {
    const latest = read(value, label)
    const seen = new Set([...(sequence && latest.record.delivery === undefined
      ? latest.ids.filter((id) => sequence.has(id)) : latest.ids), ...ids])
    if (!turn.historyEntries) return { ...latest.record, delivered: [...seen] }
    const cursor = { through: latest.cursor.through }
    for (const entry of turn.historyEntries.slice(afterSequence(turn.historyEntries, cursor.through))) {
      if (replayed.has(entry.message.type) && !seen.has(entry.message.id)) break
      cursor.through = entry.seq
    }
    const next: Record<string, unknown> = {
      ...latest.record,
      delivery: {
        version: 1,
        through: cursor.through,
        exceptions: [...seen].filter((id) => (sequence?.get(id) ?? Infinity) > cursor.through),
      },
    }
    delete next.delivered
    return next
  }
  return { pending, unsent, acknowledge,
    // A complete System Context recall is needed only after engine compaction, not on each ordinary turn.
    get updates() { return turn.history.flatMap((message) => message.type === "system" ? [message] : []) },
  }
}

/** Runner entries are ordered by durable aggregate sequence; compaction may remove any earlier anchor. */
function afterSequence(entries: NonNullable<ExecutionHost.Turn["historyEntries"]>, through: number) {
  const range = { start: 0, end: entries.length }
  while (range.start < range.end) {
    const middle = Math.floor((range.start + range.end) / 2)
    if (entries[middle]!.seq <= through) range.start = middle + 1
    else range.end = middle
  }
  return range.start
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function read(value: unknown, label: string) {
  const record = isRecord(value) ? value : {}
  const legacy = Array.isArray(record.delivered) ? record.delivered.filter((id): id is string => typeof id === "string") : []
  if (record.delivery === undefined) return { record, cursor: { through: -1, exceptions: [] } satisfies Cursor, ids: legacy }
  const cursor = record.delivery
  if (!isRecord(cursor) || cursor.version !== 1 || typeof cursor.through !== "number" ||
    !Number.isSafeInteger(cursor.through) || cursor.through < -1 || !Array.isArray(cursor.exceptions) ||
    !cursor.exceptions.every((id): id is string => typeof id === "string"))
    throw new Error(`${label} delivery cursor is invalid; refusing to replay possibly delivered input`)
  return { record, cursor: { through: cursor.through, exceptions: cursor.exceptions } satisfies Cursor, ids: [...legacy, ...cursor.exceptions] }
}

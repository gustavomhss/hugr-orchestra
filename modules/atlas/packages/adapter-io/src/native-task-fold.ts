// Explicit origin-bound host use only. The selected direct-native receipt
// authenticates the event externally; this function does not grant access.
import { constants } from "node:fs"
import { isDeepStrictEqual } from "node:util"
import { sep } from "node:path"
import { isContentKeyed } from "@atlas/kernel"
import { put, taskClosingFold, validate, versioned } from "@atlas/memory"
import type { MemoryRecord, TaskMemoryEntry } from "@atlas/memory"
import { memberTaskMemoryPath } from "./layout.js"
import { readBounded } from "./bounded-read.js"
import { parseLine } from "./durable-log.js"
import type { FoldRefusal, FoldVerdict, RecordRef } from "./native-memory.js"

export const MAX_NATIVE_TASK_LOG_BYTES = 2 * 1024 * 1024
const MAX_TASK_LOG_LINES = 1024
const identifier = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}(?![\s\S])/
const hash = /^[0-9a-f]{64}(?![\s\S])/
const refused = (refusal: FoldRefusal): FoldVerdict => ({ ok: false, refusal, reason: "Native task checkpoint " + refusal })
const keys = (value: unknown, expected: readonly string[]): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === expected.length && expected.every((name) => Object.hasOwn(value, name))

/** The existing layout supplies the one literal repository-relative Git path; no alternate task shard. */
export function nativeTaskShardPath(owner: string, taskId: string): string | undefined {
  if (!identifier.test(owner) || !identifier.test(taskId)) return
  return memberTaskMemoryPath("", owner, taskId).split(sep).join("/")
}

/** Resolve one exact native task checkpoint, after a verified direct emit receipt.
 * No other member/task, legacy log or proposal receipt is read. */
export function readNativeTaskFold(root: string, owner: string, taskId: string, ref: RecordRef): FoldVerdict {
  if (process.platform === "win32" || !constants.O_NOFOLLOW || !nativeTaskShardPath(owner, taskId))
    return refused("store-unavailable")
  if (!hash.test(ref.eventId) || !hash.test(ref.contentHash)) return refused("record-not-found")
  try {
    const raw = readBounded(root, memberTaskMemoryPath(root, owner, taskId), MAX_NATIVE_TASK_LOG_BYTES, true)
    return raw === undefined ? refused("record-not-found") : parseNativeTaskFold(raw, owner, taskId, ref)
  } catch { return refused("store-unavailable") }
}

/** The current file and the already-landed immutable Git blob use this same strict parser.
 * Every row must be valid; an idempotent repeated identical record is allowed. */
export function parseNativeTaskFold(raw: string, owner: string, taskId: string, ref: RecordRef): FoldVerdict {
  if (!nativeTaskShardPath(owner, taskId)) return refused("store-unavailable")
  if (!hash.test(ref.eventId) || !hash.test(ref.contentHash)) return refused("record-not-found")
  try {
    if (Buffer.byteLength(raw, "utf8") > MAX_NATIVE_TASK_LOG_BYTES) return refused("store-partial")
    // The native kernel normalizes text for identity. Preserve the actual
    // record fields: a unique decomposed entry is valid, but a distinct raw
    // record under the same normalized event identity is ambiguous.
    if (!raw.length || !raw.endsWith("\n")) return refused("store-partial")
    const records = new Map<string, MemoryRecord>()
    let offset = 0
    let lines = 0
    while (offset < raw.length) {
      if (++lines > MAX_TASK_LOG_LINES) return refused("store-partial")
      const end = raw.indexOf("\n", offset)
      const line = raw.slice(offset, end)
      offset = end + 1
      if (!line.trim()) continue
      // Reuse the durable log's content-keyed validator, plus the stricter
      // native task envelope and canonical write shape. A partial or copied
      // line must never be treated as a valid selected origin.
      const event = parseLine(line, isContentKeyed)
      if (!event || JSON.stringify(event) !== line.trim() ||
        !keys(event, ["id", "seq", "contentHash", "fresh", "supersedes", "payload"]) ||
        !Number.isSafeInteger(event.seq) || event.seq < 0 || event.fresh !== true ||
        !Array.isArray(event.supersedes) || event.supersedes.length !== 0 ||
        !keys(event.payload, ["owner", "kind", "entry"])) return refused("store-partial")
      const value = event.payload
      if (value.owner !== owner) return refused("foreign-owner")
      const entry = value.entry as TaskMemoryEntry
      if (value.kind !== "task" || !validate("task", entry).valid || entry.taskId !== taskId)
        return refused("unit-mismatch")
      const record = put("memory", entry, owner)
      const native = [...versioned([record]).values()][0]
      if (!native || native.id !== event.id || native.contentHash !== event.contentHash)
        return refused("store-partial")
      const previous = records.get(event.id)
      if (previous && !isDeepStrictEqual(previous, record)) return refused("ambiguous")
      records.set(event.id, record)
    }
    const record = records.get(ref.eventId)
    if (!record) return refused("record-not-found")
    const selected = [...versioned([record]).values()][0]
    if (selected?.contentHash !== ref.contentHash) return refused("record-not-found")
    return { ok: true, unit: { kind: "task", id: taskId }, ref, record, fold: taskClosingFold(record.entry as TaskMemoryEntry) }
  } catch { return refused("store-unavailable") }
}

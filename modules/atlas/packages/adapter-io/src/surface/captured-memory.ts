import { validate, versioned } from "@atlas/memory"
import type { MemoryRecord } from "@atlas/memory"

/** Inspect a captured record through the native template and identity seams; no store or current memory is read. */
export function inspectCapturedMemoryRecord(value: unknown):
  | {
      readonly record: MemoryRecord
      readonly eventId: string
      readonly contentHash: string
    }
  | undefined {
  if (!capturedRecord(value)) return undefined
  const event = [...versioned([value]).values()][0]!
  return { record: value, eventId: String(event.id), contentHash: String(event.contentHash) }
}

function capturedRecord(value: unknown): value is MemoryRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  if (
    Object.keys(value).some((key) => !["owner", "kind", "entry"].includes(key)) ||
    !("owner" in value) ||
    typeof value.owner !== "string" ||
    !("kind" in value) ||
    (value.kind !== "project" && value.kind !== "task" && value.kind !== "pr" && value.kind !== "logbook") ||
    !("entry" in value) ||
    typeof value.entry !== "object" ||
    value.entry === null ||
    Array.isArray(value.entry)
  )
    return false
  // The native validator checks every template field at runtime, while its frozen signature takes MemoryEntry.
  // This assertion is confined to the validator call; no record is consumed until that check succeeds.
  return validate(value.kind, value.entry as MemoryRecord["entry"]).valid
}

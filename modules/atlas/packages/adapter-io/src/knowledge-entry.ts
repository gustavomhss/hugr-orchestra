import { eventId, isContentKeyed } from "@atlas/kernel"
import type { Event } from "@atlas/kernel"
import type { CurrentNode } from "@atlas/knowledge"
import type { Hash } from "@atlas/contracts"

/** Host-bound provenance captured before the governed commit; recovery never chooses a new actor. */
export type KnowledgeSource =
  | { readonly card?: string; readonly attempt?: string; readonly commit?: string }
  | { readonly migrated: true }

export interface KnowledgeEntry {
  readonly seat: string
  readonly row: CurrentNode
  readonly at: string
  readonly source: KnowledgeSource
  readonly base?: string
}

/** The exact portable event retained in the projection generation until publication is acknowledged. */
export interface KnowledgeExport extends Event {
  readonly payload: KnowledgeEntry
}

export function knowledgeEvent(entry: KnowledgeEntry): KnowledgeExport {
  if (!isKnowledgeEntry(entry)) throw new Error("atlas: malformed knowledge export intention")
  const event = {
    seq: 0,
    nodeKey: entry.row.nodeKey as NonNullable<Event["nodeKey"]>,
    contentHash: entry.row.contentHash as Hash,
    fresh: true,
    supersedes: [],
    payload: entry,
  }
  return { ...event, id: eventId(event) }
}

/** An invalid pending event invalidates its generation; never silently erase an export intention. */
export function knowledgeExportsFromWire(value: unknown): readonly KnowledgeExport[] | undefined {
  if (value === undefined) return []
  if (!Array.isArray(value)) return undefined
  try {
    return value.every((item: unknown) => {
      if (item === null || typeof item !== "object") return false
      const event = item as Event
      return isKnowledgeEntry(event.payload) && event.nodeKey === event.payload.row.nodeKey &&
        event.contentHash === event.payload.row.contentHash && isContentKeyed(event) &&
        knowledgeEvent(event.payload).id === event.id
    }) && new Set(value.map((item: KnowledgeExport) => item.id)).size === value.length
      ? value as KnowledgeExport[] : undefined
  } catch {
    return undefined
  }
}

export function isKnowledgeEntry(value: unknown): value is KnowledgeEntry {
  if (value === null || typeof value !== "object") return false
  const entry = value as Record<string, unknown>
  const row = entry.row as Partial<CurrentNode> | null | undefined
  if (typeof entry.seat !== "string" || !isText(entry.at) || entry.source === null || typeof entry.source !== "object") return false
  if ("base" in entry && entry.base !== undefined && !isText(entry.base)) return false
  return row !== null && typeof row === "object" && isText(row.nodeKey) && isText(row.contentHash)
}

const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0

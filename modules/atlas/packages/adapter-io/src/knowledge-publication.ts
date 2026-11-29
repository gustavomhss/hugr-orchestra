import { id } from "@atlas/kernel"
import type { CasObject } from "@atlas/kernel"
import { createDurableLog } from "./durable-log.js"
import { blobsDir, knowledgeShardPath } from "./layout.js"
import { createDiskStore } from "./store.js"
import type { DiskStore } from "./store.js"
import type { KnowledgeExport } from "./knowledge-entry.js"

/** The local commit already exists. Its retained event can be retried without inventing a new decision. */
export class KnowledgePublicationError extends Error {
  readonly status: "export-unavailable" | "committed-pending-export"
  constructor(readonly pending: number | undefined, readonly phase: "read" | "publish" | "acknowledge", cause: unknown) {
    super(phase === "read" ? "atlas: pending knowledge export state is unavailable" :
      `atlas: knowledge is committed locally; ${pending} export(s) remain pending (${phase})`, { cause })
    this.status = phase === "read" ? "export-unavailable" : "committed-pending-export"
    this.name = "KnowledgePublicationError"
  }
}

export interface KnowledgePublication {
  readonly status: "exported" | "pending"
  readonly exported: number
  readonly pending: number
}

/** Blob first, event second. The CAS publisher repairs invalid existing bytes by complete atomic replacement. */
export function publishKnowledgeEvent(repoPath: string, event: KnowledgeExport, blob: unknown): void {
  const portable = createDiskStore(blobsDir(repoPath))
  if (blob !== undefined) {
    if (id(blob as CasObject) !== event.contentHash || portable.put(blob as CasObject) !== event.contentHash)
      throw new Error(`atlas: cannot publish knowledge blob ${event.contentHash}`)
  }
  if (portable.get(event.contentHash) === undefined)
    throw new Error(`atlas: knowledge blob ${event.contentHash} is missing or invalid`)
  // Always append the exact retained event. A crash after this fsync may append it again on recovery;
  // the content-keyed fold deduplicates it without a check-then-append race or a new timestamp.
  createDurableLog(knowledgeShardPath(repoPath, event.payload.seat, event.payload.row.nodeKey)).append(event, true)
}

/** Drain a finite snapshot through the raw store. Acknowledge only these event ids on each fresh CAS snapshot. */
export function recoverKnowledgeExports(repoPath: string, disk: DiskStore): KnowledgePublication {
  const events = pendingExports(disk)
  if (events.length === 0) return { status: "exported", exported: 0, pending: 0 }
  const published = new Set<string>()
  const failed = new Map<string, unknown>()
  events.forEach((event) => {
    try {
      publishKnowledgeEvent(repoPath, event, disk.get(event.contentHash))
      published.add(event.id)
    } catch (cause) {
      failed.set(event.id, cause)
    }
  })
  if (published.size === 0)
    throw new KnowledgePublicationError(events.length, "publish", new AggregateError(failed.values()))
  const remaining = acknowledgeExports(disk, published, events.length)
  const unresolved = remaining.filter((event) => failed.has(event.id))
  if (unresolved.length > 0) throw new KnowledgePublicationError(remaining.length, "publish",
    new AggregateError(unresolved.map((event) => failed.get(event.id))))
  return { status: remaining.length === 0 ? "exported" : "pending", exported: published.size, pending: remaining.length }
}

function pendingExports(disk: DiskStore): readonly KnowledgeExport[] {
  try {
    const read = disk.commitProjection((_projection, pending) => ({ out: pending }))
    if (!read.settled) throw new Error(`projection read refused: ${read.refusal}`)
    return read.out
  } catch (cause) {
    throw new KnowledgePublicationError(undefined, "read", cause)
  }
}

function acknowledgeExports(disk: DiskStore, published: ReadonlySet<string>, pendingCount: number) {
  try {
    const result = disk.commitProjection((projection, pending) => {
      const remaining = pending.filter((event) => !published.has(event.id))
      return remaining.length === pending.length
        ? { out: remaining }
        : { out: remaining, next: projection, knowledgeExports: remaining }
    })
    if (!result.settled) throw new Error(`projection acknowledgement refused: ${result.refusal}`)
    return result.out
  } catch (cause) {
    throw new KnowledgePublicationError(pendingCount, "acknowledge", cause)
  }
}

// @atlas/adapter-io — src/knowledge-log.ts  (the committed knowledge logs, `.atlas/members/<seat>/knowledge/`)
//
// The projection sidecar and the CAS stay local and untracked (`store-provenance.ts`): a committed projection would
// be a store that arrived by commit, not through a door. What travels instead is the OUTCOME of each door: one line
// per projection row a settled commit produced or changed, appended by the seat that wrote it, plus a copy of the CAS
// object the row names under `.atlas/blobs/`. A fresh clone rebuilds its projection from these lines by replay
// (`knowledge-replay.ts`), under the trust rule there, never by copying them in.
//
// Every line is a kernel `Event` (`durable-log.ts`) whose `id` is `eventId` of the rest, so a torn or edited line is
// counted, never folded. `at` is in the payload, so the same row written twice at different times is two lines. The
// fold does not trust that clock for order: older writers logged a commit AFTER it was visible, so a writer suspended in that
// gap can record an earlier generation with a later timestamp. Each line therefore names the row it replaced
// (`base`). A line that another logged line was built on loses, even when its timestamp is later or the hashes tie.
// Among lines that do not extend each other, the latest by `(at, contentHash)` still wins. `seq` and file order
// still do not: they differ across branches. A line under `members/<seat>/` whose payload names another seat is
// rejected: a seat appends only to its own folder, so a line elsewhere was moved or forged.
//
// New writes retain the exact event in that same projection generation before publishing blob then log; startup
// resumes pending exports. Recovery keeps the original actor, source, clock and event id, not a new decision.
// Only rows that a commit PRODUCED are logged. A row a commit removes from the projection is not, so replay cannot
// remove it either; no door removes a row today (a retraction is a row change, which is logged).

import { readdirSync } from "node:fs"
import { join } from "node:path"
import type { CurrentNode } from "@atlas/knowledge"
import { jsonlFiles, readDurableLogs } from "./durable-log.js"
import { membersDir, segment } from "./layout.js"
import { isKnowledgeEntry, knowledgeEvent } from "./knowledge-entry.js"
import type { KnowledgeEntry, KnowledgeSource } from "./knowledge-entry.js"
import { publishKnowledgeEvent, recoverKnowledgeExports } from "./knowledge-publication.js"
import type { DiskStore } from "./store.js"
export type { KnowledgeEntry, KnowledgeSource } from "./knowledge-entry.js"

/** Every seat's log folded to one entry per `nodeKey`. `lines` is every accepted line, so replay can see
 *  which row was built on which. `rejected` counts lines that did not verify. */
export interface KnowledgeRead {
  readonly rows: ReadonlyMap<string, KnowledgeEntry>
  readonly lines: readonly KnowledgeEntry[]
  readonly rejected: number
  readonly unreadable?: true
}

/** Publish a verified portable blob, then its content-keyed event. `blob` may be omitted only if already present. */
export function appendKnowledge(repoPath: string, entry: KnowledgeEntry, blob: unknown): void {
  publishKnowledgeEvent(repoPath, knowledgeEvent(entry), blob)
}

export function readKnowledge(repoPath: string): KnowledgeRead {
  const seats = seatDirs(membersDir(repoPath))
  const reads = seats.dirs.map((dir) => {
    const files = jsonlFiles(join(membersDir(repoPath), dir, "knowledge"))
    const read = readDurableLogs(files.paths)
    const events = [...read.log.values()]
    const entries = events.flatMap((ev) => {
      const entry = ev.payload
      return isKnowledgeEntry(entry) && segment(entry.seat) === dir && entry.row.nodeKey === ev.nodeKey ? [entry] : []
    })
    return { entries, rejected: read.rejected + events.length - entries.length, unreadable: files.unreadable ?? read.unreadable }
  })
  const lines = reads.flatMap((r) => r.entries)
  const grouped = new Map<string, KnowledgeEntry[]>()
  lines.forEach((entry) => {
    const list = grouped.get(entry.row.nodeKey)
    if (list === undefined) grouped.set(entry.row.nodeKey, [entry])
    else list.push(entry)
  })
  const rows = new Map<string, KnowledgeEntry>()
  grouped.forEach((entries, key) => rows.set(key, winner(entries)))
  const rejected = reads.reduce((n, r) => n + r.rejected, 0)
  return seats.unreadable === true || reads.some((r) => r.unreadable === true)
    ? { rows, lines, rejected, unreadable: true }
    : { rows, lines, rejected }
}

/**
 * The same store with every settled `commitProjection` logged for `seat`. `decide` may run several times on a race;
 * only the run whose decision was published is diffed, which is the last one. Staging is not logged: a candidate is
 * not an outcome until a door applies it.
 */
export function withKnowledgeLog(
  store: DiskStore,
  opts: {
    readonly repoPath: string
    readonly seat: string
    readonly source?: KnowledgeSource
    readonly now?: () => string
    /** After this commit is visible, before its line is appended. A test runs the writer that built on it. */
    readonly afterCommit?: () => void
  },
): DiskStore {
  // The card and attempt come from the host, through `ATLAS_CARD` and `ATLAS_ATTEMPT`, unless the caller names them.
  const source: KnowledgeSource = opts.source === undefined ? {
    ...(process.env.ATLAS_CARD === undefined ? {} : { card: process.env.ATLAS_CARD }),
    ...(process.env.ATLAS_ATTEMPT === undefined ? {} : { attempt: process.env.ATLAS_ATTEMPT }),
  } : { ...opts.source }
  return {
    ...store,
    commitProjection(decide) {
      // Stable across every retry. The event is committed with the row, so recovery uses these original
      // bytes even if another actor opens the store or a successor is published before export finishes.
      const at = (opts.now ?? (() => new Date().toISOString()))()
      const seen = { changed: false }
      const result = store.commitProjection((projection, pending) => {
        const decision = decide(projection, pending)
        const changed = [...decision.next?.current.values() ?? []].filter(
          (row) => JSON.stringify(projection.current.get(row.nodeKey)) !== JSON.stringify(row),
        )
        seen.changed = changed.length > 0
        if (!seen.changed) return decision
        const events = changed.map((row) => {
          const prior = projection.current.get(row.nodeKey)
          return knowledgeEvent({ seat: opts.seat, row, at, source,
            ...(prior === undefined ? {} : { base: rowIdentity(prior) }) })
        })
        return { ...decision, knowledgeExports: [...new Map([...pending, ...events].map((event) => [event.id, event])).values()] }
      })
      if (!result.settled || !seen.changed) return result
      opts.afterCommit?.()
      recoverKnowledgeExports(opts.repoPath, store)
      return result
    },
  }
}
const later = (a: KnowledgeEntry, b: KnowledgeEntry): boolean =>
  a.at !== b.at ? a.at > b.at : a.row.contentHash > b.row.contentHash

/** The row without the store's `derivedAt` stamp, applied after the export intention captures the row. */
function rowIdentity(row: CurrentNode): string {
  const { derivedAt: _dropped, ...rest } = row
  return JSON.stringify(rest)
}

/** True when `logged` is an earlier generation of `local`: some logged line built on `logged` and names `local`,
 *  and `local` was not itself built on `logged`. A cycle is not ancestry. */
export function knowledgeRegresses(local: CurrentNode, logged: CurrentNode, lines: readonly KnowledgeEntry[]): boolean {
  const loggedId = rowIdentity(logged)
  const localId = rowIdentity(local)
  if (loggedId === localId) return false
  return reaches(loggedId, localId, lines) && !reaches(localId, loggedId, lines)
}

function winner(entries: readonly KnowledgeEntry[]): KnowledgeEntry {
  const live = entries.filter((entry) => !strictAncestor(entry, entries))
  const pool = live.length === 0 ? entries : live
  return pool.reduce((best, entry) => (later(entry, best) ? entry : best))
}

function strictAncestor(entry: KnowledgeEntry, entries: readonly KnowledgeEntry[]): boolean {
  const id = rowIdentity(entry.row)
  return entries.some((other) => {
    const otherId = rowIdentity(other.row)
    return otherId !== id && reaches(id, otherId, entries) && !reaches(otherId, id, entries)
  })
}

function reaches(from: string, to: string, entries: readonly KnowledgeEntry[]): boolean {
  const seen = new Set<string>([from])
  const step = (id: string): boolean =>
    entries.some((entry) => {
      if (entry.base !== id) return false
      const next = rowIdentity(entry.row)
      if (next === to) return true
      if (seen.has(next)) return false
      seen.add(next)
      return step(next)
    })
  return step(from)
}

function seatDirs(dir: string): { readonly dirs: readonly string[]; readonly unreadable?: true } {
  try {
    return {
      dirs: readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort(),
    }
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === "ENOENT") return { dirs: [] }
    return { dirs: [], unreadable: true }
  }
}

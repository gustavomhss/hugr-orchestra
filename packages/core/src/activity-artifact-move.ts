export * as ActivityArtifactMove from "./activity-artifact-move"

import { ActivityMove } from "@orchestra/schema/activity-move"
import { and, eq, gt, or } from "drizzle-orm"
import { Effect } from "effect"
import path from "node:path"
import type { Database } from "./database/database"
import { ActivityArtifactMoveAttemptTable, ActivityArtifactMoveTable } from "./activity-artifact-move.sql"

const maxPreviews = 64
const pageSize = 180
const previewLifetime = 30_000
const hashPattern = /^[a-f0-9]{64}$/

export type Authority = {
  readonly paths: (ref: { registrationID: string; hash: string; bytes: number }) => { original: string; moved: string } | undefined
  readonly observe: (ref: { registrationID: string; hash: string; bytes: number }, check: "claimants" | "placement") => Promise<{
    original: string | null
    moved: string | null
    claimant: "absent" | "present" | "unknown"
  } | undefined>
  /** Must pin the captured dev:ino, require one mount, rename exclusively, and fsync both directories. */
  readonly rename: (ref: { registrationID: string; hash: string; bytes: number }, identity: string, restore: boolean) =>
    Promise<"accepted" | "refused" | "unknown">
}

type ItemRow = typeof ActivityArtifactMoveTable.$inferSelect
type AttemptRow = typeof ActivityArtifactMoveAttemptTable.$inferSelect
type Ref = { registrationID: string; hash: string; bytes: number }
type PreviewEntry = { preview: ActivityMove.Preview; item: ItemRow; paths: { original: string; moved: string } }

export function make(database: Database.Interface, authority: Authority, now = Date.now) {
  const previews = new Map<string, PreviewEntry>()

  return {
    async register(input: Ref): Promise<ActivityMove.Item | undefined> {
      if (!validRef(input)) return undefined
      const existing = await run(database.db.select().from(ActivityArtifactMoveTable).where(and(
        eq(ActivityArtifactMoveTable.registration_id, input.registrationID), eq(ActivityArtifactMoveTable.hash, input.hash),
      )).get())
      const paths = safePaths(authority.paths(input), input.hash)
      if (!paths) return undefined
      const observed = await authority.observe(input, "placement").catch(() => undefined)
      if (existing) {
        const currentIdentity = existing.state === "Moved" ? observed?.moved : observed?.original
        const otherLocation = existing.state === "Moved" ? observed?.original : observed?.moved
        return existing.bytes === input.bytes && existing.state !== "Unknown" && existing.identity === currentIdentity &&
          otherLocation === null ? toItem(existing) : undefined
      }
      if (!observed?.original || observed.moved !== null || !observed.original.trim()) return undefined
      return run(database.db.transaction((tx) => Effect.gen(function* () {
        const previous = yield* tx.select().from(ActivityArtifactMoveTable).where(and(
          eq(ActivityArtifactMoveTable.registration_id, input.registrationID), eq(ActivityArtifactMoveTable.hash, input.hash),
        )).get()
        if (previous) {
          const currentIdentity = previous.state === "Moved" ? observed.moved : observed.original
          const otherLocation = previous.state === "Moved" ? observed.original : observed.moved
          return previous.bytes === input.bytes && previous.state !== "Unknown" && previous.identity === currentIdentity &&
            otherLocation === null ? toItem(previous) : undefined
        }
        const row = {
          id: crypto.randomUUID(), generation: "1", registration_id: input.registrationID, hash: input.hash,
          bytes: input.bytes, state: "Original" as const, identity: observed.original,
          pending_preview_id: null, pending_direction: null, pending_source: null, pending_destination: null, last_receipt: null,
        }
        yield* tx.insert(ActivityArtifactMoveTable).values(row).run()
        return toItem(row)
      }), { behavior: "immediate" }))
    },

    async placement(input: Pick<Ref, "registrationID" | "hash">): Promise<"original" | "moved" | "blocked"> {
      if (typeof input.registrationID !== "string" || input.registrationID.length < 1 || input.registrationID.length > 512 ||
        !hashPattern.test(input.hash)) return "blocked"
      return run(Effect.gen(function* () {
        const row = yield* database.db.select().from(ActivityArtifactMoveTable).where(and(
          eq(ActivityArtifactMoveTable.registration_id, input.registrationID), eq(ActivityArtifactMoveTable.hash, input.hash),
        )).get()
        if (!row) return "original" as const
        if (row.state === "Unknown" || row.pending_preview_id) return "blocked" as const
        const unresolved = yield* database.db.select({ preview_id: ActivityArtifactMoveAttemptTable.preview_id })
          .from(ActivityArtifactMoveAttemptTable).where(and(
            eq(ActivityArtifactMoveAttemptTable.registration_id, input.registrationID),
            eq(ActivityArtifactMoveAttemptTable.hash, input.hash),
            or(eq(ActivityArtifactMoveAttemptTable.outcome, "Pending"), eq(ActivityArtifactMoveAttemptTable.outcome, "Unknown")),
          )).get()
        if (unresolved) return "blocked" as const
        return row.state === "Moved" ? "moved" as const : "original" as const
      }))
    },

    async state(cursor?: string): Promise<ActivityMove.Snapshot> {
      if (cursor !== undefined && (typeof cursor !== "string" || cursor.length > 128)) return { items: [] }
      return run(Effect.gen(function* () {
        const rows = yield* database.db.select().from(ActivityArtifactMoveTable).orderBy(
          ActivityArtifactMoveTable.id,
        ).where(cursor ? gt(ActivityArtifactMoveTable.id, cursor) : undefined).limit(pageSize + 1).all()
        return {
          items: rows.slice(0, pageSize).map(toItem),
          ...(rows.length > pageSize ? { nextCursor: rows[pageSize - 1]?.id } : {}),
        }
      }))
    },

    async preview(input: { target: ActivityMove.Ref; direction: ActivityMove.Direction }): Promise<ActivityMove.Preview | undefined> {
      if (!validTarget(input.target) || (input.direction !== "move" && input.direction !== "restore")) return undefined
      const row = await run(database.db.select().from(ActivityArtifactMoveTable).where(eq(ActivityArtifactMoveTable.id, input.target.id)).get())
      if (!row || row.generation !== input.target.generation || row.state === "Unknown" || row.pending_preview_id) return undefined
      if ((input.direction === "move" && row.state !== "Original" && row.state !== "Restored") ||
        (input.direction === "restore" && row.state !== "Moved")) return undefined
      const ref = toRef(row)
      const paths = safePaths(authority.paths(ref), row.hash)
      if (!paths) return undefined
      const blockers = await run(database.db.select({ preview_id: ActivityArtifactMoveAttemptTable.preview_id })
        .from(ActivityArtifactMoveAttemptTable).where(unresolvedOverlap(row, paths)).get())
      if (blockers) return undefined
      const observed = await authority.observe(ref, "claimants").catch(() => undefined)
      const source = input.direction === "move" ? observed?.original : observed?.moved
      const destination = input.direction === "move" ? observed?.moved : observed?.original
      if (!observed || observed.claimant !== "absent" || !row.identity || source !== row.identity || destination !== null) return undefined
      for (const [id, entry] of previews) if (entry.preview.expiresAt <= now()) previews.delete(id)
      if (previews.size >= maxPreviews) return undefined
      const preview: ActivityMove.Preview = {
        previewID: crypto.randomUUID(), item: toItem(row), direction: input.direction, expiresAt: now() + previewLifetime,
        source: input.direction === "move" ? paths.original : paths.moved,
        destination: input.direction === "move" ? paths.moved : paths.original,
      }
      previews.set(preview.previewID, { preview: structuredClone(preview), item: structuredClone(row), paths })
      return structuredClone(preview)
    },

    async confirm(input: { previewID: string }): Promise<ActivityMove.Receipt | undefined> {
      if (typeof input.previewID !== "string" || input.previewID.length > 128) return undefined
      if (database.inTransaction && await run(database.inTransaction)) return undefined
      const entry = previews.get(input.previewID)
      if (!entry) return run(database.db.select().from(ActivityArtifactMoveAttemptTable)
        .where(eq(ActivityArtifactMoveAttemptTable.preview_id, input.previewID)).get().pipe(Effect.map((row) => receiptFromRow(row))))
      previews.delete(input.previewID)
      const { preview, item, paths } = entry
      if (preview.expiresAt <= now()) return undefined
      const reserved = await run(database.db.transaction((tx) => Effect.gen(function* () {
        const current = yield* tx.select().from(ActivityArtifactMoveTable).where(eq(ActivityArtifactMoveTable.id, item.id)).get()
        if (!current || current.generation !== item.generation || current.state !== item.state || current.pending_preview_id) return false
        const unresolved = yield* tx.select({ preview_id: ActivityArtifactMoveAttemptTable.preview_id })
          .from(ActivityArtifactMoveAttemptTable).where(unresolvedOverlap(current, paths)).get()
        if (unresolved) return false
        const startedAt = now()
        yield* tx.insert(ActivityArtifactMoveAttemptTable).values({
          preview_id: preview.previewID, item_id: current.id, generation: current.generation,
          registration_id: current.registration_id, hash: current.hash, direction: preview.direction,
          source: preview.source, destination: preview.destination, identity: current.identity,
          started_at: startedAt, finished_at: null, outcome: "Pending", receipt: null,
        }).run()
        yield* tx.update(ActivityArtifactMoveTable).set({
          state: "Unknown", pending_preview_id: preview.previewID, pending_direction: preview.direction,
          pending_source: preview.source, pending_destination: preview.destination,
        }).where(and(eq(ActivityArtifactMoveTable.id, current.id), eq(ActivityArtifactMoveTable.generation, current.generation))).run()
        return true
      }), { behavior: "immediate" }))
      if (!reserved) return undefined

      const ref = toRef(item)
      const expected = item.identity
      if (!expected) return settle("Unknown")
      const before = await authority.observe(ref, "claimants").catch(() => undefined)
      if (!before) return settle("Unknown")
      const beforeSource = preview.direction === "move" ? before.original : before.moved
      const beforeDestination = preview.direction === "move" ? before.moved : before.original
      if (beforeSource !== expected || beforeDestination !== null) return settle("Unknown")
      if (before.claimant !== "absent") return settle("Refused")
      const moved = await authority.rename(ref, expected, preview.direction === "restore").catch(() => "unknown" as const)
      if (moved === "unknown") return settle("Unknown")
      if (moved === "refused") {
        const unchanged = await authority.observe(ref, "placement").catch(() => undefined)
        const unchangedSource = preview.direction === "move" ? unchanged?.original : unchanged?.moved
        const unchangedDestination = preview.direction === "move" ? unchanged?.moved : unchanged?.original
        return settle(unchangedSource === expected && unchangedDestination === null ? "Refused" : "Unknown")
      }
      const after = await authority.observe(ref, "placement").catch(() => undefined)
      const afterSource = preview.direction === "move" ? after?.original : after?.moved
      const afterDestination = preview.direction === "move" ? after?.moved : after?.original
      if (afterSource !== null || afterDestination !== expected) return settle("Unknown")
      const receipt: ActivityMove.Receipt = {
        item: { ...toItem(item), generation: nextGeneration(item.generation), state: preview.direction === "move" ? "Moved" : "Restored" },
        reclaimedBytes: 0,
      }
      return settle(preview.direction === "move" ? "Moved" : "Restored", receipt)

      async function settle(outcome: "Unknown" | "Refused" | "Moved" | "Restored", receipt?: ActivityMove.Receipt) {
        return run(database.db.transaction((tx) => Effect.gen(function* () {
          const attempt = yield* tx.select().from(ActivityArtifactMoveAttemptTable)
            .where(eq(ActivityArtifactMoveAttemptTable.preview_id, preview.previewID)).get()
          const current = yield* tx.select().from(ActivityArtifactMoveTable).where(eq(ActivityArtifactMoveTable.id, item.id)).get()
          if (!attempt || !current || attempt.outcome !== "Pending" || current.pending_preview_id !== preview.previewID)
            return receiptFromRow(attempt)
          const settledReceipt = receipt ?? (outcome === "Moved" || outcome === "Restored" ? {
            item: { ...toItem(current), generation: nextGeneration(current.generation), state: outcome }, reclaimedBytes: 0,
          } satisfies ActivityMove.Receipt : undefined)
          const state = outcome === "Unknown" ? "Unknown" : outcome === "Moved" ? "Moved" : outcome === "Restored" ? "Restored" : item.state
          const generation = nextGeneration(current.generation)
          const stored = settledReceipt ? JSON.stringify(settledReceipt) : null
          yield* tx.update(ActivityArtifactMoveTable).set({
            state, generation, identity: outcome === "Moved" || outcome === "Restored" ? expected : current.identity,
            pending_preview_id: null, pending_direction: null, pending_source: null, pending_destination: null,
            last_receipt: stored,
          }).where(and(eq(ActivityArtifactMoveTable.id, current.id), eq(ActivityArtifactMoveTable.pending_preview_id, preview.previewID))).run()
          yield* tx.update(ActivityArtifactMoveAttemptTable).set({
            outcome, finished_at: now(), receipt: stored,
          }).where(and(eq(ActivityArtifactMoveAttemptTable.preview_id, preview.previewID), eq(ActivityArtifactMoveAttemptTable.outcome, "Pending"))).run()
          return settledReceipt
        }), { behavior: "immediate" }))
      }
    },
  }
}

function toItem(row: Pick<ItemRow, "id" | "generation" | "registration_id" | "hash" | "bytes" | "state">): ActivityMove.Item {
  return { id: row.id, generation: row.generation, registrationID: row.registration_id, hash: row.hash,
    bytes: row.bytes, state: row.state }
}

function toRef(row: Pick<ItemRow, "registration_id" | "hash" | "bytes">): Ref {
  return { registrationID: row.registration_id, hash: row.hash, bytes: row.bytes }
}

function validRef(input: Ref) {
  return typeof input.registrationID === "string" && input.registrationID.length > 0 && input.registrationID.length <= 512 &&
    hashPattern.test(input.hash) && Number.isSafeInteger(input.bytes) && input.bytes > 0
}

function validTarget(target: ActivityMove.Ref) {
  return typeof target.id === "string" && target.id.length > 0 && target.id.length <= 128 &&
    typeof target.generation === "string" && /^[1-9][0-9]{0,19}$/.test(target.generation)
}

function unresolvedOverlap(item: Pick<ItemRow, "id" | "registration_id" | "hash" | "identity">, paths: { original: string; moved: string }) {
  return and(
    or(eq(ActivityArtifactMoveAttemptTable.outcome, "Pending"), eq(ActivityArtifactMoveAttemptTable.outcome, "Unknown")),
    or(
      eq(ActivityArtifactMoveAttemptTable.item_id, item.id),
      and(eq(ActivityArtifactMoveAttemptTable.registration_id, item.registration_id), eq(ActivityArtifactMoveAttemptTable.hash, item.hash)),
      eq(ActivityArtifactMoveAttemptTable.source, paths.original), eq(ActivityArtifactMoveAttemptTable.destination, paths.original),
      eq(ActivityArtifactMoveAttemptTable.source, paths.moved), eq(ActivityArtifactMoveAttemptTable.destination, paths.moved),
      ...(item.identity ? [eq(ActivityArtifactMoveAttemptTable.identity, item.identity)] : []),
    ),
  )
}

function safePaths(paths: { original: string; moved: string } | undefined, hash: string) {
  if (!paths || typeof paths.original !== "string" || typeof paths.moved !== "string" ||
    !path.isAbsolute(paths.original) || !path.isAbsolute(paths.moved) ||
    path.normalize(paths.original) !== paths.original || path.normalize(paths.moved) !== paths.moved ||
    paths.original.includes("\0") || paths.moved.includes("\0") || paths.original === paths.moved) return undefined
  const originalDirectory = path.dirname(paths.original)
  const movedDirectory = path.dirname(paths.moved)
  return path.basename(paths.original) === hash && path.basename(paths.moved) === hash &&
    path.basename(originalDirectory) === ".orchestra-artifacts" && path.basename(movedDirectory) === ".orchestra-artifacts-moved" &&
    path.dirname(originalDirectory) === path.dirname(movedDirectory) ? paths : undefined
}

function nextGeneration(generation: string) {
  return String(BigInt(generation) + 1n)
}

function receiptFromRow(row: AttemptRow | undefined): ActivityMove.Receipt | undefined {
  if (!row?.receipt || (row.outcome !== "Moved" && row.outcome !== "Restored")) return undefined
  return JSON.parse(row.receipt) as ActivityMove.Receipt
}

function run<A>(effect: Effect.Effect<A, unknown>) {
  return Effect.runPromise(effect)
}

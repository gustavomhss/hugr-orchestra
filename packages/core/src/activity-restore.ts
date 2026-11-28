export * as ActivityRestoreService from "./activity-restore"

import { ActivityRestore } from "@orchestra/schema/activity-restore"
import { and, desc, eq, exists, inArray, notInArray, or, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { Effect, Option } from "effect"
import path from "node:path"
import type { Database } from "./database/database"
import { ActivityApplyTable } from "./activity-apply.sql"
import { ActivityEmptyFence } from "./activity-empty-fence"
import { ActivityRestoreTable } from "./activity-restore.sql"
import { ActivityQuarantineExecutor } from "./activity-quarantine-executor"

export type Authority = {
  readonly inspect?: (row: { source: string; destination: string; identity: string }) => Effect.Effect<"present" | "absent" | "unavailable", unknown>
  readonly prepare: (row: { source: string; destination: string; identity: string }) => Effect.Effect<ActivityQuarantineExecutor.Adapter | undefined, unknown>
}

export interface Interface {
  readonly state: (request?: ActivityRestore.Request) => Effect.Effect<ActivityRestore.State, unknown>
  readonly preview: (request: ActivityRestore.Request) => Effect.Effect<ActivityRestore.Preview | undefined, unknown>
  readonly confirm: (request: ActivityRestore.Confirm) => Effect.Effect<ActivityRestore.Receipt | undefined, unknown>
}

type Apply = typeof ActivityApplyTable.$inferSelect
type Restorable = Apply & { identity: string }
type Binding = Pick<Restorable, "target_id" | "source" | "destination" | "identity">
type BindingColumns = Record<keyof Binding, SQLWrapper>

function outReceipt(request: ActivityRestore.Request) {
  return and(eq(ActivityApplyTable.approval_id, request.approvalID), eq(ActivityApplyTable.target_id, request.targetID),
    eq(ActivityApplyTable.generation, request.generation), eq(ActivityApplyTable.outcome, "Out"))
}

function restoreConflict(row: Restorable) {
  const sameApply = eq(ActivityRestoreTable.apply_id, row.preview_id)
  return or(
    and(sameApply, eq(ActivityRestoreTable.outcome, "Restored")),
    unresolvedOverlap(ActivityRestoreTable, row, sameApply),
  )
}

function unresolvedOverlap(attempt: BindingColumns & { outcome: SQLWrapper }, row: Binding | BindingColumns, sameApply?: SQL) {
  return and(eq(attempt.outcome, "Unknown"),
    or(sameApply, eq(attempt.target_id, row.target_id), eq(attempt.source, row.source),
      eq(attempt.destination, row.source), eq(attempt.source, row.destination),
      eq(attempt.destination, row.destination), eq(attempt.identity, row.identity)))
}

export function make(database: Database.Interface, options: { authority?: Authority; now?: () => number } = {}): Interface {
  const now = options.now ?? Date.now
  const authority = options.authority
  const previews = new Map<string, { preview: ActivityRestore.Preview; apply: Apply }>()
  return {
    state(request) {
      return Effect.gen(function* () {
        const decoded = request === undefined ? undefined : ActivityRestore.decodeRequest(request)
        if (decoded && Option.isNone(decoded)) return { rows: [], partial: false }
        const restored = database.db.select({ applyID: ActivityRestoreTable.apply_id }).from(ActivityRestoreTable)
          .where(eq(ActivityRestoreTable.outcome, "Restored"))
        const pendingRestore = database.db.select({ id: ActivityRestoreTable.preview_id }).from(ActivityRestoreTable)
          .where(unresolvedOverlap(ActivityRestoreTable, ActivityApplyTable, eq(ActivityRestoreTable.apply_id, ActivityApplyTable.preview_id)))
        const applyAttempt = alias(ActivityApplyTable, "apply_attempt")
        const pendingApply = database.db.select({ id: applyAttempt.preview_id }).from(applyAttempt)
          .where(unresolvedOverlap(applyAttempt, ActivityApplyTable))
        const pendingEmpty = ActivityEmptyFence.unresolved(database.db, {
          targetID: ActivityApplyTable.target_id, source: ActivityApplyTable.source,
          destination: ActivityApplyTable.destination, identity: ActivityApplyTable.identity,
        })
        // Keep actionable custody visible even when the bounded list contains blocked attempts and history.
        const rank = sql<number>`case
          when ${inArray(ActivityApplyTable.preview_id, restored)} then 2
          when ${exists(pendingRestore)} or ${exists(pendingApply)} or ${exists(pendingEmpty)} then 1
          else 0 end`.as("restore_rank")
        const rows = yield* database.db.select({ apply: ActivityApplyTable, rank }).from(ActivityApplyTable)
          .where(and(decoded ? outReceipt(decoded.value) : eq(ActivityApplyTable.outcome, "Out"),
            notInArray(ActivityApplyTable.preview_id, ActivityEmptyFence.emptied(database.db))))
          .orderBy(rank, desc(ActivityApplyTable.confirmed_at), ActivityApplyTable.target_id)
          .limit(decoded ? 1 : ActivityRestore.maxResults + 1).all()
        const result = yield* Effect.forEach(rows.slice(0, ActivityRestore.maxResults).filter((row) => valid(row.apply)), (row) => Effect.gen(function* () {
          const reading = row.rank === 0 && authority?.inspect && valid(row.apply)
            ? yield* authority.inspect({ source: row.apply.source, destination: row.apply.destination, identity: row.apply.identity }).pipe(Effect.timeout("1 second"), Effect.catch(() => Effect.succeed("unavailable" as const)))
            : "unavailable" as const
          return {
            approvalID: row.apply.approval_id, targetID: row.apply.target_id, generation: row.apply.generation,
            source: row.apply.source, destination: row.apply.destination,
            outcome: row.rank === 2 ? "Restored" : row.rank === 1 || reading === "unavailable" ? "Unknown" : reading === "present" ? "Occupied" : "Out",
          } satisfies ActivityRestore.Row
        }), { concurrency: 8 })
        return { rows: result, partial: rows.length > ActivityRestore.maxResults }
      })
    },
    preview(request) {
      return Effect.gen(function* () {
        if (!authority) return undefined
        const decoded = ActivityRestore.decodeRequest(request)
        if (Option.isNone(decoded)) return undefined
        const row = yield* database.db.select().from(ActivityApplyTable).where(and(outReceipt(decoded.value),
          notInArray(ActivityApplyTable.preview_id, ActivityEmptyFence.emptied(database.db)))).get()
        if (!row || !valid(row)) return undefined
        if (yield* database.db.select().from(ActivityRestoreTable).where(restoreConflict(row)).get()) return undefined
        if (yield* database.db.select().from(ActivityApplyTable).where(unresolvedOverlap(ActivityApplyTable, row)).get()) return undefined
        if (yield* ActivityEmptyFence.unresolved(database.db, {
          targetID: row.target_id, source: row.source, destination: row.destination, identity: row.identity,
        }).get()) return undefined
        const time = now()
        for (const [id, entry] of previews) if (entry.preview.expiresAt <= time) previews.delete(id)
        if (previews.size >= 64) return undefined
        const preview = { previewID: crypto.randomUUID(), action: "restore-quarantine" as const, expiresAt: time + 60_000,
          approvalID: row.approval_id, targetID: row.target_id, generation: row.generation, source: row.source, destination: row.destination }
        if (Option.isNone(ActivityRestore.decodePreview(preview))) return undefined
        previews.set(preview.previewID, { preview: structuredClone(preview), apply: structuredClone(row) })
        return structuredClone(preview)
      })
    },
    confirm(request) {
      return Effect.gen(function* () {
        if (!authority) return undefined
        const decoded = ActivityRestore.decodeConfirm(request)
        if (Option.isNone(decoded)) return undefined
        if (database.inTransaction && (yield* database.inTransaction)) return undefined
        const entry = previews.get(decoded.value.previewID)
        if (!entry) {
          const previous = yield* database.db.select().from(ActivityRestoreTable).where(eq(ActivityRestoreTable.preview_id, decoded.value.previewID)).get()
          return previous ? { previewID: previous.preview_id, approvalID: previous.approval_id, targetID: previous.target_id,
            generation: previous.generation, outcome: previous.outcome } : undefined
        }
        previews.delete(entry.preview.previewID)
        if (entry.preview.expiresAt <= now() || !valid(entry.apply)) return undefined
        const receipt: ActivityRestore.Receipt = { previewID: entry.preview.previewID, approvalID: entry.apply.approval_id,
          targetID: entry.apply.target_id, generation: entry.apply.generation, outcome: "Unknown" }
        const reserved = yield* database.db.transaction((tx) => Effect.gen(function* () {
          if (entry.preview.expiresAt <= now()) return false
          const row = yield* tx.select().from(ActivityApplyTable).where(and(eq(ActivityApplyTable.preview_id, entry.apply.preview_id),
            notInArray(ActivityApplyTable.preview_id, ActivityEmptyFence.emptied(tx)))).get()
          if (!row || !valid(row) || JSON.stringify(row) !== JSON.stringify(entry.apply)) return false
          if (yield* tx.select().from(ActivityRestoreTable).where(restoreConflict(row)).get()) return false
          if (yield* tx.select().from(ActivityApplyTable).where(unresolvedOverlap(ActivityApplyTable, row)).get()) return false
          if (yield* ActivityEmptyFence.unresolved(tx, {
            targetID: row.target_id, source: row.source, destination: row.destination, identity: row.identity,
          }).get()) return false
          yield* tx.insert(ActivityRestoreTable).values({ preview_id: receipt.previewID, apply_id: row.preview_id,
            approval_id: row.approval_id, target_id: row.target_id, generation: row.generation, confirmed_at: now(),
            source: row.source, destination: row.destination, identity: row.identity, outcome: "Unknown" }).run()
          return true
        }), { behavior: "immediate" })
        if (!reserved) return undefined
        const settle = (outcome: ActivityRestore.Receipt["outcome"]) => database.db.update(ActivityRestoreTable)
          .set({ outcome }).where(and(eq(ActivityRestoreTable.preview_id, receipt.previewID), eq(ActivityRestoreTable.outcome, "Unknown")))
          .returning({ previewID: ActivityRestoreTable.preview_id }).get()
          .pipe(Effect.map((saved) => saved ? { ...receipt, outcome } : receipt))
        const adapter = yield* authority.prepare({ source: entry.apply.source, destination: entry.apply.destination, identity: entry.apply.identity! })
          .pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (!adapter || entry.preview.expiresAt <= now()) return yield* settle("Refused")
        const result = yield* Effect.promise(() => ActivityQuarantineExecutor.execute(adapter, {
          id: entry.apply.target_id, generation: entry.apply.generation, identity: entry.apply.identity!,
        }, "restore"))
        return yield* settle(result === "Verified" ? "Restored" : result)
      }).pipe(Effect.uninterruptible)
    },
  }
}

function valid(row: Apply): row is Restorable {
  return row.outcome === "Out" && !!row.identity?.trim() && path.isAbsolute(row.source) && path.isAbsolute(row.destination) &&
    path.normalize(row.source) === row.source && path.normalize(row.destination) === row.destination &&
    row.source !== row.destination && !row.source.includes("\0") && !row.destination.includes("\0")
}

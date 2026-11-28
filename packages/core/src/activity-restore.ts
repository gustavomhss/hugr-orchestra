export * as ActivityRestoreService from "./activity-restore"

import { ActivityRestore } from "@orchestra/schema/activity-restore"
import { and, desc, eq, inArray, or } from "drizzle-orm"
import { Effect, Option } from "effect"
import path from "node:path"
import type { Database } from "./database/database"
import { ActivityApplyTable } from "./activity-apply.sql"
import { ActivityRestoreTable } from "./activity-restore.sql"
import { ActivityQuarantineExecutor } from "./activity-quarantine-executor"

export type Authority = {
  readonly prepare: (row: { source: string; destination: string; identity: string }) => Effect.Effect<ActivityQuarantineExecutor.Adapter | undefined, unknown>
}

export interface Interface {
  readonly state: (request?: ActivityRestore.Request) => Effect.Effect<ActivityRestore.State, unknown>
  readonly preview: (request: ActivityRestore.Request) => Effect.Effect<ActivityRestore.Preview | undefined, unknown>
  readonly confirm: (request: ActivityRestore.Confirm) => Effect.Effect<ActivityRestore.Receipt | undefined, unknown>
}

type Apply = typeof ActivityApplyTable.$inferSelect
type Restorable = Apply & { identity: string }

function outReceipt(request: ActivityRestore.Request) {
  return and(eq(ActivityApplyTable.approval_id, request.approvalID), eq(ActivityApplyTable.target_id, request.targetID),
    eq(ActivityApplyTable.generation, request.generation), eq(ActivityApplyTable.outcome, "Out"))
}

function restoreConflict(row: Restorable) {
  return or(
    and(eq(ActivityRestoreTable.apply_id, row.preview_id), eq(ActivityRestoreTable.outcome, "Restored")),
    and(eq(ActivityRestoreTable.outcome, "Unknown"),
      or(eq(ActivityRestoreTable.target_id, row.target_id), eq(ActivityRestoreTable.source, row.source),
        eq(ActivityRestoreTable.destination, row.source), eq(ActivityRestoreTable.source, row.destination),
        eq(ActivityRestoreTable.destination, row.destination), eq(ActivityRestoreTable.identity, row.identity))),
  )
}

function applyConflict(row: Restorable) {
  return and(eq(ActivityApplyTable.outcome, "Unknown"),
    or(eq(ActivityApplyTable.target_id, row.target_id), eq(ActivityApplyTable.source, row.source),
      eq(ActivityApplyTable.destination, row.source), eq(ActivityApplyTable.source, row.destination),
      eq(ActivityApplyTable.destination, row.destination), eq(ActivityApplyTable.identity, row.identity)))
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
        // Historical Apply receipts remain Out after Restore. Keep open custody ahead of that history.
        const rows = decoded
          ? yield* database.db.select().from(ActivityApplyTable).where(outReceipt(decoded.value)).all()
          : yield* database.db.select().from(ActivityApplyTable).where(eq(ActivityApplyTable.outcome, "Out"))
            .orderBy(inArray(ActivityApplyTable.preview_id, restored), desc(ActivityApplyTable.confirmed_at), ActivityApplyTable.target_id)
            .limit(ActivityRestore.maxResults + 1).all()
        const result = yield* Effect.forEach(rows.slice(0, ActivityRestore.maxResults), (row) => Effect.gen(function* () {
          if (!valid(row)) return undefined
          const attempt = yield* database.db.select().from(ActivityRestoreTable).where(and(
            eq(ActivityRestoreTable.apply_id, row.preview_id), or(eq(ActivityRestoreTable.outcome, "Unknown"), eq(ActivityRestoreTable.outcome, "Restored")),
          )).get()
          const conflict = attempt ?? (yield* database.db.select().from(ActivityRestoreTable).where(restoreConflict(row)).get())
            ?? (yield* database.db.select().from(ActivityApplyTable).where(applyConflict(row)).get())
          const outcome = conflict?.outcome === "Restored" ? "Restored" : conflict ? "Unknown" : "Out"
          return { approvalID: row.approval_id, targetID: row.target_id, generation: row.generation,
            source: row.source, destination: row.destination, outcome } satisfies ActivityRestore.Row
        }))
        return { rows: result.filter((row) => row !== undefined), partial: rows.length > ActivityRestore.maxResults }
      })
    },
    preview(request) {
      return Effect.gen(function* () {
        if (!authority) return undefined
        const decoded = ActivityRestore.decodeRequest(request)
        if (Option.isNone(decoded)) return undefined
        const row = yield* database.db.select().from(ActivityApplyTable).where(outReceipt(decoded.value)).get()
        if (!row || !valid(row)) return undefined
        if (yield* database.db.select().from(ActivityRestoreTable).where(restoreConflict(row)).get()) return undefined
        if (yield* database.db.select().from(ActivityApplyTable).where(applyConflict(row)).get()) return undefined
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
          const row = yield* tx.select().from(ActivityApplyTable).where(eq(ActivityApplyTable.preview_id, entry.apply.preview_id)).get()
          if (!row || !valid(row) || JSON.stringify(row) !== JSON.stringify(entry.apply)) return false
          if (yield* tx.select().from(ActivityRestoreTable).where(restoreConflict(row)).get()) return false
          if (yield* tx.select().from(ActivityApplyTable).where(applyConflict(row)).get()) return false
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

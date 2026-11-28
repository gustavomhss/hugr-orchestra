export * as ActivityEmptyLedger from "./activity-empty-ledger"

import { ActivityArm } from "@orchestra/schema/activity-arm"
import { ActivityEmpty } from "@orchestra/schema/activity-empty"
import { and, asc, eq, inArray, notExists, notInArray, or, type SQLWrapper } from "drizzle-orm"
import { Effect, Option } from "effect"
import type { Database } from "./database/database"
import { ActivityApplyTable } from "./activity-apply.sql"
import { ActivityArmTable } from "./activity-arm.sql"
import { ActivityEmptyFence } from "./activity-empty-fence"
import { ActivityEmptyBatchTable, ActivityEmptyMemberTable } from "./activity-empty-ledger.sql"
import { ActivityRestoreTable } from "./activity-restore.sql"

export type Member = {
  readonly applyID: string
  readonly approvalID: string
  readonly target: ActivityEmpty.Preview["targets"][number]
  readonly source: string
  readonly destination: string
  readonly identity: string
}

export type EmptyAdapter = (members: readonly Member[]) => Promise<ActivityEmpty.Outcome>

export interface Interface {
  readonly state: () => Effect.Effect<ActivityEmpty.Snapshot | undefined, unknown>
  readonly preview: () => Effect.Effect<ActivityEmpty.Preview | undefined, unknown>
  readonly confirm: (input: ActivityEmpty.Confirm) => Effect.Effect<ActivityEmpty.Receipt | undefined, unknown>
}

type Entry = { readonly preview: ActivityEmpty.Preview; readonly members: readonly Member[] }
type ConflictItem = Pick<Member, "target" | "source" | "destination" | "identity">

const maxMembers = ActivityArm.maxTargets

/** Shared alias fence for uncertain Apply, Restore, and Empty work. */
export function conflicts(left: ConflictItem, right: ConflictItem) {
  return left.target.targetID === right.target.targetID || left.source === right.source ||
    left.source === right.destination || left.destination === right.source || left.destination === right.destination ||
    left.identity === right.identity
}

export function make(database: Database.Interface, options: { readonly empty: EmptyAdapter; readonly now?: () => number }): Interface {
  const now = options.now ?? Date.now
  const previews = new Map<string, Entry>()
  return {
    state() {
      return Effect.gen(function* () {
        const members = yield* readMembers(database.db)
        const candidates = yield* readVisibleRows(database.db)
        const rows = candidates.flatMap((candidate) => candidate ?? []).slice(0, maxMembers)
        return {
          rows,
          canEmpty: !!members?.length,
          partial: members === undefined || candidates.length > maxMembers || candidates.some((candidate) => candidate === undefined),
        }
      })
    },
    preview() {
      return Effect.gen(function* () {
        const members = yield* readMembers(database.db)
        if (!members || !members.length) return undefined
        const timestamp = now()
        for (const [id, entry] of previews) if (entry.preview.expiresAt <= timestamp) previews.delete(id)
        if (previews.size >= 64) return undefined
        const preview = {
          previewID: crypto.randomUUID(), action: "empty-quarantine" as const,
          expiresAt: timestamp + 60_000,
          targets: members.map((member) => member.target),
        }
        if (Option.isNone(ActivityEmpty.decodePreview(preview))) return undefined
        previews.set(preview.previewID, { preview: structuredClone(preview), members: structuredClone(members) })
        return structuredClone(preview)
      })
    },
    confirm(input) {
      return Effect.suspend(() => {
        const decoded = ActivityEmpty.decodeConfirm(input)
        if (Option.isNone(decoded)) return Effect.succeed(undefined)
        const entry = previews.get(decoded.value.previewID)
        previews.delete(decoded.value.previewID)
        if (!entry || entry.preview.expiresAt <= now()) return Effect.succeed(undefined)
        return database.db.transaction((tx) => Effect.gen(function* () {
          if (entry.preview.expiresAt <= now()) return undefined
          const current = yield* readMembers(tx)
          if (!current || !sameMembers(current, entry.members)) return undefined
          if (yield* Effect.forEach(current, (member) => unknownConflict(tx, member)).pipe(Effect.map((items) => items.some(Boolean)))) return undefined
          const reservationID = crypto.randomUUID()
          yield* tx.insert(ActivityEmptyBatchTable).values({
            reservation_id: reservationID,
            preview_id: entry.preview.previewID,
            reserved_at: now(),
            phase: "reserved",
          }).run()
          yield* tx.insert(ActivityEmptyMemberTable).values(current.map((member) => ({
            reservation_id: reservationID,
            target_id: member.target.targetID,
            generation: member.target.generation,
            apply_id: member.applyID,
            approval_id: member.approvalID,
            source: member.source,
            destination: member.destination,
            identity: member.identity,
          }))).run()
          return { reservationID, members: current }
        }), { behavior: "immediate" }).pipe(Effect.flatMap((reserved) => {
          if (!reserved) return Effect.succeed(undefined)
          return Effect.tryPromise({
            try: async () => {
              let outcome: ActivityEmpty.Outcome
              try {
                outcome = await options.empty(structuredClone(reserved.members))
              } catch {
                outcome = "Unknown"
              }
              const phase = outcome === "Verified" ? "emptied" : outcome === "Refused" ? "refused" : "unknown"
              const updated = await Effect.runPromise(database.db.update(ActivityEmptyBatchTable).set({ phase }).where(and(
                eq(ActivityEmptyBatchTable.reservation_id, reserved.reservationID),
                eq(ActivityEmptyBatchTable.phase, "reserved"),
              )).returning({ reservationID: ActivityEmptyBatchTable.reservation_id }).get()).catch(() => undefined)
              if (!updated) outcome = "Unknown"
              return {
                previewID: entry.preview.previewID,
                outcome,
                targets: reserved.members.map((member) => ({
                  targetID: member.target.targetID, generation: member.target.generation,
                })),
              } satisfies ActivityEmpty.Receipt
            },
            catch: (error) => error,
          })
        }), Effect.uninterruptible)
      })
    },
  }
}

function activeApplications(database: Pick<Database.Interface["db"], "select">) {
  const restored = database.select({ id: ActivityRestoreTable.apply_id }).from(ActivityRestoreTable).where(and(
    eq(ActivityRestoreTable.apply_id, ActivityApplyTable.preview_id), eq(ActivityRestoreTable.outcome, "Restored"),
    eq(ActivityRestoreTable.source, ActivityApplyTable.source), eq(ActivityRestoreTable.destination, ActivityApplyTable.destination),
    eq(ActivityRestoreTable.identity, ActivityApplyTable.identity), eq(ActivityRestoreTable.generation, ActivityApplyTable.generation),
  ))
  return database.select().from(ActivityApplyTable).where(and(
    inArray(ActivityApplyTable.outcome, ["Out", "Unknown", "Refused"]),
    notExists(restored), notInArray(ActivityApplyTable.preview_id, ActivityEmptyFence.emptied(database)),
  )).orderBy(asc(ActivityApplyTable.target_id), asc(ActivityApplyTable.generation)).limit(maxMembers + 1).all()
}

function readVisibleRows(database: Pick<Database.Interface["db"], "select">) {
  return Effect.gen(function* () {
    const applications = yield* activeApplications(database)
    return yield* Effect.forEach(applications, (apply) => Effect.gen(function* () {
      const restored = yield* database.select().from(ActivityRestoreTable).where(and(
        eq(ActivityRestoreTable.apply_id, apply.preview_id), eq(ActivityRestoreTable.outcome, "Restored"),
        eq(ActivityRestoreTable.source, apply.source), eq(ActivityRestoreTable.destination, apply.destination),
        eq(ActivityRestoreTable.identity, apply.identity ?? ""), eq(ActivityRestoreTable.generation, apply.generation),
      )).get().pipe(Effect.orDie)
      if (restored) return null
      const history = yield* database.select({ phase: ActivityEmptyBatchTable.phase }).from(ActivityEmptyMemberTable)
        .innerJoin(ActivityEmptyBatchTable, eq(ActivityEmptyMemberTable.reservation_id, ActivityEmptyBatchTable.reservation_id))
        .where(eq(ActivityEmptyMemberTable.apply_id, apply.preview_id)).all().pipe(Effect.orDie)
      if (history.some((entry) => entry.phase === "emptied")) return null
      const arm = yield* database.select().from(ActivityArmTable).where(and(
        eq(ActivityArmTable.approval_id, apply.approval_id), eq(ActivityArmTable.target_id, apply.target_id),
        eq(ActivityArmTable.generation, apply.generation),
      )).get().pipe(Effect.orDie)
      if (!arm || arm.receipt.targets.length !== 1 || arm.receipt.approvalID !== apply.approval_id ||
        arm.receipt.targets[0]?.targetID !== apply.target_id || arm.receipt.targets[0]?.generation !== apply.generation ||
        arm.receipt.targets[0]?.label !== arm.snapshot.label || arm.receipt.targets[0]?.owner !== arm.snapshot.owner ||
        arm.snapshot.targetID !== apply.target_id || arm.snapshot.generation !== apply.generation) return undefined
      const target = ActivityEmpty.decodeTarget({ targetID: apply.target_id, generation: apply.generation,
        label: arm.receipt.targets[0].label, owner: arm.receipt.targets[0].owner, originalPath: apply.source })
      if (Option.isNone(target)) return undefined
      return { ...target.value, phase: apply.outcome === "Out" && !history.length &&
        apply.source === arm.receipt.targets[0].label ? "ready" as const : "unknown" as const }
    }))
  })
}

function readMembers(database: Pick<Database.Interface["db"], "select">) {
  return Effect.gen(function* () {
    const applications = yield* activeApplications(database)
    if (applications.length > maxMembers) return undefined
    const members = yield* Effect.forEach(applications, (apply) => Effect.gen(function* () {
      const restored = yield* database.select().from(ActivityRestoreTable).where(and(
        eq(ActivityRestoreTable.apply_id, apply.preview_id), eq(ActivityRestoreTable.outcome, "Restored"),
        eq(ActivityRestoreTable.source, apply.source), eq(ActivityRestoreTable.destination, apply.destination),
        eq(ActivityRestoreTable.identity, apply.identity ?? ""), eq(ActivityRestoreTable.generation, apply.generation),
      )).get().pipe(Effect.orDie)
      if (restored) return null
      const previous = yield* database.select({ phase: ActivityEmptyBatchTable.phase })
        .from(ActivityEmptyMemberTable).innerJoin(ActivityEmptyBatchTable,
          eq(ActivityEmptyMemberTable.reservation_id, ActivityEmptyBatchTable.reservation_id))
        .where(and(eq(ActivityEmptyMemberTable.apply_id, apply.preview_id),
          eq(ActivityEmptyMemberTable.target_id, apply.target_id), eq(ActivityEmptyMemberTable.generation, apply.generation)))
        .all().pipe(Effect.orDie)
      if (previous.some((batch) => batch.phase === "emptied")) return null
      if (previous.some((batch) => batch.phase === "reserved" || batch.phase === "unknown" || batch.phase === "refused") ||
        apply.outcome !== "Out" || !apply.identity?.trim() || !apply.source.trim() || !apply.destination.trim()) return undefined
      const arm = yield* database.select().from(ActivityArmTable).where(and(
        eq(ActivityArmTable.approval_id, apply.approval_id), eq(ActivityArmTable.target_id, apply.target_id),
        eq(ActivityArmTable.generation, apply.generation),
      )).get().pipe(Effect.orDie)
      if (!arm || arm.receipt.approvalID !== apply.approval_id || arm.receipt.targets.length !== 1 ||
        arm.receipt.targets[0]?.targetID !== apply.target_id || arm.receipt.targets[0]?.generation !== apply.generation ||
        arm.receipt.targets[0]?.label !== arm.snapshot.label || arm.receipt.targets[0]?.owner !== arm.snapshot.owner ||
        arm.snapshot.targetID !== apply.target_id || arm.snapshot.generation !== apply.generation ||
        apply.source !== arm.receipt.targets[0]?.label) return undefined
      const target = ActivityEmpty.decodeTarget({
        targetID: apply.target_id, generation: apply.generation,
        label: arm.receipt.targets[0]!.label, owner: arm.receipt.targets[0]!.owner,
        originalPath: apply.source,
      })
      return Option.isSome(target) ? {
        applyID: apply.preview_id,
        approvalID: apply.approval_id,
        target: target.value,
        source: apply.source,
        destination: apply.destination,
        identity: apply.identity,
      } satisfies Member : undefined
    }))
    if (members.some((member) => member === undefined)) return undefined
    const complete = members.filter((member): member is Member => member !== undefined && member !== null)
    if (new Set(complete.map((member) => member.target.targetID)).size !== complete.length ||
      new Set(complete.map((member) => member.identity)).size !== complete.length ||
      complete.some((member, index) => complete.slice(index + 1).some((other) => conflicts(member, other)))) return undefined
    return complete
  })
}

export function unknownConflict(database: Pick<Database.Interface["db"], "select">, item: ConflictItem) {
  return Effect.gen(function* () {
    const targetID = item.target.targetID
    const pathMatch = (source: SQLWrapper, destination: SQLWrapper) => or(
      eq(source, item.source), eq(source, item.destination), eq(destination, item.source), eq(destination, item.destination),
    )
    const apply = yield* database.select({ targetID: ActivityApplyTable.target_id }).from(ActivityApplyTable).where(and(
      eq(ActivityApplyTable.outcome, "Unknown"), or(eq(ActivityApplyTable.target_id, targetID),
        eq(ActivityApplyTable.identity, item.identity), pathMatch(ActivityApplyTable.source, ActivityApplyTable.destination)),
    )).get().pipe(Effect.orDie)
    if (apply) return true
    const restore = yield* database.select({ targetID: ActivityRestoreTable.target_id }).from(ActivityRestoreTable).where(and(
      eq(ActivityRestoreTable.outcome, "Unknown"), or(eq(ActivityRestoreTable.target_id, targetID),
        eq(ActivityRestoreTable.identity, item.identity), pathMatch(ActivityRestoreTable.source, ActivityRestoreTable.destination)),
    )).get().pipe(Effect.orDie)
    if (restore) return true
    return !!(yield* ActivityEmptyFence.unresolved(database, {
      targetID, source: item.source, destination: item.destination, identity: item.identity,
    }).get())
  })
}

function sameMembers(left: readonly Member[], right: readonly Member[]) {
  return left.length === right.length && left.every((item, index) => {
    const other = right[index]
    return !!other && item.applyID === other.applyID && item.approvalID === other.approvalID &&
      item.source === other.source && item.destination === other.destination && item.identity === other.identity &&
      JSON.stringify(item.target) === JSON.stringify(other.target)
  })
}

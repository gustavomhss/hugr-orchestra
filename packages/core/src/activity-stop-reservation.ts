export * as ActivityStopReservation from "./activity-stop-reservation"

import { eq, inArray } from "drizzle-orm"
import { Effect } from "effect"
import type { Database } from "./database/database"
import { ActivityActionLedgerTable } from "./activity-action-ledger.sql"
import { ActivityStopReservationTable, ActivityStopReservationTargetTable } from "./activity-stop-reservation.sql"
import { ActivitySuspensionLedgerTable } from "./activity-suspension-ledger.sql"

export type Target = { readonly recordID: string; readonly treeID: string; readonly generation: string; readonly members: readonly string[] }
export type Request = { readonly scope: { readonly ownerID: string; readonly instanceID: string }; readonly humanID: string; readonly targets: readonly Target[] }
export type Outcome = "not-dispatched" | "submitted" | "unknown"

/** Durable reservation only; it neither authorizes the human nor fences the native dispatch. */
export function make(database: Database.Interface) {
  return {
    reserve(input: Request): Promise<string | undefined> {
      input = structuredClone(input)
      if (!input || !validID(input.scope?.ownerID) || !validID(input.scope?.instanceID) || !validID(input.humanID) ||
        !Array.isArray(input.targets) || !input.targets.length || input.targets.length > 1024 ||
        input.targets.some((target, index) => !target || !validID(target.recordID) || !validID(target.treeID) || !validID(target.generation) ||
          (index > 0 && input.targets[index - 1]!.recordID >= target.recordID) || !Array.isArray(target.members) ||
          !target.members.length || target.members.length > 1024 || target.members.some((member: string, i: number) =>
            !/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(member) || (i > 0 && target.members[i - 1]! >= member))) ||
        new Set(input.targets.map((target) => target.treeID)).size !== input.targets.length ||
        new Set(input.targets.flatMap((target) => target.members)).size !== input.targets.flatMap((target) => target.members).length)
        return Promise.resolve(undefined)
      return Effect.runPromise(database.db.transaction((tx) => Effect.gen(function* () {
        const held: { target_id: string; tree_id: string; generation: string; members: readonly string[] }[] = []
        const existing = yield* tx.select({ target: ActivityStopReservationTargetTable.target_id, tree: ActivityStopReservationTargetTable.tree_id,
          members: ActivityStopReservationTargetTable.members }).from(ActivityStopReservationTargetTable)
          .innerJoin(ActivityStopReservationTable, eq(ActivityStopReservationTable.reservation_id, ActivityStopReservationTargetTable.reservation_id))
          .where(inArray(ActivityStopReservationTable.phase, ["pending", "submitted", "unknown"])).all()
        for (const target of input.targets) {
          const row = yield* tx.select().from(ActivityActionLedgerTable).where(eq(ActivityActionLedgerTable.target_id, target.recordID)).get()
          if (!row || row.generation !== target.generation || row.observation.targetID !== target.recordID ||
            row.observation.kind !== "tree" || row.observation.identity !== target.treeID ||
            !row.observation.eligible.includes("stop-query") || !row.observation.members.length ||
            new Set(row.observation.members).size !== row.observation.members.length ||
            row.observation.members.some((member) => !/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(member)) ||
            target.members.some((member) => !row.observation.members.includes(member))) return undefined
          const mark = yield* tx.select().from(ActivitySuspensionLedgerTable).where(eq(ActivitySuspensionLedgerTable.tree_id, target.recordID)).get()
          if (mark && (mark.pending || mark.uncertain.length || !["partial", "resumed", "refused"].includes(mark.phase))) return undefined
          if (mark?.phase === "partial") {
            if (mark.generation !== target.generation || !mark.mark_id.trim() || !mark.suspended.length ||
              new Set(mark.suspended).size !== mark.suspended.length || mark.suspended.some((member) => !row.observation.members.includes(member)) ||
              JSON.stringify([...row.observation.members].filter((member) => !mark.suspended.includes(member)).sort()) !== JSON.stringify(target.members)) return undefined
          } else if ((mark && (mark.suspended.length || mark.uncertain.length)) ||
            JSON.stringify([...row.observation.members].sort()) !== JSON.stringify(target.members)) return undefined
          if (held.some((item) => item.members.some((member) => row.observation.members.includes(member)))) return undefined
          if (existing.some((item) => item.target === target.recordID || item.tree === target.treeID ||
            !Array.isArray(item.members) || item.members.some((member) => row.observation.members.includes(member)))) return undefined
          held.push({ target_id: target.recordID, tree_id: target.treeID, generation: target.generation, members: [...row.observation.members] })
        }
        const reservation = crypto.randomUUID()
        yield* tx.insert(ActivityStopReservationTable).values({ reservation_id: reservation, owner_id: input.scope.ownerID,
          instance_id: input.scope.instanceID, human_id: input.humanID, phase: "pending" }).run()
        yield* tx.insert(ActivityStopReservationTargetTable).values(held.map((target) => ({ reservation_id: reservation, ...target }))).run()
        return reservation
      }), { behavior: "immediate" }))
    },
    finish(reservation: string, outcome: Outcome): Promise<void> {
      if (!validID(reservation) || !["not-dispatched", "submitted", "unknown"].includes(outcome)) return Promise.reject(new Error("Invalid reservation outcome"))
      return Effect.runPromise(database.db.transaction((tx) => Effect.gen(function* () {
        const row = yield* tx.select().from(ActivityStopReservationTable).where(eq(ActivityStopReservationTable.reservation_id, reservation)).get()
        if (!row) return yield* Effect.fail(new Error("Unknown stop reservation"))
        if (row.phase === outcome) return
        if (row.phase !== "pending") return yield* Effect.fail(new Error("Conflicting stop reservation outcome"))
        yield* tx.update(ActivityStopReservationTable).set({ phase: outcome }).where(eq(ActivityStopReservationTable.reservation_id, reservation)).run()
      }), { behavior: "immediate" }))
    },
  }
}

function validID(value: unknown): value is string {
  return typeof value === "string" && value.length <= 160 && value.length > 0 && value === value.trim()
}

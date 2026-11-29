export * as ActivityStopQuerySource from "./activity-stop-query-source"

import type { ActivityMonitor } from "./activity-monitor"
import { ActivityStopPartial } from "./activity-stop-partial"
import { ActivityStopQueryPreview } from "./activity-stop-query-preview"
import { ActivityActionLedgerTable } from "./activity-action-ledger.sql"
import { ActivitySuspensionLedgerTable } from "./activity-suspension-ledger.sql"
import { eq } from "drizzle-orm"
import { Effect } from "effect"
import type { Database } from "./database/database"
import type { ActivityActionLedger } from "./activity-action-ledger"
import type { ActivitySuspensionLedger } from "./activity-suspension-ledger"

type Scope = { readonly ownerID: string; readonly instanceID: string }
type Record = Omit<ActivityStopQueryPreview.Record, "members">

/**
 * A production lease must fence the complete owner/instance registry and the native membership
 * for the whole read. Neither the cached monitor snapshot nor an SQLite-only lease provides that
 * guarantee. No production implementation is installed by this module.
 */
export type Lease = {
  readonly scope: Scope
  readonly records: readonly Record[]
  readonly complete: true
  /** A source may pin handle lookup to this lease, preventing concurrent reads from swapping authority. */
  inventory?(recordID: string): Promise<ActivityMonitor.InventorySnapshot | undefined>
  valid(): Promise<boolean>
  release(): Promise<void>
}

/** Manual source adapter; it never issues a process effect or reads the cached GET snapshot. */
export function make(dependencies: {
  readonly database: Database.Interface
  readonly acquire: (scope: Scope) => Promise<Lease | undefined>
  readonly inventory?: (recordID: string) => Promise<ActivityMonitor.InventorySnapshot | undefined>
}) {
  return async (scope: Scope): Promise<ActivityStopQueryPreview.Snapshot | undefined> => {
    if (!scope || !validID(scope.ownerID) || !validID(scope.instanceID)) return
    const lease = await dependencies.acquire(scope).catch(() => undefined)
    if (!lease) return
    try {
      if (lease.complete !== true || lease.scope.ownerID !== scope.ownerID || lease.scope.instanceID !== scope.instanceID ||
        !isArray(lease.records) || lease.records.length > 1024 || !await lease.valid()) return
      const registered = structuredClone(lease.records)
      if (registered.some((record) => !record || !["alive", "partial"].includes(record.state) || record.inspectionFailed ||
        !isArray(record.stoppedMembers) || record.stoppedMembers.length !== 0)) return
      const recordIDs = registered.map((record) => record.recordID)
      const before = await readDurableTargets(dependencies.database, recordIDs)
      const readInventory = lease.inventory ?? dependencies.inventory
      if (!readInventory) return
      // Omni admits one control/observation request at a time on a supervisor channel.
      const inventories: (ActivityMonitor.InventorySnapshot | undefined)[] = []
      for (const record of registered) inventories.push(await readInventory(record.recordID))
      if (!await lease.valid()) return
      const after = await readDurableTargets(dependencies.database, recordIDs)
      if (!await lease.valid() || JSON.stringify(before) !== JSON.stringify(after)) return
      const records = registered.flatMap((record, index) => {
        const inventory = inventories[index]
        if (!inventory || inventory.complete !== true || inventory.proof !== "stable-control-membership" ||
          inventory.recordID !== record.recordID || inventory.treeID !== record.treeID || !isArray(inventory.observations) ||
          !inventory.observations.length || inventory.observations.some((member) => !member ||
            typeof member.name !== "string" || !member.name.trim())) return []
        const durable = before[index]
        if (!durable?.target || durable.target.targetID !== record.recordID ||
          durable.target.kind !== "tree" || durable.target.identity !== record.treeID ||
          durable.target.generation !== record.generation || !durable.target.eligible.includes("stop-query")) return []
        const nativeMembers = inventory.observations.map((member) => member.id).sort()
        if (!sameStrings(nativeMembers, [...durable.target.members].sort())) return []
        const nativeInventory = { treeID: record.recordID, identity: durable.target.identity,
          generation: durable.target.generation, complete: inventory.complete, members: nativeMembers }
        if (!durable.mark) {
          if (record.state !== "alive") return []
          return [{ ...record, members: inventory.observations.map((member) => ({ id: member.id, name: member.name! })) }]
        }
        if (durable.mark.scope.treeID !== record.recordID || durable.mark.scope.generation !== record.generation ||
          durable.mark.pending || durable.mark.uncertain.length) return []
        if (durable.mark.phase === "partial") {
          const selected = ActivityStopPartial.select({ target: durable.target, mark: durable.mark, inventory: nativeInventory })
          if (!selected && (!durable.target.eligible.includes("stop-tree") || !durable.mark.markID.trim() ||
            durable.mark.suspended.length !== nativeMembers.length ||
            durable.mark.suspended.some((member) => !/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(member)) ||
            !sameStrings([...durable.mark.suspended].sort(), nativeMembers))) return []
          return [{ ...record, state: "partial" as const, durableStopMark: true,
            stoppedMembers: [...durable.mark.suspended], members: inventory.observations.map((member) => ({ id: member.id, name: member.name! })) }]
        }
        if (record.state !== "alive" || !["resumed", "refused"].includes(durable.mark.phase) || durable.mark.suspended.length)
          return []
        return [{ ...record, members: inventory.observations.map((member) => ({ id: member.id, name: member.name! })) }]
      })
      if (records.length !== registered.length) return
      const snapshot = { ownerID: scope.ownerID, instanceID: scope.instanceID, complete: true as const, records }
      // Validation is independent of the eventual query; this rejects malformed or duplicate identities.
      if (records.length && !ActivityStopQueryPreview.prepare({ snapshot, query: records[0]!.executable })) return
      return structuredClone(snapshot)
    } catch {
      return
    } finally {
      await lease.release()
    }
  }
}

function readDurableTargets(database: Database.Interface, recordIDs: readonly string[]) {
  return Effect.runPromise(database.db.transaction((tx) => Effect.forEach(recordIDs, (recordID) => Effect.gen(function* () {
    const action = yield* tx.select().from(ActivityActionLedgerTable).where(eq(ActivityActionLedgerTable.target_id, recordID)).get()
    const suspension = yield* tx.select().from(ActivitySuspensionLedgerTable)
      .where(eq(ActivitySuspensionLedgerTable.tree_id, recordID)).get()
    const target: ActivityActionLedger.Target | undefined = action
      ? { ...action.observation, generation: action.generation }
      : undefined
    const mark: ActivitySuspensionLedger.Record | undefined = suspension ? {
      markID: suspension.mark_id,
      scope: { treeID: suspension.tree_id, generation: suspension.generation },
      phase: suspension.phase,
      suspended: suspension.suspended,
      uncertain: suspension.uncertain,
      ...(suspension.pending ? { pending: suspension.pending } : {}),
    } : undefined
    return { target, mark }
  })), { behavior: "immediate" }))
}

function sameStrings(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function validID(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value
}

function isArray(value: unknown): boolean {
  return Array.isArray(value)
}

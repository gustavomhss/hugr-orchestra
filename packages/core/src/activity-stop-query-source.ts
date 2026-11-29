export * as ActivityStopQuerySource from "./activity-stop-query-source"

import type { ActivityMonitor } from "./activity-monitor"
import { ActivityStopQueryPreview } from "./activity-stop-query-preview"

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
  valid(): Promise<boolean>
  release(): Promise<void>
}

/** Manual source adapter; it never issues a process effect or reads the cached GET snapshot. */
export function make(dependencies: {
  readonly acquire: (scope: Scope) => Promise<Lease | undefined>
  readonly inventory: (recordID: string) => Promise<ActivityMonitor.InventorySnapshot | undefined>
}) {
  return async (scope: Scope): Promise<ActivityStopQueryPreview.Snapshot | undefined> => {
    if (!scope || !validID(scope.ownerID) || !validID(scope.instanceID)) return
    const lease = await dependencies.acquire(scope).catch(() => undefined)
    if (!lease) return
    try {
      if (lease.complete !== true || lease.scope.ownerID !== scope.ownerID || lease.scope.instanceID !== scope.instanceID ||
        !isArray(lease.records) || lease.records.length > 1024 || !await lease.valid()) return
      const registered = structuredClone(lease.records)
      // Until the durable suspension selector is wired into this source, partial and suspended
      // trees are unavailable rather than reconstructed from sample metadata.
      if (registered.some((record) => !record || record.state !== "alive" || record.inspectionFailed ||
        !isArray(record.stoppedMembers) || record.stoppedMembers.length !== 0)) return
      const inventories = await Promise.all(registered.map((record) => dependencies.inventory(record.recordID)))
      if (!await lease.valid()) return
      const records = registered.flatMap((record, index) => {
        const inventory = inventories[index]
        if (!inventory || inventory.complete !== true || inventory.proof !== "stable-control-membership" ||
          inventory.recordID !== record.recordID || inventory.treeID !== record.treeID || !isArray(inventory.observations) ||
          !inventory.observations.length || inventory.observations.some((member) => !member ||
            typeof member.name !== "string" || !member.name.trim())) return []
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

function validID(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value.trim() === value
}

function isArray(value: unknown): boolean {
  return Array.isArray(value)
}

export * as ActivityStopPartial from "./activity-stop-partial"

import type { ActivityActionLedger } from "./activity-action-ledger"
import type { ActivitySuspensionLedger } from "./activity-suspension-ledger"

/** Selects candidates only; the caller must revalidate the inventory and authorization before any effect. */
export function select(input: {
  target: ActivityActionLedger.Target
  mark: ActivitySuspensionLedger.Record
  inventory: { treeID: string; identity: string; generation: string; complete: boolean; members: readonly string[] }
}): readonly string[] | undefined {
  const { target, mark, inventory } = input
  const validMembers = (members: readonly string[]) => members.every((member) => /^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(member)) &&
    new Set(members).size === members.length
  if (target.kind !== "tree" || !target.targetID.trim() || !target.identity?.trim() || !target.generation.trim() ||
    !target.eligible.includes("stop-tree") && !target.eligible.includes("suspend") || inventory.complete !== true || inventory.treeID !== target.targetID ||
    inventory.identity !== target.identity || inventory.generation !== target.generation ||
    mark.scope.treeID !== target.targetID || mark.scope.generation !== target.generation || !mark.markID.trim() ||
    mark.phase !== "partial" || mark.pending || mark.uncertain.length || !mark.suspended.length ||
    !inventory.members.length || !target.members.length || !validMembers(inventory.members) ||
    !validMembers(target.members) || !validMembers(mark.suspended) ||
    target.members.some((member) => !inventory.members.includes(member)) ||
    mark.suspended.some((member) => !inventory.members.includes(member))) return
  const selected = inventory.members.filter((member) => !mark.suspended.includes(member))
  return selected.length ? selected : undefined
}

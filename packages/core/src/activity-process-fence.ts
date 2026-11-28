export * as ActivityProcessFence from "./activity-process-fence"

// The fence is process-global: separate service instances can address the same owned tree.
const active = new Set<string>()

export function acquire(treeID: string) {
  if (active.has(treeID)) return false
  active.add(treeID)
  return true
}

export function release(treeID: string) {
  active.delete(treeID)
}

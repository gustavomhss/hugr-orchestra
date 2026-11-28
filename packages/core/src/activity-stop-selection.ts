export * as ActivityStopSelection from "./activity-stop-selection"

export type TreeSnapshot = {
  readonly treeID: string
  readonly generation: string
  readonly supervisorID: string
  readonly owned: boolean
  readonly members: readonly string[]
  readonly stoppedMembers: readonly string[]
}

export type Observation = {
  readonly observationID: string
  readonly treeID: string
  readonly members: readonly string[]
}

export type Target = {
  readonly treeID: string
  readonly generation: string
  readonly supervisorID: string
  readonly members: readonly string[]
}

export type Kept = {
  readonly observationID: string
  readonly treeID: string | null
  readonly members: readonly string[]
  readonly reason: "observation-missing" | "tree-unavailable" | "not-owned" | "identity-mismatch" | "already-stopped"
}

export type Snapshot = {
  readonly query: string
  readonly selectedObservationIDs: readonly string[]
  readonly targets: readonly Target[]
  readonly kept: readonly Kept[]
}

export type ConfirmResult =
  | { readonly ok: true; readonly snapshot: Snapshot }
  | { readonly ok: false; readonly reason: "stale" | "incomplete" }

const MAX_SELECTION = 256
const MAX_TREES = 64
const MAX_QUERY_LENGTH = 512

/** Pure bounded planning seam. `selectedObservationIDs` must come from the trusted query operation. */
export function prepare(input: {
  readonly query: string
  readonly selectedObservationIDs: readonly string[]
  readonly observations: readonly Observation[]
  readonly trees: readonly TreeSnapshot[]
}): Snapshot | undefined {
  if (!input.query.trim() || input.query.length > MAX_QUERY_LENGTH ||
    !input.selectedObservationIDs.length || input.selectedObservationIDs.length > MAX_SELECTION ||
    input.observations.length > MAX_SELECTION || input.trees.length > MAX_TREES ||
    new Set(input.selectedObservationIDs).size !== input.selectedObservationIDs.length ||
    new Set(input.observations.map((observation) => observation.observationID)).size !== input.observations.length ||
    new Set(input.trees.map((tree) => tree.treeID)).size !== input.trees.length ||
    input.observations.some((observation) => observation.observationID.length > 160 || observation.treeID.length > 160 ||
      observation.members.length > MAX_SELECTION || new Set(observation.members).size !== observation.members.length) ||
    input.trees.some((tree) => tree.treeID.length > 160 || tree.generation.length > 160 || tree.supervisorID.length > 160 ||
      tree.members.length > MAX_SELECTION || tree.stoppedMembers.length > MAX_SELECTION ||
      new Set(tree.members).size !== tree.members.length || new Set(tree.stoppedMembers).size !== tree.stoppedMembers.length ||
      tree.stoppedMembers.some((member) => !tree.members.includes(member)))) return

  const observations = new Map(input.observations.map((observation) => [observation.observationID, observation]))
  const trees = new Map(input.trees.map((tree) => [tree.treeID, tree]))
  const targets = new Map<string, Target>()
  const kept: Kept[] = []
  for (const observationID of input.selectedObservationIDs) {
    const observation = observations.get(observationID)
    if (!observation) {
      kept.push({ observationID, treeID: null, members: [], reason: "observation-missing" })
      continue
    }
    const tree = trees.get(observation.treeID)
    if (!tree) {
      kept.push({ observationID, treeID: observation.treeID, members: [...observation.members], reason: "tree-unavailable" })
      continue
    }
    if (!tree.owned || !tree.supervisorID.trim()) {
      kept.push({ observationID, treeID: tree.treeID, members: [...observation.members], reason: "not-owned" })
      continue
    }
    if (!observation.members.length || observation.members.some((member) => !tree.members.includes(member))) {
      kept.push({ observationID, treeID: tree.treeID, members: [...observation.members], reason: "identity-mismatch" })
      continue
    }
    const stopped = observation.members.filter((member) => tree.stoppedMembers.includes(member))
    const active = observation.members.filter((member) => !tree.stoppedMembers.includes(member))
    if (stopped.length) kept.push({ observationID, treeID: tree.treeID, members: stopped, reason: "already-stopped" })
    if (!active.length) continue
    const previous = targets.get(tree.treeID)
    if (previous && (previous.generation !== tree.generation || previous.supervisorID !== tree.supervisorID)) {
      kept.push({ observationID, treeID: tree.treeID, members: active, reason: "identity-mismatch" })
      continue
    }
    targets.set(tree.treeID, {
      treeID: tree.treeID,
      generation: tree.generation,
      supervisorID: tree.supervisorID,
      members: [...new Set([...(previous?.members ?? []), ...active])],
    })
  }
  if (!targets.size && !kept.length) return
  return freezeSnapshot({ query: input.query, selectedObservationIDs: input.selectedObservationIDs, targets: [...targets.values()], kept })
}

/** Recompute the whole plan against trusted current data and require exact equality. */
export function confirm(preview: Snapshot, current: Parameters<typeof prepare>[0]): ConfirmResult {
  if (!preview || !current.selectedObservationIDs?.length || current.selectedObservationIDs.length > MAX_SELECTION)
    return { ok: false, reason: "incomplete" }
  const recalculated = prepare(current)
  if (!recalculated) return { ok: false, reason: "incomplete" }
  if (JSON.stringify(recalculated) !== JSON.stringify(preview)) return { ok: false, reason: "stale" }
  return { ok: true, snapshot: recalculated }
}

function freezeSnapshot(input: Snapshot): Snapshot {
  return Object.freeze({
    query: input.query,
    selectedObservationIDs: Object.freeze([...input.selectedObservationIDs]),
    targets: Object.freeze(input.targets.map((target) => Object.freeze({ ...target, members: Object.freeze([...target.members]) }))),
    kept: Object.freeze(input.kept.map((item) => Object.freeze({ ...item, members: Object.freeze([...item.members]) }))),
  })
}

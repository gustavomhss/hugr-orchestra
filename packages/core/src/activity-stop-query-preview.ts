export * as ActivityStopQueryPreview from "./activity-stop-query-preview"

export type Record = {
  readonly recordID: string
  readonly treeID: string
  readonly generation: string
  readonly state: "alive" | "suspended" | "partial" | "exiting" | "zombie" | "unknown"
  readonly inspectionFailed: boolean
  readonly executable: string
  readonly owner: string
  readonly pid: number
  readonly members: readonly { readonly id: string; readonly name?: string }[]
  readonly stoppedMembers: readonly string[]
  readonly durableStopMark?: boolean
}

export type Snapshot = {
  readonly complete: true
  readonly ownerID: string
  readonly instanceID: string
  readonly records: readonly Record[]
}

export type Entry = {
  readonly recordID: string
  readonly treeID: string
  readonly generation: string
  readonly members: readonly string[]
}

export type Kept = Entry & { readonly reason: "filter-miss" | "ineligible-state" | "inspection-failed" | "already-stopped" }

/** Trusted, complete supervisor inventory only. This preview does not authorize or execute a stop.
 * Integration must use the shared partial-stop selector to enforce the durable mark at execution.
 */
export function prepare(input: { readonly snapshot: Snapshot; readonly query: string }):
  | { readonly ownerID: string; readonly instanceID: string; readonly query: string; readonly selected: readonly Entry[]; readonly kept: readonly Kept[] }
  | undefined {
  const snapshot = input.snapshot
  if (!snapshot || snapshot.complete !== true || !validID(snapshot.ownerID) || !validID(snapshot.instanceID) ||
    typeof input.query !== "string" || !input.query.trim() || input.query.length > 512 || !isArray(snapshot.records) || snapshot.records.length > 1024) return
  if (snapshot.records.some((record) => !record || !validID(record.recordID) || !validID(record.treeID) || !validID(record.generation) ||
    !["alive", "suspended", "partial", "exiting", "zombie", "unknown"].includes(record.state) ||
    typeof record.inspectionFailed !== "boolean" || typeof record.executable !== "string" || typeof record.owner !== "string" ||
    !Number.isSafeInteger(record.pid) || record.pid <= 0 || !isArray(record.members) || !record.members.length ||
    !isArray(record.stoppedMembers) || record.members.length > 1024 ||
    record.members.some((member) => !member || !validID(member.id) || (member.name !== undefined && typeof member.name !== "string")) ||
    new Set(record.members.map((member) => member.id)).size !== record.members.length ||
    new Set(record.stoppedMembers).size !== record.stoppedMembers.length ||
    record.stoppedMembers.some((id) => !record.members.some((member) => member.id === id)) ||
    (record.state !== "partial" && record.stoppedMembers.length > 0) ||
    (record.state === "partial" && (record.durableStopMark !== true || !record.stoppedMembers.length)))) return
  if (new Set(snapshot.records.map((record) => record.recordID)).size !== snapshot.records.length ||
    new Set(snapshot.records.map((record) => record.treeID)).size !== snapshot.records.length) return
  const allMembers = snapshot.records.flatMap((record) => record.members.map((member) => member.id))
  if (new Set(allMembers).size !== allMembers.length) return

  const query = input.query.trim().toLowerCase()
  const selected: Entry[] = []
  const kept: Kept[] = []
  for (const record of [...snapshot.records].sort((a, b) => a.recordID < b.recordID ? -1 : a.recordID > b.recordID ? 1 : 0)) {
    const members = record.members.map((member) => member.id).sort()
    const entry = { recordID: record.recordID, treeID: record.treeID, generation: record.generation, members }
    const matches = [record.executable, record.owner, String(record.pid), ...record.members.map((member) => member.name ?? "")]
      .some((value) => value.toLowerCase().includes(query))
    if (!matches) {
      kept.push({ ...entry, reason: "filter-miss" })
      continue
    }
    if (record.inspectionFailed || !["alive", "suspended", "partial"].includes(record.state)) {
      kept.push({ ...entry, reason: record.inspectionFailed ? "inspection-failed" : "ineligible-state" })
      continue
    }
    const stopped = members.filter((member) => record.stoppedMembers.includes(member))
    const active = members.filter((member) => !record.stoppedMembers.includes(member))
    if (stopped.length) kept.push({ ...entry, members: stopped, reason: "already-stopped" })
    if (active.length) selected.push({ ...entry, members: active })
  }
  if (!selected.length) return
  return { ownerID: snapshot.ownerID, instanceID: snapshot.instanceID, query, selected, kept }
}

function validID(value: unknown): value is string {
  return typeof value === "string" && value.length <= 160 && value.trim().length > 0
}

function isArray(value: unknown): boolean {
  return Array.isArray(value)
}

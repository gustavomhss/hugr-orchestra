export * as ActivityStopQueryAuthority from "./activity-stop-query-authority"

import { ActivityStopQueryPreview } from "./activity-stop-query-preview"

type Plan = NonNullable<ReturnType<typeof ActivityStopQueryPreview.prepare>>
type Scope = { readonly ownerID: string; readonly instanceID: string }
export type Preview = Plan & { readonly token: string; readonly expiresAt: number }
export type Confirmation = {
  readonly token: string
  readonly humanID: string
  readonly proof: unknown
  readonly selected: Plan["selected"]
  readonly kept: Plan["kept"]
}

/** Internal authority only. Both dependencies must be trusted and scoped to this instance.
 * The source must supply a complete authoritative inventory, including native member identities.
 * The effect must fence identities and generations at dispatch; this module cannot make the
 * intervening read and native operation atomic. It must report uncertain effects as failures.
 */
export function make(dependencies: {
  readonly read: (scope: Scope) => Promise<ActivityStopQueryPreview.Snapshot | undefined>
  readonly authorizeHuman: (input: { readonly humanID: string; readonly proof: unknown; readonly preview: Preview }) => Promise<boolean>
  readonly stopBatch: (input: { readonly scope: Scope; readonly humanID: string; readonly targets: Plan["selected"] }) => Promise<void>
  readonly now?: () => number
}) {
  const now = dependencies.now ?? Date.now
  const previews = new Map<string, { readonly preview: Preview; readonly inventory: string }>()
  let locked = false
  let uncertain = false

  async function read(scope: Scope, query: string) {
    const snapshot = await dependencies.read(scope)
    if (!snapshot || snapshot.ownerID !== scope.ownerID || snapshot.instanceID !== scope.instanceID ||
      !isArray(snapshot.records) || snapshot.records.some((record) => !record || record.state === "unknown" || record.inspectionFailed)) return
    const plan = ActivityStopQueryPreview.prepare({ snapshot, query })
    if (!plan || snapshot.records.some((record) => record.members.some((member) =>
      !/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(member.id) || typeof member.name !== "string" || !member.name.trim()))) return
    // Canonicalize order while retaining every trusted filter and control field for drift detection.
    const inventory = JSON.stringify({ ownerID: snapshot.ownerID, instanceID: snapshot.instanceID, complete: snapshot.complete,
      records: [...snapshot.records].sort((a, b) => a.recordID < b.recordID ? -1 : a.recordID > b.recordID ? 1 : 0).map((record) => ({
        recordID: record.recordID, treeID: record.treeID, generation: record.generation, state: record.state,
        inspectionFailed: record.inspectionFailed, executable: record.executable, owner: record.owner, pid: record.pid,
        durableStopMark: record.durableStopMark, members: [...record.members].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
          .map((member) => ({ id: member.id, name: member.name })), stoppedMembers: [...record.stoppedMembers].sort(),
      })) })
    return { plan, inventory }
  }

  return {
    async preview(input: Scope & { readonly query: string }): Promise<Preview | undefined> {
      if (uncertain || !input || typeof input.query !== "string" || !input.query.trim() || !validID(input.ownerID) || !validID(input.instanceID)) return
      try {
        const scope = { ownerID: input.ownerID, instanceID: input.instanceID }
        const reading = await read(scope, input.query)
        if (!reading) return
        const current = now()
        if (!Number.isFinite(current) || !Number.isFinite(current + 60_000)) return
        for (const [token, item] of previews) if (item.preview.expiresAt <= current) previews.delete(token)
        if (previews.size >= 64) return
        const preview = { ...reading.plan, token: crypto.randomUUID(), expiresAt: current + 60_000 }
        previews.set(preview.token, { preview: structuredClone(preview), inventory: reading.inventory })
        return structuredClone(preview)
      } catch {
        return
      }
    },
    async confirm(input: Confirmation): Promise<"submitted" | "refused" | "outcome-unknown"> {
      if (!input || typeof input.token !== "string") return "refused"
      const stored = previews.get(input.token)
      previews.delete(input.token)
      if (!stored || locked || uncertain || !validID(input.humanID)) return "refused"
      locked = true
      try {
        if (!Number.isFinite(now()) || now() >= stored.preview.expiresAt ||
          JSON.stringify(input.selected) !== JSON.stringify(stored.preview.selected) ||
          JSON.stringify(input.kept) !== JSON.stringify(stored.preview.kept)) return "refused"
        if (!await dependencies.authorizeHuman({ humanID: input.humanID, proof: input.proof, preview: structuredClone(stored.preview) })) return "refused"
        const scope = { ownerID: stored.preview.ownerID, instanceID: stored.preview.instanceID }
        const reading = await read(scope, stored.preview.query)
        if (!reading || reading.inventory !== stored.inventory || JSON.stringify(reading.plan) !== JSON.stringify({
          ownerID: stored.preview.ownerID, instanceID: stored.preview.instanceID, query: stored.preview.query,
          selected: stored.preview.selected, kept: stored.preview.kept,
        }) || !Number.isFinite(now()) || now() >= stored.preview.expiresAt) return "refused"
        try {
          uncertain = true
          await dependencies.stopBatch({ scope, humanID: input.humanID, targets: structuredClone(stored.preview.selected) })
          uncertain = false
          return "submitted"
        } catch {
          return "outcome-unknown"
        }
      } catch {
        return "refused"
      } finally {
        locked = false
      }
    },
  }
}

function validID(value: unknown): value is string {
  return typeof value === "string" && value.length <= 160 && value.trim().length > 0 && value === value.trim()
}

function isArray(value: unknown): boolean {
  return Array.isArray(value)
}

export * as ActivityStopOwnedCohort from "./activity-stop-owned-cohort"

import type { ActivityMonitor } from "./activity-monitor"
import { ActivityStopQueryPreview } from "./activity-stop-query-preview"
import { ActivityStopQuerySource } from "./activity-stop-query-source"
import { ActivityActionLedger } from "./activity-action-ledger"
import { ActivityProcessFence } from "./activity-process-fence"
import { Database } from "./database/database"
import type { Child } from "./omni"
import { Effect } from "effect"

type Scope = { readonly ownerID: string; readonly instanceID: string }
type Record = Omit<ActivityStopQueryPreview.Record, "members">
type Named = { readonly executable: string; readonly owner: string; readonly memberNames: readonly { readonly id: string; readonly name: string }[] }
type Selected = ActivityStopQueryPreview.Entry & Named
type Kept = ActivityStopQueryPreview.Kept & Named
type Entry = { readonly record: Record; readonly child: Child }
export type EnrollmentMetadata = { readonly recordID: string; readonly executable: string; readonly owner: string; readonly pid: number }

export type SpawnEnrollment = {
  spawned(child: Child): void
  enroll(child: Child, metadata: EnrollmentMetadata): Promise<void>
  abort(): void
}

export type Service = ReturnType<typeof make>

const MEMBER = /^([1-9][0-9]{0,9}):([1-9][0-9]{0,19})$/

/**
 * Host-owned Activity Monitor cohort for protected isolated leaves. Call beginSpawn before each
 * isolated spawn and complete it with the actual Child returned by that spawner. The cohort stays
 * unavailable while intake is pending or an enrollment failed. There is no installed default.
 */
export function make(database: Database.Interface, scope: Scope) {
  const entries = new Map<string, Entry>()
  const unresolved = new Set<Child>()
  const pendingRetire = new Set<Child>()
  const actions = Effect.runPromise(ActivityActionLedger.make.pipe(Effect.provideService(Database.Service, database)))
  let epoch = 0
  let pending = 0
  let dispatching = false
  let closed = false
  let outstanding = 0
  let tail: Promise<void> = Promise.resolve()

  const intake = <T>(work: () => Promise<T>): Promise<T | undefined> => {
    if (closed || outstanding >= 64) return Promise.resolve(undefined)
    outstanding++
    const result = tail.then(async () => {
      if (closed) return undefined
      return work()
    })
    tail = result.then(() => {}, () => {}).finally(() => { outstanding-- })
    return result
  }

  const beginSpawn = () => {
    if (closed || dispatching) throw new Error("Stop cohort is unavailable")
    pending++
    epoch++
    let child: Child | undefined
    let settled = false
    return {
      spawned(value: Child) {
        if (!settled) child = value
      },
      async enroll(value: Child, metadata: EnrollmentMetadata) {
        if (settled || (child !== undefined && child !== value)) throw new Error("Stop cohort spawn token is invalid")
        child = value
        try {
          const admitted = await intake(async () => {
            if (settled || closed || dispatching || !validID(scope.ownerID) || !validID(scope.instanceID) || entries.size >= 64 ||
              entries.has(metadata.recordID) || !validID(metadata.recordID) || value.treeId.length === 0 ||
              !Number.isSafeInteger(metadata.pid) || metadata.pid !== value.pid || !metadata.executable.trim() || !metadata.owner.trim())
              throw new Error("Stop cohort enrollment refused")
            const before = await observe(value, metadata.recordID)
            if (!before || before.treeID !== value.treeId) throw new Error("Stop cohort member observation refused")
            const ledger = await actions
            if (settled || closed || dispatching) throw new Error("Stop cohort closed during enrollment")
            const target = await Effect.runPromise(ledger.record({ targetID: metadata.recordID, kind: "tree",
              label: metadata.executable, owner: metadata.owner, identity: value.treeId, members: before.observations.map((member) => member.id),
              dirty: null, eligible: ["stop-query", "stop-tree"] }))
            const after = await observe(value, metadata.recordID)
            if (settled || closed || !after || after.treeID !== value.treeId || !sameStrings(after.observations.map((member) => member.id),
              before.observations.map((member) => member.id))) throw new Error("Stop cohort changed during enrollment")
            const record: Record = { recordID: metadata.recordID, treeID: value.treeId, generation: target.generation,
              state: "alive", inspectionFailed: false, executable: metadata.executable, owner: metadata.owner,
              pid: metadata.pid, stoppedMembers: [] }
            entries.set(record.recordID, { record, child: value })
            settled = true
            pending--
            epoch++
            return true
          })
          if (!admitted) throw new Error("Stop cohort enrollment refused")
        } catch (error) {
          if (!settled) {
            settled = true
            pending--
            unresolved.add(value)
            epoch++
          }
          throw error
        }
      },
      abort() {
        if (settled) return
        settled = true
        pending--
        if (child) unresolved.add(child)
        epoch++
      },
    }
  }

  const acquire = async (requested: Scope): Promise<ActivityStopQuerySource.Lease | undefined> => {
    if (closed || !sameScope(scope, requested) || pending) return
    if (!dispatching) await Promise.all([...pendingRetire].map(unregister).concat([...unresolved].map(resolve)))
    if (closed || pending || unresolved.size || !entries.size) return
    const capturedEpoch = epoch
    const captured = [...entries.values()]
    const records = captured.map((entry) => structuredClone(entry.record))
    const valid = () => !closed && epoch === capturedEpoch && pending === 0 && unresolved.size === 0 &&
      captured.length === entries.size && captured.every((entry) => entries.get(entry.record.recordID) === entry)
    if (!valid()) return
    return {
      scope: { ...scope }, records, complete: true,
      valid: async () => valid(),
      inventory: async (recordID) => {
        const entry = captured.find((item) => item.record.recordID === recordID)
        if (!entry || !valid()) return
        const snapshot = await intake(async () => {
          if (!valid()) return
          return observe(entry.child, recordID)
        })
        if (!snapshot || !valid()) return
        return snapshot
      },
      release: async () => {},
    }
  }

  const inventory = async (recordID: string) => {
    const entry = entries.get(recordID)
    if (closed || !entry || pending || unresolved.size) return
    return intake(async () => {
      if (closed || entries.get(recordID) !== entry || pending || unresolved.size) return
      const snapshot = await observe(entry.child, recordID)
      if (closed || entries.get(recordID) !== entry || pending || unresolved.size) return
      return snapshot
    })
  }

  const stopSelectedBatch = async (input: { readonly scope: Scope; readonly humanID: string; readonly query: string;
    readonly selected: readonly Selected[]; readonly kept: readonly Kept[] }) => {
    if (closed || !sameScope(scope, input.scope) || pending || unresolved.size || dispatching || !input.selected.length || input.selected.length > 64)
      throw new Error("Stop cohort is incomplete")
    dispatching = true
    const capturedEpoch = epoch
    const captured = [...entries.values()]
    const fenced: string[] = []
    let dispatched = false
    let settled = false
    try {
      for (const entry of captured) {
        if (!ActivityProcessFence.acquire(entry.record.treeID)) throw new Error("Stop cohort conflicts with another process action")
        fenced.push(entry.record.treeID)
      }
      const snapshot = await ActivityStopQuerySource.make({ database, acquire, inventory })(scope)
      if (epoch !== capturedEpoch || !snapshot || captured.length !== entries.size ||
        captured.some((entry) => entries.get(entry.record.recordID) !== entry)) throw new Error("Stop cohort changed before dispatch")
      const plan = ActivityStopQueryPreview.prepare({ snapshot, query: input.query })
      if (!plan) throw new Error("Stop cohort has no complete selection")
      const enriched = {
        selected: plan.selected.map((target) => ({ ...target, ...named(target, snapshot.records) })),
        kept: plan.kept.map((target) => ({ ...target, ...named(target, snapshot.records) })),
      }
      if (JSON.stringify(enriched.selected) !== JSON.stringify(input.selected) || JSON.stringify(enriched.kept) !== JSON.stringify(input.kept))
        throw new Error("Stop cohort selection changed after approval")
      const ledger = await actions
      const durable = await Effect.runPromise(ledger.capture("stop-query", snapshot.records.map((record) => ({
        targetID: record.recordID, generation: record.generation,
      }))))
      if (!durable || durable.length !== snapshot.records.length || durable.some((target, index) =>
        target.targetID !== snapshot.records[index]!.recordID || target.generation !== snapshot.records[index]!.generation ||
        target.identity !== snapshot.records[index]!.treeID || !sameStrings(target.members, snapshot.records[index]!.members.map((member) => member.id))))
        throw new Error("Durable stop cohort changed after reservation")
      const pinned = input.selected.flatMap((target) => {
        const entry = entries.get(target.recordID)
        if (!entry || target.members.length !== 1 || target.treeID !== entry.record.treeID || target.generation !== entry.record.generation)
          return []
        return [{ child: entry.child, member: target.members[0]! }]
      })
      if (pinned.length !== input.selected.length || epoch !== capturedEpoch) throw new Error("Stop cohort target binding changed")
      const outcomes = await intake(async () => {
        if (closed || epoch !== capturedEpoch) return
        dispatched = true
        return pinned[0]!.child.stopSelectedBatch(pinned)
      })
      if (!outcomes || outcomes.length !== pinned.length || outcomes.some((outcome) => outcome !== "exited"))
        throw new Error("Stop outcome is unknown")
      settled = true
    } finally {
      if (!dispatched || settled) fenced.forEach(ActivityProcessFence.release)
      dispatching = false
      epoch++
      await Promise.all([...pendingRetire].map(unregister))
    }
  }

  const unregister = async (child: Child) => {
    const entry = [...entries.entries()].find(([, value]) => value.child === child)
    if (!entry) return false
    pendingRetire.add(child)
    if (dispatching || !await treeEmpty(child)) return false
    if (dispatching || entries.get(entry[0]) !== entry[1]) return false
    entries.delete(entry[0])
    pendingRetire.delete(child)
    unresolved.delete(child)
    epoch++
    return true
  }

  const resolve = async (child: Child) => {
    if (dispatching || !unresolved.has(child) || !await treeEmpty(child)) return false
    if (dispatching || !unresolved.has(child)) return false
    unresolved.delete(child)
    epoch++
    return true
  }

  const close = async () => {
    if (!closed) {
      closed = true
      epoch++
    }
    const deadline = Date.now() + 5_000
    while (dispatching || pending || outstanding) {
      if (Date.now() >= deadline) throw new Error("Stop cohort did not quiesce during close")
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    const children = [...entries.values()].map((entry) => entry.child).concat([...unresolved])
    const empty = await Promise.all(children.map(treeEmpty))
    if (pending || empty.some((value) => !value)) throw new Error("Cannot close a stop cohort with unresolved leaves")
    entries.clear()
    unresolved.clear()
    pendingRetire.clear()
  }

  return { beginSpawn, acquire, inventory, stopSelectedBatch, unregister, resolve, close }
}

async function treeEmpty(child: Child) {
  // Omni's tree inventory distinguishes a gone tree from an incomplete or lost observation.
  try { return (await child.processes()).length === 0 }
  catch { return false }
}

function named(target: ActivityStopQueryPreview.Entry | ActivityStopQueryPreview.Kept,
  records: readonly (ActivityStopQueryPreview.Record & { readonly members: readonly { readonly id: string; readonly name?: string }[] })[]) {
  const record = records.find((item) => item.recordID === target.recordID)!
  return { executable: record.executable, owner: record.owner,
    memberNames: target.members.map((id) => ({ id, name: record.members.find((member) => member.id === id)!.name! })) }
}

async function observe(child: Child, recordID: string): Promise<ActivityMonitor.InventorySnapshot | undefined> {
  const treeID = child.treeId
  try {
    const before = await child.controlMembers()
    const processes = await child.observeProcesses()
    const after = await child.controlMembers()
    if (child.treeId !== treeID || !sameStrings(before, after) || before.length !== 1) return
    const identity = MEMBER.exec(before[0]!)
    if (!identity || Number(identity[1]) !== child.pid) return
    const member = processes.find((item) => item.pid === child.pid)
    if (processes.length !== 1 || !member?.name?.trim()) return
    return { recordID, treeID, observedAt: Date.now(), platform: process.platform, complete: true,
      proof: "stable-control-membership", observations: [{ id: before[0]!, pid: member.pid, parentPid: member.parentPid, name: member.name }] }
  } catch {
    return
  }
}

function sameScope(left: Scope, right: Scope) {
  return left.ownerID === right.ownerID && left.instanceID === right.instanceID
}

function sameStrings(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function validID(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value
}

export * as ActivityMonitor from "./activity-monitor"

import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import type { Child } from "./omni"
import type { ProcessProvenance } from "./process-provenance"
import { ActivityCPU } from "./activity-cpu"
import { ActivityFootprintHypothesis } from "./activity-footprint-hypothesis"

const FINISHED_KEPT = 32
const INVENTORY_LIMIT = 256
const REGISTRY_LIMIT = 256
const CONTROL_MEMBER = /^([1-9][0-9]{0,9}):([1-9][0-9]{0,19})$/

export type InventoryObservation = {
  id: string
  pid: number
  parentPid: number | null
  name: string | null
}

export type InventorySnapshot = {
  recordID: string
  treeID: string
  observedAt: number
  platform: NodeJS.Platform
  complete: boolean
  proof: "stable-control-membership" | "unavailable" | "membership-changed" | "invalid-observation" | "limit"
  observations: InventoryObservation[]
}

type Entry = {
  child: WeakRef<Child>
  record: ActivityMonitor.Record
  assistantMessageID?: string
  workFinishedAt?: number
  footprintMembers?: string
  footprintSamples: ActivityFootprintHypothesis.Sample[]
  closed?: number
  rootSettled: boolean
  sampling?: Promise<void>
  inspections: number
  callKey?: string
}

function invalidateFootprint(entry: Entry) {
  entry.footprintMembers = undefined
  entry.footprintSamples = []
  if (entry.record.footprint?.hypothesis === "compatible-with-logical-leak")
    entry.record = { ...entry.record, footprint: { ...entry.record.footprint, hypothesis: "insufficient" } }
}

/** An observer never owns a child or changes its I/O, stop policy, adoption or lifetime. */
export function make(now: () => number = Date.now, platform: NodeJS.Platform = process.platform) {
  const entries = new Map<string, Entry>()
  const calls = new Map<string, Entry>()
  const cpu = ActivityCPU.make()
  const status = { instanceID: crypto.randomUUID(), retired: 0, closure: 0, registryEpoch: 0 }

  const retire = () => {
    const closed = [...entries.values()]
      .filter((entry) => entry.closed !== undefined && entry.inspections === 0)
      .sort((a, b) => (a.closed ?? 0) - (b.closed ?? 0))
    closed.slice(0, Math.max(0, closed.length - FINISHED_KEPT)).forEach((entry) => {
      entries.delete(entry.record.recordID)
      status.registryEpoch++
      if (entry.callKey && calls.get(entry.callKey) === entry) calls.delete(entry.callKey)
      collected.unregister(entry)
      status.retired++
    })
  }

  // Collection means the observation handle is unavailable, never proof that the native tree exited.
  // Retire such metadata even when no Monitor window is open; the observer must not accumulate dead handles.
  const collected = new FinalizationRegistry<Entry>((entry) => {
    status.registryEpoch++
    invalidateFootprint(entry)
    entry.record = { ...entry.record, state: "unknown", inspectionFailed: true }
    entry.closed ??= ++status.closure
    retire()
  })

  const sample = (entry: Entry): Promise<void> => {
    if (entry.sampling) return entry.sampling
    const child = entry.child.deref()
    if (!child) {
      // Losing an observation handle does not prove the tree exited.
      invalidateFootprint(entry)
      entry.record = { ...entry.record, state: "unknown", inspectionFailed: true }
      entry.closed ??= ++status.closure
      return Promise.resolve()
    }
    // Older installed bindings cannot safely perform this observation.
    const timer = { id: undefined as ReturnType<typeof setTimeout> | undefined }
    const observation = Promise.resolve().then(() => {
      const tree = child as Child & { observeTree?: () => Promise<{ members: ActivityMonitor.Member[]; physicalFootprintBytes?: number; footprintIdentity?: string }> }
      return tree.observeTree ? tree.observeTree() : child.observeProcesses().then((members) => ({ members, physicalFootprintBytes: undefined, footprintIdentity: undefined }))
    })
    const settled = observation
      .then(
        (observation) => {
          const sampledAt = now()
          const members = observation.members
          const bytes = observation.physicalFootprintBytes
          const complete = entry.record.supervisorID && members.length > 0 &&
            members.every((member) => Number.isSafeInteger(member.pid) && member.pid > 0 &&
              (member.parentPid === null || Number.isSafeInteger(member.parentPid) && member.parentPid > 0)) &&
            new Set(members.map((member) => member.pid)).size === members.length &&
            Number.isSafeInteger(bytes) && bytes !== undefined && bytes >= 0
          if (complete && bytes !== undefined) {
            const identity = observation.footprintIdentity
              ? JSON.stringify([observation.footprintIdentity, members.map((member) => [member.pid, member.parentPid]).sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0))])
              : undefined
            if (!identity || entry.footprintMembers !== identity) entry.footprintSamples = []
            const previousAt = entry.footprintSamples.at(-1)?.sampledAt ?? -1
            entry.footprintMembers = identity
            // A second reading in the same millisecond is not a new point. Wiping the series
            // drops the pre-completion baseline, and every later sample stays "insufficient".
            if (sampledAt > previousAt) {
              entry.footprintSamples.push({ source: "footprint", bytes, sampledAt })
              entry.footprintSamples = entry.footprintSamples.slice(-64)
              entry.record = { ...entry.record, footprint: { source: "omni.darwin.phys-footprint", bytes, sampledAt,
                hypothesis: ActivityFootprintHypothesis.evaluate({ samples: entry.footprintSamples, workFinishedAt: entry.workFinishedAt }) } }
            }
          } else invalidateFootprint(entry)
          entry.record = {
            ...entry.record,
            state: members.length ? "alive" : "unknown",
            inspectionFailed: false,
            source: "omni.processes",
            sampledAt,
            members,
          }
          entry.closed = members.length === 0 && entry.rootSettled ? ++status.closure : undefined
        },
        () => {
          invalidateFootprint(entry)
          // Inspection failure is unknown; preserve the last measured members and their timestamp.
          entry.record = { ...entry.record, state: "unknown", inspectionFailed: true }
          entry.closed = entry.rootSettled ? ++status.closure : undefined
        },
      )
      .finally(() => {
        clearTimeout(timer.id)
        entry.sampling = undefined
      })
    // The caller may stop waiting. The native walk still owns the slot until it settles,
    // so a second inspect joins this promise instead of starting another enumeration.
    entry.sampling = settled
    return Promise.race([
      settled,
      new Promise<void>((resolve) => {
        timer.id = setTimeout(resolve, 2000)
      }),
    ])
  }

  function snapshot(): ActivityMonitor.Snapshot {
    // A paint/refresh reads only the ledger and logical-CPU counters; it never enumerates OS processes.
    entries.forEach((entry) => {
      if (entry.closed === undefined && !entry.child.deref()) {
        invalidateFootprint(entry)
        entry.record = { ...entry.record, state: "unknown", inspectionFailed: true }
        entry.closed = ++status.closure
      }
    })
    retire()
    const reading = cpu()
    return structuredClone({
      instanceID: status.instanceID,
      ...(reading ? { cpu: reading } : {}),
      readAt: Date.now(),
      source: "orchestra.omni.ledger" as const,
      coverage: "server-pipe-spawns" as const,
      retired: status.retired,
      records: [...entries.values()].map((entry) => entry.record),
    })
  }

  async function inventory(recordID: string): Promise<InventorySnapshot | undefined> {
    const entry = entries.get(recordID)
    const child = entry?.child.deref()
    const treeID = entry?.record.supervisorID
    if (!entry || !child || !treeID || entry.rootSettled || child.treeId !== treeID) return
    entry.inspections++
    const result = (complete: boolean, proof: InventorySnapshot["proof"], observations: InventoryObservation[] = []): InventorySnapshot => ({
      recordID,
      treeID,
      observedAt: now(),
      platform,
      complete,
      proof,
      observations,
    })
    const sameTree = () => entries.get(recordID) === entry && entry.child.deref() === child && !entry.rootSettled && child.treeId === treeID
    try {
      // Windows enumerates the Job. Linux attests only the member of an isolated
      // leaf, whose supervisor verifies a single process before returning its identity.
      const isolated = platform === "linux" && treeID.startsWith("isolated:")
      if (platform !== "win32" && !isolated) return result(false, "unavailable")
      const native = child as Child & {
        controlMembers?: () => Promise<readonly string[]>
        observeProcesses?: () => Promise<ActivityMonitor.Member[]>
      }
      if (!native.controlMembers || !native.observeProcesses) return result(false, "unavailable")
      const before = await native.controlMembers()
      if (!sameTree()) return result(false, "unavailable")
      if (before.length > INVENTORY_LIMIT) return result(false, "limit")
      const identities = before.map((id) => {
        const match = CONTROL_MEMBER.exec(id)
        return match ? { id, pid: Number(match[1]) } : undefined
      })
      if (isolated && (identities.length !== 1 || identities[0]?.pid !== child.pid))
        return result(false, "invalid-observation")
      if (!before.length || identities.some((identity) => !identity) ||
        new Set(identities.flatMap((identity) => identity ? [identity.pid] : [])).size !== identities.length)
        return result(false, "invalid-observation")
      const members = await native.observeProcesses()
      const after = await native.controlMembers()
      if (!sameTree()) return result(false, "unavailable")
      if (after.length > INVENTORY_LIMIT) return result(false, "limit")
      if (!sameIdentities(before, after)) return result(false, "membership-changed")
      if (members.length !== identities.length || members.some((member) =>
        !Number.isSafeInteger(member.pid) || member.pid <= 0 ||
        (member.parentPid !== null && (!Number.isSafeInteger(member.parentPid) || member.parentPid <= 0)) ||
        typeof member.name !== "string" || !member.name.trim()) ||
        new Set(members.map((member) => member.pid)).size !== members.length)
        return result(false, "invalid-observation")
      const byPID = new Map(members.map((member) => [member.pid, member]))
      const observations = identities.flatMap((identity) => {
        if (!identity) return []
        const member = byPID.get(identity.pid)
        return member ? [{ id: identity.id, pid: member.pid, parentPid: member.parentPid, name: member.name }] : []
      })
      if (observations.length !== identities.length || observations.some((observation) =>
        observation.parentPid !== null && !byPID.has(observation.parentPid)))
        return result(false, "invalid-observation")
      return result(true, "stable-control-membership", observations)
    } catch {
      return result(false, "unavailable")
    } finally {
      entry.inspections--
      retire()
    }
  }

  /** Manual observation of this monitor's registry only, never an owner or native fence proof. */
  async function localInventory(): Promise<{
    instanceID: string
    registryEpoch: number
    coverage: "local-observed-registry"
    proof: "stable-registry" | "unavailable"
    records: readonly InventorySnapshot[]
  }> {
    const epoch = status.registryEpoch
    const unavailable = () => ({ instanceID: status.instanceID, registryEpoch: epoch,
      coverage: "local-observed-registry" as const, proof: "unavailable" as const, records: [] })
    if (!Number.isSafeInteger(epoch) || entries.size > REGISTRY_LIMIT) return unavailable()
    const snapshot = [...entries.values()]
    if (snapshot.some((entry) => entry.rootSettled || !entry.child.deref() || !entry.record.supervisorID)) return unavailable()
    const records = await Promise.all(snapshot.map((entry) => inventory(entry.record.recordID)))
    if (epoch !== status.registryEpoch || entries.size !== snapshot.length || snapshot.some((entry) =>
      entries.get(entry.record.recordID) !== entry || entry.rootSettled || !entry.child.deref()) ||
      records.some((record) => !record || !record.complete)) return unavailable()
    return { instanceID: status.instanceID, registryEpoch: epoch, coverage: "local-observed-registry", proof: "stable-registry",
      records: records.filter((record): record is InventorySnapshot => record !== undefined) }
  }

  return {
    observe(child: Child, executable: string, owner: string, provenance?: ProcessProvenance.Info) {
      // An older installed addon has no getter. Absence never becomes a PID or an observation UUID.
      const supervisorID = child.treeId
      const entry: Entry = {
        child: new WeakRef(child),
        record: {
          recordID: crypto.randomUUID(),
          ...(typeof supervisorID === "string" && supervisorID.length > 0 ? { supervisorID } : {}),
          pid: child.pid,
          executable: executable.split(/[/\\]/).at(-1) ?? executable,
          ...(provenance
            ? {
                sessionID: provenance.sessionID,
                agentID: provenance.agentID,
                tool: provenance.tool,
                callID: provenance.callID,
              }
            : {}),
          owner,
          startedAt: Date.now(),
          state: "alive",
          inspectionFailed: false,
        },
        assistantMessageID: provenance?.assistantMessageID,
        footprintSamples: [],
        rootSettled: false,
        inspections: 0,
      }
      const callKey = provenance?.sessionID && provenance.assistantMessageID && provenance.tool && provenance.callID
        ? `${provenance.sessionID}\0${provenance.assistantMessageID}\0${provenance.tool}\0${provenance.callID}`
        : undefined
      if (callKey) {
        const previous = calls.get(callKey)
        if (previous && previous !== entry) previous.callKey = undefined
        entry.callKey = callKey
        calls.set(callKey, entry)
      }
      entries.set(entry.record.recordID, entry)
      status.registryEpoch++
      collected.register(child, entry, entry)
      // Root exit is not tree exit. Membership remains an explicitly requested reading.
      const rootExited = () => {
        status.registryEpoch++
        entry.rootSettled = true
        invalidateFootprint(entry)
        entry.record = { ...entry.record, state: "unknown" }
      }
      void child.wait().then((result: unknown) => {
        rootExited()
        if (entries.get(entry.record.recordID) !== entry || entry.child.deref() !== child || child.treeId !== supervisorID ||
          !supervisorID || result === null || typeof result !== "object" || Array.isArray(result) ||
          Reflect.get(result, "reason") !== "memory_exceeded") return
        const value: unknown = Reflect.get(result, "memoryLimit")
        if (value === null || value === undefined || typeof value !== "object" || Array.isArray(value)) return
        const treeId: unknown = Reflect.get(value, "treeId")
        const rssBytes: unknown = Reflect.get(value, "rssBytes")
        const limitBytes: unknown = Reflect.get(value, "limitBytes")
        const sampledAt: unknown = Reflect.get(value, "sampledAt")
        if (typeof treeId !== "string" || treeId !== supervisorID || typeof rssBytes !== "number" ||
          typeof limitBytes !== "number" || typeof sampledAt !== "number" || !Number.isSafeInteger(rssBytes) ||
          !Number.isSafeInteger(limitBytes) || !Number.isSafeInteger(sampledAt) || rssBytes <= limitBytes ||
          rssBytes < 0 || limitBytes < 0 || sampledAt < 0) return
        entry.record = { ...entry.record, memoryLimit: { treeId, rssBytes, limitBytes, sampledAt } }
      }, rootExited)
      return entry.record.recordID
    },
    complete(input: { sessionID: string; assistantMessageID: string; tool: string; callID: string; finishedAt: number }) {
      if (!Number.isFinite(input.finishedAt)) return
      const entry = calls.get(`${input.sessionID}\0${input.assistantMessageID}\0${input.tool}\0${input.callID}`)
      if (!entry || entry.workFinishedAt !== undefined) return
      entry.workFinishedAt = input.finishedAt
    },
    async control(recordID: string) {
      const entry = entries.get(recordID)
      const child = entry?.child.deref()
      const identity = entry?.record.supervisorID
      if (!entry || !child || !identity || entry.rootSettled || child.treeId !== identity) return
      const native = child as Child & {
        controlMembers?: () => Promise<readonly string[]>
        stopSelected?: (members: readonly string[]) => Promise<readonly ("exited" | "unknown")[]>
      }
      if (!native.controlMembers || !native.stopSelected) return
      try {
        const members = await native.controlMembers()
        if (entries.get(recordID) !== entry || entry.child.deref() !== child || entry.rootSettled || child.treeId !== identity ||
          !Array.isArray(members) || !members.length || members.length > 256 ||
          members.some((member) => typeof member !== "string" || !/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(member)) ||
          new Set(members).size !== members.length) return
        return {
          identity,
          label: entry.record.executable,
          owner: entry.record.owner,
          members,
          stop: async (selected: readonly string[]) => {
            if (entries.get(recordID) !== entry || entry.child.deref() !== child || entry.rootSettled || child.treeId !== identity)
              return selected.map(() => "unknown" as const)
            const result = await native.stopSelected!(selected)
            // The approved stop can settle the root before its native receipt reaches us.
            if (entries.get(recordID) !== entry || entry.child.deref() !== child || child.treeId !== identity)
              return selected.map(() => "unknown" as const)
            return result
          },
        }
      } catch {
        return
      }
    },
    async freeze(recordID: string) {
      const entry = entries.get(recordID)
      const child = entry?.child.deref()
      const identity = entry?.record.supervisorID
      if (!entry || !child || !identity || entry.rootSettled || child.treeId !== identity) return
      const native = child as Child & {
        controlMembers?: () => Promise<readonly string[]>
        freezeMember?: (member: string, action: "suspend" | "resume") => Promise<"changed" | "refused" | "unknown">
      }
      if (!native.controlMembers || !native.freezeMember) return
      const live = () => entries.get(recordID) === entry && entry.child.deref() === child && !entry.rootSettled && child.treeId === identity
      try {
        const members = await native.controlMembers()
        if (!live() || !Array.isArray(members) || members.length !== 1 ||
          typeof members[0] !== "string" || !/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(members[0])) return
        const member = members[0]
        return {
          identity, label: entry.record.executable, owner: entry.record.owner, member,
          apply: async (action: "suspend" | "resume") => {
            if (!live()) return "unknown" as const
            const current = await native.controlMembers!()
            if (!live() || !Array.isArray(current) || current.length !== 1 || current[0] !== member) return "unknown" as const
            const result = await native.freezeMember!(member, action)
            return live() && (result === "changed" || result === "refused") ? result : "unknown" as const
          },
        }
      } catch {
        return
      }
    },
    inventory,
    localInventory,
    async inspect(recordID: string) {
      const entry = entries.get(recordID)
      if (!entry) return
      entry.inspections++
      try {
        await sample(entry)
        return snapshot()
      } finally {
        entry.inspections--
        retire()
      }
    },
    snapshot,
    primeCPU: cpu.prime,
  }
}

const monitor = make()
export const observe = monitor.observe
export const snapshot = monitor.snapshot
export const primeCPU = monitor.primeCPU
export const inspect = monitor.inspect
export const inventory = monitor.inventory
export const localInventory = monitor.localInventory
export const complete = monitor.complete
export const control = monitor.control

export const freeze = monitor.freeze

function sameIdentities(left: readonly string[], right: readonly string[]) {
  return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())
}

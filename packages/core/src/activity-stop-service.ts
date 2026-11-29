export * as ActivityStopService from "./activity-stop-service"

import type { ActivityStop } from "@orchestra/schema/activity-stop"
import { Effect } from "effect"
import { ActivityActionLedger } from "./activity-action-ledger"
import { ActivityMonitor } from "./activity-monitor"
import { ActivityStopPartial } from "./activity-stop-partial"
import { ActivityProcessFence } from "./activity-process-fence"
import { ActivitySuspensionLedger } from "./activity-suspension-ledger"
import { Database } from "./database/database"

export interface Interface {
  preview(input: ActivityStop.Request): Effect.Effect<ActivityStop.Preview | undefined, unknown>
  confirm(input: ActivityStop.Confirm): Effect.Effect<ActivityStop.Receipt | undefined, unknown>
}

export function make(database: Database.Interface, options?: { now?: () => number; observe?: typeof ActivityMonitor.control; partial?: (recordID: string) => Promise<(NonNullable<Awaited<ReturnType<typeof ActivityMonitor.control>>> & { complete: true; selective: true }) | undefined> }): Interface {
  const now = options?.now ?? Date.now
  const observe = options?.observe ?? ActivityMonitor.control
  const incarnation = crypto.randomUUID()
  const suspension = ActivitySuspensionLedger.make(database, incarnation)
  const ledger = ActivityActionLedger.make.pipe(Effect.provideService(Database.Service, database))
  const previews = new Map<string, { preview: ActivityStop.Preview; mark: ActivitySuspensionLedger.Record | undefined; inventory: readonly string[] }>()
  const uncertain = new Map<string, Set<string>>()

  const read = (recordID: string) => Effect.gen(function* () {
    const control = yield* Effect.tryPromise(() => observe(recordID)).pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!control || !control.identity.trim() || !control.owner.trim() || !control.members.length || control.members.length > 256 ||
      control.members.some((member) => !/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/.test(member)) ||
      new Set(control.members).size !== control.members.length) return
    const journal = yield* suspension.read(recordID)
    const actionLedger = yield* ledger
    if (journal && (journal.pending || !["resumed", "refused"].includes(journal.phase) || journal.suspended.length || journal.uncertain.length)) {
      // No current native producer proves partial-stop isolation. Only a capability-bearing producer can opt in.
      if (!options?.partial) return
      const native = yield* Effect.tryPromise(() => options.partial!(recordID)).pipe(Effect.catch(() => Effect.succeed(undefined)))
      if (!native || native.complete !== true || native.selective !== true || native.identity !== control.identity || JSON.stringify([...native.members].sort()) !== JSON.stringify([...control.members].sort())) return
      const captured = yield* actionLedger.capture("stop-tree", [{ targetID: recordID, generation: journal.scope.generation }])
      const target = captured?.[0]
      if (!target || target.identity !== native.identity || JSON.stringify([...target.members].sort()) !== JSON.stringify([...native.members].sort())) return
      const members = ActivityStopPartial.select({ target, mark: journal,
        inventory: { treeID: recordID, identity: native.identity, generation: target.generation, complete: true, members: native.members } })
      if (!members) return
      return { control: native, target, members, mark: journal }
    }
    const target = yield* actionLedger.record({ targetID: recordID, kind: "tree", label: control.label, owner: control.owner,
      identity: control.identity, members: control.members, dirty: null, eligible: ["stop-tree"] })
    return { control, target, members: target.members, mark: undefined }
  })

  return {
    preview(input) {
      return Effect.gen(function* () {
        const reading = yield* read(input.recordID)
        if (!reading) return
        const current = now()
        for (const [id, stored] of previews) if (stored.preview.expiresAt <= current) previews.delete(id)
        if (previews.size >= 64) return
        const preview: ActivityStop.Preview = {
          previewID: crypto.randomUUID(), action: "stop-tree", expiresAt: current + 60_000,
          target: { targetID: reading.target.targetID, generation: reading.target.generation,
            label: reading.target.label, owner: reading.target.owner },
          treeID: reading.control.identity,
          members: [...reading.members],
        }
        previews.set(preview.previewID, structuredClone({ preview, mark: reading.mark, inventory: [...reading.control.members].sort() }))
        return preview
      })
    },
    confirm(input) {
      return Effect.suspend(() => {
        const stored = previews.get(input.previewID)
        previews.delete(input.previewID)
        if (!stored || stored.preview.expiresAt <= now() || !ActivityProcessFence.acquire(stored.preview.treeID)) return Effect.succeed(undefined)
        const preview = stored.preview
        const recordID = preview.target.targetID
        return Effect.gen(function* () {
          const reading = yield* read(recordID)
          if (!reading || reading.control.identity !== preview.treeID || reading.target.generation !== preview.target.generation ||
            JSON.stringify(reading.members) !== JSON.stringify(preview.members) ||
            JSON.stringify([...reading.control.members].sort()) !== JSON.stringify(stored.inventory) ||
            JSON.stringify(reading.mark) !== JSON.stringify(stored.mark)) return
          const actionLedger = yield* ledger
          if (!(yield* actionLedger.capture("stop-tree", [preview.target])) || now() >= preview.expiresAt) return
          if (preview.members.some((member) => uncertain.get(recordID)?.has(member))) return
          // Fence the dispatch before crossing the native boundary; only a fully observed receipt clears it.
          uncertain.set(recordID, new Set([...(uncertain.get(recordID) ?? []), ...preview.members]))
          const result = yield* Effect.tryPromise(() => reading.control.stop(preview.members)).pipe(Effect.catch(() => Effect.succeed(undefined)))
          const valid = Array.isArray(result) && result.length === preview.members.length &&
            result.every((state) => state === "exited" || state === "unknown")
          const states = valid ? result : preview.members.map(() => "unknown" as const)
          const unresolved = preview.members.filter((_member, index) => states[index] === "unknown")
          const remaining = new Set([...(uncertain.get(recordID) ?? [])].filter((member) => !preview.members.includes(member)))
          unresolved.forEach((member) => remaining.add(member))
          if (remaining.size) uncertain.set(recordID, remaining)
          else uncertain.delete(recordID)
          return { previewID: preview.previewID, target: preview.target, treeID: preview.treeID,
            outcomes: preview.members.map((member, index) => ({ member, state: states[index] })) }
        }).pipe(Effect.uninterruptible, Effect.ensuring(Effect.sync(() => ActivityProcessFence.release(preview.treeID))))
      })
    },
  }
}

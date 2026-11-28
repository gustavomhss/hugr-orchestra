export * as ActivityEmptyLinux from "./activity-empty-linux"

import path from "node:path"
import { ActivityArmProof } from "./activity-arm-proof"
import type { ActivityEmptyLedger } from "./activity-empty-ledger"
import { Omni } from "./omni"

export async function open(root: string, registeredWorktrees: ReadonlySet<string>): Promise<ActivityEmptyLedger.EmptyAdapter | undefined> {
  const native = await Omni.quarantineLinuxProtected(root).catch(() => undefined)
  const dispose = native?.quarantineProtectedDisposeBatch
  if (!native || !dispose) return undefined
  const custody = path.join(root, "quarantine")
  return async (members) => {
    const signal = AbortSignal.timeout(8_000)
    const proofs = await Promise.all(members.map(async (member) => {
      if (!registeredWorktrees.has(path.dirname(member.source)) || path.resolve(member.source) !== member.source ||
        ![".turbo", "node_modules"].includes(path.basename(member.source)) ||
        path.dirname(member.destination) !== custody || path.resolve(member.destination) !== member.destination ||
        !/^q-[a-f0-9]{64}$/.test(path.basename(member.destination))) return undefined
      if (await native.quarantineProtectedInspect(root, member.destination).catch(() => undefined) !== member.identity) return undefined
      return ActivityArmProof.inspectQuarantine(member.destination, signal).catch(() => undefined)
    }))
    if (proofs.some((proof) => !proof?.idle) || signal.aborted) return "Refused"
    const current = await Promise.all(proofs.map((proof) => proof?.isCurrent(signal).catch(() => false)))
    if (current.some((verified) => !verified) || signal.aborted) return "Refused"
    const outcome = await dispose(root, members.map((member) => ({
      path: member.destination, identity: member.identity,
    }))).catch(() => "unknown")
    if (outcome === "refused") return "Refused"
    if (outcome !== "accepted") return "Unknown"
    const observed = await Promise.all(members.map((member) =>
      native.quarantineProtectedInspect(root, member.destination).catch(() => undefined),
    ))
    return observed.every((identity) => identity === null) ? "Verified" : "Unknown"
  }
}

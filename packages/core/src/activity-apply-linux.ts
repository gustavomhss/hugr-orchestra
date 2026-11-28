export * as ActivityApplyLinux from "./activity-apply-linux"

import { createHash } from "node:crypto"
import path from "node:path"
import { Effect } from "effect"
import type { ActivityApplyService } from "./activity-apply"
import type { ActivityArmObjects } from "./activity-arm-objects"
import { ActivityArmProof } from "./activity-arm-proof"
import type { ActivityQuarantine } from "./activity-quarantine"
import type { ActivityRestoreService } from "./activity-restore"
import { Omni } from "./omni"

export async function open(root: string) {
  if (!path.isAbsolute(root) || path.resolve(root) !== root || root === "/" || root.includes("\0")) return undefined
  const native = await Omni.quarantineLinuxProtected(root).catch(() => undefined)
  if (!native) return undefined
  const sourceRoot = path.join(root, "worktrees")
  const isSource = (source: string) => {
    if (!source.startsWith(sourceRoot + "/") || path.resolve(source) !== source) return false
    const parts = path.relative(sourceRoot, source).split("/")
    return parts.length === 2 && (parts[1] === ".turbo" || parts[1] === "node_modules")
  }
  const read = async (file: string): Promise<ActivityQuarantine.Reading> => {
    const identity = await native.quarantineProtectedInspect(root, file).catch(() => undefined)
    if (identity === null) return { state: "absent" }
    if (typeof identity === "string" && /^\d+:[1-9]\d*$/.test(identity)) return { state: "present", identity }
    return { state: "unavailable" }
  }
  const inspectProtectedSource = async (source: string) => {
    if (!isSource(source)) return undefined
    const reading = await read(source)
    return reading.state === "present" ? reading.identity : undefined
  }
  const active = new Set<string>()
  return {
    inspectProtectedSource,
    restoreAuthority(registeredWorktrees: ReadonlySet<string>): ActivityRestoreService.Authority | undefined {
      const restore = native.quarantineProtectedRestore
      if (!restore) return undefined
      return {
        inspect: ({ source, destination }) => Effect.promise(async () => {
          if (!isSource(source) || !registeredWorktrees.has(path.dirname(source)) ||
            path.dirname(destination) !== path.join(root, "quarantine") || path.resolve(destination) !== destination ||
            !/^q-[a-f0-9]{64}$/.test(path.basename(destination))) return "unavailable" as const
          if (!native.quarantineProtectedOccupied) return "unavailable" as const
          const occupied = await native.quarantineProtectedOccupied(root, source).catch(() => undefined)
          return typeof occupied !== "boolean" ? "unavailable" as const : occupied ? "present" as const : "absent" as const
        }),
        prepare: ({ source, destination, identity }) => Effect.sync(() => {
          if (!isSource(source) || !registeredWorktrees.has(path.dirname(source)) ||
            path.dirname(destination) !== path.join(root, "quarantine") || path.resolve(destination) !== destination ||
            !/^q-[a-f0-9]{64}$/.test(path.basename(destination))) return undefined
          const reread = async () => ({ original: await read(source), quarantine: await read(destination) })
          return {
            prepare: async () => {
              const facts = await reread()
              if (facts.original.state !== "absent" || facts.quarantine.state !== "present" ||
                facts.quarantine.identity !== identity) return undefined
              const signal = AbortSignal.timeout(4_000)
              const proof = await ActivityArmProof.inspectQuarantine(destination, signal)
              if (!proof?.idle || !await proof.isCurrent(signal)) return undefined
              return {
                facts,
                claimant: "absent",
                mutation: () => restore(root, destination, source, identity),
              }
            },
            reread,
          }
        }),
      }
    },
    authority(objects: ReturnType<typeof ActivityArmObjects.make>): ActivityApplyService.Authority {
      const describe: ActivityApplyService.Authority["describe"] = (target) => {
        if (!isSource(target.label) || !objects.protectedIdentity(target)) return undefined
        const identity = createHash("sha256").update(JSON.stringify([target.targetID, target.generation])).digest("hex")
        return path.join(root, "quarantine", "q-" + identity)
      }
      return {
        describe,
        authorize: (tx, target) => describe(target) ? objects.authorize(tx, [target]) : Effect.succeed(false),
        prepare: (target, destination) => Effect.gen(function* () {
          if (describe(target) !== destination || active.has(target.label) || !(yield* objects.verify(target))) return undefined
          const source = target.label
          const identity = objects.protectedIdentity(target)
          if (!identity || identity !== (yield* Effect.promise(() => inspectProtectedSource(source))) || active.has(source)) return undefined
          active.add(source)
          const reread = async () => ({ original: await read(source), quarantine: await read(destination) })
          return {
            identity,
            release: async () => { active.delete(source) },
            adapter: {
              prepare: async () => ({
                facts: await reread(),
                claimant: "absent" as const,
                mutation: () => native.quarantineProtectedRename(root, source, destination, identity),
              }),
              reread,
            },
          }
        }),
      }
    },
  }
}

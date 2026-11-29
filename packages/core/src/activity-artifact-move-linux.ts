export * as ActivityArtifactMoveLinux from "./activity-artifact-move-linux"

import path from "node:path"
import type { ActivityArtifactMove } from "./activity-artifact-move"
import { ActivityArmProof } from "./activity-arm-proof"
import { ArtifactBlobs } from "./capability/artifact/blob"
import { matchesMime } from "./capability/artifact/mime"
import type { ArtifactProtectedWorktree } from "./capability/artifact/protected-worktree"
import type { Omni } from "./omni"

export function open(root: string, native: Omni.ProtectedBlob, pins: readonly ArtifactProtectedWorktree.Pin[],
  make: (authority: Parameters<typeof ActivityArtifactMove.make>[1]) => ReturnType<typeof ActivityArtifactMove.make>) {
  const moveInspect = native.moveInspect
  const moveRead = native.moveRead
  const moveRename = native.moveRename
  if (!moveInspect || !moveRead || !moveRename) return undefined
  const registrations = new Map(pins.map((pin) => [pin.registrationID, pin]))
  const paths = (input: { registrationID: string; hash: string }) => {
    const pin = registrations.get(input.registrationID)
    if (!pin || !/^[a-f0-9]{64}$/.test(input.hash)) return undefined
    const directory = path.join(root, "worktrees", pin.worktreeComponent)
    return {
      original: path.join(directory, ".orchestra-artifacts", input.hash),
      moved: path.join(directory, ".orchestra-artifacts-moved", input.hash),
    }
  }
  const service = make({
    paths,
    async observe(input, check) {
      const pin = registrations.get(input.registrationID)
      const location = paths(input)
      if (!pin || !location) return undefined
      const target = { ...pin, hash: input.hash, bytes: input.bytes }
      const inspect = async () => ({
        original: await moveInspect({ ...target, moved: false }),
        moved: await moveInspect({ ...target, moved: true }),
      })
      const before = await inspect()
      if (!!before.original === !!before.moved) return undefined
      const data = await (before.original ? native.read(target) : moveRead(target))
      if (data.byteLength !== input.bytes || ArtifactBlobs.hash(data) !== input.hash) return undefined
      const claimant = check === "claimants" ? await ActivityArmProof.inspectArtifactClaims(location.original, location.moved,
        [before.original ?? before.moved!], AbortSignal.timeout(4_000)) : "unknown"
      const after = await inspect()
      return before.original === after.original && before.moved === after.moved ? { ...after, claimant } : undefined
    },
    async rename(input, identity, restore) {
      const pin = registrations.get(input.registrationID)
      if (!pin || !paths(input)) return "refused"
      return moveRename({ ...pin, hash: input.hash, identity, restore })
    },
  })

  // Hold the custody lease across the claimant scan, rename and physical readback to exclude broker-mediated access.
  let tail = Promise.resolve()
  let pending = 0
  function exclusively<T>(operation: () => Promise<T>): Promise<T> {
    if (pending >= 32) return Promise.reject(new Error("Artifact custody queue is full"))
    pending++
    const result = tail.then(operation).finally(() => { pending-- })
    tail = result.then(() => undefined, () => undefined)
    return result
  }
  const pinFor = (request: { worktreeComponent: string; expectedIdentity: string }) => {
    const pin = pins.find((item) => item.worktreeComponent === request.worktreeComponent && item.expectedIdentity === request.expectedIdentity)
    if (!pin) throw new Error("Artifact custody registration changed")
    return pin
  }
  const store: ArtifactProtectedWorktree.ProtectedStore = {
    identity: native.identity,
    publish: (request) => exclusively(async () => {
      const pin = pinFor(request)
      const record = { registrationID: pin.registrationID, hash: request.hash, bytes: request.data.byteLength }
      const placement = await service.placement(record)
      if (placement === "blocked") return "unknown"
      if (placement === "moved") {
        const existing = await moveRead({ ...request, bytes: record.bytes })
        return existing.byteLength === record.bytes && ArtifactBlobs.hash(existing) === record.hash ? "existing" : "unknown"
      }
      const result = await native.publish(request)
      if (result === "unknown") return result
      const data = await native.read({ ...request, bytes: record.bytes })
      if (data.byteLength !== record.bytes || ArtifactBlobs.hash(data) !== record.hash) return "unknown"
      if (eligible(data)) await service.register(record).catch(() => undefined)
      return result
    }),
    read: (request) => exclusively(async () => {
      const pin = pinFor(request)
      const record = { registrationID: pin.registrationID, hash: request.hash, bytes: request.bytes }
      const placement = await service.placement(record)
      if (placement === "blocked") throw new Error("Artifact custody placement is uncertain")
      if (placement === "moved") return moveRead(request)
      const data = await native.read(request)
      if (eligible(data) && ArtifactBlobs.hash(data) === record.hash) await service.register(record).catch(() => undefined)
      return data
    }),
  }
  return {
    store,
    state: service.state,
    preview: (input: Parameters<typeof service.preview>[0]) => exclusively(() => service.preview(input)),
    confirm: (input: Parameters<typeof service.confirm>[0]) => exclusively(() => service.confirm(input)),
  }
}

function eligible(data: Uint8Array) {
  return matchesMime(data, "application/pdf") || matchesMime(data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
}

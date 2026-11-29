import { expect, test } from "bun:test"
import path from "node:path"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ActivityArtifactMove } from "../src/activity-artifact-move"
import { tmpdir } from "./fixture/tmpdir"

const registrationID = "registered-pdf"
const hash = "a".repeat(64)
const identity = "259:41842"

function authority(root: string) {
  const locations = new Map<string, { original: string | null; moved: string | null; claimant: "absent" | "present" | "unknown" }>()
  const calls: string[] = []
  const paths = (input: { registrationID: string; hash: string; bytes: number }) => ({
    original: path.join(root, "objects", input.registrationID, ".orchestra-artifacts", input.hash),
    moved: path.join(root, "objects", input.registrationID, ".orchestra-artifacts-moved", input.hash),
  })
  return {
    calls,
    locations,
    paths,
    authority: {
      paths,
      async observe(input: { registrationID: string; hash: string; bytes: number }, check: "claimants" | "placement") {
        const location = locations.get(input.hash)
        return location && (check === "claimants" ? location : { ...location, claimant: "unknown" as const })
      },
      async rename(input: { registrationID: string; hash: string; bytes: number }, expectedIdentity: string, restore: boolean):
        ReturnType<ActivityArtifactMove.Authority["rename"]> {
        calls.push(`${restore ? "restore" : "move"}:${input.hash}`)
        const current = locations.get(input.hash)
        if (!current || current.claimant !== "absent") return "refused" as const
        const source = restore ? current.moved : current.original
        const destination = restore ? current.original : current.moved
        if (source !== expectedIdentity || destination !== null) return "refused" as const
        locations.set(input.hash, restore
          ? { ...current, original: expectedIdentity, moved: null }
          : { ...current, original: null, moved: expectedIdentity })
        return "accepted" as const
      },
    },
    publish(input: { registrationID: string; hash: string; bytes: number }, objectIdentity = identity) {
      locations.set(input.hash, { original: objectIdentity, moved: null, claimant: "absent" })
    },
  }
}

function withService<A>(filename: string, run: (service: ReturnType<typeof ActivityArtifactMove.make>) => Promise<A>, live: ReturnType<typeof authority>) {
  return Effect.gen(function* () {
    const database = yield* Database.Service
    return yield* Effect.promise(() => run(ActivityArtifactMove.make(database, live.authority)))
  }).pipe(Effect.provide(Database.layerFromPath(filename)), Effect.scoped)
}

test("durable move and move-back update the reference, preserve the same inode, and replay receipts without repeating the effect", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "activity.sqlite")
  const live = authority(directory.path)
  const ref = { registrationID, hash, bytes: 4096 }
  live.publish(ref)
  await Effect.runPromise(withService(filename, async (service) => {
    const registered = await service.register(ref)
    expect(registered).toMatchObject({ registrationID, hash, bytes: 4096, state: "Original" })
    expect(await service.register(ref)).toEqual(registered)
    const preview = await service.preview({ target: { id: registered!.id, generation: registered!.generation }, direction: "move" })
    expect(preview).toMatchObject({ direction: "move", source: live.paths(ref).original, destination: live.paths(ref).moved })
    const receipt = await service.confirm({ previewID: preview!.previewID })
    expect(receipt).toMatchObject({ item: { state: "Moved", hash, registrationID }, reclaimedBytes: 0 })
    expect(await service.placement(ref)).toBe("moved")
    expect(live.locations.get(hash)).toEqual({ original: null, moved: identity, claimant: "absent" })
    expect(await service.confirm({ previewID: preview!.previewID })).toEqual(receipt)
    const restore = await service.preview({ target: { id: receipt!.item.id, generation: receipt!.item.generation }, direction: "restore" })
    expect(restore).toMatchObject({ direction: "restore", source: live.paths(ref).moved, destination: live.paths(ref).original })
    const restored = await service.confirm({ previewID: restore!.previewID })
    expect(restored).toMatchObject({ item: { state: "Restored", generation: "3" }, reclaimedBytes: 0 })
    expect(await service.placement(ref)).toBe("original")
    expect(live.locations.get(hash)).toEqual({ original: identity, moved: null, claimant: "absent" })
    expect(live.calls).toEqual([`move:${hash}`, `restore:${hash}`])
  }, live))
})

test("a claimant appearing after preview is refused before the native effect and the durable reference remains original", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "activity.sqlite")
  const live = authority(directory.path)
  const ref = { registrationID, hash, bytes: 4096 }
  live.publish(ref)
  await Effect.runPromise(withService(filename, async (service) => {
    const registered = await service.register(ref)
    const preview = await service.preview({ target: { id: registered!.id, generation: registered!.generation }, direction: "move" })
    live.locations.set(hash, { original: identity, moved: null, claimant: "present" })
    expect(await service.confirm({ previewID: preview!.previewID })).toBeUndefined()
    expect(live.calls).toEqual([])
    expect(await service.placement(ref)).toBe("original")
    expect(await service.preview({ target: { id: registered!.id, generation: "2" }, direction: "move" })).toBeUndefined()
  }, live))
})

test("a verified placement remains readable when the process inventory changes after rename", async () => {
  await using directory = await tmpdir()
  const live = authority(directory.path)
  const ref = { registrationID, hash, bytes: 4096 }
  live.publish(ref)
  const observe = live.authority.observe
  live.authority.observe = async (input, check) =>
    check === "claimants" && live.calls.length ? undefined : observe(input, check)
  await Effect.runPromise(withService(path.join(directory.path, "activity.sqlite"), async (service) => {
    const item = await service.register(ref)
    const preview = await service.preview({ target: { id: item!.id, generation: item!.generation }, direction: "move" })
    expect(await service.confirm({ previewID: preview!.previewID })).toMatchObject({ item: { state: "Moved" }, reclaimedBytes: 0 })
    expect(await service.placement(ref)).toBe("moved")
  }, live))
})

test("uncertain native outcome persists an Unknown fence across service restart", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "activity.sqlite")
  const live = authority(directory.path)
  const ref = { registrationID, hash, bytes: 4096 }
  live.publish(ref)
  const originalRename = live.authority.rename
  live.authority.rename = async (...args) => {
    await originalRename(...args)
    return "unknown"
  }
  await Effect.runPromise(withService(filename, async (service) => {
    const registered = await service.register(ref)
    const preview = await service.preview({ target: { id: registered!.id, generation: registered!.generation }, direction: "move" })
    expect(await service.confirm({ previewID: preview!.previewID })).toBeUndefined()
    expect(await service.placement(ref)).toBe("blocked")
  }, live))
  await Effect.runPromise(withService(filename, async (service) => {
    expect(await service.state()).toMatchObject({ items: [{ state: "Unknown", hash }] })
    expect(await service.placement(ref)).toBe("blocked")
    expect(await service.preview({ target: { id: (await service.state()).items[0]!.id, generation: "2" }, direction: "move" })).toBeUndefined()
  }, live))
})

test("move rows page in deterministic bounded batches", async () => {
  await using directory = await tmpdir()
  const filename = path.join(directory.path, "activity.sqlite")
  const live = authority(directory.path)
  await Effect.runPromise(withService(filename, async (service) => {
    for (let index = 0; index < 181; index++) {
      const ref = { registrationID: `registration-${index}`, hash: index.toString(16).padStart(64, "0"), bytes: 1 }
      live.publish(ref, `259:${index + 1}`)
      expect(await service.register(ref)).toBeDefined()
    }
    const first = await service.state()
    expect(first.items).toHaveLength(180)
    expect(first.nextCursor).toBe(first.items.at(-1)?.id)
    const second = await service.state(first.nextCursor)
    expect(second.items).toHaveLength(1)
    expect(second.nextCursor).toBeUndefined()
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(181)
  }, live))
})

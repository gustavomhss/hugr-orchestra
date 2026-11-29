import { expect, test } from "bun:test"
import { ArtifactBlobs } from "../src/capability/artifact/blob"
import { ArtifactProtectedWorktree } from "../src/capability/artifact/protected-worktree"

test("protected artifact provider uses persisted registration pins and refuses uncertain or corrupt I/O", async () => {
  const pin = { registrationID: "registered", worktreeComponent: "custody-tree", expectedIdentity: "20:300" }
  const data = new TextEncoder().encode("sample,value\n1,2\n")
  const hash = ArtifactBlobs.hash(data)
  const writes: { worktreeComponent: string; expectedIdentity: string; hash: string; data: Uint8Array }[] = []
  let currentIdentity = pin.expectedIdentity
  let publication: "stored" | "existing" | "unknown" = "stored"
  let stored = data.slice()
  const native: Parameters<typeof ArtifactProtectedWorktree.open>[0] = {
    async identity(input) {
      expect(input.worktreeComponent).toBe(pin.worktreeComponent)
      return currentIdentity
    },
    async publish(input) {
      writes.push(input)
      if (input.expectedIdentity !== currentIdentity) throw new Error("worktree moved")
      return publication
    },
    async read(input) {
      expect(input).toEqual({ worktreeComponent: "custody-tree", expectedIdentity: "20:300", hash, bytes: data.length })
      if (input.expectedIdentity !== currentIdentity) throw new Error("worktree moved")
      return stored
    },
  }

  await expect(ArtifactProtectedWorktree.open(native, [pin, { ...pin, registrationID: "other" }])).rejects.toThrow("Invalid")
  await expect(ArtifactProtectedWorktree.open(native, [{ ...pin, expectedIdentity: "20:301" }])).rejects.toThrow("changed")
  const provider = await ArtifactProtectedWorktree.open(native, [pin])
  const publish = { registrationID: pin.registrationID, hash, data }
  const read = { registrationID: pin.registrationID, hash, bytes: data.length }
  await expect(provider.publish({ ...publish, registrationID: "foreign" })).rejects.toThrow("Invalid")
  await expect(provider.publish({ ...publish, hash: "0".repeat(64) })).rejects.toThrow("digest mismatch")
  expect(writes).toHaveLength(0)
  expect(await provider.publish(publish)).toBe("published")
  expect(writes[0]).toEqual({ worktreeComponent: "custody-tree", expectedIdentity: "20:300", hash, data })
  expect(writes[0]?.data).not.toBe(data)
  publication = "existing"
  expect(await provider.publish(publish)).toBe("existing")
  publication = "unknown"
  await expect(provider.publish(publish)).rejects.toThrow("uncertain")
  const verified = await provider.read(read)
  expect(verified).toEqual(data)
  expect(verified).not.toBe(stored)
  stored = Uint8Array.from(data, (byte) => byte ^ 1)
  await expect(provider.read(read)).rejects.toThrow("digest mismatch")
  currentIdentity = "20:301"
  await expect(provider.read(read)).rejects.toThrow("worktree moved")
  await expect(provider.publish(publish)).rejects.toThrow("worktree moved")
})

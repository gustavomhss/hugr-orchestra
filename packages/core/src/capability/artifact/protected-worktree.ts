export * as ArtifactProtectedWorktree from "./protected-worktree"

import type { CapabilityArtifacts } from "./index"
import { ArtifactBlobs } from "./blob"

export type Pin = {
  readonly registrationID: string
  readonly worktreeComponent: string
  readonly expectedIdentity: string
  readonly projectID?: string
  readonly directory?: string
  readonly repository?: string
}

type BlobRequest = Pick<Pin, "worktreeComponent" | "expectedIdentity"> & { readonly hash: string }
export type ProtectedStore = {
  readonly identity: (input: Pick<Pin, "worktreeComponent">) => Promise<string>
  readonly publish: (input: BlobRequest & { readonly data: Uint8Array }) => Promise<"stored" | "existing" | "unknown">
  readonly read: (input: BlobRequest & { readonly bytes: number }) => Promise<Uint8Array>
}

const maxBytes = 16 * 1024 * 1024
const maxRegistrations = 8

/** Construct only in the custody host, with the protected native store and administrator-persisted pins. */
export async function open(native: ProtectedStore, registrations: readonly Pin[], configure?: (pins: readonly Pin[]) => ProtectedStore): Promise<CapabilityArtifacts.WorktreeProvider> {
  if (!registrations.length || registrations.length > maxRegistrations) throw new Error("Invalid artifact custody registrations")
  const pins = new Map<string, Pin>()
  const components = new Set<string>()
  const identities = new Set<string>()
  for (const pin of registrations) {
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(pin.registrationID) || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(pin.worktreeComponent) ||
      !/^(0|[1-9][0-9]{0,19}):[1-9][0-9]{0,19}$/.test(pin.expectedIdentity) || pins.has(pin.registrationID) ||
      components.has(pin.worktreeComponent) || identities.has(pin.expectedIdentity))
      throw new Error("Invalid artifact custody registrations")
    pins.set(pin.registrationID, pin)
    components.add(pin.worktreeComponent)
    identities.add(pin.expectedIdentity)
  }
  for (const pin of pins.values()) {
    if (await native.identity({ worktreeComponent: pin.worktreeComponent }) !== pin.expectedIdentity)
      throw new Error("Artifact custody registration changed")
  }
  const store = configure?.([...pins.values()]) ?? native

  return {
    async registrations() {
      const result: { registrationID: string; projectID: string; directory: string; repository: string }[] = []
      for (const pin of pins.values()) {
        if (!pin.projectID || !pin.directory || !pin.repository ||
          await native.identity({ worktreeComponent: pin.worktreeComponent }) !== pin.expectedIdentity)
          throw new Error("Artifact custody registration changed")
        result.push({ registrationID: pin.registrationID, projectID: pin.projectID, directory: pin.directory, repository: pin.repository })
      }
      return result
    },
    async authorize(input) {
      const target = pins.get(input.registrationID)
      return !!target && target.projectID === input.projectID && target.directory === input.directory &&
        await native.identity({ worktreeComponent: target.worktreeComponent }) === target.expectedIdentity
    },
    async publish(input) {
      const target = pins.get(input.registrationID)
      if (!target || !/^[a-f0-9]{64}$/.test(input.hash) || input.data.byteLength > maxBytes)
        throw new Error("Invalid artifact custody publication")
      const data = Uint8Array.from(input.data)
      if (ArtifactBlobs.hash(data) !== input.hash) throw new Error("Artifact custody digest mismatch")
      const outcome = await store.publish({ worktreeComponent: target.worktreeComponent, expectedIdentity: target.expectedIdentity, hash: input.hash, data })
      if (outcome === "stored") return "published"
      if (outcome === "existing") return "existing"
      throw new Error("Artifact custody publication is uncertain")
    },
    async read(input) {
      const target = pins.get(input.registrationID)
      if (!target || !/^[a-f0-9]{64}$/.test(input.hash) || !Number.isSafeInteger(input.bytes) || input.bytes < 0 || input.bytes > maxBytes)
        throw new Error("Invalid artifact custody read")
      const result = await store.read({ worktreeComponent: target.worktreeComponent, expectedIdentity: target.expectedIdentity, hash: input.hash, bytes: input.bytes })
      if (!(result instanceof Uint8Array) || result.byteLength !== input.bytes)
        throw new Error("Artifact custody read is corrupt")
      const data = Uint8Array.from(result)
      if (ArtifactBlobs.hash(data) !== input.hash) throw new Error("Artifact custody digest mismatch")
      return data
    },
  }
}

/** Read only administrator-persisted mappings from the already protected custody root. */
export async function openProvisioned(root: string, native: ProtectedStore, admitted: readonly { registrationID: string; worktreeComponent: string; projectID: string; directory: string; repository: string }[], configure?: (pins: readonly Pin[]) => ProtectedStore): Promise<CapabilityArtifacts.WorktreeProvider | undefined> {
  const { constants } = await import("node:fs")
  const fs = await import("node:fs/promises")
  const path = await import("node:path")
  if (!path.isAbsolute(root) || path.resolve(root) !== root || root === "/") throw new Error("Invalid artifact custody root")
  const parents = ["/"]
  for (const part of root.split("/").filter(Boolean)) parents.push(path.join(parents.at(-1)!, part))
  for (const parent of parents) {
    const info = await fs.lstat(parent)
    if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o022) !== 0)
      throw new Error("Unprotected artifact custody ancestor")
  }
  const mountInfo = await fs.readFile("/proc/self/mountinfo", "utf8")
  if (!mountInfo) throw new Error("Artifact custody mount information unavailable")
  for (const line of mountInfo.trimEnd().split("\n")) {
    const mountpoint = line.split(" ")[4]?.replace(/\\([0-7]{3})/g, (_match, octal: string) =>
      String.fromCharCode(Number.parseInt(octal, 8)))
    if (!mountpoint || mountpoint === path.join(root, "artifact-registrations.json"))
      throw new Error("Artifact custody manifest must reside on custody root mount")
  }
  const directory = await fs.open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  try {
    const parent = await directory.stat()
    if (!parent.isDirectory() || parent.uid !== 0 || (parent.mode & 0o077) !== 0)
      throw new Error("Unprotected artifact custody root")
    const file = await fs.open(path.join(root, "artifact-registrations.json"),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined
      throw error
    })
    if (!file) return undefined
    try {
      const info = await file.stat()
      if (!info.isFile() || info.uid !== 0 || (info.mode & 0o077) !== 0 || info.nlink !== 1 ||
        info.dev !== parent.dev || info.size > 16 * 1024)
        throw new Error("Unprotected artifact custody registrations")
      const bytes = Buffer.alloc(info.size + 1)
      let offset = 0
      while (offset < bytes.length) {
        const read = await file.read(bytes, offset, bytes.length - offset, null)
        if (!read.bytesRead) break
        offset += read.bytesRead
      }
      const after = await file.stat()
      if (offset !== info.size || after.size !== info.size || after.mtimeMs !== info.mtimeMs || after.ctimeMs !== info.ctimeMs)
        throw new Error("Artifact custody registrations changed")
      const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)))
      if (!Array.isArray(value) || value.some((item) => !item || typeof item !== "object" ||
        Object.keys(item).sort().join(",") !== "custodyRegistrationID,expectedIdentity,registrationID,worktreeComponent" ||
        typeof item.custodyRegistrationID !== "string" || typeof item.registrationID !== "string" || typeof item.worktreeComponent !== "string" ||
        typeof item.expectedIdentity !== "string")) throw new Error("Invalid artifact custody registrations")
      if (value.some((item) => !admitted.some((entry) => entry.registrationID === item.custodyRegistrationID &&
        entry.worktreeComponent === item.worktreeComponent)))
        throw new Error("Artifact custody registration is not admitted")
      const current = await directory.stat()
      const reopened = await fs.open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
      try {
        const actual = await reopened.stat()
        if (actual.dev !== current.dev || actual.ino !== current.ino)
          throw new Error("Artifact custody root changed")
      } finally {
        await reopened.close()
      }
      return await open(native, value.map((item) => {
        const entry = admitted.find((candidate) => candidate.registrationID === item.custodyRegistrationID &&
          candidate.worktreeComponent === item.worktreeComponent)!
        return { ...item, projectID: entry.projectID, directory: entry.directory, repository: entry.repository } as Pin
      }), configure)
    } finally {
      await file.close()
    }
  } finally {
    await directory.close()
  }
}

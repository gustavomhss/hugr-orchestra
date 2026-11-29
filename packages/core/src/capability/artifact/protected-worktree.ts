export * as ArtifactProtectedWorktree from "./protected-worktree"

import type { CapabilityArtifacts } from "./index"
import { ArtifactBlobs } from "./blob"

type Pin = {
  readonly registrationID: string
  readonly worktreeComponent: string
  readonly expectedIdentity: string
}

type BlobRequest = Pick<Pin, "worktreeComponent" | "expectedIdentity"> & { readonly hash: string }
type ProtectedStore = {
  readonly identity: (input: Pick<Pin, "worktreeComponent">) => Promise<string>
  readonly publish: (input: BlobRequest & { readonly data: Uint8Array }) => Promise<"stored" | "existing" | "unknown">
  readonly read: (input: BlobRequest & { readonly bytes: number }) => Promise<Uint8Array>
}

const maxBytes = 16 * 1024 * 1024
const maxRegistrations = 8

/** Construct only in the custody host, with the protected native store and administrator-persisted pins. */
export async function open(native: ProtectedStore, registrations: readonly Pin[]): Promise<CapabilityArtifacts.WorktreeProvider> {
  if (!registrations.length || registrations.length > maxRegistrations) throw new Error("Invalid artifact custody registrations")
  const pins = new Map<string, Pick<Pin, "worktreeComponent" | "expectedIdentity">>()
  const components = new Set<string>()
  const identities = new Set<string>()
  for (const pin of registrations) {
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(pin.registrationID) || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(pin.worktreeComponent) ||
      !/^(0|[1-9][0-9]{0,19}):[1-9][0-9]{0,19}$/.test(pin.expectedIdentity) || pins.has(pin.registrationID) ||
      components.has(pin.worktreeComponent) || identities.has(pin.expectedIdentity))
      throw new Error("Invalid artifact custody registrations")
    pins.set(pin.registrationID, { worktreeComponent: pin.worktreeComponent, expectedIdentity: pin.expectedIdentity })
    components.add(pin.worktreeComponent)
    identities.add(pin.expectedIdentity)
  }
  for (const pin of pins.values()) {
    if (await native.identity({ worktreeComponent: pin.worktreeComponent }) !== pin.expectedIdentity)
      throw new Error("Artifact custody registration changed")
  }

  return {
    async publish(input) {
      const target = pins.get(input.registrationID)
      if (!target || !/^[a-f0-9]{64}$/.test(input.hash) || input.data.byteLength > maxBytes)
        throw new Error("Invalid artifact custody publication")
      const data = Uint8Array.from(input.data)
      if (ArtifactBlobs.hash(data) !== input.hash) throw new Error("Artifact custody digest mismatch")
      const outcome = await native.publish({ ...target, hash: input.hash, data })
      if (outcome === "stored") return "published"
      if (outcome === "existing") return "existing"
      throw new Error("Artifact custody publication is uncertain")
    },
    async read(input) {
      const target = pins.get(input.registrationID)
      if (!target || !/^[a-f0-9]{64}$/.test(input.hash) || !Number.isSafeInteger(input.bytes) || input.bytes < 0 || input.bytes > maxBytes)
        throw new Error("Invalid artifact custody read")
      const result = await native.read({ ...target, hash: input.hash, bytes: input.bytes })
      if (!(result instanceof Uint8Array) || result.byteLength !== input.bytes)
        throw new Error("Artifact custody read is corrupt")
      const data = Uint8Array.from(result)
      if (ArtifactBlobs.hash(data) !== input.hash) throw new Error("Artifact custody digest mismatch")
      return data
    },
  }
}

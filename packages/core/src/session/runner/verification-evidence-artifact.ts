export * as VerificationEvidenceArtifact from "./verification-evidence-artifact"

import { constants, type BigIntStats } from "node:fs"
import { lstat, open, realpath } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { ToolOutputStore } from "../../tool-output-store"
import { VerificationEvidenceManifest } from "./verification-evidence-manifest"

export type Namespace = { readonly dev: string; readonly ino: string }
const identity = (stat: BigIntStats): Namespace => ({ dev: stat.dev.toString(), ino: stat.ino.toString() })
const same = (a: Namespace, b: Namespace) => a.dev === b.dev && a.ino === b.ino
const ownMode = (stat: BigIntStats, mode: bigint) => process.getuid !== undefined &&
  stat.uid === BigInt(process.getuid()) && (stat.mode & 0o777n) === mode

/**
 * B2 only: an explicit, pre-existing owner-private ToolOutputStore namespace
 * supplied by the trusted host, never an arbitrary candidate/output path. No
 * mutation of the generic output policy. The host must keep its ancestors stable
 * and inaccessible to candidate writes; Node path APIs alone cannot protect
 * against malicious same-UID replacement of those ancestors between syscalls.
 * Exact acquisition and content verification use the same no-follow descriptor.
 */
export function make(directory: string) {
  const root = path.resolve(directory)
  const rootIdentity = async () => {
    if (!path.isAbsolute(directory) || root !== directory || path.basename(root) !== ToolOutputStore.MANAGED_DIRECTORY)
      throw new Error("Unavailable private evidence namespace")
    const stat = await lstat(root, { bigint: true })
    if (!stat.isDirectory() || !ownMode(stat, 0o700n) || await realpath(root) !== root)
      throw new Error("Unavailable private evidence namespace")
    return identity(stat)
  }
  const namespace = Effect.tryPromise({ try: rootIdentity, catch: () => new Error("Unavailable evidence namespace") })
    .pipe(Effect.catch(() => Effect.succeed(undefined)))

  const load = (expected: Namespace, artifact: ToolOutputStore.RetainedArtifact) => Effect.tryPromise({
    try: async () => {
      if (path.dirname(artifact.path) !== root || !/^tool_read_[a-f0-9]{32}(?![\s\S])/.test(path.basename(artifact.path)) ||
          path.join(root, path.basename(artifact.path)) !== artifact.path ||
          !Number.isSafeInteger(artifact.bytes) || artifact.bytes < 0 || artifact.bytes > ToolOutputStore.MAX_RETAINED_BYTES ||
          !Number.isSafeInteger(artifact.length) || artifact.length < 0 || !/^[a-f0-9]{64}$/.test(artifact.digest) ||
          !same(expected, await rootIdentity())) return undefined
      const file = await open(artifact.path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      try {
        const before = await file.stat({ bigint: true })
        const regular = (stat: BigIntStats) => stat.isFile() && stat.nlink === 1n &&
          ownMode(stat, 0o600n) && stat.size === BigInt(artifact.bytes)
        if (!regular(before)) return undefined
        const bytes = Buffer.alloc(artifact.bytes + 1)
        let total = 0
        while (total < bytes.length) {
          const result = await file.read(bytes, total, bytes.length - total, total)
          if (!result.bytesRead) break
          total += result.bytesRead
        }
        const after = await file.stat({ bigint: true })
        const named = await lstat(artifact.path, { bigint: true })
        if (!regular(after) || !regular(named) || !same(identity(before), identity(after)) ||
            !same(identity(after), identity(named)) || !same(expected, await rootIdentity()) ||
            total !== artifact.bytes) return undefined
        const exact = bytes.subarray(0, total)
        if (VerificationEvidenceManifest.digest(exact) !== artifact.digest) return undefined
        const decoded = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(exact)
        return decoded.length === artifact.length && Buffer.from(decoded, "utf8").equals(exact) ? decoded : undefined
      } finally { await file.close() }
    },
    catch: () => new Error("Unavailable retained original"),
  }).pipe(Effect.catch(() => Effect.succeed(undefined)))

  return { namespace, load }
}

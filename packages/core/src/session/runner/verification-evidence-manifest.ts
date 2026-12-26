export * as VerificationEvidenceManifest from "./verification-evidence-manifest"

import { createHash } from "node:crypto"
import { constants, type Stats } from "node:fs"
import { lstat, mkdir, open, realpath } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"

// The configured directory belongs to the trusted host, not a candidate or a model.
// Content addressing supplies integrity ONLY: the reader separately requires the
// exact ref from B1's authenticated and currently authorized committed receipt.
const MAX_BYTES = 64 * 1024
const name = /^ve1:([0-9a-f]{64})$/
export const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex")
export const validRef = (value: unknown): value is string => typeof value === "string" && name.test(value)
const same = (a: Stats, b: Stats) => a.dev === b.dev && a.ino === b.ino
const owned = (stat: Stats, mode: number) => process.getuid !== undefined &&
  stat.uid === process.getuid() && (stat.mode & 0o777) === mode

export function make(directory: string) {
  const root = path.resolve(directory)
  const rootStat = async () => {
    const stat = await lstat(root)
    if (!stat.isDirectory() || !owned(stat, 0o700) || await realpath(root) !== root)
      throw new Error("Unavailable verification manifest store")
    return stat
  }
  const unchanged = async (before: Stats) => {
    if (!same(before, await rootStat())) throw new Error("Verification manifest store changed")
  }
  const regular = (stat: Stats) =>
    stat.isFile() && stat.nlink === 1 && owned(stat, 0o600) && stat.size > 0 && stat.size <= MAX_BYTES

  const load = (ref: string) => Effect.tryPromise({
    try: async () => {
      if (!validRef(ref)) return undefined
      const current = await rootStat()
      const file = await open(path.join(root, ref.slice(4) + ".json"),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      try {
        const stat = await file.stat()
        if (!regular(stat)) return undefined
        const buffer = Buffer.alloc(stat.size + 1)
        let total = 0
        while (total < buffer.length) {
          const result = await file.read(buffer, total, buffer.length - total, total)
          if (!result.bytesRead) break
          total += result.bytesRead
        }
        const after = await file.stat()
        const named = await lstat(path.join(root, ref.slice(4) + ".json"))
        if (!regular(after) || !regular(named) || !same(after, named) || !same(stat, after) || after.size !== stat.size || total !== stat.size) return undefined
        const bytes = buffer.subarray(0, total)
        if ("ve1:" + digest(bytes) !== ref) return undefined
        await unchanged(current)
        return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
      } finally { await file.close() }
    },
    catch: () => new Error("Unavailable verification manifest"),
  }).pipe(Effect.catch(() => Effect.succeed(undefined)))

  const persist = (text: string) => Effect.gen(function* () {
    if (Buffer.byteLength(text, "utf8") > MAX_BYTES) return undefined
    const ref = "ve1:" + digest(text)
    const written = yield* Effect.tryPromise({
      try: async () => {
        await mkdir(root, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "EEXIST") throw error
        })
        const before = await rootStat()
        const file = await open(path.join(root, ref.slice(4) + ".json"),
          constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
        try {
          await file.writeFile(text, "utf8")
          if (!regular(await file.stat())) return false
          await file.sync()
        } finally { await file.close() }
        await unchanged(before)
        const dir = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
        try {
          if (!same(before, await dir.stat())) return false
          await dir.sync()
        } finally { await dir.close() }
        return true
      },
      catch: () => new Error("Unavailable verification manifest"),
    }).pipe(Effect.catch(() => Effect.succeed(false)))
    // A crash can leave an unreferenced, opaque manifest; a partial file or missing
    // readback cannot become a ref. Do not overwrite or recover an existing file.
    if (!written || (yield* load(ref)) !== text) return undefined
    return ref
  })
  return { persist, load }
}

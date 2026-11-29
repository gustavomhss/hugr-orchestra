export * as ActivityCustodyCheckout from "./activity-custody-checkout"

import { createHash } from "node:crypto"
import { constants, type BigIntStats } from "node:fs"
import { lstat, open, opendir, realpath, type FileHandle } from "node:fs/promises"
import path from "node:path"

const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const maxEntries = 4096
const maxBytes = 64 * 1024 * 1024

// A HEAD tree, not the index or Git's stat cache, is the authority for every working entry.
export async function inspect(root: string, tree: Buffer, head: string, signal: AbortSignal) {
  if (await realpath(root) !== root) return undefined
  const text = decoder.decode(tree)
  if (text && !text.endsWith("\0")) return undefined
  const records = text.split("\0").slice(0, -1)
  if (records.length > maxEntries) return undefined
  const expected = new Map<string, { mode: string; hash: string }>()
  for (const record of records) {
    const match = /^(100644|100755) blob ([a-f0-9]+)\t([^\0]+)$/.exec(record)
    if (!match || match[2]!.length !== head.length) return undefined
    const parts = match[3]!.split("/")
    if (parts.length > 24 || parts.some((part) => !part || part === "." || part === ".." || part === ".git") || expected.has(match[3]!)) return undefined
    expected.set(match[3]!, { mode: match[1]!, hash: match[2]! })
  }
  const signatures = new Map<string, string>()
  const rootHandle = await open(root, flags | constants.O_DIRECTORY)
  const algorithm = head.length === 40 ? "sha1" : "sha256"
  let entries = 0
  let bytes = 0
  try {
    const rootInfo = await rootHandle.stat({ bigint: true })
    if (signature(rootInfo) !== signature(await lstat(root, { bigint: true }))) return undefined
    const visit = async (handle: FileHandle, relative: string): Promise<boolean> => {
      const before = await handle.stat({ bigint: true })
      if (!before.isDirectory() || before.uid !== 0n || (before.mode & 0o022n) !== 0n || before.dev !== rootInfo.dev) return false
      const absolute = path.join(root, relative)
      signatures.set(absolute, signature(before))
      const directory = await opendir(`/proc/self/fd/${handle.fd}`)
      for await (const entry of directory) {
        signal.throwIfAborted()
        if (++entries > maxEntries || entry.name.includes("\uFFFD") || entry.name.includes("/")) return false
        if (!relative && entry.name === ".git") continue
        const name = relative ? `${relative}/${entry.name}` : entry.name
        const reference = `/proc/self/fd/${handle.fd}/${entry.name}`
        const info = await lstat(reference, { bigint: true })
        if (info.dev !== rootInfo.dev || info.uid !== 0n || (info.mode & 0o022n) !== 0n) return false
        if (info.isDirectory()) {
          if (!Array.from(expected.keys()).some((key) => key.startsWith(name + "/"))) return false
          const child = await open(reference, flags | constants.O_DIRECTORY)
          try {
            if (signature(await child.stat({ bigint: true })) !== signature(info) || !await visit(child, name)) return false
          } finally { await child.close() }
          continue
        }
        const wanted = expected.get(name)
        if (!wanted || !info.isFile() || info.nlink !== 1n || (info.mode & 0o111n) !== (wanted.mode === "100755" ? 0o111n : 0n) || info.size > BigInt(maxBytes - bytes)) return false
        const file = await open(reference, flags)
        try {
          if (signature(await file.stat({ bigint: true })) !== signature(info)) return false
          const hash = createHash(algorithm).update(`blob ${info.size}\0`)
          const buffer = Buffer.allocUnsafe(64 * 1024)
          let remaining = Number(info.size)
          while (remaining) {
            signal.throwIfAborted()
            const { bytesRead } = await file.read(buffer, 0, Math.min(remaining, buffer.length), null)
            if (!bytesRead) return false
            hash.update(buffer.subarray(0, bytesRead))
            remaining -= bytesRead
          }
          if (signature(await file.stat({ bigint: true })) !== signature(info) || hash.digest("hex") !== wanted.hash) return false
        } finally { await file.close() }
        bytes += Number(info.size)
        signatures.set(path.join(root, name), signature(info))
        expected.delete(name)
      }
      return signature(await handle.stat({ bigint: true })) === signature(before)
    }
    if (!await visit(rootHandle, "") || expected.size) return undefined
    return {
      fingerprint: createHash("sha256").update(JSON.stringify([...signatures])).digest("hex"),
      async isCurrent(currentSignal: AbortSignal) {
        for (const [file, identity] of signatures) {
          currentSignal.throwIfAborted()
          if (signature(await lstat(file, { bigint: true })) !== identity) return false
        }
        return true
      },
    }
  } finally { await rootHandle.close() }
}

function signature(info: BigIntStats) {
  return [info.dev, info.ino, info.mode, info.nlink, info.size, info.mtimeNs, info.ctimeNs].join(":")
}

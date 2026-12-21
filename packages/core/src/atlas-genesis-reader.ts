import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { lstat, open, realpath } from "node:fs/promises"

/** Managed reader bytes must remain identical to the verified Desktop companion. */
export async function verifyGenesisReaderDigest(file: string, expected: string) {
  if (!/^[a-f0-9]{64}$/.test(expected)) throw new Error("Invalid Genesis reader digest")
  const before = await lstat(file)
  if (!before.isFile() || await realpath(file) !== file) throw new Error("Genesis reader must be a confined regular file")
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino ||
        opened.size !== before.size || opened.mtimeMs !== before.mtimeMs || opened.ctimeMs !== before.ctimeMs)
      throw new Error("Genesis reader changed before verification")
    const hash = createHash("sha256")
    const buffer = Buffer.allocUnsafe(1024 * 1024)
    let bytes = 0
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
      if (!bytesRead) break
      bytes += bytesRead
      hash.update(buffer.subarray(0, bytesRead))
    }
    const after = await handle.stat()
    const current = await lstat(file)
    if (bytes !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs ||
        after.ctimeMs !== opened.ctimeMs || current.dev !== opened.dev || current.ino !== opened.ino ||
        current.size !== opened.size || current.mtimeMs !== opened.mtimeMs || current.ctimeMs !== opened.ctimeMs ||
        await realpath(file) !== file || hash.digest("hex") !== expected)
      throw new Error("Genesis reader digest mismatch")
  } finally {
    await handle.close()
  }
}

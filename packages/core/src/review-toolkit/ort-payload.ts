export * as ReviewOrtPayload from "./ort-payload"

import { createHash } from "node:crypto"
import { mkdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"

// GitHub release asset digest: https://github.com/oss-review-toolkit/ort/releases/tag/99.3.0
// Tagged licence: https://github.com/oss-review-toolkit/ort/blob/99.3.0/LICENSE (Apache-2.0).
export const VERSION = "99.3.0"
export const URL = "https://github.com/oss-review-toolkit/ort/releases/download/99.3.0/ort-99.3.0.tgz"
export const SHA256 = "67988f49cb918e6d8b7265472b77b9e713e7c1f52853d45da099fabd810097e1"
export const SIZE = 249693375

/** Explicit host preparation only. Review execution must never call this network operation. */
export async function download() {
  const response = await fetch(URL, { signal: AbortSignal.timeout(180_000) })
  if (!response.ok) throw new Error(`ort-acquisition-http-${response.status}`)
  if (Number(response.headers.get("content-length")) !== SIZE) throw new Error("ort-acquisition-size")
  if (!response.body) throw new Error("ort-acquisition-body")
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  const digest = createHash("sha256")
  let size = 0
  while (true) {
    const part = await reader.read()
    if (part.done) break
    size += part.value.byteLength
    if (size > SIZE) {
      await reader.cancel()
      throw new Error("ort-acquisition-size")
    }
    chunks.push(part.value)
    digest.update(part.value)
  }
  if (size !== SIZE || digest.digest("hex") !== SHA256) throw new Error("ort-acquisition-integrity")
  return Buffer.concat(chunks, size)
}

/** Stage only JARs from the exact upstream archive. The inventory describes the bytes actually written. */
export async function stage(archive: Uint8Array, root: string) {
  if (archive.byteLength !== SIZE || createHash("sha256").update(archive).digest("hex") !== SHA256)
    throw new Error("ort-acquisition-integrity")
  const files = await new Bun.Archive(archive).files()
  const jars = [...files].filter(([name]) => /^ort-99\.3\.0\/lib\/[^/\\]+\.jar$/.test(name))
  if (!jars.length || jars.length > 1000) throw new Error("ort-acquisition-jar-layout")
  const directory = path.join(root, "lib")
  await mkdir(directory)
  try {
    const seen = new Set<string>()
    const inventory: { name: string; sha256: string; bytes: number }[] = []
    let extracted = 0
    for (const [name, file] of jars) {
      const base = path.posix.basename(name)
      if (seen.has(base) || file.size > 128 * 1024 * 1024) throw new Error("ort-acquisition-jar-invalid")
      extracted += file.size
      if (extracted > 1024 * 1024 * 1024) throw new Error("ort-acquisition-extracted-size")
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (bytes.byteLength !== file.size) throw new Error("ort-acquisition-jar-size")
      seen.add(base)
      await writeFile(path.join(directory, base), bytes, { flag: "wx" })
      inventory.push({ name: base, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.byteLength })
    }
    return { directory, archiveSha256: SHA256, inventory: inventory.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0) }
  } catch (error) {
    await rm(directory, { recursive: true, force: true })
    throw error
  }
}

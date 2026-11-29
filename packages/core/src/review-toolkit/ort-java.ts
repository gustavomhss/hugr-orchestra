export * as ReviewOrtJava from "./ort-java"

import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { lstat, open, readdir, readlink } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { PinnedArtifact } from "../pinned-artifact"

// https://github.com/adoptium/temurin25-binaries/releases/tag/jdk-25.0.5.1%2B2
// OpenJDK uses GPL-2.0-only WITH Classpath-exception-2.0; distribution retains its legal directory and NOTICE.
export const VERSION = "25.0.5.1+2"
export const SHA256 = "760f91b22c3efc9bd1b64ff950598231be82928cc807e30691a0e7a2995a62c0"
const ARTIFACT = {
  url: "https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/OpenJDK25U-jdk_x64_linux_hotspot_25.0.5.1_2.tar.gz",
  integrity: "sha256-dg+Rsiw+/JvRtk/5UFmCMb6CkozIB+MGkaDnoplaYsA=",
  format: "tar.gz",
  entries: ["NOTICE", "bin", "conf", "legal", "lib", "release"].map((name) => ({ from: `jdk-${VERSION}/${name}`, to: name })),
} satisfies PinnedArtifact.Artifact

export type Entry = { readonly path: string; readonly mode: number; readonly bytes: number; readonly sha256: string } |
  { readonly path: string; readonly mode: number; readonly link: string }

/** Explicit host-only acquisition. This is not called from a review. */
export function prepare(directory: string) {
  if (process.platform !== "linux" || process.arch !== "x64")
    return Effect.succeed({ ok: false as const, reason: "ort-java-platform-unsupported" })
  return Effect.tryPromise({ try: async () => {
    if (!path.isAbsolute(directory)) throw new Error("ort-java-path-invalid")
    const existing = await lstat(directory).then(() => true, (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false
      throw error
    })
    if (existing) throw new Error("ort-java-path-exists")
  }, catch: () => new Error("ort-java-path-invalid") }).pipe(
    Effect.andThen(PinnedArtifact.install(directory, [ARTIFACT])),
    Effect.flatMap(() => Effect.tryPromise({ try: () => inventory(directory), catch: () => new Error("ort-java-inventory-invalid") })),
    Effect.map((files) => ({ ok: true as const, executable: path.join(directory, "bin/java"), archiveSha256: SHA256, files })),
    Effect.catch(() => Effect.succeed({ ok: false as const, reason: "ort-java-preparation-failed" })),
  )
}

/** Measure every installed regular file and in-tree link, including legal notices and executable modes. */
export async function inventory(root: string) {
  const files: Entry[] = []
  let total = 0
  async function visit(relative: string): Promise<void> {
    const absolute = path.join(root, relative)
    const info = await lstat(absolute)
    if (info.isDirectory()) {
      const children = await readdir(absolute)
      children.sort()
      for (const child of children) await visit(path.join(relative, child))
      return
    }
    if (info.isSymbolicLink()) {
      const link = await readlink(absolute)
      const destination = path.resolve(path.dirname(absolute), link)
      if (path.isAbsolute(link) || destination === root || !destination.startsWith(`${root}${path.sep}`))
        throw new Error("ort-java-link-outside-root")
      files.push({ path: relative, mode: info.mode & 0o777, link })
      return
    }
    if (!info.isFile() || info.size > 256 * 1024 * 1024 || ++total > 10_000)
      throw new Error("ort-java-entry-invalid")
    const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const before = await handle.stat()
      const bytes = await handle.readFile()
      const after = await handle.stat()
      const named = await lstat(absolute)
      if (!before.isFile() || before.nlink !== 1 || !named.isFile() || named.isSymbolicLink() ||
        info.dev !== before.dev || info.ino !== before.ino || info.ctimeMs !== before.ctimeMs ||
        before.dev !== after.dev || before.ino !== after.ino || before.ctimeMs !== after.ctimeMs ||
        before.dev !== named.dev || before.ino !== named.ino || before.ctimeMs !== named.ctimeMs || bytes.byteLength !== before.size)
        throw new Error("ort-java-entry-changed")
      files.push({ path: relative, mode: info.mode & 0o777, bytes: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex") })
    } finally { await handle.close() }
  }
  await visit("")
  if (!files.some((file) => file.path === "bin/java" && "sha256" in file)) throw new Error("ort-java-missing")
  return files
}

import { readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasHostPreview } from "@orchestra/schema/atlas-host"
import { constants } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { AtlasWorkspace } from "./atlas-workspace"

type File = AtlasHostPreview["files"][number]

/** These paths come only from the verified native projection, never from an execute request. */
export async function captureFiles(
  root: string,
  files: readonly { readonly path: string; readonly content: string }[],
) {
  if (files.length > 1000 || new Set(files.map((file) => file.path)).size !== files.length)
    throw new Error("Ownership output file set is invalid")
  return Promise.all(
    files.map(async (file): Promise<File> => {
      const content = await read(root, file.path)
      // Native materializations also carry an in-memory receipt. Its bytes already live in content;
      // only the public file fields belong in the persisted preview and its schema-stable digest.
      return {
        path: file.path,
        content: file.content,
        beforeDigest: content === undefined ? null : readDigest(content),
        afterDigest: readDigest(file.content),
      }
    }),
  )
}

/** Snapshot is supplied last by the native writer. Partial interruption remains reconcilable by exact file digest. */
export async function materialize(root: string, files: readonly File[]) {
  const check = async (file: File) => {
    if (readDigest(file.content) !== file.afterDigest) throw new Error("Prepared ownership content digest mismatch")
    const content = await read(root, file.path)
    const digest = content === undefined ? null : readDigest(content)
    if (digest !== file.beforeDigest && digest !== file.afterDigest)
      throw new Error(`Ownership target changed: ${file.path}`)
    return digest === file.afterDigest
  }
  for (const file of files) await check(file)
  for (const file of files) {
    if (await check(file)) continue
    const target = await fenced(root, file.path, true)
    await AtlasWorkspace.publish(target, file.content, true, 4 * 1024 * 1024)
  }
  for (const file of files) {
    const content = await read(root, file.path)
    if (content === undefined || readDigest(content) !== file.afterDigest)
      throw new Error(`Ownership publication not confirmed: ${file.path}`)
  }
  return files.map((file) => file.path)
}

async function fenced(root: string, name: string, create: boolean) {
  if (
    !name ||
    name.length > 4096 ||
    path.isAbsolute(name) ||
    name.includes("\\") ||
    /[\x00-\x1f]/.test(name) ||
    name.split("/").some((part) => !part || part === "." || part === ".." || part === ".git" || part === ".atlas")
  )
    throw new Error("Ownership target path is invalid")
  const resolved = await fs.realpath(root)
  if (resolved !== path.resolve(root)) throw new Error("Project directory is not canonical")
  let current = resolved
  const parts = name.split("/")
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part)
    if (create)
      await fs.mkdir(current).catch((error: unknown) => {
        if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
      })
    const stat = await fs.lstat(current).catch((error: unknown) => {
      if (!create && error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
      throw error
    })
    if (stat && (stat.isSymbolicLink() || !stat.isDirectory())) throw new Error("Ownership target parent is unsafe")
  }
  return path.join(current, parts.at(-1)!)
}

async function read(root: string, name: string): Promise<string | undefined> {
  const target = await fenced(root, name, false)
  const entry = await fs.lstat(target).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
    throw error
  })
  if (!entry) return undefined
  if (entry.isSymbolicLink() || !entry.isFile()) throw new Error("Ownership target is unsafe")
  const file = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
    throw error
  })
  if (!file) return undefined
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw new Error("Ownership target is not a bounded regular file")
    const bytes = await file.readFile()
    if (bytes.length > 4 * 1024 * 1024) throw new Error("Ownership target changed size during read")
    const content = bytes.toString("utf8")
    if (!Buffer.from(content, "utf8").equals(bytes)) throw new Error("Ownership target is not valid UTF-8")
    return content
  } finally {
    await file.close()
  }
}

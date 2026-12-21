import path from "path"
import { lstat, mkdtemp, opendir, readdir, realpath, rm } from "fs/promises"
import { Effect } from "effect"
import { FSUtil } from "../fs-util"
import { ReviewNativeFiles } from "./native-files"
import type { RunInput } from "./analyze"

export function workflowStaging(scratch: string) {
  return Effect.acquireRelease(
    Effect.tryPromise({ try: () => mkdtemp(path.join(scratch, "actionlint-host-")), catch: workflowUnavailable }),
    (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
  ).pipe(Effect.catch((reason) => Effect.succeed({ status: "not-run" as const, reason })))
}

export function workflowUnavailable(error: unknown) {
  return `workflow-input-unavailable: ${error !== null && typeof error === "object" && "code" in error ? String(error.code) : "error"}`
}

// The oxlint projection stages source files, not workflows. Same scratch isolation, distinct name.
export function sourceStaging(scratch: string) {
  return Effect.acquireRelease(
    Effect.tryPromise({ try: () => mkdtemp(path.join(scratch, "oxlint-host-")), catch: sourceUnavailable }),
    (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
  ).pipe(Effect.catch((reason) => Effect.succeed({ status: "not-run" as const, reason })))
}

export function sourceUnavailable(error: unknown) {
  return `source-input-unavailable: ${error !== null && typeof error === "object" && "code" in error ? String(error.code) : "error"}`
}

export async function sourceSelection(root: string, input: RunInput, side: "head" | "base") {
  if (input.scope !== "files") return { files: await regularSource(root) }
  const requested = input.files ?? []
  const flavor = ReviewNativeFiles.flavor(root)
  const escaped = requested.find((file) => !ReviewNativeFiles.containedPath(root, file))
  if (escaped) return { refused: escaped.includes("\0") ? "nul" : "path-outside" }
  const files: string[] = []
  for (const file of requested.filter((entry) => sourceName(flavor.basename(entry)))) {
    const relative = ReviewNativeFiles.containedPath(root, file)
    if (!relative) return { refused: file.includes("\0") ? "nul" : "path-outside" }
    const walked = await copiedFile(root, relative, side)
    if (walked === undefined) continue
    if (typeof walked !== "string") return walked
    files.push(walked)
  }
  return { files }
}

function sourceName(name: string) {
  return [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts"].some((extension) => name.endsWith(extension))
}

async function regularSource(root: string) {
  const found: string[] = []
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && sourceName(entry.name)) found.push(full)
    }
  }
  await walk(root)
  return found.sort()
}

export async function workflowSelection(root: string, input: RunInput, side: "head" | "base") {
  const requested = (input.files ?? []).map((file) => ReviewNativeFiles.containedPath(input.worktree, file))
  if (input.scope === "files" && requested.some((file) => file === undefined)) return { refused: "path-outside" }
  const candidates = requested.filter((file): file is string => file !== undefined && /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file))
  if (input.scope === "files" && !candidates.length) return { files: [] }
  for (const directory of [".github", ".github/workflows"]) {
    const info = await lstat(path.join(root, directory)).catch((error: NodeJS.ErrnoException) => error)
    if (info instanceof Error) {
      if (info.code === "ENOENT" || side === "base" && info.code === "ENOTDIR") return { files: [] }
      return { refused: workflowUnavailable(info) }
    }
    if (info.isSymbolicLink()) return { refused: "symlink" }
    if (!info.isDirectory()) return side === "base" ? { files: [] } : { refused: "workflow-parent-not-directory" }
  }
  if (input.scope !== "files") {
    for await (const entry of await opendir(path.join(root, ".github/workflows"))) {
      if (!/\.ya?ml$/.test(entry.name)) continue
      if (candidates.length >= 10_000) return { refused: "too-many-inputs" }
      candidates.push(`.github/workflows/${entry.name}`)
    }
  }
  const files: string[] = []
  for (const relative of candidates.sort()) {
    const file = await copiedFile(root, relative, side)
    if (file === undefined) continue
    if (typeof file !== "string") return file
    files.push(file)
  }
  return { files }
}

export function pythonUnavailable(error: unknown) {
  const code = error !== null && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "error"
  return `python-input-unavailable: ${code}`
}

export async function pythonSelection(root: string, input: RunInput, side: "head" | "base") {
  if (input.scope !== "files") return { files: await regularPython(root) }
  const requested = input.files ?? []
  const flavor = ReviewNativeFiles.flavor(root)
  const escaped = requested.find((file) => !ReviewNativeFiles.containedPath(root, file))
  if (escaped) return { refused: escaped.includes("\0") ? "nul" : "path-outside" }
  const files: string[] = []
  for (const file of requested.filter((entry) => pythonName(flavor.basename(entry)))) {
    const relative = ReviewNativeFiles.containedPath(root, file)
    if (!relative) return { refused: file.includes("\0") ? "nul" : "path-outside" }
    const walked = await copiedFile(root, relative, side)
    if (walked === undefined) continue
    if (typeof walked !== "string") return walked
    files.push(walked)
  }
  return { files }
}

// Parents are lstat'd in order. A base miss is absence only after each of them was a non-symlink; a symlink, including
// a dangling one, is refused before the child is stated. ENOTDIR from a regular-file parent is that absence, not a link.
async function copiedFile(root: string, relative: string, side: "head" | "base") {
  const flavor = ReviewNativeFiles.flavor(root)
  const segments = relative.split("/").filter((segment) => segment !== "" && segment !== ".")
  if (segments.length === 0) return { refused: "missing" }
  let cursor = root
  for (const [index, segment] of segments.entries()) {
    cursor = flavor.join(cursor, segment)
    const stat = await lstat(cursor).catch((error: NodeJS.ErrnoException) => error)
    if (stat instanceof Error) {
      if (side === "base" && (stat.code === "ENOENT" || stat.code === "ENOTDIR")) return undefined
      return { refused: stat.code === "ENOENT" ? "missing" : stat.code === "EACCES" || stat.code === "EPERM" ? "unreadable" : `fs-${stat.code ?? "error"}` }
    }
    if (stat.isSymbolicLink()) return { refused: "symlink" }
    const last = index === segments.length - 1
    if (last && stat.isDirectory()) return { refused: "directory" }
    if (last && !stat.isFile()) return { refused: "not-file" }
  }
  return cursor
}

function pythonName(name: string) {
  return name.endsWith(".py") || name.endsWith(".pyi")
}

async function regularPython(root: string) {
  const found: string[] = []
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && pythonName(entry.name)) found.push(full)
    }
  }
  await walk(root)
  return found.sort()
}

export function sqlUnavailable(error: unknown) {
  const code = error !== null && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "error"
  return `sql-input-unavailable: ${code}`
}

export async function sqlSelection(root: string, input: RunInput, side: "head" | "base") {
  if (input.scope !== "files") return { files: await regularSql(root) }
  const requested = input.files ?? []
  // Lexical containment before existence, so a missing base file is not how an escape gets through.
  const escaped = requested.find((file) => file.includes("\0") || !FSUtil.contains(root, path.resolve(root, file)))
  if (escaped) return { refused: escaped.includes("\0") ? "nul" : "path-outside" }
  const files: string[] = []
  for (const file of requested.filter((entry) => path.basename(entry).endsWith(".sql"))) {
    const absolute = path.resolve(root, file)
    const info = await lstat(absolute).catch((error: NodeJS.ErrnoException) => error)
    if (info instanceof Error) {
      if (side === "base" && (info.code === "ENOENT" || info.code === "ENOTDIR")) continue
      return { refused: info.code === "ENOENT" ? "missing" : info.code === "EACCES" || info.code === "EPERM" ? "unreadable" : `fs-${info.code ?? "error"}` }
    }
    if (info.isSymbolicLink()) return { refused: "symlink" }
    if (info.isDirectory()) return { refused: "directory" }
    if (!info.isFile()) return { refused: "not-file" }
    const physical = await realpath(absolute).catch((error: NodeJS.ErrnoException) => error)
    if (physical instanceof Error || !FSUtil.contains(root, physical)) return { refused: "path-outside" }
    files.push(absolute)
  }
  return { files }
}

async function regularSql(root: string) {
  const found: string[] = []
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && entry.name.endsWith(".sql")) found.push(full)
    }
  }
  await walk(root)
  return found.sort()
}

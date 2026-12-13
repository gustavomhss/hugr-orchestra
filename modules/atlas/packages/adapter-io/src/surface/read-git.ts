// @atlas/adapter-io — src/surface/read-git.ts  (the Atlas UI surface: what git says about the store)
//
// The git half of specs/atlas-ui/mock/extract.py: HEAD, each fact's drift since the rev it was derived at, which store
// files git tracks, the tracked files per extension, and the children of every tracked directory. Every call goes
// through the one no-shell git seam (`../run-git.ts`).
//
// TOTAL: a source is current only when its recorded commit and file resolve, the HEAD file resolves to the same blob,
// and the working tree has no change for that path. Missing/deleted/renamed/dirty/unknown sources — including a missing
// repository HEAD — override a stored FRESH label with explicit drift. Rows already unknown remain unknown rather than
// inventing a repository observation. Revisions reach git only after lowercase-hex validation.

import { extname, posix } from "node:path"
import { runGit } from "../run-git.js"
import type { PendingFact } from "./read-store.js"
import type { AtlasDrift, AtlasDriftHunk, AtlasFact, AtlasTracked } from "./types.js"

const MAX_HUNKS = 2
const MAX_HUNK_LINES = 18
const MAX_LINE = 160
const MAX_COMMITS = 3
const LANG_EXTS = new Set([".ts", ".tsx", ".js", ".mjs", ".py", ".rs", ".go", ".sh"])
const REV = /^[0-9a-f]{7,64}$/
const OBJECT_ID = /^[0-9a-f]{40,64}$/
const PROJECTION_FILE = /^\.atlas\/projection(\.\d+)?\.json$/
const STAGING_FILE = /^\.atlas\/staging(\.\d+)?\.json$/

/** HEAD's first 8 characters; "" outside git. */
export function headShort(repoPath: string): string {
  return gitOut(repoPath, ["rev-parse", "HEAD"]).trim().slice(0, 8)
}

/** Every tracked path (`git ls-files -z`, so no path is quoted). */
export function trackedFiles(repoPath: string): readonly string[] {
  return nulSplit(gitOut(repoPath, ["ls-files", "-z"]))
}

/** Which durable store files git tracks (store-provenance.ts asks the same question for the read gate). */
export function trackedStore(repoPath: string, tracked?: readonly string[]): AtlasTracked {
  const files = tracked?.filter((path) => path.startsWith(".atlas/")) ?? nulSplit(gitOut(repoPath, ["ls-files", "-z", "--", ".atlas"]))
  return {
    projection: files.some((file) => PROJECTION_FILE.test(file)),
    cas: files.filter((file) => file.startsWith(".atlas/cas/")).length,
    staging: files.some((file) => STAGING_FILE.test(file)),
    policy: files.includes(".atlas/policy.json"),
    memory: files.some((file) => file === ".atlas/memory.jsonl" || /^\.atlas\/members\/[^/]+\/memory\//.test(file)),
  }
}

/** Tracked files per extension, for the extensions extract.py counts; the key drops the dot. */
export function langCounts(tracked: readonly string[]): Readonly<Record<string, number>> {
  return tracked
    .map((file) => extname(file))
    .filter((ext) => LANG_EXTS.has(ext))
    .reduce<Record<string, number>>((counts, ext) => ({ ...counts, [ext.slice(1)]: (counts[ext.slice(1)] ?? 0) + 1 }), {})
}

/** Directory ("." for the root) → the sorted names of its tracked children, files and directories alike. */
export function childrenOf(tracked: readonly string[]): Readonly<Record<string, readonly string[]>> {
  const kids = new Map<string, Set<string>>()
  for (const file of tracked) {
    const parts = file.split("/")
    parts.forEach((_, i) => {
      const prefix = parts.slice(0, i + 1).join("/")
      const parent = posix.dirname(prefix)
      kids.set(parent, (kids.get(parent) ?? new Set<string>()).add(posix.basename(prefix)))
    })
  }
  return Object.fromEntries([...kids].map(([dir, names]) => [dir, [...names].sort()]))
}

/** Each pending fact as served by the snapshot, with explicit drift whenever a stored currentness claim is disproven. */
export function withDrift(repoPath: string, pending: readonly PendingFact[]): readonly AtlasFact[] {
  if (pending.length === 0) return []
  if (objectId(gitOut(repoPath, ["rev-parse", "HEAD"])) === "") {
    return pending.map((row) =>
      row.fact.storedFreshness === "FRESH"
        ? { ...row.fact, drift: unavailableDrift("repository HEAD unavailable") }
        : row.fact,
    )
  }

  const dirty = new Set(nulSplit(gitOut(repoPath, ["diff", "--name-only", "-z", "--no-renames", "HEAD", "--"])))
  const safe = pending.filter((row) => safePath(row.fact.file) && REV.test(row.rev))
  const revisions = [...new Set(safe.map((row) => row.rev))]
  const revisionIds = revisions.length === 0
    ? []
    : gitOut(
        repoPath,
        ["cat-file", "--batch-check=%(objectname)"],
        `${revisions.map((revision) => `${revision}^{commit}`).join("\n")}\n`,
      ).split("\n")
  const availableRevisions = new Set(
    revisions.filter((_, index) => objectId(revisionIds[index]) !== ""),
  )
  const comparable = safe.filter((row) => availableRevisions.has(row.rev))
  const ids = comparable.length === 0
    ? []
    : gitOut(
        repoPath,
        ["cat-file", "--batch-check=%(objectname)"],
        `${comparable.flatMap((row) => [`${row.rev}:${row.fact.file}`, `HEAD:${row.fact.file}`]).join("\n")}\n`,
      ).split("\n")
  const objects = new Map(
    comparable.map((row, index) => [row, { before: objectId(ids[2 * index]), after: objectId(ids[2 * index + 1]) }]),
  )

  return pending.map((row) => {
    const file = row.fact.file
    if (!safePath(file)) return { ...row.fact, drift: unavailableDrift("source path unavailable") }
    if (!REV.test(row.rev) || !availableRevisions.has(row.rev)) {
      return { ...row.fact, drift: unavailableDrift("source revision unavailable") }
    }
    const pair = objects.get(row) ?? { before: "", after: "" }
    if (dirty.has(file)) {
      return {
        ...row.fact,
        drift: driftOf(repoPath, row.rev, file, { worktree: true, reason: "working tree differs from HEAD" }),
      }
    }
    if (pair.before !== "" && pair.after !== "" && pair.before === pair.after) return row.fact
    if (pair.before === "" && pair.after === "") {
      return { ...row.fact, drift: unavailableDrift("source unavailable at recorded revision and HEAD") }
    }
    const reason =
      pair.before === ""
        ? "source absent at recorded revision"
        : pair.after === ""
          ? "source absent at HEAD"
          : undefined
    return {
      ...row.fact,
      drift: driftOf(repoPath, row.rev, file, reason === undefined ? {} : { reason }),
    }
  })
}

function driftOf(
  repoPath: string,
  rev: string,
  file: string,
  options: { readonly worktree?: boolean; readonly reason?: string } = {},
): AtlasDrift {
  const target = options.worktree ? [] : ["HEAD"]
  const stat = gitOut(repoPath, ["diff", "--shortstat", rev, ...target, "--", file]).trim()
  return {
    hunks: hunksOf(gitOut(repoPath, ["diff", "-U2", rev, ...target, "--", file])),
    stat: [stat, options.reason].filter((part): part is string => !!part).join("; "),
    commits: lines(gitOut(repoPath, ["log", "--format=%h%x09%s", `${rev}..HEAD`, "--", file]))
      .slice(0, MAX_COMMITS)
      .map(commitOf),
  }
}

function unavailableDrift(reason: string): AtlasDrift {
  return { hunks: [], stat: reason, commits: [] }
}

/** extract.py's hunk loop: at most two hunks, header lines skipped, at most 18 lines each, each cut to 160. */
function hunksOf(diff: string): readonly AtlasDriftHunk[] {
  const hunks: { readonly at: string; readonly lines: string[] }[] = []
  for (const line of lines(diff)) {
    if (line.startsWith("@@")) {
      if (hunks.length === MAX_HUNKS) break
      hunks.push({ at: (line.split("@@")[1] ?? "").trim(), lines: [] })
      continue
    }
    const current = hunks.at(-1)
    if (current === undefined || line.startsWith("---") || line.startsWith("+++") || line.startsWith("\\")) continue
    if (current.lines.length < MAX_HUNK_LINES) current.lines.push(line.slice(0, MAX_LINE))
  }
  return hunks
}

function commitOf(line: string): readonly [string, string] {
  const tab = line.indexOf("\t")
  return tab < 0 ? [line, ""] : [line.slice(0, tab), line.slice(tab + 1)]
}

function objectId(line: string | undefined): string {
  const id = (line ?? "").trim()
  return OBJECT_ID.test(id) ? id : ""
}

function safePath(file: string): boolean {
  return file.length > 0 && !/[\0\r\n]/.test(file)
}

/** Python's `splitlines()` for git output: split on line ends, no trailing empty line. */
function lines(text: string): readonly string[] {
  const all = text.split(/\r?\n/)
  return all.at(-1) === "" ? all.slice(0, -1) : all
}

function nulSplit(text: string): readonly string[] {
  return text.split("\0").filter((part) => part.length > 0)
}

/** One git call; any failure (not a repository, a bad rev, git absent) reads as "". */
function gitOut(repoPath: string, args: readonly string[], input?: string): string {
  try {
    return runGit(repoPath, args, input === undefined ? {} : { input })
  } catch {
    return ""
  }
}

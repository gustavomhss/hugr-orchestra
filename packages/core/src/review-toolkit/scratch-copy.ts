export * as ReviewScratch from "./scratch-copy"

import os from "os"
import path from "path"
import { lstat, mkdtemp, readlink, realpath, rm } from "fs/promises"
import { Effect } from "effect"
import { FSUtil } from "../fs-util"
import { ResearchProcess } from "../research-toolkit/process"
import { denied } from "../research-toolkit/probe/assets"
import { ProbeSnapshot } from "../research-toolkit/probe/snapshot"
import { Probe } from "../research-toolkit/probe/types"
import { writeSnapshot } from "./snapshot-mutation"

export { ProbeError } from "../research-toolkit/probe/assets"

// K7/E10: the host-made copy of the reviewed tree that probes and build-lane analyzers run in (design §6.3). Each copy
// lives in its own scratch directory, removed by the caller's Scope, so a review that holds a base and a head copy opens
// both in its one review scope. The reviewed worktree is only read; every write lands in a copy.

export type Snapshot = ProbeSnapshot.Snapshot & {
  /** The directory the caller's Scope removes; the copy is `root`, inside it. Probe runners may write their own files here. */
  readonly scratch: string
  /** sha256 of the copied tree as taken: its git tree and every changed or untracked file's bytes. Probes key repeat refusal on it. */
  readonly digest: string
}

/** One hunk to revert in a copy: the `current` lines starting at 1-based `line` are replaced by `original`. */
export type Hunk = {
  readonly path: string
  readonly line: number
  readonly current: ReadonlyArray<string>
  readonly original: ReadonlyArray<string>
}

/** A copy of `revision` (a commit), or of the working tree as it is now (`tree`), removed when the caller's Scope closes. */
export const create = Effect.fn("ReviewScratch.create")(function* (
  input: { readonly worktree: string; readonly maxBytes?: number } & ({ readonly revision: string } | { readonly tree: true }),
) {
  const scratch = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(path.join(os.tmpdir(), "orchestra-review-")).then((made) => realpath(made))),
    (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
  )
  const snapshot = yield* ProbeSnapshot.create({
    worktree: input.worktree,
    snapshot: "revision" in input ? { kind: "commit", revision: input.revision } : { kind: "worktree" },
    scratch,
    maxBytes: input.maxBytes ?? Probe.Limits.scratchBytes,
  })
  return { ...snapshot, scratch, digest: yield* digest(snapshot) } satisfies Snapshot
})

/** Whether this snapshot identifies exactly the clean tree supplied by the host. */
export function pristine(snapshot: Snapshot, tree: string) {
  return snapshot.dirtyDigest === undefined && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(tree) &&
    snapshot.digest === treeHasher(tree).digest("hex")
}

/** The physical path of `file` inside the copy; refused when it, or a link on its way, leads outside the copy or into a dependency shadow. */
export const resolve = Effect.fn("ReviewScratch.resolve")(function* (snapshot: Snapshot, file: string) {
  const target = path.resolve(snapshot.root, file)
  // Missing dependencyRoots is not authorization to mutate. Exclusion runs before any writer.
  if (file.includes("\0") || !snapshot.dependencyRoots || !FSUtil.contains(snapshot.root, target) || underDependency(snapshot, target))
    return yield* denied(`scratch-path-outside: ${file}`)
  const physical = yield* Effect.promise(() => contained(snapshot, target))
  if (physical === undefined) return yield* denied(`scratch-path-outside: ${file}`)
  return physical
})

/** Reverts one hunk in the copy only (the regress probe's fail-before step); refused when the copy does not hold `current` there. */
export const revert = Effect.fn("ReviewScratch.revert")(function* (snapshot: Snapshot, hunk: Hunk) {
  const file = yield* resolve(snapshot, hunk.path)
  const text = yield* Effect.promise(() => Bun.file(file).text().catch(() => undefined))
  if (text === undefined) return yield* denied(`scratch-hunk-file-missing: ${hunk.path}`)
  const lines = text.split("\n")
  const start = hunk.line - 1
  const matches = Number.isInteger(hunk.line) && start >= 0 && start + hunk.current.length <= lines.length &&
    hunk.current.every((line, index) => lines[start + index] === line)
  if (!matches) return yield* denied(`scratch-hunk-mismatch: ${hunk.path}:${hunk.line}`)
  yield* writeSnapshot(file, [...lines.slice(0, start), ...hunk.original, ...lines.slice(start + hunk.current.length)].join("\n"))
})

/** The commit's tree, plus for a worktree copy every file that differs from HEAD or is untracked, read from the copy. */
const digest = Effect.fnUntraced(function* (snapshot: ProbeSnapshot.Snapshot) {
  const tree = (yield* git(snapshot.origin, ["rev-parse", "--verify", `${snapshot.revision}^{tree}`],snapshot.kind==="commit")).trim()
  const changed = snapshot.kind === "worktree"
    ? [...new Set([
      ...(yield* git(snapshot.origin, ["diff", "--name-only", "--no-renames", "-z", snapshot.revision, "--"])).split("\0"),
      ...(yield* git(snapshot.origin, ["ls-files", "-o", "--exclude-standard", "-z"])).split("\0"),
    ].filter(Boolean))].sort()
    : []
  return yield* Effect.promise(async () => {
    const hasher = treeHasher(tree)
    for (const file of changed) {
      hasher.update(`${file}\0`)
      const copy = Bun.file(path.join(snapshot.root, file))
      hasher.update(await copy.exists() ? new Uint8Array(await copy.arrayBuffer()) : "deleted")
      hasher.update("\0")
    }
    return hasher.digest("hex")
  })
})

function treeHasher(tree: string) {
  return new Bun.CryptoHasher("sha256").update(`tree\0${tree}\0`)
}

const git = (cwd: string, args: ReadonlyArray<string>,literal=false) =>
  ResearchProcess.git(cwd, args,{literal}).pipe(
    Effect.map((data) => data.toString("utf8")),
    Effect.mapError((error) => denied(`snapshot-git-failed: ${error.command}: ${error.detail}`)),
  )

function underDependency(snapshot: Snapshot, candidate: string) {
  return snapshot.dependencyRoots.some((root) => FSUtil.contains(root, candidate))
}

/** Walks lexical components so an alias into a dependency root is refused even when its final realpath is reviewed source. */
async function contained(snapshot: Snapshot, target: string, hops = 0): Promise<string | undefined> {
  if (hops > 40) return undefined
  const relative = path.relative(snapshot.root, target)
  const parts = relative === "" ? [] : relative.split(path.sep)
  let cursor = snapshot.root
  for (let index = 0; index < parts.length; index++) {
    const next = path.join(cursor, parts[index])
    if (!FSUtil.contains(snapshot.root, next) || underDependency(snapshot, next)) return undefined
    const stat = await lstat(next).catch(() => undefined)
    if (!stat) {
      const resolved = await existing(target)
      if (!FSUtil.contains(snapshot.root, resolved) || underDependency(snapshot, resolved)) return undefined
      return resolved
    }
    if (!stat.isSymbolicLink()) {
      cursor = next
      continue
    }
    // One hop only. realpath(next) would follow src/a -> src/b -> node_modules/pkg and skip the dependency root.
    const lexical = path.resolve(path.dirname(next), await readlink(next))
    if (!FSUtil.contains(snapshot.root, lexical) || underDependency(snapshot, lexical)) return undefined
    const immediate = await lstat(lexical).catch(() => undefined)
    if (immediate && !immediate.isSymbolicLink()) {
      const physical = await realpath(lexical).catch(() => undefined)
      if (!physical || !FSUtil.contains(snapshot.root, physical) || underDependency(snapshot, physical)) return undefined
    }
    const rest = parts.slice(index + 1)
    return contained(snapshot, rest.length === 0 ? lexical : path.join(lexical, ...rest), hops + 1)
  }
  if (!FSUtil.contains(snapshot.root, cursor) || underDependency(snapshot, cursor)) return undefined
  return cursor
}

/** realpath of the deepest existing ancestor, with the missing rest appended. */
async function existing(target: string): Promise<string> {
  const found = await realpath(target).catch(() => undefined)
  if (found) return found
  const parent = path.dirname(target)
  if (parent === target) return target
  return path.join(await existing(parent), path.basename(target))
}

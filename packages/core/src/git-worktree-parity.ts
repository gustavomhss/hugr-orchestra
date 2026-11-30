export * as GitWorktreeParity from "./git-worktree-parity"

import { createHash } from "node:crypto"
import { lstatSync, readFileSync, readlinkSync, realpathSync } from "node:fs"
import path from "node:path"
import { Effect } from "effect"
import type { GitCli } from "./git-cli"

/** Read literal bytes and executable modes; filters and core.fileMode cannot stand in for physical parity. */
export const check = Effect.fn("Git.worktreeParity")(function* (
  run: GitCli.Interface["run"], cwd: string, treeish: string, paths?: readonly string[],
): Effect.fn.Return<GitCli.WorktreeParity> {
  if (!treeish || treeish.startsWith("-") || treeish.includes("\0") ||
    (paths && (!paths.length || new Set(paths).size !== paths.length || paths.some((file) =>
      !file || file.includes("\0") || path.relative(cwd, path.resolve(cwd, file)) !== file))))
    return { status: "mismatch", reason: "unavailable" }
  const read = (args: string[]) => run(["--no-optional-locks", "--no-replace-objects", "--literal-pathspecs", ...args], {
    cwd, extendEnv: false,
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
    maxOutputBytes: 8 * 1024 * 1024,
  })
  const tree = yield* read(["ls-tree", "-r", "-z", "--full-tree", treeish, "--", ...(paths ?? [])])
  if (tree.exitCode !== 0 || tree.truncated || tree.stderr.length) return { status: "mismatch", reason: "unavailable" }
  // A held candidate tree may intentionally differ from the index. Explicit-path callers compare physical files only.
  const index = paths ? undefined : yield* read(["ls-files", "--stage", "-v", "-z"])
  if (index && (index.exitCode !== 0 || index.truncated || index.stderr.length)) return { status: "mismatch", reason: "unavailable" }
  return yield* Effect.try({
    try: (): GitCli.WorktreeParity => {
      if (realpathSync(cwd) !== path.resolve(cwd)) return { status: "mismatch", reason: "unavailable" }
      const records = (bytes: Buffer) => {
        if (!bytes.length) return []
        if (bytes.at(-1) !== 0) throw new Error("Git parity manifests must be NUL-terminated")
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes).slice(0, -1).split("\0")
      }
      const entries = records(tree.stdout).map((record) => {
        const separator = record.indexOf("\t")
        const metadata = /^(100644|100755|120000) blob ([a-f0-9]{40}(?:[a-f0-9]{24})?)$/.exec(record.slice(0, separator))
        if (!metadata || separator < 0) throw new Error("Unsupported tracked entry in Git parity manifest")
        return { mode: metadata[1], blob: metadata[2], file: record.slice(separator + 1) }
      })
      if (paths && (entries.length !== paths.length || paths.some((file) => !entries.some((entry) => entry.file === file))))
        return { status: "mismatch", reason: "unavailable" }
      if (index) {
        const staged = records(index.stdout).toSorted()
        const expected = entries.map((entry) => `H ${entry.mode} ${entry.blob} 0\t${entry.file}`).toSorted()
        if (staged.length !== expected.length || staged.some((entry, position) => entry !== expected[position]))
          return { status: "mismatch", reason: "index" }
      }
      const directories = new Set<string>()
      return entries.reduce<GitCli.WorktreeParity>((result, entry) => {
        if (result.status !== "ok") return result
        const file = path.resolve(cwd, entry.file)
        const directory = path.dirname(file)
        if (!entry.file || path.relative(cwd, file) !== entry.file) return { status: "mismatch", reason: "unavailable", path: entry.file }
        if (!directories.has(directory)) {
          if (realpathSync(directory) !== directory) return { status: "mismatch", reason: "unavailable", path: entry.file }
          directories.add(directory)
        }
        const stat = lstatSync(file)
        const mode = stat.isSymbolicLink() ? "120000" : !stat.isFile() ? undefined : stat.mode & 0o100 ? "100755" : "100644"
        if (mode !== entry.mode) return { status: "mismatch", reason: "mode", path: entry.file }
        const bytes = stat.isSymbolicLink() ? readlinkSync(file, { encoding: "buffer" }) : readFileSync(file)
        const blob = createHash(entry.blob.length === 64 ? "sha256" : "sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex")
        return blob === entry.blob ? result : { status: "mismatch", reason: "raw-bytes", path: entry.file }
      }, { status: "ok" })
    },
    catch: () => ({ status: "mismatch", reason: "unavailable" }) as const,
  }).pipe(Effect.catch((result) => Effect.succeed(result)))
})

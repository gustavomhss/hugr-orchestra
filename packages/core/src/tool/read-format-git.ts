export * as ReadFormatGit from "./read-format-git"

import path from "node:path"
import { createHash } from "node:crypto"
import { Effect } from "effect"
import type { FSUtil } from "../fs-util"
import type { GitCli } from "../git-cli"
import { ToolSafetySandbox } from "../tool-safety-sandbox"
import { ReadFormats } from "./read-formats"

/** The read leaf uses this additional resource before querying Git; it must authorize every child replay too. */
export function permissionPath(repository: string, file = "") {
  if (file.includes("\0") || file.includes("\\") || path.posix.isAbsolute(file) || /^[A-Za-z]:/.test(file) ||
    file.split("/").some((part) => part === ".." || part === "." || part.toLowerCase() === ".git") ||
    file !== "" && file.split("/").some((part) => part === ""))
    throw new ReadFormats.FormatError({ reason: "invalid", detail: "Git paths must be relative repository paths without dot segments, backslashes or .git." })
  return file ? path.join(repository, file) : repository
}

export const read = Effect.fn("ReadFormatGit.read")(function* (
  fs: FSUtil.Interface, git: GitCli.Interface, repository: string,
  input: { readonly revision: string; readonly path?: string },
): Effect.fn.Return<{ bytes: Uint8Array; content: ReadFormats.Content }, FSUtil.Error | ReadFormats.FormatError> {
  yield* Effect.try({
    try: () => permissionPath(repository, input.path),
    catch: (error) => {
      if (error instanceof ReadFormats.FormatError) return error
      throw error
    },
  })
  if (!input.revision || input.revision.length > 256 || /[\0\r\n]/.test(input.revision) || input.revision.startsWith("-"))
    return yield* new ReadFormats.FormatError({ reason: "invalid", detail: "Specify a Git commit or a ref/tag that resolves to a commit; select its tree or file with a repository path." })
  // No inherited Git placement/config injection or lazy fetch. These plumbing commands never check out content.
  const env = {
    ...Object.fromEntries(Object.entries(ToolSafetySandbox.environment()).filter(([key, value]) =>
      value !== undefined && !key.toUpperCase().startsWith("GIT_"))),
    GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
  }
  const query = (args: string[], maximum = 4096) => git.run([
    "--no-pager", "--no-replace-objects", "-c", "protocol.allow=never",
    "-c", "core.fsmonitor=false", "-c", "submodule.recurse=false", ...args,
  ], { cwd: repository, env, extendEnv: false, maxOutputBytes: maximum, timeout: "5 seconds" }).pipe(
    Effect.flatMap((result) => result.exitCode !== 0 || result.truncated
      ? Effect.fail(new ReadFormats.FormatError({ reason: result.truncated ? "limit" : "unavailable",
        detail: "Git object unavailable or exceeds the bounded read budget. Use an existing local immutable object and a narrower path; no fetch was performed." }))
      : Effect.succeed(result.stdout)),
  )
  const bare = (yield* query(["rev-parse", "--is-bare-repository"])).toString("utf8").trim() === "true"
  // Ask Git about this exact cwd; its Windows long path may differ from the filesystem's 8.3 spelling.
  // Bare validation checks "." itself before Git searches any ancestor repository.
  const root = yield* query(bare
    ? ["rev-parse", "--resolve-git-dir", "."]
    : ["rev-parse", "--is-inside-work-tree", "--show-prefix"]).pipe(
      Effect.map((bytes) => bytes.toString("utf8").trim() === (bare ? "." : "true")),
      Effect.catchTag("ReadTool.FormatError", (error) => error.reason === "unavailable"
        ? Effect.succeed(false) : Effect.fail(error)),
    )
  if (!root || path.relative(repository, yield* fs.realPath(repository)) !== "")
    return yield* new ReadFormats.FormatError({ reason: "invalid",
      detail: "The Git path must identify the repository root, not a nested directory." })
  const oid = (bytes: Uint8Array) => {
    const value = Buffer.from(bytes).toString("utf8").trim()
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value))
      throw new ReadFormats.FormatError({ reason: "unavailable", detail: "Git did not return a complete immutable object identity." })
    return value
  }
  const revision = yield* query(["rev-parse", "--verify", "--end-of-options", input.revision + "^{}"]).pipe(
    Effect.flatMap((bytes) => Effect.try({ try: () => oid(bytes), catch: (error) => {
      if (error instanceof ReadFormats.FormatError) return error
      throw error
    } })),
  )
  const type = (yield* query(["cat-file", "-t", revision])).toString("utf8").trim()
  if (type !== "commit")
    return yield* new ReadFormats.FormatError({ reason: "unsupported",
      detail: "Git revision must resolve to a commit. Select a tree or blob by its path in that commit so file permissions remain bound to repository paths." })
  const target = input.path ? revision + ":" + input.path : revision + "^{tree}"
  const object = yield* query(["rev-parse", "--verify", "--end-of-options", target]).pipe(
    Effect.flatMap((bytes) => Effect.try({ try: () => oid(bytes), catch: (error) => {
      if (error instanceof ReadFormats.FormatError) return error
      throw error
    } })),
  )
  const kind = (yield* query(["cat-file", "-t", object])).toString("utf8").trim()
  if (kind !== "blob" && kind !== "tree")
    return yield* new ReadFormats.FormatError({ reason: "unsupported", detail: "Submodule commits are not traversed. Select a blob or tree in this repository." })
  const bytes = yield* query(["cat-file", kind, object], ReadFormats.MAX_SOURCE_BYTES)
  // cat-file does not itself attest the content address; hash the same bounded buffer used for rendering.
  const actual = createHash(object.length === 40 ? "sha1" : "sha256")
    .update(kind + " " + bytes.length + "\0").update(bytes).digest("hex")
  if (actual !== object)
    return yield* new ReadFormats.FormatError({ reason: "unavailable", detail: "Git object content does not match its immutable identity." })
  const identity = { revision, object, kind, path: input.path ?? "" } as const
  if (kind === "blob") {
    const content = yield* ReadFormats.decode(bytes)
    if (content.includes("\0"))
      return yield* new ReadFormats.FormatError({ reason: "unsupported", detail: "The immutable Git blob is binary. This Git reader currently returns UTF-8 blobs and trees." })
    return { bytes, content: {
      representation: "git-blob", content,
      anchors: [{ kind: "git", label: object + ":" + (input.path ?? ""), start: 0, end: content.length }],
      git: identity, notice: "Literal immutable Git blob " + object + " at " + revision + ":" + (input.path ?? "") +
        ". The working tree and checkout were not changed.",
    } }
  }
  const entries = yield* Effect.try({
    try: () => tree(bytes, object.length / 2),
    catch: (error) => {
      if (error instanceof ReadFormats.FormatError) return error
      if (error instanceof TypeError) return new ReadFormats.FormatError({ reason: "encoding", detail: "Git tree names are not valid UTF-8." })
      throw error
    },
  })
  const content = entries.map((entry) => JSON.stringify(entry)).join("\n")
  const choices = entries.filter((entry) => entry.kind !== "submodule").slice(0, 20).map((entry) => ({
    name: entry.name,
    select: { git: { revision, path: (input.path ? input.path + "/" : "") + entry.name } },
  }))
  return { bytes, content: {
    representation: "git-tree", content, anchors: [], choices, git: identity,
    notice: "Immutable Git tree " + object + " at " + revision + ":" + (input.path ?? "") +
      ". Entries are navigation, not file content. Read a child with this pinned revision and its repository path; submodules are not followed.",
  } }
})

function tree(bytes: Uint8Array, hashBytes: number) {
  const entries: { name: string; object: string; mode: string; kind: "tree" | "blob" | "submodule" }[] = []
  let position = 0
  while (position < bytes.length) {
    const space = bytes.indexOf(32, position)
    const zero = bytes.indexOf(0, space + 1)
    if (space <= position || zero <= space || zero + 1 + hashBytes > bytes.length)
      throw new ReadFormats.FormatError({ reason: "invalid", detail: "Git returned an incomplete tree object." })
    const mode = Buffer.from(bytes.subarray(position, space)).toString("ascii")
    const name = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(space + 1, zero))
    if (!["40000", "100644", "100755", "120000", "160000"].includes(mode) || !name || name.includes("/"))
      throw new ReadFormats.FormatError({ reason: "invalid", detail: "Git returned an unsupported tree entry." })
    permissionPath(".", name)
    entries.push({ name, mode, object: Buffer.from(bytes.subarray(zero + 1, zero + 1 + hashBytes)).toString("hex"),
      kind: mode === "40000" ? "tree" : mode === "160000" ? "submodule" : "blob" })
    if (entries.length > 4096)
      throw new ReadFormats.FormatError({ reason: "limit", detail: "Git tree exceeds 4,096 immediate entries. Select a known narrower path." })
    position = zero + 1 + hashBytes
  }
  return entries
}

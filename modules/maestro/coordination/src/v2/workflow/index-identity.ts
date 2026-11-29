export * as WorkflowIndexV2 from "./index-identity"

import { realpath } from "node:fs/promises"
import path from "node:path"
import type { GitCli } from "@orchestra/core/git-cli"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { ReviewBoundedFile } from "@orchestra/core/review-toolkit/bounded-file"
import { Effect } from "effect"

const INDEX_BYTES = 32 * 1024 * 1024
const POINTER_BYTES = 16 * 1024
const pathError = () => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_INDEX_PATH_INVALID" })
const safePath = (value: string) => !!value && !/[\0\r\n]/.test(value)

/** Read the live index belonging to this checkout, without refreshing its stat cache or trusting Git overrides. */
export const identity = Effect.fn("WorkflowIndexV2.identity")(function* (
  services: { readonly git: GitCli.Interface },
  worktree: string,
) {
  if (!path.isAbsolute(worktree) || !safePath(worktree)) return yield* pathError()
  const root = yield* Effect.tryPromise({ try: () => realpath(worktree), catch: pathError })
  if (!safePath(root)) return yield* pathError()
  const metadata = yield* services.git.run([
    "rev-parse", "--path-format=absolute", "--show-toplevel", "--absolute-git-dir", "--git-common-dir",
    "--git-path", "index", "--shared-index-path",
  ], {
    cwd: root,
    extendEnv: false,
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
    },
    maxOutputBytes: 64 * 1024,
  })
  if (metadata.exitCode || metadata.truncated)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_INDEX_IDENTITY_UNAVAILABLE" })
  const paths = metadata.text().replace(/\n$/, "").split("\n")
  if (paths.length < 4 || paths.length > 5 || paths[0] !== root ||
    !paths.slice(0, 4).every((value) => safePath(value) && path.isAbsolute(value) && path.normalize(value) === value))
    return yield* pathError()
  if (paths[4]) return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_INDEX_SPLIT_UNSUPPORTED" })
  const gitDir = paths[1]
  const commonDir = paths[2]
  if (paths[3] !== path.join(gitDir, "index")) return yield* pathError()
  if (gitDir === commonDir) {
    if (gitDir !== path.join(root, ".git")) return yield* pathError()
  }
  if (gitDir !== commonDir) {
    if (path.dirname(gitDir) !== path.join(commonDir, "worktrees")) return yield* pathError()
    // A linked checkout and its worktree-specific Git directory must point to each other.
    const link = yield* ReviewBoundedFile.read(root, ".git", POINTER_BYTES, () => Effect.void)
    const back = yield* ReviewBoundedFile.read(gitDir, "gitdir", POINTER_BYTES, () => Effect.void)
    if (!link.ok || !back.ok) return yield* pathError()
    const target = /^gitdir: ([^\0\r\n]+)\n?$/.exec(Buffer.from(link.bytes).toString("utf8"))?.[1]
    const origin = Buffer.from(back.bytes).toString("utf8").replace(/\n$/, "")
    if (!target || path.resolve(root, target) !== gitDir || !safePath(origin) ||
      path.resolve(gitDir, origin) !== path.join(root, ".git")) return yield* pathError()
  }
  const index = yield* ReviewBoundedFile.read(gitDir, "index", INDEX_BYTES, () => Effect.void)
  if (!index.ok) return yield* new RelayWorkflowBinding.Held({
    reason: "WORKFLOW_INDEX_IDENTITY_UNAVAILABLE",
    detail: index.reason,
  })
  return RelayWorkflowBinding.digest(index.bytes)
})

export * as WorkflowGitAuthority from "./git-authority"

import { Effect } from "effect"
import type { GitCli } from "@orchestra/core/git-cli"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"

const oid = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/

export const check = Effect.fn("WorkflowGitAuthority.check")(function* (
  git: GitCli.Interface,
  input: { readonly worktree: string; readonly headSHA: string; readonly guardBase?: string },
) {
  if (process.env.ORCHESTRA_REVIEW_CI_REQUIRED !== "1" || process.env.ORCHESTRA_REVIEW_CI_WORKTREE !== input.worktree)
    return

  const run = (args: readonly string[]) =>
    git.run(["--no-optional-locks", "--no-replace-objects", ...args], { cwd: input.worktree }).pipe(
      Effect.mapError(() => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_GIT_AUTHORITY_UNAVAILABLE" })),
    )

  const base = input.guardBase
  const orderFile = process.env.ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE
  if (base !== undefined && orderFile !== "/dev/null")
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_GIT_ORDER_CHANGED" })
  if (orderFile !== undefined) {
    const effective = yield* run(["config", "--get", "diff.orderFile"])
    if (!orderFile || effective.exitCode !== 0 || effective.truncated || effective.text() !== `${orderFile}\n`)
      return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_GIT_ORDER_CHANGED" })
  }

  const pinnedBase = process.env.ORCHESTRA_REVIEW_CI_GUARD_BASE
  if ((base !== undefined || pinnedBase !== undefined) && (!pinnedBase || pinnedBase !== base))
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_GUARD_BASE_UNAVAILABLE" })
  if (base === undefined) return
  if (!oid.test(base) || !oid.test(input.headSHA))
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_GUARD_BASE_UNAVAILABLE" })
  const object = yield* run(["cat-file", "-t", base])
  if (object.exitCode !== 0 || object.truncated || object.text() !== "commit\n")
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_GUARD_BASE_UNAVAILABLE" })
  const ancestry = yield* run(["merge-base", "--is-ancestor", base, input.headSHA])
  if (ancestry.exitCode !== 0 || ancestry.truncated)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_GUARD_BASE_UNAVAILABLE" })
})

/** Match hosted approval to the committed checkout. Atlas Memory is part of this check. */
export const checkApprovalWorktree = Effect.fn("WorkflowGitAuthority.checkApprovalWorktree")(function* (
  git: GitCli.Interface,
  input: { readonly worktree: string; readonly headSHA: string },
) {
  if (process.env.ORCHESTRA_REVIEW_CI_REQUIRED !== "1" || process.env.ORCHESTRA_REVIEW_CI_WORKTREE !== input.worktree)
    return

  const unavailable = () => new RelayWorkflowBinding.Held({ reason: "WORKFLOW_APPROVAL_WORKTREE_UNAVAILABLE" })
  const run = (args: readonly string[]) =>
    git.run(["--no-optional-locks", "--no-replace-objects", ...args], {
      cwd: input.worktree,
      extendEnv: false,
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_TERMINAL_PROMPT: "0",
      },
      maxOutputBytes: 8 * 1024 * 1024,
    }).pipe(Effect.flatMap((result) =>
      result.exitCode !== 0 || result.truncated || result.stderr.length
        ? Effect.fail(unavailable())
        : Effect.succeed(result.text()),
    ))

  const root = yield* run(["rev-parse", "--show-toplevel"])
  if (root !== `${input.worktree}\n` || !oid.test(input.headSHA)) return yield* unavailable()
  const entries = yield* run(["ls-files", "-v", "-z"])
  // These index flags let Git suppress tracked changes, so an empty status would not prove cleanliness.
  if (entries.split("\0").some((entry) => /^[a-zS] /.test(entry))) return yield* unavailable()
  const status = yield* run([
    "-c", "core.untrackedCache=false", "status", "--porcelain=v1", "--untracked-files=all",
    "--ignore-submodules=none", "--no-renames", "-z",
  ])
  if (status !== "") return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_APPROVAL_WORKTREE_DIRTY" })
  const head = yield* run(["rev-parse", "--verify", "HEAD"])
  if (head !== `${input.headSHA}\n`)
    return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_APPROVAL_WORKTREE_HEAD_CHANGED" })
  const parity = yield* git.worktreeParity(input.worktree, input.headSHA)
  if (parity.status === "mismatch") return yield* new RelayWorkflowBinding.Held({
    reason: parity.reason === "mode" ? "WORKFLOW_APPROVAL_WORKTREE_MODE_CHANGED"
      : parity.reason === "raw-bytes" ? "WORKFLOW_APPROVAL_WORKTREE_BYTES_CHANGED"
      : "WORKFLOW_APPROVAL_WORKTREE_UNAVAILABLE",
    ...(parity.path ? { detail: parity.path } : {}),
  })
})

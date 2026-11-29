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

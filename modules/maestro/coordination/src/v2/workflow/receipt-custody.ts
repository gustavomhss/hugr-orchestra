export * as WorkflowReceiptCustody from "./receipt-custody"

import { mkdir, realpath, rmdir } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { FSUtil } from "@orchestra/core/fs-util"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"

/** The protected operator uses the same directory lock to publish receipts or mutate the bound checkout. */
export function hold<A, E, R>(worktree: string, use: Effect.Effect<A, E, R>) {
  const acquire = Effect.gen(function* () {
    const configured = process.env.ORCHESTRA_REVIEW_CI_DIRECTORY
    const unavailable = new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_CUSTODY_UNAVAILABLE" })
    if (!configured || !path.isAbsolute(configured) || !path.isAbsolute(worktree)) return yield* unavailable
    const [directory, root] = yield* Effect.tryPromise({
      try: () => Promise.all([realpath(configured), realpath(worktree)]),
      catch: () => unavailable,
    })
    if (root !== process.env.ORCHESTRA_REVIEW_CI_WORKTREE || FSUtil.contains(root, directory)) return yield* unavailable
    const lock = path.join(directory, ".workflow-custody.lock")
    yield* Effect.tryPromise({
      try: () => mkdir(lock, { mode: 0o700 }),
      catch: (error) => typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST"
        ? new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_CUSTODY_BUSY" })
        : unavailable,
    })
    return lock
  })
  return Effect.acquireUseRelease(acquire, () => use,
    (lock) => Effect.tryPromise(() => rmdir(lock)).pipe(
      Effect.catch(() => Effect.logWarning("Could not release hosted review custody lock", lock)),
    ),
  )
}

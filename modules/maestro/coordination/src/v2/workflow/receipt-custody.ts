export * as WorkflowReceiptCustody from "./receipt-custody"

import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, rmdirSync } from "node:fs"
import { realpath } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { FSUtil } from "@orchestra/core/fs-util"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"

type Lease = { readonly lock: string; readonly descriptor?: number }

// Linux keeps the directory inode pinned by its descriptor. A different holder cannot
// inherit that identity by replacing the directory, even after the old one is unlinked.
// Only a failed release in this process can populate this map. Crashed or foreign holders remain busy.
const failedReleases = new Map<string, number>()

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
    return yield* Effect.try({
      try: () => acquireLock(lock),
      catch: (error) => hasCode(error, "EEXIST")
        ? new RelayWorkflowBinding.Held({ reason: "WORKFLOW_HOSTED_CUSTODY_BUSY" })
        : unavailable,
    })
  }).pipe(Effect.withSpan("WorkflowReceiptCustody.acquire"))
  return Effect.acquireUseRelease(acquire, () => use,
    (lease) => Effect.try({ try: () => releaseLock(lease), catch: (error) => error }).pipe(
      Effect.catch(() => Effect.logWarning("Could not release hosted review custody lock", lease.lock)),
    ),
  )
}

function acquireLock(lock: string): Lease {
  // Keep recovery and acquisition synchronous. Two retries in the same process
  // must not interleave an ownership check with removal or a subsequent mkdir.
  const abandoned = failedReleases.get(lock)
  if (abandoned !== undefined) {
    if (sameDirectory(lock, abandoned)) rmdirSync(lock)
    failedReleases.delete(lock)
    closeSync(abandoned)
  }

  mkdirSync(lock, { mode: 0o700 })
  if (process.platform !== "linux") return { lock }
  try {
    return { lock, descriptor: openSync(lock, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW) }
  } catch (error) {
    rmdirSync(lock)
    throw error
  }
}

function releaseLock(lease: Lease) {
  const descriptor = lease.descriptor
  if (descriptor === undefined) return rmdirSync(lease.lock)
  try {
    if (sameDirectory(lease.lock, descriptor)) rmdirSync(lease.lock)
  } catch (error) {
    if (!hasCode(error, "ENOENT")) {
      failedReleases.set(lease.lock, descriptor)
      throw error
    }
  }
  closeSync(descriptor)
}

function sameDirectory(lock: string, descriptor: number) {
  const opened = fstatSync(descriptor, { bigint: true })
  const current = lstatSync(lock, { bigint: true, throwIfNoEntry: false })
  return current?.isDirectory() === true && current.dev === opened.dev && current.ino === opened.ino
}

function hasCode(error: unknown, code: string) {
  return typeof error === "object" && error !== null && "code" in error && error.code === code
}

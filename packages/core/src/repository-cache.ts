/**
 * Local tracking checkouts for remote Git references, one per remote and
 * branch. Each checkout permanently tracks a single ref: the requested branch
 * when the cache key has one, otherwise the remote default branch. Content
 * follows "newest wins". Preserve inconsistent or edited entries when
 * publishing a fresh checkout at the stable cache path.
 */
import { randomUUID } from "node:crypto"
import { lstat } from "node:fs/promises"
import path from "path"
import { Context, Effect, Layer, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AppProcess } from "./process"
import { FSUtil } from "./fs-util"
import { Git } from "./git"
import { Global } from "./global"
import { Repository } from "./repository"
import { AbsolutePath } from "./schema"
import { makeGlobalNode } from "./effect/app-node"
import { EffectFlock } from "./util/effect-flock"

export type Result = {
  readonly repository: string
  readonly host: string
  readonly remote: string
  readonly localPath: string
  readonly status: "cached" | "cloned" | "refreshed"
  readonly preservedPath?: string
  readonly head?: string
  readonly branch?: string
}

export type EnsureInput = {
  readonly reference: Repository.RemoteReference
  readonly refresh?: boolean
  readonly branch?: string
}

export class InvalidRepositoryError extends Schema.TaggedErrorClass<InvalidRepositoryError>()(
  "RepositoryCacheInvalidRepositoryError",
  {
    repository: Schema.String,
    message: Schema.String,
  },
) {}

export class InvalidBranchError extends Schema.TaggedErrorClass<InvalidBranchError>()(
  "RepositoryCacheInvalidBranchError",
  {
    branch: Schema.String,
    message: Schema.String,
  },
) {}

export class CloneFailedError extends Schema.TaggedErrorClass<CloneFailedError>()("RepositoryCacheCloneFailedError", {
  repository: Schema.String,
  message: Schema.String,
}) {}

export class FetchFailedError extends Schema.TaggedErrorClass<FetchFailedError>()("RepositoryCacheFetchFailedError", {
  repository: Schema.String,
  message: Schema.String,
}) {}

export class CheckoutFailedError extends Schema.TaggedErrorClass<CheckoutFailedError>()(
  "RepositoryCacheCheckoutFailedError",
  {
    repository: Schema.String,
    branch: Schema.String,
    message: Schema.String,
  },
) {}

export class ResetFailedError extends Schema.TaggedErrorClass<ResetFailedError>()("RepositoryCacheResetFailedError", {
  repository: Schema.String,
  message: Schema.String,
}) {}

export class LockFailedError extends Schema.TaggedErrorClass<LockFailedError>()("RepositoryCacheLockFailedError", {
  localPath: Schema.String,
  message: Schema.String,
}) {}

export class CacheOperationError extends Schema.TaggedErrorClass<CacheOperationError>()(
  "RepositoryCacheOperationError",
  {
    operation: Schema.String,
    path: Schema.String,
    message: Schema.String,
  },
) {}

export type Error =
  | InvalidRepositoryError
  | InvalidBranchError
  | CloneFailedError
  | FetchFailedError
  | CheckoutFailedError
  | ResetFailedError
  | LockFailedError
  | CacheOperationError

export interface Interface {
  readonly ensure: (input: EnsureInput) => Effect.Effect<Result, Error>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/RepositoryCache") {}

export function isError(error: unknown): error is Error {
  return (
    error instanceof InvalidRepositoryError ||
    error instanceof InvalidBranchError ||
    error instanceof CloneFailedError ||
    error instanceof FetchFailedError ||
    error instanceof CheckoutFailedError ||
    error instanceof ResetFailedError ||
    error instanceof LockFailedError ||
    error instanceof CacheOperationError
  )
}

export const parseRemote = Effect.fn("RepositoryCache.parseRemote")(function* (repository: string) {
  return yield* Effect.try({
    try: () => Repository.parseRemote(repository),
    catch: (error) => new InvalidRepositoryError({ repository, message: errorMessage(error) }),
  })
})

export const validateBranch = Effect.fn("RepositoryCache.validateBranch")(function* (branch: string) {
  return yield* Effect.try({
    try: () => Repository.validateBranch(branch),
    catch: (error) => new InvalidBranchError({ branch, message: errorMessage(error) }),
  })
})

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const git = yield* Git.Service
    const proc = yield* AppProcess.Service
    const flock = yield* EffectFlock.Service
    const global = yield* Global.Service

    const reuse = Effect.fnUntraced(function* (input: EnsureInput, localPath: string, target: Repository.Reference) {
      const existing = yield* git.repo.discover(AbsolutePath.make(localPath))
      if (!existing) return
      // Discovery walks upwards. Never update an enclosing or redirected working tree.
      if (
        existing.worktree !== (yield* fs.resolve(localPath)) ||
        path.relative(localPath, existing.gitDirectory) !== ".git" ||
        existing.gitDirectory !== existing.commonDirectory
      ) {
        return yield* new CacheOperationError({
          operation: "verify cache checkout",
          path: localPath,
          message: "Reference Git metadata belongs to another directory",
        })
      }
      const origin = yield* git.remote.get(existing)
      const parsed = origin ? Repository.parse(origin) : undefined
      if (!parsed || !Repository.same(parsed, target)) return
      const branch = input.branch ?? (yield* git.history.defaultRemoteBranch(existing))
      if (!branch) return

      const repository = input.reference.label
      if (input.refresh) {
        yield* git.sync.fetchBranch(existing, { branch }).pipe(
          Effect.catch((error) =>
            Effect.gen(function* () {
              // Keep a valid offline copy available, but never present a known broken cache as usable.
              if ((yield* trackingState(proc, localPath, branch)) === "replace") {
                return yield* new CacheOperationError({
                  operation: "refresh inconsistent reference",
                  path: localPath,
                  message: error.message,
                })
              }
              return yield* new FetchFailedError({ repository, message: error.message })
            }),
          ),
        )
      }

      const state = yield* trackingState(proc, localPath, branch)
      if (state === "replace") return
      if (state === "behind" && input.refresh) {
        yield* git.sync
          .checkoutRemoteBranch(existing, { branch })
          .pipe(Effect.mapError((error) => new CheckoutFailedError({ repository, branch, message: error.message })))
      }
      const head = yield* git.history.head(existing)
      if (head) return { head, branch }
    })

    return Service.of({
      ensure: Effect.fn("RepositoryCache.ensure")(function* (input) {
        if (input.branch) yield* validateBranch(input.branch)

        const repository = input.reference.label
        const localPath = cachePath(global.repos, input.reference, input.branch)
        if (!localPath) return yield* new InvalidRepositoryError({ repository, message: "Invalid cache path" })
        const target = Repository.parse(input.reference.remote) ?? input.reference

        return yield* flock
          .withLock(
            Effect.gen(function* () {
              const prior = yield* inspectEntry(global.repos, localPath)
              yield* cacheOperation(fs.ensureDir(path.dirname(localPath)), "ensure cache directory", localPath)
              const base = { repository, host: input.reference.host, remote: input.reference.remote, localPath }
              const tracking = prior?.git ? yield* reuse(input, localPath, target) : undefined
              if (tracking)
                return { ...base, ...tracking, status: input.refresh ? "refreshed" : "cached" } satisfies Result

              const stage = yield* cacheOperation(
                fs.makeTempDirectoryScoped({ directory: path.dirname(localPath), prefix: ".orchestra-stage-" }),
                "stage checkout",
                localPath,
              )
              const checkout = AbsolutePath.make(path.join(stage, "checkout"))
              const clone = yield* git.repo
                .clone({
                  remote: input.reference.remote,
                  directory: checkout,
                  branch: input.branch,
                })
                .pipe(
                  Effect.mapError((error) =>
                    prior
                      ? new CacheOperationError({
                          operation: "rebuild reference",
                          path: localPath,
                          message: error.message,
                        })
                      : new CloneFailedError({ repository, message: error.message }),
                  ),
                )
              const cloneUrl = yield* git.remote.get(clone)
              const cloneReference = cloneUrl ? Repository.parse(cloneUrl) : undefined
              if (
                clone.worktree !== (yield* fs.resolve(checkout)) ||
                !cloneReference ||
                !Repository.same(cloneReference, target)
              ) {
                return yield* new CacheOperationError({
                  operation: "verify staged checkout",
                  path: checkout,
                  message: "Cloned reference has an unexpected worktree or origin",
                })
              }
              const head = yield* git.history.head(clone)
              const branch = yield* git.history.branch(clone)
              if (!head || !branch || (input.branch && branch !== input.branch)) {
                return yield* new CheckoutFailedError({
                  repository,
                  branch: input.branch ?? "HEAD",
                  message: "The cloned reference has no matching branch and revision",
                })
              }

              const current = yield* inspectEntry(global.repos, localPath)
              if (current?.identity !== prior?.identity) {
                return yield* new CacheOperationError({
                  operation: "publish checkout",
                  path: localPath,
                  message: "Reference cache changed during clone",
                })
              }
              const preservedPath = prior
                ? path.join(path.dirname(localPath), `.orchestra-preserved-${randomUUID()}`)
                : undefined
              yield* publish(fs, checkout, localPath, preservedPath)
              return { ...base, status: "cloned", head, branch, preservedPath } satisfies Result
            }).pipe(Effect.scoped),
            `repository-cache:${localPath}`,
          )
          .pipe(
            Effect.mapError((error) =>
              isError(error) ? error : new LockFailedError({ localPath, message: errorMessage(error) }),
            ),
          )
      }),
    })
  }),
)

export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [EffectFlock.node, FSUtil.node, Git.node, AppProcess.node, Global.node],
})

export const configuredPath = Effect.fnUntraced(function* (
  root: string,
  reference: Repository.RemoteReference,
  branch?: string,
) {
  const directory = cachePath(root, reference, branch)
  if (!directory) return
  const entry = yield* inspectEntry(root, directory)
  return { directory, existing: entry !== undefined }
})

function cachePath(root: string, reference: Repository.RemoteReference, branch?: string) {
  const target = Repository.cachePath(root, reference, branch)
  const relative = path.relative(root, target)
  if (!relative || path.isAbsolute(relative) || relative.split(path.sep)[0] === "..") return
  return target
}

// Refuse junctions, links and linked worktrees before Git can follow them outside the cache.
function inspectEntry(root: string, directory: string) {
  return cacheOperation(
    Effect.tryPromise(async () => {
      const stat = (file: string) =>
        lstat(file, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return undefined
          throw error
        })
      const parts = path.relative(root, directory).split(path.sep)
      for (const index of parts.keys()) {
        const parent = await stat(path.join(root, ...parts.slice(0, index)))
        if (!parent) return
        if (!parent.isDirectory()) throw new Error("Expected a real directory in the reference cache")
      }
      const entry = await stat(directory)
      if (!entry) return
      if (!entry.isDirectory()) throw new Error("Refusing to replace a linked or non-directory reference")
      const git = await stat(path.join(directory, ".git"))
      if (git && !git.isDirectory()) throw new Error("Refusing a linked Git directory in the reference cache")
      if (git) {
        const index = await stat(path.join(directory, ".git", "index"))
        if (index && !index.isFile()) throw new Error("Refusing a redirected Git index")
        if (await stat(path.join(directory, ".git", "index.lock"))) throw new Error("Reference index is locked")
      }
      return { identity: `${entry.dev}:${entry.ino}`, git: Boolean(git) }
    }),
    "inspect reference cache",
    directory,
  )
}

// Preserve edits (including ignored files), incomplete indexes and unpublished commits.
// Run with the same checkout settings as clone, including the platform's line-ending policy.
const trackingState = Effect.fnUntraced(function* (proc: AppProcess.Interface, cwd: string, branch: string) {
  const status = yield* cacheOperation(
    proc.run(
      ChildProcess.make(
        "git",
        [
          "--no-optional-locks",
          "-c",
          "core.fsmonitor=false",
          "status",
          "--porcelain=v2",
          "--branch",
          "--ahead-behind",
          "--no-renames",
          "--untracked-files=normal",
          "--ignored=matching",
        ],
        { cwd, stdin: "ignore", extendEnv: true },
      ),
      { maxOutputBytes: 8192 },
    ),
    "read reference status",
    cwd,
  )
  if (status.exitCode !== 0 || status.stdoutTruncated) return "replace"
  const lines = status.stdout.toString("utf8").split(/\r?\n/).filter(Boolean)
  if (lines.some((line) => !line.startsWith("# "))) return "replace"
  if (!lines.includes(`# branch.head ${branch}`) || !lines.includes(`# branch.upstream origin/${branch}`))
    return "replace"
  if (lines.includes("# branch.ab +0 -0")) return "current"
  return lines.some((line) => /^# branch\.ab \+0 -[1-9]\d*$/.test(line)) ? "behind" : "replace"
})

// Never put the old checkout in the scoped staging directory. Even if rollback
// fails, disposing the stage must not remove the user's files.
function publish(fs: FSUtil.Interface, stage: string, target: string, preserved?: string) {
  const install = cacheOperation(fs.rename(stage, target), "publish checkout", target)
  if (!preserved) return install
  return Effect.uninterruptible(
    Effect.gen(function* () {
      yield* cacheOperation(fs.rename(target, preserved), "preserve previous reference", target)
      yield* install.pipe(
        Effect.tapError(() => cacheOperation(fs.rename(preserved, target), "restore previous reference", preserved)),
      )
    }),
  )
}

function errorMessage(error: unknown) {
  return error instanceof globalThis.Error ? error.message : String(error)
}

function cacheOperation<A, E, R>(effect: Effect.Effect<A, E, R>, operation: string, target: string) {
  return effect.pipe(
    Effect.mapError((error) => new CacheOperationError({ operation, path: target, message: errorMessage(error) })),
  )
}

export * as RepositoryCache from "./repository-cache"

import { describe, expect } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { pathToFileURL } from "url"
import { Deferred, Effect, Fiber, Layer } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Global } from "@orchestra/core/global"
import { Reference } from "@orchestra/core/reference"
import { Repository } from "@orchestra/core/repository"
import { RepositoryCache } from "@orchestra/core/repository-cache"
import { branch, commit, git, gitRemote } from "./fixture/git"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)

describe("RepositoryCache", () => {
  it.live(
    "preserves a stale cache directory when publishing a replacement",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          const localPath = Repository.cachePath(path.join(fixture.root, "repos"), fixture.reference)
          yield* Effect.promise(async () => {
            await fs.mkdir(localPath, { recursive: true })
            await fs.writeFile(path.join(localPath, "stale.txt"), "stale")
          })

          const cache = yield* RepositoryCache.Service
          const result = yield* cache.ensure({ reference: fixture.reference })

          expect(result.status).toBe("cloned")
          expect(yield* exists(path.join(localPath, "stale.txt"))).toBe(false)
          expect(yield* read(path.join(result.preservedPath!, "stale.txt"))).toBe("stale")
          expect(yield* read(path.join(localPath, "README.md"))).toBe("one\n")
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "serializes concurrent materialization for the same checkout",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          const cache = yield* RepositoryCache.Service
          const results = yield* Effect.all(
            [cache.ensure({ reference: fixture.reference }), cache.ensure({ reference: fixture.reference })],
            { concurrency: "unbounded" },
          )

          expect(results.map((result) => result.status).toSorted()).toEqual(["cached", "cloned"])
          expect(results[0].localPath).toBe(results[1].localPath)
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "replaces an existing checkout whose origin does not match",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          const cache = yield* RepositoryCache.Service
          const initial = yield* cache.ensure({ reference: fixture.reference })
          yield* Effect.promise(async () => {
            await git(initial.localPath, "config", "remote.origin.url", "https://github.com/other/repo.git")
            await fs.writeFile(path.join(initial.localPath, "stale.txt"), "stale")
          })

          const replaced = yield* cache.ensure({ reference: fixture.reference })

          expect(replaced.status).toBe("cloned")
          expect(yield* exists(path.join(replaced.localPath, "stale.txt"))).toBe(false)
          expect(yield* read(path.join(replaced.preservedPath!, "stale.txt"))).toBe("stale")
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "recovers a missing index and overlapping untracked files once under concurrent refresh",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          expectSpawn(import.meta.path)
          const cache = yield* RepositoryCache.Service
          const initial = yield* cache.ensure({ reference: fixture.reference })
          yield* Effect.promise(async () => {
            await fs.unlink(path.join(initial.localPath, ".git", "index"))
            await fs.writeFile(path.join(initial.localPath, "README.md"), "private edits")
            await fs.writeFile(path.join(initial.localPath, "draft.txt"), "private draft")
            await commit(fixture.source, "new upstream\n", "advance")
          })

          const refresh = () => cache.ensure({ reference: fixture.reference, refresh: true })
          const results = yield* Effect.all([refresh(), refresh()], { concurrency: "unbounded" })
          expect(results.map((item) => item.status).toSorted()).toEqual(["cloned", "refreshed"])
          expect(results[0].head).toBe(results[1].head)
          expect(results[0].head).not.toBe(initial.head)
          const saved = results.map((item) => item.preservedPath).filter((value) => value !== undefined)
          expect(saved).toHaveLength(1)
          expect(yield* read(path.join(saved[0]!, "README.md"))).toBe("private edits")
          expect(yield* read(path.join(saved[0]!, "draft.txt"))).toBe("private draft")
          expect(yield* read(path.join(initial.localPath, "README.md"))).toBe("new upstream\n")
          expect(yield* exists(path.join(initial.localPath, "draft.txt"))).toBe(false)
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "advances a clean branch in place and preserves a tracked edit on the next refresh",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          expectSpawn(import.meta.path)
          const cache = yield* RepositoryCache.Service
          const initial = yield* cache.ensure({ reference: fixture.reference })
          yield* Effect.promise(() => commit(fixture.source, "updated\n", "advance"))
          const refreshed = yield* cache.ensure({ reference: fixture.reference, refresh: true })
          expect(refreshed.status).toBe("refreshed")
          expect(refreshed.head).not.toBe(initial.head)
          expect(refreshed.preservedPath).toBeUndefined()
          expect(yield* read(path.join(initial.localPath, "README.md"))).toBe("updated\n")
          yield* Effect.promise(() => fs.writeFile(path.join(initial.localPath, "README.md"), "edited"))
          const recovered = yield* cache.ensure({ reference: fixture.reference, refresh: true })
          expect(yield* read(path.join(recovered.preservedPath!, "README.md"))).toBe("edited")
          expect(yield* read(path.join(initial.localPath, "README.md"))).toBe("updated\n")
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "leaves the previous checkout in place when replacement cannot be cloned",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          expectSpawn(import.meta.path)
          const cache = yield* RepositoryCache.Service
          const initial = yield* cache.ensure({ reference: fixture.reference })
          const missing = pathToFileURL(path.join(fixture.root, "absent.git")).href
          const error = yield* Effect.flip(cache.ensure({ reference: { ...fixture.reference, remote: missing } }))
          expect(error).toBeInstanceOf(RepositoryCache.CacheOperationError)
          expect(error).toMatchObject({ operation: "rebuild reference" })
          expect(yield* read(path.join(initial.localPath, "README.md"))).toBe("one\n")
          expect(yield* Effect.promise(() => fs.readdir(path.dirname(initial.localPath)))).toEqual(["repo"])
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "preserves a locked checkout and distinguishes a clean offline copy from a broken one",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          expectSpawn(import.meta.path)
          const cache = yield* RepositoryCache.Service
          const initial = yield* cache.ensure({ reference: fixture.reference })
          const lock = path.join(initial.localPath, ".git", "index.lock")
          const refresh = () => cache.ensure({ reference: fixture.reference, refresh: true })
          yield* Effect.promise(() => fs.writeFile(lock, "busy"))
          expect(yield* Effect.flip(refresh())).toBeInstanceOf(RepositoryCache.CacheOperationError)
          expect(yield* read(lock)).toBe("busy")
          yield* Effect.promise(async () => {
            await fs.unlink(lock)
            await fs.rename(path.join(fixture.root, "origin.git"), path.join(fixture.root, "offline.git"))
          })
          expect(yield* Effect.flip(refresh())).toBeInstanceOf(RepositoryCache.FetchFailedError)
          yield* Effect.promise(() => fs.unlink(path.join(initial.localPath, ".git", "index")))
          expect(yield* Effect.flip(refresh())).toMatchObject({ operation: "refresh inconsistent reference" })
          expect(yield* read(path.join(initial.localPath, "README.md"))).toBe("one\n")
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "publishes an existing Git reference only after recovery or verification of its offline copy",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          expectSpawn(import.meta.path)
          const cache = yield* RepositoryCache.Service
          const initial = yield* cache.ensure({ reference: fixture.reference })
          const source = Reference.GitSource.make({ type: "git", repository: "owner/repo", description: "SDK" })
          const observe = Effect.fnUntraced(function* (visible: boolean, removeWhilePending = false) {
            // Gate the real background refresh, then await its publication rather than sleeping.
            const started = yield* Deferred.make<Fiber.Fiber<unknown, unknown>>()
            const proceed = yield* Deferred.make<void>()
            const gated = Layer.succeed(
              RepositoryCache.Service,
              RepositoryCache.Service.of({
                ensure: (input) =>
                  Effect.gen(function* () {
                    const observer = yield* Effect.fiber
                    yield* Deferred.succeed(started, observer)
                    yield* Deferred.await(proceed)
                    return yield* cache.ensure({ ...input, reference: fixture.reference })
                  }),
              }),
            )
            yield* Effect.gen(function* () {
              const references = yield* Reference.Service
              const registration = yield* references.transform((editor) => editor.add("sdk", source))
              const observer = yield* Deferred.await(started)
              expect(yield* references.list()).toEqual([])
              if (removeWhilePending) yield* registration.dispose
              yield* Deferred.succeed(proceed, undefined)
              expect((yield* Fiber.await(observer))._tag).toBe("Success")
              expect((yield* references.list()).map<string>((reference) => reference.path)).toEqual(
                visible ? [initial.localPath] : [],
              )
            }).pipe(
              Effect.scoped,
              Effect.provide(
                AppNodeBuilder.build(Reference.node, [
                  [RepositoryCache.node, gated],
                  [Global.node, Global.layerWith({ repos: path.join(fixture.root, "repos") })],
                ]),
              ),
            )
          })

          const remote = path.join(fixture.root, "origin.git")
          const offline = path.join(fixture.root, "offline.git")
          yield* Effect.promise(() => fs.rename(remote, offline))
          yield* observe(true)
          yield* Effect.promise(() => fs.unlink(path.join(initial.localPath, ".git", "index")))
          yield* observe(false)
          yield* Effect.promise(() => fs.rename(offline, remote))
          yield* observe(true)
          expect(yield* exists(path.join(initial.localPath, ".git", "index"))).toBe(true)
          yield* observe(false, true)
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "refuses a cache path redirected through a parent link even when the checkout origin matches",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          expectSpawn(import.meta.path)
          const cache = yield* RepositoryCache.Service
          const initial = yield* cache.ensure({ reference: fixture.reference })
          const parent = path.dirname(initial.localPath)
          const outside = path.join(fixture.root, "outside")
          yield* Effect.promise(async () => {
            await fs.rename(parent, outside)
            await fs.symlink(outside, parent, "junction")
            await commit(fixture.source, "updated\n", "advance")
          })
          const error = yield* Effect.flip(cache.ensure({ reference: fixture.reference, refresh: true }))
          expect(error).toBeInstanceOf(RepositoryCache.CacheOperationError)
          expect(yield* read(path.join(outside, "repo", "README.md"))).toBe("one\n")
          expect(yield* Effect.promise(async () => (await fs.lstat(parent)).isSymbolicLink())).toBe(true)
          const admission = yield* Effect.flip(
            RepositoryCache.configuredPath(path.join(fixture.root, "repos"), fixture.reference),
          )
          expect(admission).toBeInstanceOf(RepositoryCache.CacheOperationError)
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "keeps branch checkouts isolated from branchless refreshes",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          yield* Effect.promise(() => branch(fixture.source, "feature", "two\n"))
          const cache = yield* RepositoryCache.Service

          const featured = yield* cache.ensure({ reference: fixture.reference, branch: "feature" })
          expect(featured.branch).toBe("feature")
          expect(featured.localPath.endsWith("repo@feature")).toBe(true)
          expect(yield* read(path.join(featured.localPath, "README.md"))).toBe("two\n")

          const refreshed = yield* cache.ensure({ reference: fixture.reference, refresh: true })
          expect(refreshed.localPath).not.toBe(featured.localPath)
          expect(yield* read(path.join(refreshed.localPath, "README.md"))).toBe("one\n")

          const cached = yield* cache.ensure({ reference: fixture.reference, branch: "feature" })
          expect(cached.status).toBe("cached")
          expect(yield* read(path.join(cached.localPath, "README.md"))).toBe("two\n")
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "does not mistake an enclosing repository for the cache checkout",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          yield* Effect.promise(() => git(fixture.root, "clone", fixture.remote, path.join(fixture.root, "repos")))

          const cache = yield* RepositoryCache.Service
          const result = yield* cache.ensure({ reference: fixture.reference })

          expect(result.status).toBe("cloned")
          expect(yield* read(path.join(result.localPath, "README.md"))).toBe("one\n")
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )

  it.live(
    "returns typed validation and clone failures",
    () =>
      withRemote((fixture) =>
        Effect.gen(function* () {
          const cache = yield* RepositoryCache.Service
          const invalidRepository = yield* Effect.flip(RepositoryCache.parseRemote("not-a-repo"))
          expect(invalidRepository).toBeInstanceOf(RepositoryCache.InvalidRepositoryError)

          const invalidBranch = yield* Effect.flip(cache.ensure({ reference: fixture.reference, branch: "../unsafe" }))
          expect(invalidBranch).toBeInstanceOf(RepositoryCache.InvalidBranchError)

          const cloneFailure = yield* Effect.flip(
            cache.ensure({
              reference: { ...fixture.reference, remote: pathToFileURL(path.join(fixture.root, "missing.git")).href },
            }),
          )
          expect(cloneFailure).toBeInstanceOf(RepositoryCache.CloneFailedError)
        }).pipe(Effect.provide(cacheLayer(fixture.root))),
      ),
    30_000,
  )
})

function cacheLayer(root: string) {
  return AppNodeBuilder.build(RepositoryCache.node, [
    [Global.node, Global.layerWith({ state: path.join(root, "state"), repos: path.join(root, "repos") })],
  ])
}

function withRemote<A, E, R>(body: (fixture: Awaited<ReturnType<typeof gitRemote>>) => Effect.Effect<A, E, R>) {
  return Effect.acquireUseRelease(
    Effect.promise(async () => {
      const root = await tmpdir()
      return { root, fixture: await gitRemote(root.path) }
    }),
    (input) => body(input.fixture),
    (input) => Effect.promise(() => input.root[Symbol.asyncDispose]()),
  )
}

function read(file: string) {
  return Effect.promise(() => fs.readFile(file, "utf8")).pipe(Effect.map((content) => content.replace(/\r\n/g, "\n")))
}

function exists(file: string) {
  return Effect.promise(() =>
    fs.stat(file).then(
      () => true,
      () => false,
    ),
  )
}

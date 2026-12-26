import fs from "fs/promises"
import path from "path"
import { describe, expect, test } from "bun:test"
import { Effect, Layer, Option, Schema } from "effect"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { AbsolutePath } from "@orchestra/core/schema"
import { tmpdir } from "./fixture/tmpdir"
import { location } from "./fixture/location"
import { it } from "./lib/effect"

function provide(directory: string) {
  return Effect.provide(
    LayerNode.compile(LocationMutation.node, [
      [
        Location.node,
        Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(directory) }))),
      ],
    ]),
  )
}

function withTmp<A, E, R>(f: (directory: string) => Effect.Effect<A, E, R>) {
  return Effect.acquireRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  ).pipe(Effect.flatMap((tmp) => f(tmp.path)))
}

describe("LocationMutation", () => {
  it.live("acquires without resolving a missing Location until a filesystem target is requested", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        const mutation = yield* LocationMutation.Service
        expect(mutation.resolve).toBeFunction()
      }).pipe(provide(path.join(directory, "missing-location"))),
    ),
  )

  it.live("fails actual resolution of a missing Location and retains that cached failure", () =>
    withTmp((directory) => {
      const missing = path.join(directory, "missing-location")
      return Effect.gen(function* () {
        const mutation = yield* LocationMutation.Service
        const error = yield* Effect.flip(mutation.resolve({ path: "new.txt" }))
        expect(error).toMatchObject({ _tag: "PlatformError", reason: { _tag: "NotFound" } })
        yield* Effect.promise(() => fs.mkdir(missing))
        const retry = yield* Effect.flip(mutation.resolve({ path: "new.txt" }))
        expect(retry).toBe(error)
      }).pipe(provide(missing))
    }),
  )

  it.live("resolves an active relative existing file target", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        const targetPath = path.join(directory, "hello.txt")
        yield* Effect.promise(() => fs.writeFile(targetPath, "hello"))
        const target = yield* (yield* LocationMutation.Service).resolve({ path: "hello.txt" })

        expect(target).toMatchObject({
          canonical: yield* Effect.promise(() => fs.realpath(targetPath)),
          resource: "hello.txt",
          identity: { type: "File" },
        })
        expect(target.externalDirectory).toBeUndefined()
      }).pipe(provide(directory)),
    ),
  )

  it.live("resolves an active relative prospective file target", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        yield* Effect.promise(() => fs.mkdir(path.join(directory, "src")))
        const target = yield* (yield* LocationMutation.Service).resolve({ path: path.join("src", "new.txt") })
        const root = yield* Effect.promise(() => fs.realpath(directory))

        expect(target).toMatchObject({
          canonical: path.join(root, "src", "new.txt"),
          resource: "src/new.txt",
          identity: null,
        })
        const current = yield* (yield* LocationMutation.Service).resolve({ path: path.join("src", "new.txt") })
        expect(LocationMutation.sameTarget(target, current)).toBe(true)
        expect(LocationMutation.sameTarget({ ...target, identity: undefined }, { ...current, identity: undefined })).toBe(false)
        expect(LocationMutation.sameTarget(target, { ...current, identity: undefined })).toBe(false)
      }).pipe(provide(directory)),
    ),
  )

  test("requires lossless known physical identity, never rounded or timestamp-only identity", () => {
    // Captured NTFS directory replacement pair also pinned by the sandbox parent custody regression.
    const source = { type: "Directory" as const, dev: 1422631540n, ino: 37154696926115890n, birthtimeNs: 1794487583363679600n }
    const replacement = { ...source, ino: 37154696926115891n }
    expect(Number(source.ino)).toBe(Number(replacement.ino))
    expect(LocationMutation.sameIdentity(source, replacement)).toBe(false)
    expect(LocationMutation.sameIdentity(source, { ...source })).toBe(true)
    const later = { ...source, birthtimeNs: source.birthtimeNs + 1n }
    expect(Number(source.birthtimeNs)).toBe(Number(later.birthtimeNs))
    expect(LocationMutation.sameIdentity(source, later)).toBe(false)
    // A file can retain its nonzero native ID while Windows rename tunneling
    // changes creation time. Equal IDs do not waive the exact birth witness.
    const beforeRename = { type: "File" as const, dev: 1888613853n, ino: 1688849861676848n, birthtimeNs: 1798251535414004800n }
    const afterRename = { ...beforeRename, birthtimeNs: 1798251535413247500n }
    expect(afterRename.ino).toBe(beforeRename.ino)
    expect(LocationMutation.sameIdentity(beforeRename, afterRename)).toBe(false)
    expect(LocationMutation.sameIdentity(source, { ...source, type: "File" })).toBe(false)
    expect(LocationMutation.sameIdentity(source, { ...source, dev: source.dev + 1n })).toBe(false)
    const { ino: _ino, ...missingInode } = source
    const { birthtimeNs: _time, ...missingBirthtime } = source
    const { dev: _dev, ...missingDevice } = source
    const zeroInode = { ...source, ino: 0n }
    // Untyped runtime callers may still provide malformed objects. Exercise
    // the actual public function without widening its typed input contract.
    const compareMalformed = (left: unknown, right: unknown) => Reflect.apply(LocationMutation.sameIdentity, undefined, [left, right])
    for (const invalid of [missingInode, missingBirthtime, missingDevice, zeroInode,
      { ...source, dev: Number(source.dev) }, { ...source, ino: Number(source.ino) },
      { ...source, birthtimeNs: Number(source.birthtimeNs) }, { ...source, type: "not-a-kind" }, { ...source, type: "Unknown" }]) {
      expect(compareMalformed(invalid, invalid)).toBe(false)
      expect(compareMalformed(source, invalid)).toBe(false)
      expect(compareMalformed(invalid, source)).toBe(false)
    }
    for (const absent of [null, undefined]) {
      expect(LocationMutation.sameIdentity(absent, absent)).toBe(false)
      expect(LocationMutation.sameIdentity(source, absent)).toBe(false)
      expect(LocationMutation.sameIdentity(absent, source)).toBe(false)
    }
    const legacy = { type: "File" as const, dev: 1, ino: Option.none<number>(), birthtime: Option.some(new Date(1_000)) }
    // Compile-time proof: the old numeric/Option witness must not be accepted
    // by either parameter (widening them back to unknown fails this assignment).
    type ParametersOfComparison = Parameters<typeof LocationMutation.sameIdentity>
    const legacyAccepted: [typeof legacy extends ParametersOfComparison[0] ? true : false,
      typeof legacy extends ParametersOfComparison[1] ? true : false] = [false, false]
    expect(legacyAccepted).toEqual([false, false])
    expect(compareMalformed(legacy, { ...legacy, birthtime: Option.some(new Date(1_000)) })).toBe(false)
    expect(compareMalformed(legacy, { ...legacy, birthtime: Option.some(new Date(2_000)) })).toBe(false)
    const knownNumeric = { ...legacy, ino: Option.some(Number(source.ino)) }
    expect(compareMalformed(knownNumeric, knownNumeric)).toBe(false)
    const noIdentity = { ...legacy, birthtime: Option.none<Date>() }
    expect(compareMalformed(noIdentity, noIdentity)).toBe(false)
  })

  it.live("binds an actual same-content path replacement to distinct native identities", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        const file = path.join(directory, "approved.txt")
        const replacement = path.join(directory, "replacement.txt")
        const retained = path.join(directory, "previous.txt")
        yield* Effect.promise(async () => {
          await fs.writeFile(file, "same synthetic bytes", { flag: "wx" })
          await fs.writeFile(replacement, "same synthetic bytes", { flag: "wx" })
        })
        const mutation = yield* LocationMutation.Service
        const approved = yield* mutation.resolve({ path: "approved.txt" })
        const next = yield* mutation.resolve({ path: "replacement.txt" })
        const [rawApproved, rawNext] = yield* Effect.promise(() => Promise.all([
          fs.stat(file, { bigint: true }), fs.stat(replacement, { bigint: true }),
        ]))
        expect(rawApproved.ino).not.toBe(0n)
        expect(rawNext.ino).not.toBe(0n)
        expect([rawApproved.dev, rawApproved.ino]).not.toEqual([rawNext.dev, rawNext.ino])
        expect(approved.identity).toEqual({ type: "File", dev: rawApproved.dev, ino: rawApproved.ino, birthtimeNs: rawApproved.birthtimeNs })
        expect(next.identity).toEqual({ type: "File", dev: rawNext.dev, ino: rawNext.ino, birthtimeNs: rawNext.birthtimeNs })
        expect(LocationMutation.sameTarget(approved, yield* mutation.resolve({ path: "approved.txt" }))).toBe(true)
        yield* Effect.promise(async () => {
          await fs.rename(file, retained)
          await fs.rename(replacement, file)
        })
        const current = yield* mutation.resolve({ path: "approved.txt" })
        const previous = yield* mutation.resolve({ path: "previous.txt" })
        expect(current.canonical).toBe(approved.canonical)
        expect(current.resource).toBe(approved.resource)
        const [rawCurrent, rawPrevious] = yield* Effect.promise(() => Promise.all([
          fs.stat(file, { bigint: true }), fs.stat(retained, { bigint: true }),
        ]))
        // Rename continuity is established by the independently observed kind,
        // device and inode. NTFS can transfer a filename's creation time.
        expect(rawCurrent.isFile()).toBe(true)
        expect(rawPrevious.isFile()).toBe(true)
        expect([rawCurrent.dev, rawCurrent.ino]).toEqual([rawNext.dev, rawNext.ino])
        expect([rawPrevious.dev, rawPrevious.ino]).toEqual([rawApproved.dev, rawApproved.ino])
        // At each new observation the complete strong witness must still be exact.
        expect(current.identity).toEqual({ type: "File", dev: rawCurrent.dev, ino: rawCurrent.ino, birthtimeNs: rawCurrent.birthtimeNs })
        expect(previous.identity).toEqual({ type: "File", dev: rawPrevious.dev, ino: rawPrevious.ino, birthtimeNs: rawPrevious.birthtimeNs })
        expect(LocationMutation.sameIdentity(approved.identity, previous.identity)).toBe(rawApproved.birthtimeNs === rawPrevious.birthtimeNs)
        expect(LocationMutation.sameIdentity(next.identity, current.identity)).toBe(rawNext.birthtimeNs === rawCurrent.birthtimeNs)
        expect(LocationMutation.sameTarget(approved, current)).toBe(false)
        expect(LocationMutation.sameTarget(current, yield* mutation.resolve({ path: "approved.txt" }))).toBe(true)
      }).pipe(provide(directory)),
    ),
  )

  it.live("rejects a relative lexical escape instead of promoting it to external authority", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        const error = yield* Effect.flip((yield* LocationMutation.Service).resolve({ path: "../outside.txt" }))
        expect(error).toMatchObject({ _tag: "LocationMutation.PathError", reason: "relative_escape" })
      }).pipe(provide(directory)),
    ),
  )

  it.live.skipIf(process.platform === "win32")("rejects a prospective target below an escaping symlink ancestor", () =>
    withTmp((directory) => {
      const outside = `${directory}-outside`
      return Effect.gen(function* () {
        yield* Effect.promise(async () => {
          await fs.mkdir(outside)
          await fs.symlink(outside, path.join(directory, "escape"))
        })
        const error = yield* Effect.flip(
          (yield* LocationMutation.Service).resolve({ path: path.join("escape", "new.txt") }),
        )
        expect(error).toMatchObject({ _tag: "LocationMutation.PathError", reason: "location_escape" })
        yield* Effect.promise(() => fs.rm(outside, { recursive: true, force: true }))
      }).pipe(provide(directory))
    }),
  )

  it.live.skipIf(process.platform === "win32")("rejects a prospective target behind a dangling symlink that points outside", () =>
    withTmp((directory) => {
      const outside = `${directory}-outside`
      return Effect.gen(function* () {
        yield* Effect.promise(async () => {
          await fs.mkdir(outside)
          await fs.symlink(path.join(outside, "created.txt"), path.join(directory, "dangling.txt"))
          // A chain: the first link only dangles through the second.
          await fs.symlink("dangling.txt", path.join(directory, "chained.txt"))
        })
        const mutation = yield* LocationMutation.Service
        for (const name of ["dangling.txt", "chained.txt"]) {
          const error = yield* Effect.flip(mutation.resolve({ path: name }))
          expect(error).toMatchObject({ _tag: "LocationMutation.PathError", reason: "location_escape" })
        }
        yield* Effect.promise(() => fs.rm(outside, { recursive: true, force: true }))
      }).pipe(provide(directory))
    }),
  )

  it.live.skipIf(process.platform === "win32")("follows an in-location symlink using ordinary filesystem semantics", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        yield* Effect.promise(async () => {
          await fs.mkdir(path.join(directory, "actual"))
          await fs.symlink(path.join(directory, "actual"), path.join(directory, "linked"))
        })

        expect(yield* (yield* LocationMutation.Service).resolve({ path: "linked/new.txt" })).toMatchObject({
          canonical: path.join(yield* Effect.promise(() => fs.realpath(directory)), "actual", "new.txt"),
          resource: "actual/new.txt",
        })
      }).pipe(provide(directory)),
    ),
  )

  it.live("accepts an explicit absolute in-location target without external approval", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        const targetPath = path.join(directory, "new.txt")
        const target = yield* (yield* LocationMutation.Service).resolve({ path: targetPath })
        expect(target).toMatchObject({
          canonical: path.join(yield* Effect.promise(() => fs.realpath(directory)), "new.txt"),
          resource: "new.txt",
        })
        expect(target.externalDirectory).toBeUndefined()
      }).pipe(provide(directory)),
    ),
  )

  it.live("rejects an internal dangling directory ancestor whose physical target is outside", () =>
    withTmp((directory) =>
      withTmp((outside) =>
        Effect.gen(function* () {
          yield* Effect.promise(() =>
            fs.symlink(
              path.join(outside, "missing-parent"),
              path.join(directory, "alias"),
              process.platform === "win32" ? "junction" : "dir",
            ),
          )
          const mutation = yield* LocationMutation.Service
          const error = yield* Effect.flip(mutation.resolve({ path: path.join("alias", "nested", "new.txt") }))
          expect(error).toMatchObject({ _tag: "LocationMutation.PathError", reason: "location_escape" })
        }).pipe(provide(directory)),
      ),
    ),
  )

  it.live("allows an internal dangling directory ancestor against its canonical internal target", () =>
    withTmp((directory) =>
      Effect.gen(function* () {
        yield* Effect.promise(() =>
          fs.symlink(
            path.join(directory, "future"),
            path.join(directory, "alias"),
            process.platform === "win32" ? "junction" : "dir",
          ),
        )
        const mutation = yield* LocationMutation.Service
        const target = yield* mutation.resolve({ path: path.join("alias", "nested", "new.txt") })
        expect(target).toMatchObject({
          canonical: path.join(directory, "future", "nested", "new.txt"),
          resource: "future/nested/new.txt",
        })
        expect(target.externalDirectory).toBeUndefined()
      }).pipe(provide(directory)),
    ),
  )

  it.live("maps an explicit external dangling ancestor to its physical resource and existing approval directory", () =>
    withTmp((directory) =>
      withTmp((outside) =>
        Effect.gen(function* () {
          yield* Effect.promise(() =>
            fs.symlink(
              path.join(outside, "future"),
              path.join(outside, "alias"),
              process.platform === "win32" ? "junction" : "dir",
            ),
          )
          const mutation = yield* LocationMutation.Service
          const target = yield* mutation.resolve({ path: path.join(outside, "alias", "nested", "new.txt") })
          expect(target).toMatchObject({
            canonical: path.join(outside, "future", "nested", "new.txt"),
            resource: path.join(outside, "future", "nested", "new.txt").replaceAll("\\", "/"),
            externalDirectory: {
              directory: outside,
              resource: path.join(outside, "*").replaceAll("\\", "/"),
              save: path.join(outside, "*").replaceAll("\\", "/"),
            },
          })
        }).pipe(provide(directory)),
      ),
    ),
  )

  for (const shape of ["over-limit chain", "cycle"]) {
    it.live(`fails with a typed error for a dangling directory ancestor ${shape}`, () =>
      withTmp((directory) =>
        Effect.gen(function* () {
          const links = Array.from({ length: shape === "cycle" ? 2 : 43 }, (_, index) =>
            path.join(directory, `link-${index}`),
          )
          yield* Effect.promise(() =>
            Promise.all(
              links.map((link, index) =>
                fs.symlink(
                  links[index + 1] ?? (shape === "cycle" ? links[0] : path.join(directory, "future")),
                  link,
                  process.platform === "win32" ? "junction" : "dir",
                ),
              ),
            ),
          )
          const mutation = yield* LocationMutation.Service
          const error = yield* Effect.flip(mutation.resolve({ path: path.join(links[0], "nested", "new.txt") }))
          expect(["LocationMutation.PathError", "PlatformError", "FileSystemError"]).toContain(error._tag)
          if (error._tag === "LocationMutation.PathError") expect(error.reason).toBe("symlink_limit")
        }).pipe(provide(directory)),
      ),
    )
  }

  it.live("requires external-directory authorization for an explicit external absolute target", () =>
    withTmp((directory) =>
      withTmp((outside) =>
        Effect.gen(function* () {
          const targetPath = path.join(outside, "new.txt")
          const target = yield* (yield* LocationMutation.Service).resolve({ path: targetPath })
          const root = yield* Effect.promise(() => fs.realpath(outside))
          expect(target).toMatchObject({
            canonical: path.join(root, "new.txt"),
            resource: path.join(root, "new.txt").replaceAll("\\", "/"),
          })
          expect(target.externalDirectory).toMatchObject({
            directory: root,
            resource: path.join(root, "*").replaceAll("\\", "/"),
          })
        }).pipe(provide(directory)),
      ),
    ),
  )

  it.live("resolves an existing external file target", () =>
    withTmp((directory) =>
      withTmp((outside) =>
        Effect.gen(function* () {
          const targetPath = path.join(outside, "existing.txt")
          yield* Effect.promise(() => fs.writeFile(targetPath, "existing"))
          const target = yield* (yield* LocationMutation.Service).resolve({ path: targetPath })
          const root = yield* Effect.promise(() => fs.realpath(outside))
          expect(target).toMatchObject({ canonical: path.join(root, "existing.txt") })
          expect(target.externalDirectory?.directory).toBe(root)
        }).pipe(provide(directory)),
      ),
    ),
  )

  it.live("anchors prospective external descendants at their stable existing directory", () =>
    withTmp((directory) =>
      withTmp((outside) =>
        Effect.gen(function* () {
          const targetPath = path.join(outside, "new", "nested", "file.txt")
          const target = yield* (yield* LocationMutation.Service).resolve({ path: targetPath })
          const root = yield* Effect.promise(() => fs.realpath(outside))
          expect(target.externalDirectory).toMatchObject({
            directory: root,
            resource: path.join(root, "*").replaceAll("\\", "/"),
          })
        }).pipe(provide(directory)),
      ),
    ),
  )

  test("ignores unknown mutation input fields", () => {
    expect(Object.keys(LocationMutation.ResolveInput.fields)).toEqual(["path", "kind"])
    expect(Schema.decodeUnknownSync(LocationMutation.ResolveInput)({ path: "README.md", reference: "docs" })).toEqual({
      path: "README.md",
    })
  })
})

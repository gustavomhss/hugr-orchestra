import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { Effect, Layer, type Scope } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { GitCli } from "@orchestra/core/git-cli"
import { FSUtil } from "@orchestra/core/fs-util"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { ReviewEngagementSourceV2 } from "../src/v2/workflow/review-engagement-source"
import { ReviewEngagementRuntimeV2 } from "../src/v2/tools/review-engagement-runtime"
import { ReviewEngagementEvidenceV2 } from "../src/v2/workflow/review-engagement-evidence"
import { worktree } from "./fixture/v2-governance"

const gitLayer = AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>
const filesystemLayer = AppNodeBuilder.build(FSUtil.node)
const oversize = 4 * 1024 * 1024 + 1

test("region read returns immutable blob text oid and sha256 despite dirty bytes", () =>
  run((directory, cli, git) => Effect.gen(function* () {
    const bytes = Buffer.from("a\r\nb\n")
    yield* stage(directory, git, "note.txt", bytes)
    yield* git("commit", "-q", "-m", "note")
    const oid = yield* git("rev-parse", "HEAD:note.txt")
    const prepared = manifest(yield* git("rev-parse", "HEAD"), "note.txt", oid, bytes.length)
    const region = yield* ReviewEngagementSourceV2.read(cli, { worktree: directory, prepared, path: "note.txt", startLine: 1, endLine: 2 })
    expect(region).toEqual({ path: "note.txt", oid, sha256: createHash("sha256").update(bytes).digest("hex"), startLine: 1, endLine: 2, text: "a\r\nb" })
    yield* write(directory, "note.txt", "dirty\n")
    const again = yield* ReviewEngagementSourceV2.read(cli, { worktree: directory, prepared, path: "note.txt", startLine: 1, endLine: 1 })
    expect(again.text).toBe("a\r")
    expect(again.oid).toBe(oid)
    expect(again.sha256).toBe(region.sha256)
  })),
)

test("region bounds membership whitespace binary encoding and oversize refuse", () =>
  run((directory, cli, git) => Effect.gen(function* () {
    const note = Buffer.from("alpha\nbeta\n")
    const blank = Buffer.from(" \n\t\n")
    const binary = Buffer.from([0x61, 0x00, 0x62])
    const weird = Buffer.from([0xff, 0xfe])
    const huge = Buffer.alloc(oversize, 0x61)
    for (const [file, text] of [["note.txt", note], ["blank.txt", blank], ["bin.txt", binary], ["weird.txt", weird], ["huge.txt", huge]] as const) yield* stage(directory, git, file, text)
    yield* git("commit", "-q", "-m", "reads")
    const files = [yield* identity(git, "note.txt", "100644"), yield* identity(git, "blank.txt", "100644"), yield* identity(git, "bin.txt", "100644"), yield* identity(git, "weird.txt", "100644"), yield* identity(git, "huge.txt", "100644")]
    const prepared = { revision: "HEAD", commit: yield* git("rev-parse", "HEAD"), sha256: "ab".repeat(32), files, notExamined: [] }
    const cases: ReadonlyArray<readonly [string, string, number, number]> = [
      ["engagement-region", "other.txt", 1, 1], ["engagement-region", "note.txt", 0, 1],
      ["engagement-region", "note.txt", 2, 1], ["engagement-region", "note.txt", 1, 401],
      ["engagement-region", "note.txt", 3, 3], ["engagement-region", "blank.txt", 1, 2],
      ["engagement-encoding", "bin.txt", 1, 1], ["engagement-encoding", "weird.txt", 1, 1],
      ["engagement-blob", "huge.txt", 1, 1],
    ]
    for (const [code, file, startLine, endLine] of cases) expect(yield* refused(ReviewEngagementSourceV2.read(cli, { worktree: directory, prepared, path: file, startLine, endLine }))).toBe(code)
  })),
)

test("same-length cat-file bytes that miss the object id refuse", () =>
  run((directory, cli, git) => Effect.gen(function* () {
    const bytes = Buffer.from("alpha\n")
    yield* stage(directory, git, "note.txt", bytes)
    yield* git("commit", "-q", "-m", "blob")
    const prepared = manifest(yield* git("rev-parse", "HEAD"), "note.txt", yield* git("rev-parse", "HEAD:note.txt"), bytes.length)
    const flipped = wrap(cli, (args, opts) => cli.run(args, opts).pipe(Effect.map((result) => {
      if (!args.includes("cat-file") || result.stdout.length === 0) return result
      const stdout = Buffer.from(result.stdout)
      stdout[0] = stdout[0] ^ 0xff
      return { ...result, stdout }
    })))
    expect(yield* refused(ReviewEngagementSourceV2.read(flipped, { worktree: directory, prepared, path: "note.txt", startLine: 1, endLine: 1 }))).toBe("engagement-blob")
  })),
)

test("git runs set GIT_NO_REPLACE_OBJECTS", () =>
  run((directory, cli, git) => Effect.gen(function* () {
    yield* stage(directory, git, "a.ts", "a\n")
    yield* git("commit", "-q", "-m", "flag")
    const seen: string[] = []
    const watching = wrap(cli, (args, opts) => {
      seen.push([opts.env?.GIT_NO_REPLACE_OBJECTS ?? "unset", opts.env?.GIT_NO_LAZY_FETCH ?? "unset", opts.env?.GIT_ALLOW_PROTOCOL ?? "unset"].join(":"))
      return cli.run(args, opts)
    })
    const prepared = yield* ReviewEngagementEvidenceV2.prepare(watching, { worktree: directory })
    expect(prepared.commit).toBe(yield* git("rev-parse", "HEAD"))
    yield* ReviewEngagementSourceV2.read(watching, { worktree: directory, prepared, path: "a.ts", startLine: 1, endLine: 1 })
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((value) => value === "1:1:")).toBe(true)
  })),
)

test("SHA256 object format returns verified immutable blob regions", () =>
  run((directory, cli, git) => Effect.gen(function* () {
    yield* stage(directory, git, "a.ts", "sha256\n")
    yield* git("commit", "-q", "-m", "sha256")
    const oid = yield* git("rev-parse", "HEAD:a.ts")
    expect(oid).toMatch(/^[0-9a-f]{64}$/)
    const prepared = manifest(yield* git("rev-parse", "HEAD"), "a.ts", oid, 7)
    const region = yield* ReviewEngagementSourceV2.read(cli, { worktree: directory, prepared, path: "a.ts", startLine: 1, endLine: 1 })
    expect(region.text).toBe("sha256")
    expect(region.oid).toBe(oid)
  }), true),
)

test("repository engagement survives a new commit but refuses a same-path physical Git directory replacement", () =>
  run((directory, cli, git) => Effect.gen(function* () {
    const filesystem = yield* FSUtil.Service
    yield* stage(directory, git, "note.txt", "original\n")
    yield* git("commit", "-q", "-m", "first")
    const first = yield* git("rev-parse", "HEAD")
    const admitted = yield* ReviewEngagementRuntimeV2.repository(cli, filesystem, directory)
    expect(admitted.worktree).toBe(yield* filesystem.realPath(directory))
    expect(yield* admitted.active).toBeUndefined()

    // The historical review is bound to the actual checkout, not a mutable HEAD.
    yield* stage(directory, git, "note.txt", "next\n")
    yield* git("commit", "-q", "-m", "next")
    const head = yield* git("rev-parse", "HEAD")
    expect(head).not.toBe(first)
    expect(yield* admitted.active).toBeUndefined()
    const gitPlacement = ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir", "--git-path", "objects"]
    const placement = yield* git(...gitPlacement)
    const blob = yield* git("cat-file", "-p", "HEAD:note.txt")
    const source = path.join(directory, ".git")
    const replacement = path.join(directory, ".git-replacement")
    const retained = path.join(directory, ".git-retained")
    yield* Effect.promise(() => fs.cp(source, replacement, { recursive: true, force: false, errorOnExist: true }))
    const [original, copy] = yield* Effect.promise(() => Promise.all([
      fs.stat(source, { bigint: true }), fs.stat(replacement, { bigint: true }),
    ]))
    expect(original.isDirectory()).toBe(true)
    expect(copy.isDirectory()).toBe(true)
    expect(original.ino).not.toBe(0n)
    expect(copy.ino).not.toBe(0n)
    expect([copy.dev, copy.ino]).not.toEqual([original.dev, original.ino])
    const coordinates = (info: typeof original) => [info.dev, info.ino]
    yield* Effect.acquireUseRelease(
      Effect.promise(async () => {
        await fs.rename(source, retained)
        try { await fs.rename(replacement, source) }
        catch (error) { await fs.rename(retained, source); throw error }
      }),
      () => Effect.gen(function* () {
        const current = yield* Effect.promise(() => fs.stat(source, { bigint: true }))
        expect(current.isDirectory()).toBe(true)
        expect(coordinates(current)).toEqual(coordinates(copy))
        // Both Git graph and canonical placement remain valid at the exact
        // old paths. Only the physical directory has been replaced.
        expect(yield* git(...gitPlacement)).toBe(placement)
        expect(yield* git("rev-parse", "HEAD")).toBe(head)
        expect(yield* git("cat-file", "-p", "HEAD:note.txt")).toBe(blob)
        expect(yield* refused(admitted.active)).toBe("engagement-placement-changed")
      }),
      () => Effect.promise(async () => {
        await fs.rm(source, { recursive: true, force: true })
        await fs.rename(retained, source)
      }),
    )
    const restored = yield* Effect.promise(() => fs.stat(source, { bigint: true }))
    expect(restored.isDirectory()).toBe(true)
    expect(coordinates(restored)).toEqual(coordinates(original))
    expect(yield* git("rev-parse", "HEAD")).toBe(head)
    const fresh = yield* ReviewEngagementRuntimeV2.repository(cli, filesystem, directory)
    expect(fresh.worktree).toBe(admitted.worktree)
    expect(yield* fresh.active).toBeUndefined()
  }).pipe(Effect.provide(filesystemLayer))),
)

test("repository engagement refuses invalid zero or unavailable native directory witnesses at capture and recheck", () =>
  run((directory, cli, git) => Effect.gen(function* () {
    const filesystem = yield* FSUtil.Service
    yield* stage(directory, git, "note.txt", "native witness\n")
    yield* git("commit", "-q", "-m", "witness")
    const source = yield* filesystem.realPath(path.join(directory, ".git"))
    const actual = yield* filesystem.physicalIdentity(source)
    expect(actual.type).toBe("Directory")
    expect(actual.ino).not.toBe(0n)
    let mode: "valid" | "kind" | "zero" | "unavailable" = "valid"
    let faults = 0
    const observed = FSUtil.Service.of({
      ...filesystem,
      physicalIdentity: (entry) => Effect.suspend(() => {
        const fault = mode
        if (entry !== source || fault === "valid") return filesystem.physicalIdentity(entry)
        faults++
        if (fault === "unavailable")
          return Effect.fail(new FSUtil.FileSystemError({ method: "physicalIdentity", cause: new Error("fixture native witness unavailable") }))
        return filesystem.physicalIdentity(entry).pipe(Effect.map((identity): FSUtil.PhysicalIdentity =>
          fault === "zero" ? { ...identity, ino: 0n } : { ...identity, type: "File" }))
      }),
    })
    const admitted = yield* ReviewEngagementRuntimeV2.repository(cli, observed, directory)
    expect(yield* admitted.active).toBeUndefined()
    expect(faults).toBe(0)
    for (const invalid of ["kind", "zero", "unavailable"] as const) {
      mode = invalid
      const before = faults
      expect(yield* refused(admitted.active)).toBe("engagement-placement-changed")
      expect(faults).toBeGreaterThan(before)
      const afterRecheck = faults
      expect(yield* refused(ReviewEngagementRuntimeV2.repository(cli, observed, directory))).toBe("engagement-placement-changed")
      expect(faults).toBeGreaterThan(afterRecheck)
      mode = "valid"
      expect(yield* admitted.active).toBeUndefined()
      expect(yield* filesystem.physicalIdentity(source)).toEqual(actual)
    }
  }).pipe(Effect.provide(filesystemLayer))),
)

const run = <A>(body: (directory: string, cli: GitCli.Interface, git: (...args: string[]) => Effect.Effect<string>) => Effect.Effect<A, unknown, GitCli.Service | Scope.Scope>, sha256 = false) =>
  Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const directory = yield* worktree
    const cli = yield* GitCli.Service
    const git = (...args: string[]) => cli.run(["-c", "user.email=review@example.com", "-c", "user.name=Review", "-c", "commit.gpgsign=false", ...args], { cwd: directory }).pipe(Effect.flatMap((result) => result.exitCode === 0 ? Effect.succeed(result.stdout.toString("utf8").trim()) : Effect.die(new Error(`git ${args.join(" ")}`))))
    yield* git("init", "-q", "-b", "base", ...(sha256 ? ["--object-format=sha256"] : []))
    return yield* body(directory, cli, git)
  }).pipe(Effect.provide(gitLayer))))

const refused = <A>(effect: Effect.Effect<A, { metadata?: { reason?: unknown } }>) =>
  effect.pipe(Effect.match({
    onFailure: (error) => { const value = error.metadata?.reason; if (typeof value !== "string") throw new Error("expected error has no reason"); return value },
    onSuccess: () => "unexpected-success",
  }))

const write = (directory: string, file: string, text: string | Uint8Array) => Effect.promise(async () => { await fs.mkdir(path.dirname(path.join(directory, file)), { recursive: true }); await fs.writeFile(path.join(directory, file), text) })
const stage = (directory: string, git: (...args: string[]) => Effect.Effect<string>, file: string, text: string | Uint8Array) => Effect.gen(function* () { yield* write(directory, file, text); yield* git("add", "--", file) })
const identity = (git: (...args: string[]) => Effect.Effect<string>, file: string, mode: "100644" | "100755") => Effect.gen(function* () {
  expect((yield* git("ls-tree", "HEAD", "--", file)).startsWith(`${mode} blob `)).toBe(true)
  return { path: file, oid: yield* git("rev-parse", `HEAD:${file}`), mode, size: Number(yield* git("cat-file", "-s", `HEAD:${file}`)) }
})
const manifest = (commit: string, file: string, oid: string, size: number): ReviewEngagementEvidenceV2.Prepared => ({ revision: "HEAD", commit, sha256: "ab".repeat(32), files: [{ path: file, oid, mode: "100644", size }], notExamined: [] })
const wrap = (cli: GitCli.Interface, run: GitCli.Interface["run"]): GitCli.Interface => ({ ...cli, run })

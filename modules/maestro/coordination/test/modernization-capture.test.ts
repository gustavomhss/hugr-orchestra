import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import { Effect, Layer, type Scope } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { GitCli } from "@orchestra/core/git-cli"
import { Tool } from "@orchestra/core/tool/tool"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { ModernizationCapture } from "../src/modernization/capture"
import { ModernizationAssessment } from "../src/modernization/assessment"
import { modernization } from "./fixture/modernization"
import { worktree } from "./fixture/v2-governance"

const gitLayer = AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>
const posix = test.skipIf(process.platform === "win32")

posix("native acquisition binds committed HEAD and bounded original evidence bytes", () => run((directory, cli, git, fixture) => Effect.gen(function* () {
  yield* write(directory, "modern.ts", "uncommitted source is not the asserted target\n")
  const requested: string[] = []
  const result = yield* ModernizationCapture.read({ git: cli, root: directory, manifest: "evidence/manifest.json",
    authorize: (file) => Effect.sync(() => { requested.push(file) }),
  })
  expect(result.status).toBe("consistent")
  expect(result.targetSHA).toBe(yield* git("rev-parse", "HEAD"))
  expect(result.targetSHA).toBe(fixture.manifest.target.commit)
  expect(result.manifestSHA256).toBe(ModernizationAssessment.hash(JSON.stringify(fixture.manifest)))
  expect(result.executionProvenance).toBe("unverified")
  expect(requested).toContain(path.join(directory, "evidence/manifest.json"))
  expect(requested).toContain(path.join(directory, "total.test.ts"))
  expect(requested).toContain(path.join(directory, "evidence/canary.xml"))
})))

posix("native acquisition reports missing and symlink artifacts without following them", () => run((directory, cli) => Effect.gen(function* () {
  yield* Effect.promise(() => fs.rm(path.join(directory, "evidence/legacy-1.json")))
  yield* Effect.promise(() => fs.rm(path.join(directory, "evidence/modern-1.json")))
  yield* Effect.promise(() => fs.symlink(path.join(directory, "legacy.ts"), path.join(directory, "evidence/modern-1.json")))
  const result = yield* ModernizationCapture.read({ git: cli, root: directory, manifest: "evidence/manifest.json", authorize: () => Effect.void })
  expect(result.status).toBe("contradictory")
  expect(result.findings).toContainEqual({ severity: "incomplete", item: "evidence/legacy-1.json", reason: "artifact-missing" })
  expect(result.findings).toContainEqual({ severity: "contradictory", item: "evidence/modern-1.json", reason: "artifact-symlink" })
})))

posix("manifest traversal and symlink paths are refused at the native boundary", () => run((directory, cli) => Effect.gen(function* () {
  const reads: string[] = []
  const authorize = (file: string) => Effect.sync(() => { reads.push(file) })
  expect(yield* refused(ModernizationCapture.read({ git: cli, root: directory, manifest: "../outside.json", authorize }))).toBe("manifest-path-invalid")
  expect(reads).toEqual([])
  yield* Effect.promise(() => fs.symlink(path.join(directory, "evidence"), path.join(directory, "alias")))
  expect(yield* refused(ModernizationCapture.read({ git: cli, root: directory, manifest: "alias/manifest.json", authorize }))).toBe("manifest-symlink")
})))

posix("permissions are enforced before evidence acquisition and byte budgets before artifact reads", () => run((directory, cli, git, fixture) => Effect.gen(function* () {
  const denied = new Tool.Failure({ message: "denied", metadata: { reason: "permission-denied" } })
  expect(yield* refused(ModernizationCapture.read({ git: cli, root: directory, manifest: "evidence/manifest.json", authorize: () => Effect.fail(denied) }))).toBe("permission-denied")
  for (const item of fixture.manifest.cases) {
    item.legacy = { ...item.legacy, bytes: 4 * 1024 * 1024 }
    item.modern = { ...item.modern, bytes: 4 * 1024 * 1024 }
  }
  yield* write(directory, "evidence/manifest.json", JSON.stringify(fixture.manifest))
  const reads: string[] = []
  expect(yield* refused(ModernizationCapture.read({ git: cli, root: directory, manifest: "evidence/manifest.json",
    authorize: (file) => Effect.sync(() => { reads.push(file) }),
  }))).toBe("artifact-byte-limit")
  expect(reads).toEqual([path.join(directory, "evidence/manifest.json")])
})))

posix("a stale target label is contradictory and moving HEAD during capture refuses a verdict", () => run((directory, cli, git, fixture) => Effect.gen(function* () {
  fixture.manifest.target.commit = fixture.manifest.baseline.commit
  yield* write(directory, "evidence/manifest.json", JSON.stringify(fixture.manifest))
  const stale = yield* ModernizationCapture.read({ git: cli, root: directory, manifest: "evidence/manifest.json", authorize: () => Effect.void })
  expect(stale.status).toBe("contradictory")
  expect(stale.findings).toContainEqual({ severity: "contradictory", item: "target", reason: "source-sha-mismatch" })
  fixture.manifest.target.commit = yield* git("rev-parse", "HEAD")
  yield* write(directory, "evidence/manifest.json", JSON.stringify(fixture.manifest))
  expect(yield* refused(ModernizationCapture.read({ git: cli, root: directory, manifest: "evidence/manifest.json",
    authorize: (file) => Effect.gen(function* () {
      if (file !== path.join(directory, "evidence/input-0.json")) return
      yield* write(directory, "new.ts", "changed\n")
      yield* git("add", "--", "new.ts")
      yield* git("commit", "-q", "-m", "advance")
    }),
  }))).toBe("engagement-ref-moved")
})))

test.skipIf(process.platform !== "win32")("unsupported no-follow capture is explicit instead of weaker filesystem access", () => run((directory, cli) => Effect.gen(function* () {
  expect(yield* refused(ModernizationCapture.read({ git: cli, root: directory, manifest: "evidence/manifest.json", authorize: () => Effect.void }))).toBe("manifest-nofollow-unavailable")
})))

const run = <A>(body: (directory: string, cli: GitCli.Interface, git: (...args: string[]) => Effect.Effect<string>, fixture: ReturnType<typeof modernization>) => Effect.Effect<A, unknown, GitCli.Service | Scope.Scope>) =>
  Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const directory = yield* worktree
    const cli = yield* GitCli.Service
    const git = (...args: string[]) => cli.run(["-c", "user.email=review@example.com", "-c", "user.name=Review", "-c", "commit.gpgsign=false", ...args], { cwd: directory }).pipe(Effect.flatMap((result) =>
      result.exitCode === 0 ? Effect.succeed(result.stdout.toString("utf8").trim()) : Effect.die(new Error(`git ${args.join(" ")}`))))
    yield* git("init", "-q", "-b", "base")
    const fixture = modernization()
    for (const [file, bytes] of fixture.captured.baseline.files) yield* write(directory, file, bytes)
    yield* git("add", "--", ...fixture.captured.baseline.files.keys())
    yield* git("commit", "-q", "-m", "baseline")
    fixture.manifest.baseline.commit = yield* git("rev-parse", "HEAD")
    for (const [file, bytes] of fixture.captured.target.files) yield* write(directory, file, bytes)
    yield* git("add", "--", ...fixture.captured.target.files.keys())
    yield* git("commit", "-q", "-m", "target")
    fixture.manifest.target.commit = yield* git("rev-parse", "HEAD")
    fixture.manifest.suites[0]!.sourceSHA = fixture.manifest.target.commit
    fixture.manifest.canaries[0]!.sourceSHA = fixture.manifest.target.commit
    for (const [file, captured] of fixture.artifacts) if ("bytes" in captured) yield* write(directory, file, captured.bytes)
    yield* write(directory, "evidence/manifest.json", JSON.stringify(fixture.manifest))
    return yield* body(directory, cli, git, fixture)
  }).pipe(Effect.provide(gitLayer))))

const write = (directory: string, file: string, bytes: string | Uint8Array) => Effect.promise(async () => {
  await fs.mkdir(path.dirname(path.join(directory, file)), { recursive: true })
  await fs.writeFile(path.join(directory, file), bytes)
})
const refused = <A>(effect: Effect.Effect<A, Tool.Failure>) => effect.pipe(Effect.match({
  onFailure: (error) => error.metadata?.reason,
  onSuccess: () => "unexpected-success",
}))

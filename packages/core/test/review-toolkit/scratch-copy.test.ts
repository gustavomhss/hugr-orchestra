import { expect } from "bun:test"
import path from "path"
import { existsSync } from "fs"
import { chmod, lstat, mkdir, readdir, readFile, readlink, symlink, writeFile } from "fs/promises"
import { Effect, Exit } from "effect"
import { LayerNode } from "../../src/effect/layer-node"
import { FSUtil } from "../../src/fs-util"
import { AppProcess } from "../../src/process"
import { ResearchProcess } from "../../src/research-toolkit/process"
import { ProbeSnapshot } from "../../src/research-toolkit/probe/snapshot"
import { ReviewScratch } from "../../src/review-toolkit/scratch-copy"
import { Writer, writeSnapshot } from "../../src/review-toolkit/snapshot-mutation"
import { testEffect } from "../lib/effect"
import { expectSpawn } from "../fixture/omni-expect"
import { git } from "../fixture/git"
import { tmpdir } from "../fixture/tmpdir"

const it = testEffect(LayerNode.compile(LayerNode.group([AppProcess.node])))

const BASE = "export const limit = 1\nexport const name = \"base\"\n"
const HEAD = "export const limit = 2\nexport const name = \"base\"\n"
const DIRTY = "export const limit = 3\nexport const name = \"base\"\n"

/** Base commit, head commit, then a dirty edit, an untracked file, an ignored dependency and a link leaving the tree. */
const repo = Effect.acquireRelease(Effect.promise(async () => {
  const dir = await tmpdir()
  const root = path.join(dir.path, "repo")
  await mkdir(path.join(root, "src"), { recursive: true })
  await mkdir(path.join(dir.path, "outside"))
  await writeFile(path.join(dir.path, "outside", "secret.txt"), "outside\n")
  await git(root, "init", "-q")
  await git(root, "config", "user.email", "scratch@example.com")
  await git(root, "config", "user.name", "Scratch")
  await writeFile(path.join(root, ".gitignore"), "node_modules\n")
  await writeFile(path.join(root, "package.json"), "{}\n")
  await writeFile(path.join(root, "src", "a.ts"), BASE)
  await git(root, "add", ".")
  await git(root, "commit", "-q", "-m", "base")
  await writeFile(path.join(root, "src", "a.ts"), HEAD)
  await symlink(path.join(dir.path, "outside"), path.join(root, "escape"))
  await git(root, "add", ".")
  await git(root, "commit", "-q", "-m", "head")
  await writeFile(path.join(root, "src", "a.ts"), DIRTY)
  await writeFile(path.join(root, "src", "new.ts"), "export {}\n")
  await mkdir(path.join(root, "node_modules", "dep"), { recursive: true })
  await writeFile(path.join(root, "node_modules", "dep", "index.js"), "module.exports = 1\n")
  return { dir, root }
}), (fixture) => Effect.promise(() => fixture.dir[Symbol.asyncDispose]()))

/** Every entry under the worktree but .git, with its bytes or link target. */
async function image(root: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(path.join(root, prefix), { withFileTypes: true })
  const nested = await Promise.all(entries.filter((entry) => entry.name !== ".git").map(async (entry) => {
    const relative = path.join(prefix, entry.name)
    if (entry.isSymbolicLink()) return [`${relative} -> ${await readlink(path.join(root, relative))}`]
    if (entry.isDirectory()) return [`${relative}/`, ...await image(root, relative)]
    return [`${relative}: ${(await readFile(path.join(root, relative))).toString("base64")}`]
  }))
  return nested.flat().sort()
}

it.live("base and head copies hold their trees, a hunk reverts only in the copy, and the worktree stays byte-identical", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const before = yield* Effect.promise(() => image(fixture.root))
    const copies = yield* Effect.scoped(Effect.gen(function* () {
      const base = yield* ReviewScratch.create({ worktree: fixture.root, revision: "HEAD~1" })
      const head = yield* ReviewScratch.create({ worktree: fixture.root, tree: true })
      expect(base.kind).toBe("commit")
      expect(base.revision).toMatch(/^[0-9a-f]{40}$/)
      expect(head.kind).toBe("worktree")
      expect(base.scratch).not.toBe(head.scratch)
      expect(yield* Effect.promise(() => readFile(path.join(base.root, "src", "a.ts"), "utf8"))).toBe(BASE)
      expect(yield* Effect.promise(() => readFile(path.join(head.root, "src", "a.ts"), "utf8"))).toBe(DIRTY)
      expect(existsSync(path.join(head.root, "src", "new.ts"))).toBe(true)
      expect(existsSync(path.join(base.root, "src", "new.ts"))).toBe(false)

      // The digest follows the tree's content: a second copy of the same tree matches, a different tree does not.
      expect(head.digest).toMatch(/^[0-9a-f]{64}$/)
      expect(base.digest).not.toBe(head.digest)
      expect((yield* ReviewScratch.create({ worktree: fixture.root, tree: true })).digest).toBe(head.digest)
      expect((yield* ReviewScratch.create({ worktree: fixture.root, revision: "HEAD" })).digest).not.toBe(head.digest)

      yield* ReviewScratch.revert(head, { path: "src/a.ts", line: 1, current: ["export const limit = 3"], original: ["export const limit = 1"] })
      expect(yield* Effect.promise(() => readFile(path.join(head.root, "src", "a.ts"), "utf8"))).toBe(BASE)
      const mismatch = yield* ReviewScratch.revert(head, { path: "src/a.ts", line: 1, current: ["export const limit = 3"], original: [] }).pipe(Effect.flip)
      expect(mismatch.reason).toBe("scratch-hunk-mismatch: src/a.ts:1")
      expect(yield* Effect.promise(() => readFile(path.join(fixture.root, "src", "a.ts"), "utf8"))).toBe(DIRTY)
      return [base, head]
    }))
    expect(yield* Effect.promise(() => image(fixture.root))).toEqual(before)
    copies.forEach((copy) => expect(existsSync(copy.scratch)).toBe(false))
  }), 120_000,
)

it.live("a path that leaves the copy, lexically or through a link, is refused", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    yield* Effect.scoped(Effect.gen(function* () {
      const head = yield* ReviewScratch.create({ worktree: fixture.root, tree: true })
      expect(yield* ReviewScratch.resolve(head, "src/a.ts")).toBe(path.join(head.root, "src", "a.ts"))
      expect(yield* ReviewScratch.resolve(head, "src/missing/new.test.ts")).toBe(path.join(head.root, "src", "missing", "new.test.ts"))
      // The dependency link points at the original worktree; the tracked link points outside the repository.
      expect(existsSync(path.join(head.root, "node_modules", "dep", "index.js"))).toBe(true)
      const refused = ["../outside/secret.txt", "/etc/passwd", "node_modules/dep/index.js", "escape/secret.txt", "escape/new.txt", "src/\0a.ts"]
      yield* Effect.forEach(refused, (file) => Effect.gen(function* () {
        const error = yield* ReviewScratch.resolve(head, file).pipe(Effect.flip)
        expect(error.reason).toBe(`scratch-path-outside: ${file}`)
      }))
      const written = yield* ReviewScratch.revert(head, { path: "node_modules/dep/index.js", line: 1, current: ["module.exports = 1"], original: ["module.exports = 2"] }).pipe(Effect.flip)
      expect(written.reason).toBe("scratch-path-outside: node_modules/dep/index.js")
    }))
    expect(yield* Effect.promise(() => readFile(path.join(fixture.root, "node_modules", "dep", "index.js"), "utf8"))).toBe("module.exports = 1\n")
  }), 120_000,
)

it.live("the copy is removed when the review scope ends, also when the review fails", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const seen: string[] = []
    const exit = yield* Effect.exit(Effect.scoped(Effect.gen(function* () {
      const head = yield* ReviewScratch.create({ worktree: fixture.root, tree: true })
      seen.push(head.scratch)
      expect(existsSync(head.root)).toBe(true)
      return yield* Effect.fail("review failed")
    })))
    expect(Exit.isFailure(exit)).toBe(true)
    expect(seen.map((scratch) => existsSync(scratch))).toEqual([false])
  }), 120_000,
)

it.live("a Git tree revision copies staged bytes absent from HEAD, not subsequent working-tree edits", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const file = process.platform === "win32" ? "src/ spaced name.bin" : "src/ spaced\tname.bin "
    const bytes = Buffer.from([0, 255, 128, 10, 13, 0])
    yield* Effect.promise(() => writeFile(path.join(fixture.root, file), bytes))
    yield* ResearchProcess.git(fixture.root, ["add", "--", "src/a.ts", "src/new.ts", file])
    const tree = (yield* ResearchProcess.git(fixture.root, ["write-tree"])).toString("utf8").trim()
    expect((yield* ResearchProcess.git(fixture.root, ["show", "HEAD:src/a.ts"])).toString("utf8")).toBe(HEAD)
    yield* Effect.promise(async () => {
      await writeFile(path.join(fixture.root, "src/a.ts"), "later working-tree edit\n")
      await writeFile(path.join(fixture.root, file), "later binary edit\n")
    })
    const before = yield* Effect.promise(() => image(fixture.root))
    const status = yield* ResearchProcess.git(fixture.root, ["status", "--porcelain=v1", "-z"])
    const copied = yield* Effect.scoped(Effect.gen(function* () {
      const copy = yield* ReviewScratch.create({ worktree: fixture.root, revision: tree })
      expect(copy.revision).toBe(tree)
      expect(yield* Effect.promise(() => readFile(path.join(copy.root, "src/a.ts"), "utf8"))).toBe(DIRTY)
      expect(yield* Effect.promise(() => readFile(path.join(copy.root, "src/new.ts"), "utf8"))).toBe("export {}\n")
      expect(yield* Effect.promise(() => readFile(path.join(copy.root, file)))).toEqual(bytes)
      return copy
    }))
    expect(existsSync(copied.scratch)).toBe(false)
    expect(yield* Effect.promise(() => image(fixture.root))).toEqual(before)
    expect(yield* ResearchProcess.git(fixture.root, ["status", "--porcelain=v1", "-z"])).toEqual(status)
  }), 120_000,
)

it.live("revision copies ignore archive attributes and preserve literal export-ignore and export-subst blobs", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const literal = "$Format:%H$\n$Format:%(describe)$\n"
    yield* Effect.promise(async () => {
      await writeFile(path.join(fixture.root, ".gitattributes"), "src/a.ts export-ignore\nliteral.txt export-subst\n")
      await writeFile(path.join(fixture.root, "literal.txt"), literal)
    })
    yield* ResearchProcess.git(fixture.root, ["add", "--", ".gitattributes", "literal.txt", "src/a.ts"])
    yield* ResearchProcess.git(fixture.root, ["commit", "-q", "-m", "archive attributes"])
    const revision = (yield* ResearchProcess.git(fixture.root, ["rev-parse", "HEAD"])).toString("utf8").trim()
    const before = yield* Effect.promise(() => image(fixture.root))
    yield* Effect.scoped(Effect.gen(function* () {
      const copy = yield* ReviewScratch.create({ worktree: fixture.root, revision })
      expect(yield* Effect.promise(() => readFile(path.join(copy.root, "src/a.ts"), "utf8"))).toBe(DIRTY)
      expect(yield* Effect.promise(() => readFile(path.join(copy.root, "literal.txt"), "utf8"))).toBe(literal)
    }))
    expect(yield* Effect.promise(() => image(fixture.root))).toEqual(before)
  }), 120_000,
)

it.live("an unknown revision fails without a worktree fallback and closes the review's scratch scope", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const before = yield* Effect.promise(() => image(fixture.root))
    const seen: string[] = []
    const error = yield* Effect.scoped(Effect.gen(function* () {
      const copy = yield* ReviewScratch.create({ worktree: fixture.root, revision: "HEAD" })
      seen.push(copy.scratch)
      return yield* ReviewScratch.create({ worktree: fixture.root, revision: "missing-review-revision" })
    })).pipe(Effect.flip)
    expect(error.reason).toBe("snapshot-revision-unknown: missing-review-revision")
    expect(seen.map((scratch) => existsSync(scratch))).toEqual([false])
    expect(yield* Effect.promise(() => image(fixture.root))).toEqual(before)
  }), 120_000,
)

it.live("literal tree copies preserve executable modes and symlink text without following the link", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    yield* Effect.promise(async () => {
      await writeFile(path.join(fixture.root, "run.sh"), "#!/bin/sh\nexit 0\n")
      await chmod(path.join(fixture.root, "run.sh"), 0o755)
    })
    yield* ResearchProcess.git(fixture.root, ["add", "--", "run.sh"])
    yield* ResearchProcess.git(fixture.root, ["update-index", "--chmod=+x", "--", "run.sh"])
    const tree = (yield* ResearchProcess.git(fixture.root, ["write-tree"])).toString("utf8").trim()
    const before = yield* Effect.promise(() => image(fixture.root))
    yield* Effect.scoped(Effect.gen(function* () {
      const copy = yield* ReviewScratch.create({ worktree: fixture.root, revision: tree })
      expect(yield* Effect.promise(() => readFile(path.join(copy.root, "run.sh"), "utf8"))).toBe("#!/bin/sh\nexit 0\n")
      if (process.platform !== "win32") expect((yield* Effect.promise(() => lstat(path.join(copy.root, "run.sh")))).mode & 0o777).toBe(0o755)
      expect((yield* Effect.promise(() => lstat(path.join(copy.root, "escape")))).isSymbolicLink()).toBe(true)
      expect(yield* Effect.promise(() => readlink(path.join(copy.root, "escape")))).toBe(yield* Effect.promise(() => readlink(path.join(fixture.root, "escape"))))
      expect(existsSync(path.join(copy.root, "secret.txt"))).toBe(false)
    }))
    expect(yield* Effect.promise(() => image(fixture.root))).toEqual(before)
  }), 120_000,
)

it.live("the tree byte cap fails before snapshot files or directories are written", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const scratch = path.join(fixture.dir.path, "capped-snapshot")
    yield* Effect.promise(() => mkdir(scratch))
    const error = yield* ProbeSnapshot.create({
      worktree: fixture.root, snapshot: { kind: "commit", revision: "HEAD" }, scratch, maxBytes: 0,
    }).pipe(Effect.flip)
    expect(error.reason).toBe("snapshot-exceeds-scratch-cap")
    expect(yield* Effect.promise(() => readdir(scratch))).toEqual([])
  }), 120_000,
)

it.live("Git tree gitlinks are not materialized as files or traversed", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const commit = (yield* ResearchProcess.git(fixture.root, ["rev-parse", "HEAD"])).toString("utf8").trim()
    yield* ResearchProcess.git(fixture.root, ["update-index", "--add", "--cacheinfo", `160000,${commit},submodule`])
    const tree = (yield* ResearchProcess.git(fixture.root, ["write-tree"])).toString("utf8").trim()
    const before = yield* Effect.promise(() => image(fixture.root))
    yield* Effect.scoped(Effect.gen(function* () {
      const copy = yield* ReviewScratch.create({ worktree: fixture.root, revision: tree })
      expect(existsSync(path.join(copy.root, "submodule"))).toBe(false)
      expect(yield* Effect.promise(() => readFile(path.join(copy.root, "src/a.ts"), "utf8"))).toBe(HEAD)
    }))
    expect(yield* Effect.promise(() => image(fixture.root))).toEqual(before)
  }), 120_000,
)

it.live("resolve refuses dependency paths, missing descendants and aliases before the writer can touch a shared inode", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const fixture = yield* repo
    const dep = path.join(fixture.root, "node_modules", "dep", "index.js")
    const before = yield* Effect.promise(() => readFile(dep))
    const mode = (yield* Effect.promise(() => lstat(dep))).mode
    const calls: string[] = []
    const writer = async () => {
      calls.push("writer")
      throw new Error("writer reached dependency")
    }
    yield* Effect.scoped(Effect.gen(function* () {
      const head = yield* ReviewScratch.create({ worktree: fixture.root, tree: true })
      expect(head.dependencyRoots.length).toBeGreaterThan(0)
      expect(head.dependencyRoots.every((root) => FSUtil.contains(head.root, root))).toBe(true)
      expect(yield* ReviewScratch.resolve(head, "src/a.ts")).toBe(path.join(head.root, "src", "a.ts"))
      yield* Effect.promise(() => symlink(path.join("..", "node_modules", "dep"), path.join(head.root, "src", "alias")))
      const refused = ["node_modules/dep/index.js", "node_modules/dep/missing.js", "src/alias", "src/alias/missing.js"]
      yield* Effect.forEach(refused, (file) => Effect.gen(function* () {
        const error = yield* ReviewScratch.resolve(head, file).pipe(Effect.provideService(Writer, writer), Effect.flip)
        expect(error.reason).toBe(`scratch-path-outside: ${file}`)
      }))
      const reverted = yield* ReviewScratch.revert(head, {
        path: "node_modules/dep/index.js", line: 1, current: ["module.exports = 1"], original: ["module.exports = 2"],
      }).pipe(Effect.provideService(Writer, writer), Effect.flip)
      expect(reverted.reason).toBe("scratch-path-outside: node_modules/dep/index.js")
      const borrowed = yield* Effect.gen(function* () {
        const file = yield* ReviewScratch.resolve(head, "node_modules/dep/index.js")
        yield* writeSnapshot(file, "mutated\n")
      }).pipe(Effect.provideService(Writer, writer), Effect.flip)
      expect(borrowed.reason).toBe("scratch-path-outside: node_modules/dep/index.js")
      expect(calls).toEqual([])
    }))
    expect(yield* Effect.promise(() => readFile(dep))).toEqual(before)
    expect((yield* Effect.promise(() => lstat(dep))).mode).toBe(mode)
  }), 120_000,
)

it.live("resolve refuses an alias chain at the intermediate dependency root before the writer runs", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const dir = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (made) => Effect.promise(() => made[Symbol.asyncDispose]()),
    )
    const root = path.join(dir.path, "repo")
    yield* Effect.promise(async () => {
      await mkdir(path.join(root, "src"), { recursive: true })
      await mkdir(path.join(root, "packages", "lib"), { recursive: true })
      await git(root, "init", "-q")
      await git(root, "config", "user.email", "scratch@example.com")
      await git(root, "config", "user.name", "Scratch")
      await writeFile(path.join(root, ".gitignore"), "node_modules\n")
      await writeFile(path.join(root, "package.json"), "{}\n")
      await writeFile(path.join(root, "packages", "lib", "index.cjs"), "module.exports = { value: \"reviewed\" }\n")
      await symlink("b", path.join(root, "src", "a"))
      await symlink(path.join("..", "node_modules", "pkg"), path.join(root, "src", "b"))
      await git(root, "add", ".")
      await git(root, "commit", "-q", "-m", "chain")
      await mkdir(path.join(root, "node_modules"), { recursive: true })
      await symlink(path.join("..", "packages", "lib"), path.join(root, "node_modules", "pkg"))
    })
    const calls: string[] = []
    const writer = async () => {
      calls.push("writer")
      throw new Error("writer reached alias chain")
    }
    yield* Effect.scoped(Effect.gen(function* () {
      const copy = yield* ReviewScratch.create({ worktree: root, tree: true })
      const refused = yield* ReviewScratch.resolve(copy, "src/a/index.cjs").pipe(Effect.provideService(Writer, writer), Effect.flip)
      expect(refused.reason).toBe("scratch-path-outside: src/a/index.cjs")
      const borrowed = yield* Effect.gen(function* () {
        const file = yield* ReviewScratch.resolve(copy, "src/a/index.cjs")
        yield* writeSnapshot(file, "mutated\n")
      }).pipe(Effect.provideService(Writer, writer), Effect.flip)
      expect(borrowed.reason).toBe("scratch-path-outside: src/a/index.cjs")
      expect(calls).toEqual([])
      expect(yield* Effect.promise(() => readFile(path.join(root, "packages", "lib", "index.cjs"), "utf8"))).toBe("module.exports = { value: \"reviewed\" }\n")
    }))
  }), 120_000,
)

it.live("frozen review tree ignores later worktree bytes, modes and local same-size blob replacement",()=>Effect.gen(function*(){
 expectSpawn(import.meta.path)
 const fixture=yield* repo,original='#!/bin/sh\n#A\n',changed='#!/bin/sh\n#B\n',file=path.join(fixture.root,'reviewed.sh')
 yield* Effect.promise(async()=>{await writeFile(file,original);await chmod(file,0o755);await writeFile(path.join(fixture.root,'.gitattributes'),'reviewed.sh export-ignore\n')})
 yield* ResearchProcess.git(fixture.root,['add','--','.gitattributes','reviewed.sh'])
 yield* ResearchProcess.git(fixture.root,['update-index','--chmod=+x','--','reviewed.sh'])
 const tree=(yield* ResearchProcess.git(fixture.root,['write-tree'])).toString('utf8').trim()
 const from=(yield* ResearchProcess.git(fixture.root,['rev-parse',tree+':reviewed.sh'])).toString('utf8').trim()
 yield* Effect.promise(async()=>{await writeFile(file,changed);await chmod(file,0o644)})
 const to=(yield* ResearchProcess.git(fixture.root,['hash-object','-w','--','reviewed.sh'])).toString('utf8').trim()
 yield* ResearchProcess.git(fixture.root,['replace',from,to])
 // Confirm this disposable fixture really contains a replacement; literal review must not accept it.
 expect((yield* ResearchProcess.git(fixture.root,['cat-file','blob',from])).toString('utf8')).toBe(changed)
 yield* Effect.scoped(Effect.gen(function*(){
  const copy=yield* ReviewScratch.create({worktree:fixture.root,revision:tree})
  expect(copy.revision).toBe(tree);expect(ReviewScratch.pristine(copy,tree)).toBe(true)
  const target=path.join(copy.root,'reviewed.sh')
  expect(yield* Effect.promise(()=>readFile(target))).toEqual(Buffer.from(original))
  if(process.platform!=='win32')expect((yield* Effect.promise(()=>lstat(target))).mode&0o777).toBe(0o755)
 }))
 expect(yield* Effect.promise(()=>readFile(file,'utf8'))).toBe(changed)
}),120000)

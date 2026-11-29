import { expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { ReviewScopedHistory } from "../../src/review-toolkit/scoped-history"

const object = "1".repeat(38)
const fixture = async (run: (workspace: { root: string; repository: string; scratch: string; store: string }) => Promise<void>) => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "history-acquisition-")))
  const repository = path.join(root, "repository")
  const scratch = path.join(root, "scratch")
  const store = path.join(repository, ".git", "objects")
  try {
    await mkdir(store, { recursive: true })
    await mkdir(scratch)
    await run({ root, repository, scratch, store })
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  }
}

test("acquires ordinary and linked worktree objects and respects a closed acquisition budget", () => fixture(async (workspace) => {
  const shard = path.join(workspace.store, "ab")
  await mkdir(shard)
  await writeFile(path.join(shard, object), "object bytes")
  const expired = await ReviewScopedHistory.acquire(workspace.repository, workspace.scratch, false, 0)
  expect(await expired.finished).toBe("deadline")
  const cancelled = await ReviewScopedHistory.acquire(workspace.repository, workspace.scratch, false, 30_000, AbortSignal.abort())
  expect(await cancelled.finished).toBe("deadline")
  expect(await readdir(workspace.scratch)).toEqual([])
  const ordinary = await ReviewScopedHistory.acquire(workspace.repository, workspace.scratch, false, 30_000)
  expect((await ordinary.finished) ?? null).toBeNull()
  expect(await readFile(path.join(workspace.scratch, "objects", "ab", object), "utf8")).toBe("object bytes")

  const admin = path.join(workspace.repository, ".git", "worktrees", "linked")
  const linked = path.join(workspace.root, "linked")
  const linkedScratch = path.join(workspace.root, "linked-scratch")
  await mkdir(admin, { recursive: true })
  await mkdir(linked)
  await mkdir(linkedScratch)
  await writeFile(path.join(linked, ".git"), `gitdir: ${admin}\n`)
  await writeFile(path.join(admin, "commondir"), "../..\n")
  const worktree = await ReviewScopedHistory.acquire(linked, linkedScratch, false, 30_000)
  expect((await worktree.finished) ?? null).toBeNull()
  expect(await readFile(path.join(linkedScratch, "objects", "ab", object), "utf8")).toBe("object bytes")
}))

test("refuses a linked Git fan-out directory without projecting its entries", () => fixture(async (workspace) => {
  const other = path.join(workspace.root, "other")
  await mkdir(other)
  await writeFile(path.join(other, object), "unrelated file")
  await symlink(other, path.join(workspace.store, "ab"), process.platform === "win32" ? "junction" : "dir")
  const job = await ReviewScopedHistory.acquire(workspace.repository, workspace.scratch, false, 30_000)
  expect(await job.finished).toBe("object-directory-refused")
  expect(await readdir(path.join(workspace.scratch, "objects"))).toEqual(["pack"])
  expect(await readFile(path.join(other, object), "utf8")).toBe("unrelated file")
}))

test("stops an over-quota object directory before copying entries from it", () => fixture(async (workspace) => {
  const shard = path.join(workspace.store, "ab")
  await mkdir(shard)
  for (let start = 0; start <= 16_384; start += 128) {
    await Promise.all(Array.from({ length: Math.min(128, 16_385 - start) }, (_, index) =>
      writeFile(path.join(shard, (start + index).toString(16).padStart(38, "0")), "")))
  }
  const job = await ReviewScopedHistory.acquire(workspace.repository, workspace.scratch, false, 30_000)
  expect(await job.finished).toBe("object-store-limit")
  expect(await readdir(path.join(workspace.scratch, "objects", "ab"))).toEqual([])
}), 120_000)

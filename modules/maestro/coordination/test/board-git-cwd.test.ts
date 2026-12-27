import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fixtureGitCwd } from "./fixture/board-git-cwd"

test("fixture Git permits only exact canonical registered roots with normalized spelling", async () => {
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "board-git-cwd-")))
  try {
    const root = await fs.mkdir(path.join(temp, "root"), { recursive: true }).then((p) => fs.realpath(p!))
    const managed = await fs.mkdir(path.join(temp, "managed"), { recursive: true }).then((p) => fs.realpath(p!))
    const sibling = await fs.mkdir(path.join(temp, "sibling"), { recursive: true }).then((p) => fs.realpath(p!))
    const allow = new Set([managed])
    const alias = process.platform === "win32" ? root.replaceAll("\\", "/") : `${root}${path.sep}.`
    expect(await fixtureGitCwd(root, root, allow)).toBe(root)
    expect(await fixtureGitCwd(root, alias, allow)).toBe(root)
    expect(await fixtureGitCwd(root, managed, allow)).toBe(managed)
    await expect(fixtureGitCwd(root, sibling, allow)).rejects.toThrow("non-fixture Git cwd")
    await expect(fixtureGitCwd(root, "root", allow)).rejects.toThrow("non-fixture Git cwd")
    const redirected = path.join(temp, "redirected")
    await fs.symlink(sibling, redirected, process.platform === "win32" ? "junction" : "dir")
    await expect(fixtureGitCwd(root, redirected, new Set([redirected]))).rejects.toThrow("non-fixture Git cwd")
  } finally {
    await fs.rm(temp, { recursive: true, force: true })
  }
})

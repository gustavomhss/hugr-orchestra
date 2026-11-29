import { expect, test } from "bun:test"
import { link, mkdir, symlink, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { ActivityArmProof } from "../src/activity-arm-proof"
import { tmpdir } from "./fixture/tmpdir"

test("rejects a directory symlink within a candidate copy", async () => {
  await using directory = await tmpdir()
  await mkdir(path.join(directory.path, ".turbo"))
  const linkPath = path.join(directory.path, ".turbo", "link")
  await symlink(directory.path, linkPath, process.platform === "win32" ? "junction" : "dir")
  try {
    expect(await ActivityArmProof.inspect({ worktree: directory.path, name: ".turbo" })).toBeUndefined()
  } finally {
    await unlink(linkPath)
  }
})

test("rejects a hard link within a candidate copy", async () => {
  await using directory = await tmpdir()
  await mkdir(path.join(directory.path, ".turbo"))
  const source = path.join(directory.path, "source")
  await writeFile(source, "data")
  await link(source, path.join(directory.path, ".turbo", "linked"))
  expect(await ActivityArmProof.inspect({ worktree: directory.path, name: ".turbo" })).toBeUndefined()
})

import { expect, test } from "bun:test"
import { DesktopExpectedCLIVersionEnv } from "@orchestra/core/installation/version"
import { existsSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

test.each(["index.ts", "omni-entry.ts"])("%s --version neither opens nor migrates the local database", async (file) => {
  const entry = path.join(import.meta.dir, "../src", file)
  const database = path.join(await mkdtemp(path.join(tmpdir(), "orchestra-cli-version-")), "orchestra.db")
  const child = Bun.spawn([process.execPath, entry, "--version"], {
    env: { ...process.env, ORCHESTRA_DB: database },
    stdout: "pipe",
    stderr: "pipe",
  })
  const [stdout, exit] = await Promise.all([new Response(child.stdout).text(), child.exited])
  expect(exit).toBe(0)
  expect(stdout).toBe("local\n")
  expect(existsSync(database)).toBe(false)
})

test.each([
  ["serve", ["serve"], "unexpected", "Owned CLI executable version differs from its manifest"],
  [
    "private serve",
    ["serve", "--hostname", "127.0.0.1", "--port", "4096", "--activity-approval-stdin"],
    "unexpected",
    "Owned CLI executable version differs from its manifest",
  ],
  ["--version", ["--version"], "local", "Desktop CLI version expectation is only valid for serve"],
] as const)("owned Desktop %s rejects an invalid version expectation before opening the database", async (_name, argv, version, error) => {
  const directory = await mkdtemp(path.join(tmpdir(), "orchestra-cli-version-"))
  const database = path.join(directory, "orchestra.db")
  try {
    const entry = path.join(import.meta.dir, "../src/omni-entry.ts")
    const child = Bun.spawn([process.execPath, entry, ...argv], {
      env: { ...process.env, [DesktopExpectedCLIVersionEnv]: version, ORCHESTRA_DB: database },
      stdout: "pipe",
      stderr: "pipe",
      timeout: 4_000,
    })
    const [stdout, stderr, exit] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    expect(exit).toBe(1)
    expect(stdout).toBe("")
    expect(stderr.trim()).toBe(error)
    expect(existsSync(database)).toBe(false)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "bun:test"

export async function fixture(mode: string) {
  const directory = await mkdtemp(path.join(tmpdir(), "gemini-acp-"))
  const executable = path.join(directory, "fixture-agy")
  const pidFile = path.join(directory, "pid")
  await writeFile(executable, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n')
  await chmod(executable, 0o700)
  return {
    executable,
    directory,
    env: {
      FIXTURE_BUN: process.execPath,
      FIXTURE_PEER: fileURLToPath(new URL("./peer.ts", import.meta.url)),
      FIXTURE_PID_FILE: pidFile,
      FIXTURE_MODE: mode,
      FIXTURE_REQUESTS: path.join(directory, "requests.jsonl"),
      FIXTURE_RELEASE: path.join(directory, "release"),
    },
    release: () => writeFile(path.join(directory, "release"), "release"),
    pid: async () => Number(await readFile(pidFile, "utf8")),
    requests: async () => (await readFile(path.join(directory, "requests.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line)),
    [Symbol.asyncDispose]: () => rm(directory, { recursive: true, force: true }),
  }
}

export function gone(pid: number) {
  expect(Number.isSafeInteger(pid) && pid > 0).toBe(true)
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as { code?: string }).code === "ESRCH"
  }
}


import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "bun:test"

export async function fixture(mode: string) {
  const directory = await mkdtemp(path.join(tmpdir(), "gemini-acp-"))
  const executable = path.join(directory, "fixture-agy")
  const pidFile = path.join(directory, "pid")
  const instructionRoot = `${directory}-instructions`
  await writeFile(executable, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n')
  await chmod(executable, 0o700)
  return {
    executable,
    directory,
    instructionProfile: { root: instructionRoot },
    env: {
      FIXTURE_BUN: process.execPath,
      FIXTURE_PEER: fileURLToPath(new URL("./peer.ts", import.meta.url)),
      FIXTURE_PID_FILE: pidFile,
      FIXTURE_MODE: mode,
      FIXTURE_REQUESTS: path.join(directory, "requests.jsonl"),
      FIXTURE_RELEASE: path.join(directory, "release"),
      FIXTURE_PROFILES: path.join(directory, "profiles.jsonl"),
      FIXTURE_PIDS: path.join(directory, "pids"),
      FIXTURE_COMMANDS: path.join(directory, "commands.jsonl"),
      FIXTURE_PERMISSIONS: path.join(directory, "permissions.jsonl"),
    },
    release: () => writeFile(path.join(directory, "release"), "release"),
    pid: async () => Number(await readFile(pidFile, "utf8")),
    pids: async () => (await readFile(path.join(directory, "pids"), "utf8")).trim().split("\n").map(Number),
    profiles: async () => (await readFile(path.join(directory, "profiles.jsonl"), "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as { pid: number; sessionId: string; directory: string; file: string; text: string; cwd: string; args: string[];
        agentName?: string; nativeHome?: string; ruleFile?: string; ruleText?: string }),
    requests: async () => (await readFile(path.join(directory, "requests.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line)),
    commands: async () => (await readFile(path.join(directory, "commands.jsonl"), "utf8")).trim().split("\n")
      .map((line) => JSON.parse(line) as string[]),
    [Symbol.asyncDispose]: async () => {
      await rm(directory, { recursive: true, force: true })
      await rm(instructionRoot, { recursive: true, force: true })
    },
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


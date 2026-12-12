import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "bun:test"

export type RecordedRequest = {
  readonly pid: number
  readonly request: { readonly id: number | string; readonly method: string; readonly params: Record<string, unknown> }
}

export async function transportFixture(mode: string) {
  const directory = await mkdtemp(path.join(tmpdir(), "zcode-transport-"))
  const executable = path.join(directory, "fixture-zcode")
  const pidFile = path.join(directory, "pids")
  const requestsFile = path.join(directory, "requests.jsonl")
  const toolsFile = path.join(directory, "offered-tools.json")
  await writeFile(executable, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n')
  await chmod(executable, 0o700)
  await writeFile(toolsFile, JSON.stringify(mode === "terminal" || mode === "text-only" ? [] : ["echo"]))
  return {
    executable,
    directory,
    env: {
      FIXTURE_BUN: process.execPath,
      FIXTURE_PEER: fileURLToPath(new URL("./transport-peer.ts", import.meta.url)),
      FIXTURE_PID_FILE: pidFile,
      FIXTURE_MODE: mode,
      FIXTURE_REQUESTS: requestsFile,
      FIXTURE_TOOLS: toolsFile,
      FIXTURE_RELEASE: path.join(directory, "release"),
      FIXTURE_NATIVE_STATE: path.join(directory, "native-state.json"),
    },
    release: () => writeFile(path.join(directory, "release"), "release"),
    offer: (names: readonly string[]) => writeFile(toolsFile, JSON.stringify(names)),
    pids: async () => (await readFile(pidFile, "utf8")).trim().split("\n").map(Number),
    requests: async (): Promise<RecordedRequest[]> => (await readFile(requestsFile, "utf8")).trim().split("\n").map((line) => JSON.parse(line)),
    [Symbol.asyncDispose]: () => rm(directory, { recursive: true, force: true }),
  }
}

export function processGone(pid: number) {
  expect(Number.isSafeInteger(pid) && pid > 0).toBe(true)
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as { code?: string }).code === "ESRCH"
  }
}

import { afterAll, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { lstatSync, readFileSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect, Exit, Fiber, Option } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../../src/effect/layer-node"
import { AppProcess } from "../../src/process"
import { Omni } from "../../src/omni"
import type { rivetIt } from "./board-queue"

const workerKey = "ORCHESTRA_BOARD_RIVET_ISOLATED_CASE"
const suite = "Rivet Atlas Board-owned commit"
const defaultDeadline = 30_000 // Core package's existing per-case deadline.
const startupAllowance = 5_000 // Child runner start, not a longer test body.
const cleanupAllowance = 10_000
const outputLimit = 8 * 1024 * 1024
const processLayer = LayerNode.compile(AppProcess.node)

// Explicit allowlist, not a copy of the parent environment. The actual
// Rivet grant, tokens, credential key, other project configuration and
// outer Omni control nonce never enter the worker.
export function boardWorkerEnvironment(root: string): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {
    HOME: root, USERPROFILE: root, TMPDIR: root, TEMP: root, TMP: root,
    XDG_CONFIG_HOME: path.join(root, "config"), XDG_DATA_HOME: path.join(root, "data"),
    XDG_STATE_HOME: path.join(root, "state"), XDG_CACHE_HOME: path.join(root, "cache"),
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    ORCHESTRA_INHERIT_CREDENTIALS: "0", ORCHESTRA_DISABLE_MODELS_FETCH: "true",
    NO_COLOR: "1",
  }
  for (const key of ["PATH", "CI", "GITHUB_ACTIONS", "ORCHESTRA_LOCAL_TESTS", "HUGR_OMNI_ADDON",
    "HUGR_OMNI_SUPERVISOR", "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER", "ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD",
    "ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER"]) {
    env[key] = process.env[key]
  }
  if (process.platform === "win32") for (const [key, value] of Object.entries(process.env))
    if (["PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT"].includes(key.toUpperCase())) env[key] = value
  return env
}

// Only Bun test children have their independent focused control scope.
export function boardTestEnvironment(root: string) {
  return { ...boardWorkerEnvironment(root), ORCHESTRA_OMNI_CONTROL: "declared" }
}

// Native owned handle, not a raw PID. Wait for even a normal root exit to
// stop its owned tree. On deadline kill the tree, then join exit and output.
// The caller must fail closed if containment/release cannot be verified.
export async function runOwnedBoardChild(command: ChildProcess.Command, budgetMs: number) {
  return Effect.runPromise(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    if (processes.omniEnabled !== true) throw new Error("Board isolated test requires native owned process custody")
    const before = Omni.snapshot()
    const result = yield* Effect.scoped(Effect.gen(function* () {
      const child = yield* processes.spawn(command)
      const out = yield* Effect.forkChild(AppProcess.collectStream(child.stdout, outputLimit))
      const err = yield* Effect.forkChild(AppProcess.collectStream(child.stderr, outputLimit))
      const exited = yield* Effect.forkChild(Effect.exit(child.exitCode))
      const completion = yield* Effect.timeoutOption(Fiber.join(exited), budgetMs)
      const timedOut = Option.isNone(completion)
      // The root may already have exited; its owned descendant tree must
      // still be stopped, not merely a root PID observed as dead.
      yield* child.kill({ killSignal: "SIGKILL", forceKillAfter: 0 }).pipe(Effect.uninterruptible)
      const exit = yield* Fiber.join(exited)
      const stdout = yield* Fiber.join(out)
      const stderr = yield* Fiber.join(err)
      expect(yield* child.isRunning).toBe(false)
      return { timedOut, exitCode: Exit.isSuccess(exit) ? Number(exit.value) : null, stdout: stdout.buffer.toString(),
        stderr: stderr.buffer.toString(), truncated: stdout.truncated || stderr.truncated }
    }))
    const after = Omni.snapshot()
    expect(after.spawns).toBeGreaterThan(before.spawns)
    expect(after.delegations).toBe(before.delegations)
    return result
  }).pipe(Effect.provide(processLayer)))
}

const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")
const attr = (html: string, key: string) => html.match(new RegExp(`(?:^| )${key}="([^"]*)"`))?.[1]
const unescapeXml = (value: string | undefined) => value?.replace(/&(amp|lt|gt|quot|apos);/gu, (token) =>
  ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" })[token] ?? token)

// Independent of the child's process exit: a wrong/zero/multiple testcase,
// skipped case, missing assertions, or failed assertion cannot qualify.
function boardCases(xml: string) {
  return [...xml.matchAll(/<testcase ([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/gu)]
    .map((entry) => ({ name: unescapeXml(attr(entry[1], "name")), suite: unescapeXml(attr(entry[1], "classname")),
      file: unescapeXml(attr(entry[1], "file"))?.replaceAll("\\", "/").replace(/^\.\//u, ""),
      assertions: Number(attr(entry[1], "assertions")), failure: /<(?:failure|error)\b/u.test(entry[2] ?? ""),
      skipped: entry[2]?.includes("<skipped") ?? false }))
}

export function exactBoardCase(xml: string, file: string, name: string) {
  const cases = boardCases(xml).filter((entry) => !entry.skipped)
  expect(cases).toHaveLength(1)
  expect(cases[0]).toMatchObject({ name, suite, file, failure: false })
  expect(Number.isSafeInteger(cases[0].assertions) && cases[0].assertions > 0).toBe(true)
  return cases[0]
}

class UnconfirmedCustody extends Error {}
type Worker = { nonce: string; name: string; file: string; deadline: number }
const executionPrefix = "BOARD_WORKER_EXEC "
const configName = "worker.json"

function exactWorkerReceipt(stdout: string, worker: Worker) {
  const receipts = stdout.split(/\r?\n/u).filter((line) => line.startsWith(executionPrefix))
    .map((line) => JSON.parse(line.slice(executionPrefix.length)))
  expect(receipts).toEqual([worker])
}

function validatedWorker(file: string): Worker | undefined {
  const marker = process.env[workerKey]
  if (marker === undefined) return
  const worker = JSON.parse(marker) as Worker
  // Bun 1.3.14 only exposes the selected file in argv, not test flags.
  // Check the exact file now and enforce exact *invocation* in each body.
  if (typeof worker.nonce !== "string" || !/^[0-9a-f-]{36}$/u.test(worker.nonce) ||
    typeof worker.name !== "string" || !worker.name || worker.file !== file ||
    ![30_000, 60_000].includes(worker.deadline) ||
    process.argv.length !== 2 || path.resolve(process.argv[1]) !== path.resolve(file))
    throw new Error("Invalid Board worker invocation")
  const home = process.env.HOME
  if (!home || !path.isAbsolute(home) || !path.basename(home).startsWith("rivet-board-case-") ||
    process.env.TMPDIR !== home || process.env.USERPROFILE !== home || !lstatSync(home).isDirectory())
    throw new Error("Invalid Board worker private root")
  const config = path.join(home, configName)
  const stat = lstatSync(config)
  if (!stat.isFile() || stat.size > 4096 || readFileSync(config, "utf8") !== marker)
    throw new Error("Board worker nonce/config mismatch")
  return worker
}

async function isolateCase(file: string, name: string, deadline: number) {
  const root = await mkdtemp(path.join(tmpdir(), "rivet-board-case-"))
  const cwd = path.resolve(path.dirname(file), "..")
  const relative = path.relative(cwd, file).replaceAll("\\", "/")
  const report = path.join(root, "child.xml")
  const worker: Worker = { nonce: randomUUID(), name, file, deadline }
  const marker = JSON.stringify(worker)
  let contained = false
  try {
    await writeFile(path.join(root, configName), marker, { flag: "wx", mode: 0o600 })
    const result = await runOwnedBoardChild(ChildProcess.make(process.execPath, [
      "--no-env-file", "test", "--timeout", String(deadline), "--reporter=junit", "--reporter-outfile=" + report,
      "./" + relative, "-t", escapePattern(name) + "$",
    ], { cwd, extendEnv: false, env: { ...boardTestEnvironment(root), [workerKey]: marker }, shell: false,
      stdin: "ignore", stdout: "pipe", stderr: "pipe", killSignal: "SIGKILL", forceKillAfter: 0 }),
    deadline + startupAllowance)
    contained = true
    const xml = await Bun.file(report).exists() ? await Bun.file(report).text() : ""
    console.log("BOARD_ISOLATED_CASE " + JSON.stringify({ name, deadline, ...result, xml }))
    expect(result.timedOut, "owned Board child containment deadline").toBe(false)
    expect(result.truncated).toBe(false)
    expect(result.exitCode, result.stdout + result.stderr).toBe(0)
    const receipt = exactBoardCase(xml, relative, name)
    exactWorkerReceipt(result.stdout, worker)
    expect(() => exactWorkerReceipt(result.stdout, { ...worker, nonce: randomUUID() })).toThrow()
    // Each real Board/Git case must actually spawn through native Omni.
    expect(result.stdout + result.stderr).toMatch(/omni positive control: pass \(declared: 1 test\(s\) in test\/board-rivet-atlas\.test\.ts\); [1-9][0-9]* omni spawn\(s\), 0 delegated\./u)
    expect(() => exactBoardCase(xml, relative, name + " [wrong case]")).toThrow()
    return receipt
  } catch (error) {
    if (!contained) throw new UnconfirmedCustody("Board child custody could not be confirmed", { cause: error })
    throw error
  } finally {
    // If ownership itself failed, leave the exact private directory intact
    // for diagnosis rather than race an unknown still-live child.
    if (contained) await rm(root, { recursive: true, force: true })
  }
}

type Native = ReturnType<typeof rivetIt>
type Body = Parameters<Native["live"]>[1]

// Only this Board fixture uses child-per-case isolation. The child registers
// the identical original body with the existing genuine native wrapper.
export function isolatedRivetIt(native: Native, file: string, declareSpawn: () => void) {
  const worker = validatedWorker(file)
  let active: Promise<unknown> | undefined
  let custodyBlocked = false
  let workerInvocations = 0
  const parent = (name: string, deadline: number) => test(name, async () => {
    if (active || custodyBlocked) throw new Error("Previous isolated Board case custody has not settled")
    declareSpawn()
    const current = isolateCase(file, name, deadline)
    active = current
    try { await current } catch (error) {
      if (error instanceof UnconfirmedCustody) custodyBlocked = true
      throw error
    } finally { if (active === current) active = undefined }
  }, deadline + startupAllowance + cleanupAllowance)
  afterAll(async () => {
    if (worker) expect(workerInvocations).toBe(1)
    else if (active) await active
  })
  // Never skip nonmatching tests because of a worker marker. Their actual
  // invocation fails before the original grant body or its native layer.
  const enter = (name: string, deadline: number) => {
    workerInvocations++
    if (!worker || worker.name !== name || worker.deadline !== deadline || workerInvocations !== 1)
      throw new Error("Unexpected Board worker case invocation: " + name)
    console.log(executionPrefix + JSON.stringify(worker))
  }
  const live = (name: string, body: Body, timeout?: number) => {
    const deadline = timeout ?? defaultDeadline
    if (!worker) return parent(name, deadline)
    if (worker.name !== name) return test(name, () => enter(name, deadline), timeout)
    return native.live(name, () => Effect.suspend(() => {
      enter(name, deadline)
      declareSpawn()
      return typeof body === "function" ? body() : body
    }), timeout)
  }
  live.skipIf = (skip: boolean) => (name: string, body: Body, timeout?: number) =>
    skip ? native.live.skipIf(skip)(name, body, timeout) : live(name, body, timeout)
  const plain = (skip: boolean) => (name: string, body: () => Promise<void>, timeout: number) => {
    if (skip) return test.skipIf(skip)(name, body, timeout)
    if (!worker) return parent(name, timeout)
    return test(name, async () => {
      enter(name, timeout)
      declareSpawn()
      await body()
    }, timeout)
  }
  return { live, async: { skipIf: plain } }
}


const boardFile = "test/board-rivet-atlas.test.ts"
const chosenCase = "one exact current private member calls the port with canonical bounded source and lands its existing record commit"
const wrongCase = "host off, public, unknown visibility, stale grant, pending input and ambiguous card/note never call the archive port [OFF, PUBLIC, UNKNOWN, FOREIGN, STALE]"
const pureCase = "only an exact marker-shaped trailer constitutes a private record marker"
const windowsSkips = [
  "persisted Board restores a missing marked candidate from canonical landed base without replay",
  "missing local candidate not landed or canonical fetch rewrite never publishes or books a merge",
  "malformed readable record marker holds the exact tested bundle without any push",
]
type ControlMode = "valid-general" | "wrong-filter" | "wrong-nonce"

async function actualWorkerControl(declaringFile: string, mode: ControlMode) {
  const root = await mkdtemp(path.join(tmpdir(), "rivet-board-case-"))
  const cwd = path.resolve(path.dirname(declaringFile), "..")
  const worker: Worker = { nonce: randomUUID(), name: chosenCase, file: path.join(cwd, boardFile), deadline: defaultDeadline }
  const config = JSON.stringify(worker)
  const marker = mode === "wrong-nonce" ? JSON.stringify({ ...worker, nonce: randomUUID() }) : config
  const report = path.join(root, "child.xml")
  let contained = false
  try {
    await writeFile(path.join(root, configName), config, { flag: "wx", mode: 0o600 })
    const args = ["--no-env-file", "test", "--timeout", String(defaultDeadline), "--reporter=junit",
      "--reporter-outfile=" + report, "./" + boardFile]
    if (mode !== "valid-general") args.push("-t", escapePattern(mode === "wrong-filter" ? wrongCase : chosenCase) + "$")
    const result = await runOwnedBoardChild(ChildProcess.make(process.execPath, args, {
      cwd, extendEnv: false, env: { ...boardTestEnvironment(root), [workerKey]: marker }, shell: false,
      stdin: "ignore", stdout: "pipe", stderr: "pipe", killSignal: "SIGKILL", forceKillAfter: 0,
    }), defaultDeadline + startupAllowance)
    contained = true
    const xml = await Bun.file(report).exists() ? await Bun.file(report).text() : ""
    console.log("BOARD_WORKER_CONTROL " + JSON.stringify({ mode, worker, ...result, xml }))
    expect(result.timedOut).toBe(false)
    expect(result.truncated).toBe(false)
    expect(result.exitCode).toBe(1)
    const cases = boardCases(xml)
    const output = result.stdout + result.stderr
    if (mode === "valid-general") {
      const named = cases.filter((entry) => entry.suite === suite)
      expect(named).toHaveLength(21)
      expect(new Set(named.map((entry) => entry.name)).size).toBe(21)
      expect(named.every((entry) => entry.file === boardFile)).toBe(true)
      expect(named.filter((entry) => entry.skipped).map((entry) => entry.name).sort())
        .toEqual(process.platform === "win32" ? [...windowsSkips].sort() : [])
      expect(named.filter((entry) => !entry.skipped && !entry.failure).map((entry) => entry.name))
        .toEqual([pureCase, chosenCase])
      expect(named.find((entry) => entry.name === chosenCase)!.assertions).toBeGreaterThan(0)
      const refused = named.filter((entry) => !entry.skipped && entry.failure)
      expect(refused).toHaveLength(process.platform === "win32" ? 16 : 19)
      for (const entry of refused) {
        expect(entry.assertions).toBe(0)
        expect(output).toContain("error: Unexpected Board worker case invocation: " + entry.name)
      }
      const after = cases.filter((entry) => entry.suite !== suite)
      expect(after).toHaveLength(1)
      expect(after[0]).toMatchObject({ name: "(unnamed)", failure: true, skipped: false })
      exactWorkerReceipt(result.stdout, worker)
      expect(output).toMatch(/omni positive control: pass \(declared: 1 test\(s\) in test\/board-rivet-atlas\.test\.ts\); [1-9][0-9]* omni spawn\(s\), 0 delegated\./u)
    } else {
      expect(result.stdout).not.toContain(executionPrefix)
      expect(output).toContain("not applicable (focused: no declaring test ran); this run made no omni spawn and delegated none")
      if (mode === "wrong-filter") {
        const active = cases.filter((entry) => !entry.skipped)
        expect(active).toHaveLength(1)
        expect(active[0]).toMatchObject({ name: wrongCase, suite, file: boardFile, failure: true, assertions: 0 })
        expect(output).toContain("error: Unexpected Board worker case invocation: " + wrongCase)
      } else {
        expect(cases.filter((entry) => entry.suite === suite)).toHaveLength(0)
        expect(output).toContain("error: Board worker nonce/config mismatch")
      }
    }
  } finally {
    if (contained) await rm(root, { recursive: true, force: true })
  }
}

async function actualDotenvControl() {
  const root = await mkdtemp(path.join(tmpdir(), "board-dotenv-proof-"))
  const key = "ORCHESTRA_TEST_BOARD_DOTENV_SENSITIVITY"
  let contained = false
  try {
    await writeFile(path.join(root, ".env"), key + "=synthetic\n", { flag: "wx", mode: 0o600 })
    const script = 'if (process.env[' + JSON.stringify(key) +
      '] !== undefined) { console.log("synthetic dotenv loaded"); process.exit(9) } console.log("synthetic dotenv absent")'
    for (const enabled of [true, false]) {
      contained = false
      const args = [...(enabled ? [] : ["--no-env-file"]), "-e", script]
      const result = await runOwnedBoardChild(ChildProcess.make(process.execPath, args, {
        cwd: root, extendEnv: false, env: boardWorkerEnvironment(root), shell: false,
        stdin: "ignore", stdout: "pipe", stderr: "pipe", killSignal: "SIGKILL", forceKillAfter: 0,
      }), 5000)
      contained = true
      console.log("BOARD_DOTENV_CONTROL " + JSON.stringify({ autoload: enabled, ...result }))
      expect(result.timedOut).toBe(false)
      expect(result.truncated).toBe(false)
      expect(result.exitCode).toBe(enabled ? 9 : 0)
      expect(result.stdout.trim()).toBe(enabled ? "synthetic dotenv loaded" : "synthetic dotenv absent")
    }
  } finally {
    if (contained) await rm(root, { recursive: true, force: true })
  }
}

export async function runBoardWorkerControls(declaringFile: string) {
  for (const mode of ["valid-general", "wrong-filter", "wrong-nonce"] as const)
    await actualWorkerControl(declaringFile, mode)
  await actualDotenvControl()
}

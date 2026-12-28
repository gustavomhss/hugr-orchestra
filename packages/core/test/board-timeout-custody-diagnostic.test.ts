import { expect, test } from "bun:test"
import { mkdtemp, rm, readdir } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import path from "node:path"
import { tmpdir } from "node:os"
import { ChildProcess } from "effect/unstable/process"
import { boardTestEnvironment, boardWorkerEnvironment, exactBoardCase, runBoardWorkerControls, runOwnedBoardChild } from "./fixture/board-rivet-isolated-effect"
import { expectSpawn } from "./fixture/omni-expect"
import { gone, reap, sweep, tree } from "./fixture/process-tree"

// A characterization of the actual it.live wrapper and acquireUseRelease
// semantics. No Board registration, production grant, credential or provider
// is loaded by the generated tests. The synthetic key exists only in a
// bounded child process with its own environment.
type Mode = "unsafe" | "controlled" | "omit-restore"
type Trace = { event: string; value: string | null; previous?: string | null }
const first = JSON.stringify({ fixture: "first" })
const second = JSON.stringify({ fixture: "second" })
const firstCase = "first scoped synthetic grant waits for second case"
const secondCase = "second scoped synthetic grant observes isolation"
const outerTimeout = 250
const dotenvKey = "ORCHESTRA_TEST_BOARD_DOTENV_SENTINEL"

function childSource(key: string, mode: Mode) {
  return `
import { afterAll, expect } from "bun:test"
import { Deferred, Effect, Option } from ${JSON.stringify(import.meta.resolve("effect"))}
import { it } from ${JSON.stringify(path.join(import.meta.dir, "lib/effect.ts"))}
if (process.env[${JSON.stringify(dotenvKey)}] !== undefined) throw Error("synthetic dotenv loaded")
const KEY = ${JSON.stringify(key)}
const mode = ${JSON.stringify(mode)}
const first = ${JSON.stringify(first)}
const second = ${JSON.stringify(second)}
const firstGate = Deferred.makeUnsafe<void>()
const firstCleaned = Deferred.makeUnsafe<void>()
const firstFinished = Deferred.makeUnsafe<void>()
let firstReleased = false
let secondReleased = false
const trace = (event: string, previous?: string | null) =>
  console.log("BOARD_TIMEOUT_TRACE " + JSON.stringify({ event, value: process.env[KEY] ?? null, previous }))
const scopedGrant = <A, E, R>(label: "first" | "second", grant: string, work: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(Effect.sync(() => {
    const previous = process.env[KEY]
    process.env[KEY] = grant
    trace(label + "-acquired", previous ?? null)
    return previous
  }), () => work, (previous) => Effect.gen(function* () {
    yield* Effect.sync(() => {
      // Deliberate test-only negative sensitivity: simulate omission of the
      // prior-value restore after the controlled first effect is interrupted.
      if (!(mode === "omit-restore" && label === "first")) {
        if (previous === undefined) delete process.env[KEY]
        else process.env[KEY] = previous
      }
      if (label === "first") firstReleased = true
      else secondReleased = true
      trace(label + "-released")
    })
    if (label === "first") yield* Deferred.succeed(firstCleaned, undefined)
  }))
it.live(${JSON.stringify(firstCase)}, () => Effect.gen(function* () {
  expect(process.env[KEY]).toBeUndefined()
  const work = scopedGrant("first", first, Effect.gen(function* () {
    yield* Effect.sync(() => trace("first-waiting"))
    yield* Deferred.await(firstGate)
    yield* Effect.sync(() => trace("first-resumed"))
  }))
  if (mode === "unsafe") {
    yield* work
    yield* Effect.sync(() => trace("first-finished"))
    yield* Deferred.succeed(firstFinished, undefined)
    return
  }
  // Do not extend Bun's timeout. Bound the actual Effect, interrupt the
  // waiting fiber, and explicitly observe completed release before return.
  const timed = yield* Effect.timeoutOption(work, "50 millis")
  expect(Option.isNone(timed)).toBe(true)
  yield* Deferred.await(firstCleaned)
  expect(firstReleased).toBe(true)
  yield* Effect.sync(() => trace("first-interrupted-and-joined"))
  expect(process.env[KEY]).toBeUndefined()
}), ${outerTimeout})
it.live(${JSON.stringify(secondCase)}, () => scopedGrant("second", second, Effect.gen(function* () {
  yield* Effect.sync(() => trace("second-started"))
  expect(process.env[KEY]).toBe(second)
  yield* Deferred.succeed(firstGate, undefined)
  yield* Deferred.await(firstCleaned)
  if (mode === "unsafe") yield* Deferred.await(firstFinished)
  yield* Effect.sync(() => trace("second-observed-after-first-release"))
  expect(firstReleased).toBe(true)
  // In the unsafe arm this real assertion fails: first's delayed cleanup
  // deletes the second case's process-local synthetic grant.
  expect(process.env[KEY]).toBe(second)
})), 1500)
afterAll(() => {
  // The actual child test runner may report a timeout, but both scoped
  // release actions must have completed before its bounded process exits.
  expect(firstReleased).toBe(true)
  expect(secondReleased).toBe(true)
  trace("before-final-cleanup")
  delete process.env[KEY]
  trace("after-final-cleanup")
  expect(process.env[KEY]).toBeUndefined()
})
`
}

async function runChild(mode: Mode) {
  const directory = await mkdtemp(path.join(tmpdir(), "board-timeout-custody-"))
  const key = "ORCHESTRA_TEST_TIMEOUT_GRANT_" + randomUUID().replaceAll("-", "")
  const fixture = path.join(directory, "child.test.ts")
  const junit = path.join(directory, "child.xml")
  const repo = path.resolve(import.meta.dir, "../../..")
  try {
    await Bun.write(fixture, childSource(key, mode))
    await Bun.write(path.join(directory, ".env"), dotenvKey + "=synthetic\n")
    // Same three repository preloads, explicitly pinned from outside the checkout.
    await Bun.write(path.join(directory, "bunfig.toml"), "[test]\npreload = " + JSON.stringify([
      path.join(repo, "script/test-guard.ts"), path.join(repo, "script/test-omni-control.ts"), path.join(import.meta.dir, "preload.ts"),
    ]) + "\n")
    // Explicit environment, never inherit real credentials or mutate this
    // test process's environment. All child paths and names are synthetic.
    const child = Bun.spawn([process.execPath, "--no-env-file", "test", "--reporter=junit", "--reporter-outfile=" + junit, fixture], {
      cwd: directory, stdout: "pipe", stderr: "pipe", timeout: 8000, killSignal: "SIGKILL",
      env: boardTestEnvironment(directory),
    })
    try {
      const [rc, stdout, stderr] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
      const xml = await Bun.file(junit).exists() ? await Bun.file(junit).text() : ""
      const trace = stdout.split(/\r?\n/u).filter((line) => line.startsWith("BOARD_TIMEOUT_TRACE "))
        .map((line) => JSON.parse(line.slice("BOARD_TIMEOUT_TRACE ".length)) as Trace)
      // Preserve raw child stdout/stderr/JUnit including actual intentional red
      // tests and exact process exit; don't manufacture timeout or failure text.
      console.log("BOARD_TIMEOUT_CHILD " + JSON.stringify({ mode, rc, signal: child.signalCode, trace, stdout, stderr, xml }))
      expect(child.signalCode).toBeNull()
      const cases = [...xml.matchAll(/<testcase name="([^"]+)"[^>]*?(?:\/>|>([\s\S]*?)<\/testcase>)/gu)]
        .map((entry) => ({ name: entry[1], failure: entry[2]?.match(/<failure type="([^"]+)"/u)?.[1] ?? null }))
      expect(cases.map((entry) => entry.name)).toEqual([firstCase, secondCase])
      expect(xml).not.toContain("<skipped")
      return { rc, trace, output: stdout + "\n" + stderr, cases }
    } finally {
      // Even if output/receipt reading fails, no child can outlive this
      // test's directory or leave a suspended effect in the parent process.
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL")
      await child.exited
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

const acquisition = (event: string, value: string, previous: string | null): Trace => ({ event, value, previous })
const observation = (event: string, value: string | null): Trace => ({ event, value })
const commonStart = [acquisition("first-acquired", first, null), observation("first-waiting", first)]
const final = (value: string | null) => [observation("before-final-cleanup", value), observation("after-final-cleanup", null)]

test("actual Bun timeout can leave a scoped effect that overwrites the next synthetic grant", async () => {
  const result = await runChild("unsafe")
  expect(result.rc).toBe(1)
  expect(result.output).toContain("(fail) " + firstCase)
  expect(result.output).toContain("this test timed out after 250ms")
  expect(result.cases.map((entry) => entry.failure)).toEqual(["TimeoutError", "AssertionError"])
  expect(result.output).toContain("(fail) " + secondCase)
  expect(result.trace).toEqual([
    ...commonStart, acquisition("second-acquired", second, first), observation("second-started", second),
    observation("first-resumed", second), observation("first-released", null),
    observation("first-finished", null), observation("second-observed-after-first-release", null),
    observation("second-released", first), ...final(first),
  ])
}, 15000)

test("bounded Effect interruption and joined cleanup preserve the next synthetic grant", async () => {
  const result = await runChild("controlled")
  expect(result.rc).toBe(0)
  expect(result.cases.map((entry) => entry.failure)).toEqual([null, null])
  expect(result.output).toContain("(pass) " + firstCase)
  expect(result.output).toContain("(pass) " + secondCase)
  expect(result.trace).toEqual([
    ...commonStart, observation("first-released", null), observation("first-interrupted-and-joined", null),
    acquisition("second-acquired", second, null), observation("second-started", second),
    observation("second-observed-after-first-release", second), observation("second-released", null),
    ...final(null),
  ])
}, 15000)

test("diagnostic rejects omitted synthetic grant restoration even after interruption joins", async () => {
  const result = await runChild("omit-restore")
  expect(result.rc).toBe(1)
  expect(result.cases.map((entry) => entry.failure)).toEqual(["AssertionError", null])
  expect(result.output).toContain("(fail) " + firstCase)
  expect(result.output).toContain("(pass) " + secondCase)
  expect(result.trace).toEqual([
    ...commonStart, observation("first-released", first), observation("first-interrupted-and-joined", first),
    acquisition("second-acquired", second, first), observation("second-started", second),
    observation("second-observed-after-first-release", second), observation("second-released", first),
    ...final(first),
  ])
}, 15000)

test("owned Board worker deadline kills root and descendants before a fresh grant process", async () => {
  expectSpawn(import.meta.path)
  const root = await mkdtemp(path.join(tmpdir(), "board-worker-proof-"))
  const fixture = tree(2)
  const key = "ORCHESTRA_TEST_TIMEOUT_GRANT_" + randomUUID().replaceAll("-", "")
  const environment = boardWorkerEnvironment(root)
  const command = (exe: string, args: string[], env: Record<string, string | undefined>) =>
    ChildProcess.make(exe, args, { cwd: root, extendEnv: false, env, shell: false,
      stdin: "ignore", stdout: "pipe", stderr: "pipe", killSignal: "SIGKILL", forceKillAfter: 0 })
  try {
    expect(environment.ORCHESTRA_RIVET_ATLAS_CONTEXT).toBeUndefined()
    await Bun.write(path.join(root, ".env"), dotenvKey + "=synthetic\n")
    // Keep the shared birth/nonce fixture, but propagate the no-dotenv
    // flag through its actual recursive spawn and assert it at every depth.
    const [flag, encoded, ...args] = fixture.args
    if (flag !== "-e" || !encoded.startsWith("const S = ") || !encoded.endsWith("; eval(S)")) throw Error("unexpected tree fixture")
    const body: string = JSON.parse(encoded.slice("const S = ".length, -"; eval(S)".length))
    const needle = '["-e", "const S = "'
    if (body.split(needle).length !== 2) throw Error("unexpected recursive tree spawn")
    const protectedBody = 'if (process.env[' + JSON.stringify(dotenvKey) + '] !== undefined) throw Error("synthetic dotenv loaded");\n' +
      body.replace(needle, '["--no-env-file", "-e", "const S = "')
    const protectedArgs = ["--no-env-file", "-e", "const S = " + JSON.stringify(protectedBody) + "; eval(S)", ...args]
    // Windows establishes each birth via a separately bounded CIM query.
    // This is synthetic fixture startup, never a Board case deadline.
    const treeBudget = process.platform === "win32" ? 65_000 : 2000
    const timed = await runOwnedBoardChild(command(fixture.command, protectedArgs, { ...environment, [key]: "first" }),
      treeBudget)
    const records = (await readdir(path.join(tmpdir(), fixture.nonce))).filter((file) => file.endsWith(".json"))
    const remaining = await gone(fixture.nonce)
    const swept = await sweep(fixture.nonce)
    console.log("BOARD_OWNED_TREE " + JSON.stringify({ timed, records, remaining, swept }))
    expect(timed.timedOut).toBe(true)
    expect(timed.stdout).toContain(fixture.ready)
    expect(records).toHaveLength(fixture.size)
    expect(remaining).toBe(0)
    expect(swept).toEqual([])
    const fresh = await runOwnedBoardChild(command(process.execPath, ["--no-env-file", "-e",
      'if (process.env[' + JSON.stringify(key) + '] !== undefined || process.env[' + JSON.stringify(dotenvKey) + '] !== undefined) process.exit(9); console.log("clean grant environment")'],
      boardWorkerEnvironment(root)), process.platform === "win32" ? 5000 : 2000)
    expect(fresh.timedOut).toBe(false)
    expect(fresh.exitCode).toBe(0)
    expect(fresh.stdout).toContain("clean grant environment")
    // Negative sensitivity uses the actual child process and the actual missing JUnit receipt.
    expect(() => exactBoardCase("", "test/board-rivet-atlas.test.ts", "synthetic custody")).toThrow()
  } finally {
    await reap(fixture.nonce)
    await rm(path.join(tmpdir(), fixture.nonce), { recursive: true, force: true })
    await rm(root, { recursive: true, force: true })
  }
}, process.platform === "win32" ? 120_000 : 30_000)

test("Board worker rejects broad invocation, wrong filter and wrong nonce and isolates dotenv",
  async () => {
    expectSpawn(import.meta.path)
    await runBoardWorkerControls(import.meta.path)
  }, 180_000)

import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect, Exit } from "effect"
import { GeminiProcess } from "../src/process"
import { GeminiRuntime } from "../src/runtime"
import { fixture, gone } from "./fixture/process"
import { mapping } from "./fixture/selection"

const processes = AppNodeBuilder.build(AppProcess.node)
const run = <A, E>(effect: Effect.Effect<A, E, AppProcess.Service>) =>
  Effect.runPromise(effect.pipe(Effect.provide(processes)))

async function configured(mode = "normal") {
  const peer = await fixture(mode)
  const home = path.join(peer.directory, "home")
  const settings = path.join(home, ".gemini", "antigravity-cli", "settings.json")
  await mkdir(path.dirname(settings), { recursive: true })
  const writeSettings = (value: unknown) => writeFile(settings, JSON.stringify(value))
  await writeSettings({ toolPermission: "strict" })
  return {
    peer, settings, writeSettings,
    options: {
      executable: peer.executable, cwd: peer.directory,
      env: { ...peer.env, HOME: home, GEMINI_API_KEY: "untouched-fixture-value" },
    },
    [Symbol.asyncDispose]: () => peer[Symbol.asyncDispose](),
  }
}

test.skipIf(process.platform !== "linux")("runtime account polls preserve native environment and create no ACP sessions", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured()
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make(f.options)
    f.options.env.GEMINI_API_KEY = "changed-after-capture"
    for (let index = 0; index < 3; index++) {
      expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "unknown" })
      expect(yield* runtime.inspect).toEqual({
        account: { installation: "installed", authentication: "unknown" },
        version: "1.5.29", reason: "session-unobserved", policy: "configured",
      })
    }
    const options = runtime.turnOptions(mapping)!
    expect(options.env.HOME).toBe(path.dirname(path.dirname(path.dirname(f.settings))))
    expect(options.env.GEMINI_API_KEY).toBe("untouched-fixture-value")
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"]])
    expect(existsSync(f.peer.env.FIXTURE_REQUESTS)).toBe(false)
    expect(JSON.stringify(yield* runtime.inspect)).not.toContain("fixture-value")
  })))
  expect(JSON.parse(await readFile(f.settings, "utf8"))).toEqual({ toolPermission: "strict" })
})

test.skipIf(process.platform !== "linux")("only actual bound ACP setup distinguishes signed-out from an unavailable session", async () => {
  expectSpawn(import.meta.path)
  for (const mode of ["auth-required", "setup-failure"] as const) {
    await using f = await configured(mode)
    await run(Effect.scoped(Effect.gen(function* () {
      const runtime = yield* GeminiRuntime.make(f.options)
      const options = runtime.turnOptions(mapping)!
      const result = yield* GeminiProcess.withSession({
        executable: options.executable, cwd: options.cwd, env: options.env, observer: options.observer,
        coreSessionID: "core-runtime-session", onUpdate: () => {},
      }, () => Effect.die("A refused setup cannot provide a session")).pipe(Effect.exit)
      expect(Exit.isFailure(result)).toBe(true)
      expect(yield* runtime.inspect).toEqual({
        account: { installation: "installed", authentication: mode === "auth-required" ? "signed-out" : "unknown" },
        version: "1.5.29", reason: mode === "auth-required" ? "authentication-required" : "session-unavailable",
        policy: "configured",
      })
      expect((yield* Effect.promise(f.peer.requests)).map((request) => request.method))
        .toEqual(["initialize", "session/new"])
      expect(gone(yield* Effect.promise(f.peer.pid))).toBe(true)
      expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"], ["acp"]])
      yield* runtime.account.observe
      expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"], ["acp"]])
    })))
  }
})

test.skipIf(process.platform !== "linux")("runtime binds observation to the captured executable, cwd, environment and Core Session before spawn", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured()
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make(f.options)
    const options = runtime.turnOptions(mapping)!
    const bound = {
      executable: options.executable, cwd: options.cwd, env: options.env, observer: options.observer,
      coreSessionID: "core-runtime-session", onUpdate: () => {},
    }
    for (const changed of [
      { ...bound, executable: process.execPath },
      { ...bound, cwd: path.join(bound.cwd, "other") },
      { ...bound, env: { ...bound.env, HOME: path.join(bound.cwd, "other-home") } },
      { ...bound, coreSessionID: undefined },
      { ...bound, resumeID: " " },
    ]) {
      const result = yield* GeminiProcess.withSession(changed, () => Effect.die("Unbound session")).pipe(Effect.exit)
      expect(Exit.isFailure(result)).toBe(true)
    }
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "unknown" })
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"]])
    expect(existsSync(f.peer.env.FIXTURE_REQUESTS)).toBe(false)
  })))
})

test.skipIf(process.platform !== "linux")("route and strict settings are reread before each handoff and normal resume reuses the native Session", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured()
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make(f.options)
    const options = runtime.turnOptions(mapping)!
    const bound = {
      executable: options.executable, cwd: options.cwd, env: options.env, observer: options.observer,
      coreSessionID: "core-runtime-session", onUpdate: () => {},
    }
    const native = yield* GeminiProcess.withSession(bound, (session) => Effect.succeed(session.id))
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
    for (const [settings, policy] of [
      [{ toolPermission: "request-review" }, "strict-required"],
      [{ toolPermission: "strict", modelProvider: "gemini" }, "account-route-required"],
      [[], "settings-unavailable"],
    ] as const) {
      yield* Effect.promise(() => f.writeSettings(settings))
      expect((yield* runtime.inspect).policy).toBe(policy)
      const refused = yield* GeminiProcess.withSession({ ...bound, resumeID: native },
        () => Effect.die("Configuration changed before handoff")).pipe(Effect.exit)
      expect(Exit.isFailure(refused)).toBe(true)
      expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"], ["acp"]])
    }
    yield* Effect.promise(() => unlink(f.settings))
    expect((yield* runtime.inspect).policy).toBe("strict-required")
    expect(Exit.isFailure(yield* GeminiProcess.withSession({ ...bound, resumeID: native },
      () => Effect.die("Missing strict configuration")).pipe(Effect.exit))).toBe(true)
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"], ["acp"]])
    yield* Effect.promise(() => f.writeSettings({ toolPermission: "strict", modelProvider: "" }))
    expect(yield* GeminiProcess.withSession({ ...bound, resumeID: native }, (session) => Effect.succeed(session.id)))
      .toBe(native)
    expect(yield* runtime.inspect).toEqual({
      account: { installation: "installed", authentication: "signed-in" }, version: "1.5.29", policy: "configured",
    })
    const requests = yield* Effect.promise(f.peer.requests)
    expect(requests.map((request) => request.method)).toEqual(["initialize", "session/new", "initialize", "session/resume"])
    expect(requests[3].params.sessionId).toBe(native)
    expect((yield* Effect.promise(f.peer.pids)).every(gone)).toBe(true)
  })))
})

test.skipIf(process.platform !== "linux")("explicit ADC routing remains an actionable account-route requirement without changing the environment", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured()
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make({ ...f.options, env: { ...f.options.env, AGY_ADC_AUTH: "true" } })
    expect((yield* runtime.inspect).policy).toBe("account-route-required")
    const options = runtime.turnOptions(mapping)!
    expect(options.env.AGY_ADC_AUTH).toBe("true")
    const result = yield* GeminiProcess.withSession({
      executable: options.executable, cwd: options.cwd, env: options.env, observer: options.observer,
      coreSessionID: "core-runtime-session", onUpdate: () => {},
    }, () => Effect.die("ADC route was not selected for this adapter")).pipe(Effect.exit)
    expect(Exit.isFailure(result)).toBe(true)
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"]])
    expect(existsSync(f.peer.env.FIXTURE_REQUESTS)).toBe(false)
  })))
})

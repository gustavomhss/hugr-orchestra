import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect } from "effect"
import { ZCodeRuntime } from "../src/runtime"
import { RuntimeFixture } from "./fixture/runtime"

test("pinned registry report projects immutable native facts and preserves distinct providers of one account type", () => {
  const report = RuntimeFixture.report()
  report.accounts.push({ ...report.accounts[0]!, providerId: "another-native-zai-provider" })
  const observed = ZCodeRuntime.decode(JSON.stringify(report), "zai")
  expect(observed).toEqual({ ...report, accountType: "zai" as const })
  expect(observed?.accounts).toHaveLength(3)
  expect(Object.isFrozen(observed)).toBe(true)
  expect(Object.isFrozen(observed?.accounts)).toBe(true)
  expect(Object.isFrozen(observed?.accounts[0]?.access)).toBe(true)
  expect(Object.isFrozen(observed?.accounts[0]?.models)).toBe(true)
  expect(Object.isFrozen(observed?.accounts[0]?.models[0]?.reasoning.values)).toBe(true)
  expect(ZCodeRuntime.decode(JSON.stringify({ ...report, accounts: [] }), "bigmodel")?.accounts).toEqual([])
  expect(ZCodeRuntime.decode(JSON.stringify({
    ...report, accounts: report.accounts.map((account) => ({ ...account, authenticated: false, models: [] })),
  }), "zai")?.accounts.every((account) => !account.authenticated && !account.models.length)).toBe(true)
  expect(ZCodeRuntime.decode(JSON.stringify({
    ...report, accounts: [{
      ...report.accounts[0], models: [{ ...report.accounts[0]!.models[0], reasoning: { values: [] } }],
    }],
  }), "zai")?.accounts[0]?.models[0]?.reasoning).toEqual({ values: [] })
})

test("report decoder refuses version drift, API access, ambiguity within one provider and unrecognized account data", () => {
  const report = RuntimeFixture.report()
  const account = report.accounts[0]!
  const model = account.models[0]!
  const withAccount = (value: unknown) => JSON.stringify({ ...report, accounts: [value] })
  const withModel = (value: unknown) => withAccount({ ...account, models: [value] })
  const invalid = [
    ["malformed", "not-json"],
    ["bounded output", "x".repeat(64 * 1024 + 1)],
    ["schema", JSON.stringify({ ...report, schema: 2 })],
    ["source", JSON.stringify({ ...report, source: "a-different-source" })],
    ["CLI version", JSON.stringify({ ...report, cliVersion: "0.18.5" })],
    ["protocol", JSON.stringify({ ...report, runtimeProtocol: { name: "ZCode Protocol", version: 2 } })],
    ["basis", JSON.stringify({ ...report, accountBasis: "live-entitlement" })],
    ["extra field", JSON.stringify({ ...report, credentials: "never-return-this" })],
    ["extra protocol", JSON.stringify({ ...report, runtimeProtocol: { ...report.runtimeProtocol, token: "fixture" } })],
    ["API access", withAccount({ ...account, access: { type: "api-key", apiKey: "fixture-only" } })],
    ["wrong plan", withAccount({ ...account, access: { ...account.access, mode: "api" } })],
    ["wrong family", withAccount({ ...account, access: { ...account.access, accountType: "unknown" } })],
    ["extra access", withAccount({ ...account, access: { ...account.access, token: "fixture-only" } })],
    ["extra account", withAccount({ ...account, profile: { email: "fixture.invalid" } })],
    ["duplicate provider", JSON.stringify({ ...report, accounts: [account, account] })],
    ["blank provider", withAccount({ ...account, providerId: " " })],
    ["account state", withAccount({ ...account, authenticated: "true" })],
    ["duplicate model", withAccount({ ...account, models: [model, model] })],
    ["control ID", withModel({ ...model, modelId: "GLM-5.4\n" })],
    ["extra model", withModel({ ...model, apiKey: "fixture-only" })],
    ["context window", withModel({ ...model, contextWindow: 0 })],
    ["missing context", withModel({ ...model, contextWindow: undefined })],
    ["output maximum", withModel({ ...model, maxOutputTokens: 1.5 })],
    ["text capability", withModel({ ...model, supportsText: "true" })],
    ["tool capability", withModel({ ...model, supportsToolCall: undefined })],
    ["duplicate reasoning", withModel({ ...model, reasoning: { values: ["high", "high"], defaultLevel: "high" } })],
    ["inconsistent default", withModel({ ...model, reasoning: { values: ["low", "high"], defaultLevel: "low" } })],
    ["missing option", withModel({ ...model, reasoning: { values: [], defaultLevel: "high" } })],
    ["extra option", withModel({ ...model, reasoning: { ...model.reasoning, arbitrary: true } })],
    ["account bound", JSON.stringify({
      ...report, accounts: Array.from({ length: 17 }, (_, index) => ({ ...account, providerId: "provider-" + index })),
    })],
    ["model bound", withAccount({
      ...account, models: Array.from({ length: 257 }, (_, index) => ({ ...model, modelId: "model-" + index })),
    })],
    ["reasoning bound", withModel({
      ...model, reasoning: { values: Array.from({ length: 129 }, (_, index) => "choice-" + index) },
    })],
  ] as const
  for (const [name, raw] of invalid) expect(ZCodeRuntime.decode(raw, "zai"), name).toBeUndefined()
  expect(ZCodeRuntime.decode(JSON.stringify(report), "other")).toBeUndefined()
})

test.skipIf(process.platform !== "linux")("controlled observations use owned private profiles, fresh account facts and a frozen owner environment", async () => {
  expectSpawn(import.meta.path)
  await using f = await RuntimeFixture.make()
  const originalHome = f.environment.HOME
  const runtime = await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    expect(runtime.accountType).toBe("zai")
    expect(runtime.nativeDataRoot).toBe(f.global.home)
    expect(runtime.root).toBe(path.join(f.global.data, "plugin-mode", "glm"))
    const invocation = yield* runtime.invocation
    expect(invocation?.executable).toBe(yield* Effect.promise(() => fs.realpath(f.executable)))
    expect(invocation?.cwd).toBe(path.join(runtime.root, "observe"))
    expect(invocation?.env.HOME).toBe(originalHome)
    expect(invocation?.env.ZCODE_DATA_BASE_DIR).toBe(f.global.home)
    expect(invocation?.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE).toBeUndefined()
    expect(Object.isFrozen(invocation?.env)).toBe(true)
    f.environment.HOME = path.join(f.directory, "later-project-home")
    f.environment.PATH = path.join(f.directory, "later-project-bin")
    f.environment.ORCHESTRA_ZCODE_ACCOUNT_TYPE = "bigmodel"
    expect((yield* runtime.observe)?.accountType).toBe("zai")
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
    expect(runtime.account.login).toBe("unsupported")
    expect(runtime.account.signIn).toBeUndefined()
    const signedOut = RuntimeFixture.report()
    signedOut.accounts[0]!.authenticated = false
    signedOut.accounts[0]!.models = []
    yield* Effect.promise(() => f.setReport(signedOut))
    // Another family remains signed in; it must not supply the selected account's authentication.
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-out" })
    expect((yield* runtime.invocation)?.env.HOME).toBe(originalHome)
    return runtime
  })))
  const calls = await f.calls()
  expect(calls).toHaveLength(3)
  expect(new Set(calls.map((call) => call.home)).size).toBe(3)
  for (const call of calls) {
    expect(call.args).toEqual(["observe"])
    expect(call.cwd).toBe(path.join(runtime.root, "observe"))
    expect(path.dirname(call.home)).toBe(call.cwd)
    expect(call.home).not.toBe(originalHome)
    expect(call.nativeDataRoot).toBe(f.global.home)
    expect(call.ownerSentinel).toBe(true)
    expect(call.config).toEqual({ plugins: { enabled: false }, hooks: { enabled: false, events: {} }, features: { mcp: false } })
    expect(call.personal).toEqual({
      schemaVersion: 1, config: {
        providerConfigRules: { providerRules: [] },
        modelConfigRules: { providerModelRules: [], manualProviderModelRules: [] },
      },
    })
    expect([call.homeMode, call.configMode, call.personalMode]).toEqual([0o700, 0o600, 0o600])
    expect(await fs.stat(call.home).then(() => "exists", (error: NodeJS.ErrnoException) => error.code)).toBe("ENOENT")
  }
  expect(await RuntimeFixture.run(f, runtime.invocation)).toBeUndefined()
  expect(await RuntimeFixture.run(f, runtime.observe)).toBeUndefined()
  expect(await RuntimeFixture.run(f, runtime.account.observe)).toEqual(ExecutionHost.UNKNOWN_ACCOUNT)
  expect(runtime.account.login).toBe("unsupported")
  expect(await f.calls()).toHaveLength(3)
})

test.skipIf(process.platform !== "linux")("missing launcher does not fail its global owner and a later installation uses the original absolute PATH", async () => {
  expectSpawn(import.meta.path)
  await using f = await RuntimeFixture.make({ installed: false })
  await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    expect(yield* runtime.invocation).toBeUndefined()
    expect(yield* runtime.account.observe).toEqual({ installation: "uninstalled", authentication: "unknown" })
    expect(yield* Effect.promise(f.calls)).toEqual([])
    f.environment.PATH = "."
    yield* Effect.promise(() => f.install())
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
  })))
  expect((await f.calls()).map((call) => call.args)).toEqual([["observe"]])
})

test.skipIf(process.platform !== "linux")("invalid account or native-root configuration stays unavailable before a launcher can run", async () => {
  for (const item of [
    { environment: { ORCHESTRA_ZCODE_ACCOUNT_TYPE: "another-account" }, installation: "installed" },
    { environment: { ZCODE_DATA_BASE_DIR: "relative-native-home" }, installation: "installed" },
    { environment: { ORCHESTRA_ZCODE_EXECUTABLE: "relative-wrapper" }, installation: "unknown" },
    { environment: { ORCHESTRA_ZCODE_EXECUTABLE: "/fixture/missing-explicit-wrapper" }, installation: "unknown" },
  ] as const) {
    await using f = await RuntimeFixture.make({ environment: item.environment })
    await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
      const runtime = yield* ZCodeRuntime.make
      expect(yield* runtime.invocation).toBeUndefined()
      expect(yield* runtime.observe).toBeUndefined()
      expect(yield* runtime.account.observe).toEqual({ installation: item.installation, authentication: "unknown" })
      expect(runtime.account.login).toBe("unsupported")
    })))
    expect(await f.calls()).toEqual([])
  }
})

test.skipIf(process.platform !== "linux")("installed launcher identity stays installed when native version or report decoding fails", async () => {
  expectSpawn(import.meta.path)
  await using f = await RuntimeFixture.make()
  await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    for (const report of [{ ...RuntimeFixture.report(), cliVersion: "0.18.5" }, "malformed-registry-report"]) {
      yield* Effect.promise(() => f.setReport(report))
      expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "unknown" })
    }
  })))
  expect((await f.calls()).map((call) => call.args)).toEqual([["observe"], ["observe"]])
})

test.skipIf(process.platform !== "linux")("stock Z.AI login shares the native data root; BigModel never offers that unrelated login action", async () => {
  expectSpawn(import.meta.path)
  await using f = await RuntimeFixture.make({ stock: true })
  f.environment.ZCODE_DATA_BASE_DIR = path.join(f.directory, "selected-native-home")
  const runtime = await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
    expect(runtime.account.login).toBe("supported")
    const action = runtime.account.signIn
    if (action?.kind !== "browser-only") throw new Error("Expected the existing stock-CLI browser login")
    const receipt = yield* action.start
    expect(receipt.url).toBe(RuntimeFixture.loginURL)
    for (;;) {
      const status = yield* action.status(receipt.id)
      if (status !== "pending") {
        expect(status).toBe("completed")
        break
      }
      yield* Effect.sleep("20 millis")
    }
    return runtime
  })).pipe(Effect.timeout("15 seconds")))
  const calls = await f.calls()
  expect(calls.map((call) => call.args)).toEqual([
    ["observe"], ["doctor", "--json"], ["login", "zai", "--no-browser", "--json"],
  ])
  expect(calls.every((call) => call.nativeDataRoot === f.environment.ZCODE_DATA_BASE_DIR)).toBe(true)
  expect(calls.every((call) => call.cwd === path.join(runtime.root, "observe"))).toBe(true)
  expect(calls.slice(1).every((call) => call.home === f.environment.HOME)).toBe(true)
  expect(runtime.account.login).toBe("unsupported")
  expect(runtime.account.signIn).toBeUndefined()

  await using other = await RuntimeFixture.make({ stock: true, environment: { ORCHESTRA_ZCODE_ACCOUNT_TYPE: "bigmodel" } })
  await RuntimeFixture.run(other, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    expect(runtime.accountType).toBe("bigmodel")
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
    expect(runtime.account.login).toBe("unsupported")
    expect(runtime.account.signIn).toBeUndefined()
  })))
  expect((await other.calls()).map((call) => call.args)).toEqual([["observe"]])
})

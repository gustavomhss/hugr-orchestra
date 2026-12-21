import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect } from "effect"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { ProviderV2 } from "@orchestra/core/provider"
import { GeminiAccount } from "../src/account"
import { GeminiHost } from "../src/host"

const processes = AppNodeBuilder.build(AppProcess.node)
const run = (options: GeminiAccount.Options) =>
  Effect.runPromise(GeminiAccount.observe(options).pipe(Effect.provide(processes)))

async function fixture(version: string) {
  const cwd = await mkdtemp(path.join(tmpdir(), "gemini-account-"))
  const executable = path.join(cwd, process.platform === "win32" ? "agy.exe" : "agy")
  const log = path.join(cwd, "calls")
  // The fixture supports only version identification. No account, quota, login or model operation.
  if (process.platform === "win32") {
    const built = await Bun.build({
      entrypoints: [path.join(import.meta.dir, "fixture", "account.ts")],
      target: "bun",
      compile: { outfile: executable, autoloadDotenv: false, autoloadBunfig: false, autoloadPackageJson: false, autoloadTsconfig: false },
    })
    expect(built.success, built.logs.join("\n")).toBe(true)
  } else {
    await writeFile(executable, [
      "#!/bin/sh",
      'printf "%s\\n" "$*" >> "$FIXTURE_LOG"',
      'case "$*" in',
      '  --version) printf "%s\\n" "$FIXTURE_VERSION" ;;',
      '  *) exit 97 ;;',
      'esac',
    ].join("\n") + "\n")
    await chmod(executable, 0o700)
  }
  const options = { executable, cwd, env: { FIXTURE_LOG: log, FIXTURE_VERSION: version, OWNER_NOTE: "not-public" } }
  return {
    options,
    calls: async () => existsSync(log) ? (await readFile(log, "utf8")).trim().split("\n") : [],
    [Symbol.asyncDispose]: () => rm(cwd, { recursive: true, force: true }),
  }
}

test.skipIf(process.platform !== "linux" && process.platform !== "win32")("version identifies the installed CLI without probing quota or inferring authentication", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("Antigravity CLI 1.5.29")
  const result = await run(f.options)
  expect(result).toEqual({
    account: { installation: "installed", authentication: "unknown" },
    version: "1.5.29", reason: "session-unobserved",
  })
  expect(JSON.stringify(result)).not.toContain("not-public")
  expect(await f.calls()).toEqual(["--version"])
})

test.skipIf(process.platform !== "linux")("the owner PATH discovers agy and missing installation is an honest separate state", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("1.5.29")
  expect(await run({ cwd: f.options.cwd, env: { ...f.options.env, PATH: f.options.cwd } })).toEqual({
    account: { installation: "installed", authentication: "unknown" },
    version: "1.5.29", reason: "session-unobserved",
  })
  expect(await run({ cwd: f.options.cwd, env: { PATH: path.join(f.options.cwd, "absent") } })).toEqual({
    account: { installation: "uninstalled", authentication: "unknown" }, reason: "not-installed",
  })
  expect(await f.calls()).toEqual(["--version"])
})

test.skipIf(process.platform !== "linux")("an unrecognized or oversized version is unavailable without fallback account probes", async () => {
  expectSpawn(import.meta.path)
  for (const version of ["arbitrary banner with 1.5.29", "x".repeat(70 * 1024)]) {
    await using f = await fixture(version)
    expect(await run(f.options)).toEqual({
      account: { installation: "installed", authentication: "unknown" }, reason: "version-unavailable",
    })
    expect(await f.calls()).toEqual(["--version"])
  }
})

test("relative executable overrides and project-relative observation directories are refused", async () => {
  expect(await run({ executable: "agy", cwd: "/fixture", env: {} })).toEqual({
    account: { installation: "unknown", authentication: "unknown" }, reason: "invalid-executable",
  })
  expect(await run({ executable: "/fixture/agy", cwd: ".", env: {} })).toEqual({
    account: { installation: "unknown", authentication: "unknown" }, reason: "invalid-cwd",
  })
})

test.skipIf(process.platform !== "linux")("matching ACP error fields without SDK identity cannot sign the account out", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("1.5.29")
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const account = yield* GeminiAccount.make(f.options)
    if (!account.invocation) throw new Error("Missing fixture invocation")
    const attempt = yield* account.observer.begin({ ...account.invocation, coreSessionID: "fixture-session" })
    attempt.rejected(new Error("Gemini ACP setup failed", {
      cause: { code: -32000, message: "Authentication required" },
    }))
    attempt.close()
    expect(yield* account.inspect).toEqual({
      account: { installation: "installed", authentication: "unknown" },
      version: "1.5.29", reason: "session-unavailable",
    })
  })).pipe(Effect.provide(processes)))
  expect(await f.calls()).toEqual(["--version"])
})

test.skipIf(process.platform !== "linux")("shared account polls reuse captured installation without creating sessions or claiming host qualification", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("1.5.29")
  const providerID = ProviderV2.ID.make("fixture-google")
  const prepared = GeminiAccount.make(f.options)
  // Capture occurs before the effect runs, as it does for the installed-runtime resolver.
  f.options.env.FIXTURE_VERSION = "not a version"
  const account = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const account = yield* prepared
    const firstHost = GeminiHost.make(account, providerID)
    const secondHost = GeminiHost.make(account, providerID)
    expect(firstHost.account).toBe(secondHost.account)
    const expected = {
      id: GeminiHost.ID, providerID, registration: "registered",
      qualification: "unqualified",
      account: { installation: "installed", authentication: "unknown" }, login: "unsupported",
    } as const
    for (const registry of [ExecutionHost.of([firstHost]), ExecutionHost.of([secondHost])]) {
      expect(yield* ExecutionHost.status(registry, GeminiHost.ID)).toEqual(expected)
      expect((yield* ExecutionHost.startLogin(registry, GeminiHost.ID).pipe(Effect.flip)).reason).toBe("unavailable")
    }
    expect(ExecutionHost.qualified(firstHost)).toBe(false)
    expect(ExecutionHost.supports(secondHost, "native-tools")).toBe(false)
    expect(yield* firstHost.describeModel({})).toEqual({ status: "unavailable", reason: "host-unavailable" })
    expect(yield* account.inspect).toEqual({
      account: expected.account, version: "1.5.29", reason: "session-unobserved",
    })
    expect(yield* Effect.promise(f.calls)).toEqual(["--version"])
    return account
  })).pipe(Effect.provide(processes)))
  expect(await Effect.runPromise(account.observe)).toEqual(ExecutionHost.UNKNOWN_ACCOUNT)
  expect(await Effect.runPromise(account.inspect)).toEqual({
    account: ExecutionHost.UNKNOWN_ACCOUNT, reason: "closed",
  })
  expect(await f.calls()).toEqual(["--version"])
})


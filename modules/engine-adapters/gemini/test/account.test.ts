import { expect, test } from "bun:test"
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
const run = (options: GeminiAccount.Options) => Effect.runPromise(GeminiAccount.observe(options).pipe(Effect.provide(processes)))

async function fixture(version: string, usage: string, exit = 0) {
  const cwd = await mkdtemp(path.join(tmpdir(), "gemini-account-"))
  const executable = path.join(cwd, process.platform === "win32" ? "fixture-agy.exe" : "fixture-agy")
  const log = path.join(cwd, "calls")
  // No real account, environment key, vendor network or prompt. Only the two documented fixed queries.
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
      '  "usage --json") printf "%s\\n" "$FIXTURE_USAGE"; exit "$FIXTURE_EXIT" ;;',
      '  *) exit 97 ;;',
      'esac',
    ].join("\n") + "\n")
    await chmod(executable, 0o700)
  }
  const options = { executable, cwd, env: { FIXTURE_LOG: log, FIXTURE_VERSION: version, FIXTURE_USAGE: usage, FIXTURE_EXIT: String(exit) } }
  return {
    options,
    calls: async () => (await readFile(log, "utf8")).trim().split("\n"),
    [Symbol.asyncDispose]: () => rm(cwd, { recursive: true, force: true }),
  }
}

test.skipIf(process.platform !== "linux" && process.platform !== "win32")("version and quota query are bounded observations, not authentication or subscription assertions", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("Antigravity CLI 1.5.22", '{"quota":[{"fixture":"not-public","remaining":42}]}')
  const result = await run(f.options)
  expect(result).toEqual({
    account: { installation: "installed", authentication: "unknown" },
    version: "1.5.22", quotaProbe: "json-response",
  })
  expect(JSON.stringify(result)).not.toContain("not-public")
  expect(await f.calls()).toEqual(["--version", "usage --json"])
})

test.skipIf(process.platform !== "linux")("older and unrecognized versions do not trigger an unsupported quota operation", async () => {
  expectSpawn(import.meta.path)
  await using old = await fixture("1.5.21", '{"fixture":true}')
  expect(await run(old.options)).toEqual({
    account: { installation: "installed", authentication: "unknown" },
    version: "1.5.21", quotaProbe: "not-probed",
  })
  expect(await old.calls()).toEqual(["--version"])
  await using invalid = await fixture("arbitrary banner with 1.5.22", '{"fixture":true}')
  expect(await run(invalid.options)).toEqual({
    account: { installation: "unknown", authentication: "unknown" }, quotaProbe: "not-probed",
  })
  expect(await invalid.calls()).toEqual(["--version"])
})

test.skipIf(process.platform !== "linux")("nonzero, invalid, empty and oversized quota responses never assert sign-out or publish diagnostics", async () => {
  expectSpawn(import.meta.path)
  for (const [response, exit] of [
    ['{"fixture":"auth refused"}', 1], ["private diagnostic", 0], ["{}", 0], ["x".repeat(70 * 1024), 0],
  ] as const) {
    await using f = await fixture("1.5.22", response, exit)
    expect(await run(f.options)).toEqual({
      account: { installation: "installed", authentication: "unknown" },
      version: "1.5.22", quotaProbe: "unavailable",
    })
    expect(await f.calls()).toEqual(["--version", "usage --json"])
  }
})

test("relative executables and project-relative working directories are not probed", async () => {
  const options = { executable: "agy", cwd: "/fixture", env: {} }
  for (const value of [options, { ...options, executable: "/fixture/agy", cwd: "." }])
    expect(await run(value)).toEqual({
      account: { installation: "unknown", authentication: "unknown" }, quotaProbe: "not-probed",
    })
})


test.skipIf(process.platform !== "linux")("private Gemini account service is shared across registries and closes with its owner", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("1.5.22", '{"quota":[{"fixture":"not-public"}]}')
  const providerID = ProviderV2.ID.make("fixture-google")
  const account = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const account = yield* GeminiAccount.make(f.options)
    const firstHost = GeminiHost.make(account, providerID)
    const secondHost = GeminiHost.make(account, providerID)
    const first = ExecutionHost.of([firstHost])
    const second = ExecutionHost.of([secondHost])
    expect(firstHost).not.toBe(secondHost)
    expect(firstHost.account).toBe(secondHost.account)
    // Mutating caller options must not retarget an already-owned observation.
    f.options.env.FIXTURE_VERSION = "not a version"
    const expected = {
      id: GeminiHost.ID, providerID, registration: "registered",
      qualification: "unqualified",
      account: { installation: "installed", authentication: "unknown" }, login: "unsupported",
    } as const
    for (const registry of [first, second]) {
      expect(yield* ExecutionHost.status(registry, GeminiHost.ID)).toEqual(expected)
      expect((yield* ExecutionHost.startLogin(registry, GeminiHost.ID).pipe(Effect.flip)).reason).toBe("unavailable")
    }
    expect(ExecutionHost.qualified(firstHost)).toBe(false)
    expect(ExecutionHost.supports(secondHost, "native-tools")).toBe(false)
    expect(yield* firstHost.describeModel({})).toEqual({ status: "unavailable", reason: "host-unavailable" })
    expect(yield* secondHost.describeModel({})).toEqual({ status: "unavailable", reason: "host-unavailable" })
    expect(yield* Effect.promise(f.calls)).toEqual(["--version", "usage --json", "--version", "usage --json"])
    return account
  })).pipe(Effect.provide(processes)))
  expect(await Effect.runPromise(account.observe)).toEqual(ExecutionHost.UNKNOWN_ACCOUNT)
  expect(await f.calls()).toEqual(["--version", "usage --json", "--version", "usage --json"])
})

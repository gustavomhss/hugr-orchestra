import { expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { removeExecuted } from "@orchestra/core/test/fixture/tmpdir"
import { Effect } from "effect"
import { ZCodeAccount } from "../src/account"

const processes = AppNodeBuilder.build(AppProcess.node)
const run = (options: ZCodeAccount.Options) => Effect.runPromise(ZCodeAccount.observe(options).pipe(Effect.provide(processes)))
const doctor = {
  cli: { name: "zcode", processName: "zcode-cli", version: "1.2.3" },
  runtime: { sea: true, cwd: "/private-fixture/workspace", execPath: "/private-fixture/zcode" },
  packaging: { default: "node-bundle", sea: "optional" },
}
async function fixture(output: string, exit = 0) {
  const cwd = await mkdtemp(path.join(tmpdir(), "zcode-doctor-"))
  const executable = path.join(cwd, process.platform === "win32" ? "fixture-zcode.exe" : "fixture-zcode")
  const log = path.join(cwd, "calls")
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
      '[ "$*" = "doctor --json" ] || exit 97',
      'printf "%s\\n" "$FIXTURE_OUTPUT"',
      'exit "$FIXTURE_EXIT"',
    ].join("\n") + "\n")
    await chmod(executable, 0o700)
  }
  const options = { executable, cwd, env: { FIXTURE_LOG: log, FIXTURE_OUTPUT: output, FIXTURE_EXIT: String(exit) } }
  return {
    options, calls: async () => (await readFile(log, "utf8")).trim().split("\n"),
    [Symbol.asyncDispose]: () => removeExecuted(cwd),
  }
}

test.skipIf(process.platform !== "linux" && process.platform !== "win32")("official ZCode doctor observes installation without exposing paths or asserting sign-in", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture(JSON.stringify(doctor))
  const result = await run(f.options)
  expect(result).toEqual({ account: { installation: "installed", authentication: "unknown" }, version: "1.2.3" })
  expect(JSON.stringify(result)).not.toContain("private-fixture")
  expect(await f.calls()).toEqual(["doctor --json"])
})

test.skipIf(process.platform !== "linux")("invalid identity, version, runtime, nonzero exit and over-budget output remain unknown", async () => {
  expectSpawn(import.meta.path)
  for (const [output, exit] of [
    [JSON.stringify(doctor), 1],
    [JSON.stringify({ ...doctor, cli: { ...doctor.cli, name: "foreign" } }), 0],
    [JSON.stringify({ ...doctor, cli: { ...doctor.cli, version: "unknown" } }), 0],
    [JSON.stringify({ ...doctor, runtime: {} }), 0],
    ["not JSON", 0], ["x".repeat(70 * 1024), 0],
  ] as const) {
    await using f = await fixture(output, exit)
    expect(await run(f.options)).toEqual({ account: { installation: "unknown", authentication: "unknown" } })
    expect(await f.calls()).toEqual(["doctor --json"])
  }
})

test("installation probe refuses relative executable and cwd before spawning", async () => {
  for (const options of [
    { executable: "zcode", cwd: "/fixture", env: {} },
    { executable: "/fixture/zcode", cwd: ".", env: {} },
  ]) expect(await run(options)).toEqual({ account: { installation: "unknown", authentication: "unknown" } })
})

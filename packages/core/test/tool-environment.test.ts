import { expect, test } from "bun:test"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { FSUtil } from "../src/fs-util"
import { AppProcess } from "../src/process"
import { ToolEnvironment } from "../src/tool-environment"
import { ToolSafety } from "../src/tool-safety"
import { ToolSafetySandbox } from "../src/tool-safety-sandbox"
import { expectSpawn } from "./fixture/omni-expect"
import { testEffect } from "./lib/effect"

test("minimal inheritance omits generic secrets and diagnostics contain only names", () => {
  const input = { PATH: "/bin", HOME: "/home/fixture", LC_ALL: "C", DATABASE_URL: "postgres://a:sentinel@host/db",
    CONNSTR: "sentinel-connection", CUSTOM: "sentinel-custom", NODE_OPTIONS: "--require attacker.cjs" }
  const original = { ...input }
  const selected = ToolEnvironment.select(input)
  expect(selected.env).toEqual({ PATH: "/bin", HOME: "/home/fixture", LC_ALL: "C" })
  expect(selected.omitted).toEqual(["DATABASE_URL", "CONNSTR", "CUSTOM", "NODE_OPTIONS"])
  expect(JSON.stringify({ omitted: selected.omitted, granted: selected.granted })).not.toContain("sentinel")
  expect(input).toEqual(original)
  expect(ToolEnvironment.select(input, ["DATABASE_URL"]).env).toEqual({
    PATH: "/bin", HOME: "/home/fixture", LC_ALL: "C", DATABASE_URL: input.DATABASE_URL,
  })
})

test("grants are exact bounded names and cannot preload code in a launcher", () => {
  for (const names of [["*"], ["DATABASE_*"], ["NODE_OPTIONS"], ["LD_PRELOAD"], Array.from({ length: 65 }, (_, i) => `V${i}`)])
    expect(() => ToolEnvironment.select({}, names)).toThrow("sandbox-environment-invalid-grants")
  expect(ToolEnvironment.select({ Path: "toolchain", SystemRoot: "windows", CONNSTR: "secret" }).env)
    .toEqual({ Path: "toolchain", SystemRoot: "windows" })
  expect(ToolEnvironment.select({ HTTPS_PROXY: "http://user:secret@proxy:8080" }).env).toEqual({})
  expect(ToolEnvironment.select({ HTTPS_PROXY: "http://sentinel@proxy:8080" }).env).toEqual({})
  expect(ToolEnvironment.select({ LC_API_KEY: "sentinel", LC_ALL: "C", GOFLAGS: "-trimpath" }).env)
    .toEqual({ LC_ALL: "C", GOFLAGS: "-trimpath" })
  expect(ToolEnvironment.select({ DATABASE_URL: "granted", database_url: "separate" }, ["DATABASE_URL"]).env)
    .toEqual(process.platform === "win32" ? { DATABASE_URL: "granted", database_url: "separate" } : { DATABASE_URL: "granted" })
  expect(ToolEnvironment.command({ RELAY_HOOK_PATH: "src/main.ts", CUSTOM_API_KEY: "bound" }))
    .toEqual({ RELAY_HOOK_PATH: "src/main.ts", CUSTOM_API_KEY: "bound" })
  for (const name of ["NODE_OPTIONS", "LD_PRELOAD", "BUN_PRELOAD", "BASH_ENV", "PYTHONPATH"])
    expect(() => ToolEnvironment.command({ [name]: "fixture" })).toThrow("sandbox-environment-invalid-command")
})

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))
it.live("confine rejects launcher bindings before sandbox acquisition", () => Effect.gen(function* () {
  for (const [name, value] of [
    ["NODE_OPTIONS", "--require sentinel.cjs"], ["LD_PRELOAD", "sentinel.so"],
    ["BUN_PRELOAD", "sentinel.ts"], ["BASH_ENV", "sentinel.sh"], ["PYTHONPATH", "sentinel"],
    ["INVALID-NAME", "sentinel"], ["OXLINT_TSGOLINT_PATH", "bad\0path"],
  ] as const) {
    const refused = yield* ToolSafetySandbox.confine({
      command: "never-start", args: [], cwd: process.cwd(), env: {}, commandEnvironment: { [name]: value }, acquire: false,
    }).pipe(Effect.flip)
    expect(refused.reason).toBe("sandbox-environment-invalid-command")
  }
}))

it.live("actual tool children receive only the host-granted secret without changing the owner", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const fs = yield* FSUtil.Service
  const processes = yield* AppProcess.Service
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "tool-env-" })
  const node = yield* ToolSafetySandbox.available("node")
  if (!node) throw new Error("Node runtime is required for the environment witness")
  const input = { PATH: process.env.PATH, DATABASE_URL: "postgres://fixture:sentinel@host/db", CONNSTR: "sentinel-other" }
  const script = "process.stdout.write(JSON.stringify({database:process.env.DATABASE_URL,other:process.env.CONNSTR}))"
  const run = (profile?: ToolSafety.Profile) => Effect.gen(function* () {
    const command = yield* ToolSafetySandbox.wrap(ChildProcess.make(node, ["-e", script], {
      cwd, env: input, extendEnv: false,
    })).pipe(Effect.provideService(ToolSafety.RuntimeProfile, profile))
    return yield* processes.run(command, { timeout: "5 seconds" })
  })
  const denied = yield* run()
  expect(denied.exitCode).toBe(0)
  expect(JSON.parse(denied.stdout.toString())).toEqual({})
  const granted = yield* run({ environment: { inherit: ["DATABASE_URL"] } })
  expect(granted.exitCode).toBe(0)
  expect(JSON.parse(granted.stdout.toString())).toEqual({ database: input.DATABASE_URL })
  expect(input.CONNSTR).toBe("sentinel-other")
}), 15_000)

export * as RuntimeFixture from "./runtime"

import fs from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { Global } from "@orchestra/core/global"
import { Effect } from "effect"
import { ZCodeRuntime } from "../../src/runtime"

const processes = AppNodeBuilder.build(AppProcess.node)
export const loginURL = "https://zcode.z.ai/fixture-only?state=no-real-account"

/** Controlled launcher output used to exercise the product runtime. This is not a native-account receipt. */
export function report() {
  return {
    schema: 1 as const, source: "82a618d43999f50b22115cfba5d602ec2c6b9e8b" as const, cliVersion: "0.18.4" as const,
    runtimeProtocol: { name: "ZCode Protocol" as const, version: 1 as const },
    accountBasis: "native-credential-presence" as const,
    accounts: (["zai", "bigmodel"] as const).map((accountType) => ({
      providerId: "account:" + accountType + "-individual-coding-plan",
      access: { type: "zhipu-account" as const, mode: "individual-coding-plan" as const, accountType },
      authenticated: true,
      models: [{
        modelId: "GLM-5.4", reasoning: { values: ["low", "high"], defaultLevel: "high" },
        contextWindow: 200_000, supportsText: true, supportsToolCall: true, maxOutputTokens: 32_000,
      }],
    })),
  }
}

export type Call = {
  readonly args: string[]
  readonly cwd: string
  readonly home: string
  readonly nativeDataRoot: string
  readonly ownerSentinel: boolean
  readonly config?: unknown
  readonly personal?: unknown
  readonly homeMode?: number
  readonly configMode?: number
  readonly personalMode?: number
}

export async function make(options: {
  readonly report?: unknown
  readonly environment?: Readonly<Record<string, string | undefined>>
  readonly installed?: boolean
  readonly stock?: boolean
} = {}) {
  const directory = await fs.mkdtemp(path.join(tmpdir(), "zcode-runtime-"))
  const bin = path.join(directory, "bin")
  const executable = path.join(bin, "orchestra-zcode")
  const stock = path.join(bin, "zcode")
  const log = path.join(directory, "calls.jsonl")
  const output = path.join(directory, "report.json")
  const peer = path.join(directory, "peer.mjs")
  await fs.mkdir(bin, { recursive: true })
  await fs.writeFile(log, "")
  await fs.writeFile(output, JSON.stringify(options.report ?? report()))
  await fs.writeFile(peer, [
    'import fs from "node:fs/promises"',
    'import path from "node:path"',
    'const args = process.argv.slice(2)',
    'const call = { args, cwd: process.cwd(), home: process.env.HOME, nativeDataRoot: process.env.ZCODE_DATA_BASE_DIR,',
    '  ownerSentinel: process.env.OWNER_SENTINEL === "fixture-owner" }',
    'if (args.length === 1 && args[0] === "observe") {',
    '  const config = path.join(process.env.HOME, ".zcode", "cli", "config.json")',
    '  const personal = process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE',
    '  Object.assign(call, { config: JSON.parse(await fs.readFile(config, "utf8")),',
    '    personal: JSON.parse(await fs.readFile(personal, "utf8")),',
    '    homeMode: (await fs.stat(process.env.HOME)).mode & 0o777,',
    '    configMode: (await fs.stat(config)).mode & 0o777, personalMode: (await fs.stat(personal)).mode & 0o777 })',
    '  await fs.appendFile(process.env.FIXTURE_LOG, JSON.stringify(call) + "\\n")',
    '  process.stdout.write(await fs.readFile(process.env.FIXTURE_REPORT, "utf8"))',
    '} else if (args.join(" ") === "doctor --json") {',
    '  await fs.appendFile(process.env.FIXTURE_LOG, JSON.stringify(call) + "\\n")',
    '  process.stdout.write(JSON.stringify({ cli: { name: "zcode", processName: "zcode-cli", version: "0.18.4" },',
    '    runtime: { sea: false }, packaging: { default: "node-bundle", sea: "optional" } }) + "\\n")',
    '} else if (args.join(" ") === "login zai --no-browser --json") {',
    '  await fs.appendFile(process.env.FIXTURE_LOG, JSON.stringify(call) + "\\n")',
    '  process.stderr.write("Open this URL to sign in:\\n" + ' + JSON.stringify(loginURL) + ' + "\\n")',
    '  process.stdout.write(JSON.stringify({ status: "ready", provider: "zai", browserOpened: false,',
    '    model: "fixture", user: { user_id: "fixture-only" } }) + "\\n")',
    '} else { process.exitCode = 97 }',
  ].join("\n") + "\n")
  const install = async (file = executable) => {
    await fs.writeFile(file, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n', { mode: 0o700 })
    await fs.chmod(file, 0o700)
  }
  if (options.installed !== false) await install()
  if (options.stock) await install(stock)
  const environment: Record<string, string | undefined> = {
    PATH: bin, HOME: path.join(directory, "owner-home"), USERPROFILE: path.join(directory, "owner-home"),
    FIXTURE_BUN: process.execPath, FIXTURE_PEER: peer, FIXTURE_LOG: log, FIXTURE_REPORT: output,
    OWNER_SENTINEL: "fixture-owner", ...options.environment,
  }
  const global = Global.make({
    home: path.join(directory, "native-home"), data: path.join(directory, "data"),
    cache: path.join(directory, "cache"), config: path.join(directory, "config"), state: path.join(directory, "state"),
    tmp: path.join(directory, "tmp"), bin, log: path.join(directory, "logs"), repos: path.join(directory, "repos"),
  })
  return {
    directory, executable, environment, global, install,
    setReport: (value: unknown) => fs.writeFile(output, JSON.stringify(value)),
    calls: async (): Promise<Call[]> => (await fs.readFile(log, "utf8")).trim().split("\n")
      .filter(Boolean).map((line) => JSON.parse(line)),
    [Symbol.asyncDispose]: () => fs.rm(directory, { recursive: true, force: true }),
  }
}

export function run<A, E>(
  fixture: Awaited<ReturnType<typeof make>>,
  effect: Effect.Effect<A, E, Global.Service | AppProcess.Service>,
) {
  return Effect.runPromise(effect.pipe(
    Effect.provideService(Global.Service, fixture.global),
    Effect.provideService(ZCodeRuntime.Environment, fixture.environment),
    Effect.provide(processes),
  ))
}

import { afterAll, expect } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { LLMClient, LLMEvent } from "@orchestra/llm"
import { Cause, Effect, Exit, Fiber, Layer, Scope, Stream } from "effect"
import { adjust } from "effect/testing/TestClock"
import { ChildProcess } from "effect/unstable/process"
import { AgentV2 } from "../src/agent"
import { BackendToolkit } from "../src/backend-toolkit"
import { BackendToolkitManifest } from "../src/backend-toolkit/manifest"
import { LayerNode } from "../src/effect/layer-node"
import { FSUtil } from "../src/fs-util"
import { Global } from "../src/global"
import { PermissionV2 } from "../src/permission"
import { AppProcess } from "../src/process"
import { SessionV2 } from "../src/session"
import { Prompt } from "../src/session/prompt"
import { ExecutionHost } from "../src/session/runner"
import { hostedCall } from "../src/session/runner/hosted-call"
import { SessionRunnerModel } from "../src/session/runner/model"
import { SkillGuidance } from "../src/skill/guidance"
import { SystemContext } from "../src/system-context"
import { AllowedDomains } from "../src/tool/websearch"
import { ToolSafety } from "../src/tool-safety"
import { ToolSafetySandbox } from "../src/tool-safety-sandbox"
import { testEffect } from "./lib/effect"
import { expectSpawn } from "./fixture/omni-expect"
import { Harness, sessionID } from "./session-runner-harness"

const it = testEffect(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node])))
const command = '"$BACKEND_TOOLKIT_BIN/sqlc" version'

const fixture = (release?: Promise<void>) => Effect.gen(function* () {
  const fs = yield* FSUtil.Service
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "hosted-toolkit-" })
  const root = path.join(directory, "toolkit 'cache")
  const scope = yield* Scope.Scope
  const hits: string[] = []
  const received = Promise.withResolvers<void>()
  const name = process.platform === "win32" ? "sqlc.cmd" : "sqlc"
  const body = process.platform === "win32" ? "@echo fixture\r\n" : "#!/bin/sh\nprintf fixture\n"
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({ port: 0, fetch: async (request) => {
      hits.push(new URL(request.url).pathname)
      received.resolve()
      if (release) await release
      return new Response(body)
    } })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const pin = {
    artifact: {
      url: `http://127.0.0.1:${server.port}/${name}`,
      integrity: `sha256-${createHash("sha256").update(body).digest("base64")}` as const,
      format: "raw" as const,
      entries: [{ from: name, to: name, executable: true }],
    },
    executable: name,
  }
  const manifest = { sqlc: {
    id: "sqlc", version: "fixture", license: "MIT", upstream: "fixture/sqlc", dependencies: [],
    targets: { "darwin-arm64": pin, "darwin-x64": pin, "linux-arm64": pin, "linux-x64": pin, "win32-x64": pin },
  } } satisfies Readonly<Record<string, BackendToolkitManifest.Engine>>
  const provide = <A, E, R>(effect: Effect.Effect<A, E, R>) => effect.pipe(
    Effect.provideService(BackendToolkit.Root, root),
    Effect.provideService(BackendToolkit.Manifest, manifest),
  )
  const call = (toolkit?: AgentV2.Info["toolkit"], tool = "bash", args: Readonly<Record<string, unknown>> = { command }) =>
    hostedCall({ tool, args }, directory, scope, fs, toolkit).pipe(provide)
  return { directory, root, fs, hits, received, provide, call }
})

const refusal = (exit: Exit.Exit<unknown, unknown>) => Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined

it.live("hosted backend Bash prepares the named engine once and binds its command environment", () =>
  Effect.gen(function* () {
    const f = yield* fixture()
    const inherited = process.env.BACKEND_TOOLKIT_BIN
    const results = yield* Effect.all([f.call("backend"), f.call("backend")], { concurrency: "unbounded" })
    const text = results[0].input?.command
    expect(typeof text).toBe("string")
    // Spaces and apostrophes in an owned cache path stay one quoted environment argument.
    expect(text).toContain(`'BACKEND_TOOLKIT_BIN=${path.join(f.root, "bin").replaceAll("'", "'\\''")}'`)
    expect(text).toContain(`'PATH=${path.join(f.root, "bin").replaceAll("'", "'\\''")}${path.delimiter}`)
    expect(text).toStartWith("export ")
    expect(text).toEndWith(`\n${command}`)
    expect(results[1]).toEqual(results[0])
    expect(f.hits).toHaveLength(1)
    expect(yield* BackendToolkit.status("sqlc").pipe(f.provide)).toMatchObject([{ status: "ready" }])
    expect(process.env.BACKEND_TOOLKIT_BIN).toBe(inherited)
  }), 30_000,
)

it.live("only host-bound backend configuration enables preparation, never tool arguments or another tool", () =>
  Effect.gen(function* () {
    const f = yield* fixture()
    expect(yield* f.call(undefined, "bash", { command, toolkit: "backend" })).toEqual({})
    expect(yield* f.call("research")).toEqual({})
    expect(yield* f.call("backend", "read", { command, filePath: "a.ts" })).toEqual({})
    expect(f.hits).toEqual([])
    const ordinary = yield* f.call("backend", "bash", { command: "printf ordinary" }).pipe(
      Effect.provideService(AllowedDomains, ["example.test"]),
    )
    expect(ordinary.domains).toEqual(["example.test"])
    expect(ordinary.input?.command).toContain("BACKEND_TOOLKIT_BIN=")
    expect(ordinary.input?.command).toEndWith("\nprintf ordinary")
    expect(f.hits).toEqual([])
  }),
)

it.live.skipIf(process.platform !== "linux")("unconfined hosted bindings preserve Bash syntax, cwd and the SDK environment", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* fixture()
    const processes = yield* AppProcess.Service
    const bash = yield* ToolSafetySandbox.available("bash")
    if (!bash) throw new Error("BLOCKED: a real Bash is required for the hosted-shell witness")
    const next = path.join(f.directory, "next")
    yield* f.fs.makeDirectory(next)
    const source = [
      "set -o pipefail",
      "values=(alpha beta)",
      '[[ "${values[1]}" == beta ]] || exit 41',
      'printf "%s\\n" "$BACKEND_TOOLKIT_BIN"',
      "cd next",
    ].join("\n")
    const authorized = yield* f.call("backend", "bash", { command: source })
    if (typeof authorized.input?.command !== "string") throw new Error("Missing hosted toolkit command")
    const options = {
      cwd: f.directory,
      env: { ...ToolSafetySandbox.environment(), SDK_CONTEXT: "sdk-inherited" },
      extendEnv: false,
    }
    const result = yield* processes.run(ChildProcess.make(bash, ["-c", `${authorized.input.command}\nprintf '%s\\n' "$PWD" "\${values[0]}" "$SDK_CONTEXT"`], options), { timeout: "5 seconds" })
    expect(result.exitCode).toBe(0)
    expect(result.stdout.toString().trim().split("\n")).toEqual([
      path.join(f.root, "bin"), next, "alpha", "sdk-inherited",
    ])
    const refused = yield* processes.run(ChildProcess.make(bash, ["-c", `readonly BACKEND_TOOLKIT_BIN=/fixture-stale\n${authorized.input.command}\nprintf unsafe-marker`], options), { timeout: "5 seconds" })
    expect(refused.exitCode).not.toBe(0)
    expect(refused.stdout.toString()).toBe("")
    expect(refused.stderr.toString()).toContain("readonly")
    expect(f.hits).toEqual([])
  }), 30_000,
)

it.live("a hosted toolkit blocker keeps its exact unsupported reason and returns no executable command", () =>
  Effect.gen(function* () {
    const f = yield* fixture()
    const fs = f.fs
    const scope = yield* Scope.Scope
    const blocked = yield* hostedCall({ tool: "bash", args: { command } }, f.directory, scope, fs, "backend").pipe(
      f.provide,
      Effect.provideService(BackendToolkit.Target, { unsupported: "libc-musl" }),
      Effect.exit,
    )
    expect(refusal(blocked)).toMatchObject({
      _tag: "ToolSafety.Denied", reason: "backend-toolkit-not-ready", detail: "unsupported-target:libc-musl",
      message: expect.stringContaining("unsupported-target:libc-musl"),
    })
    expect(f.hits).toEqual([])
  }),
)

it.effect("a cold hosted acquisition refuses the handoff while fetching and continues to readiness", () =>
  Effect.gen(function* () {
    const release = Promise.withResolvers<void>()
    const f = yield* fixture(release.promise)
    yield* Effect.addFinalizer(() => Effect.sync(() => release.resolve()))
    const pending = yield* f.call("backend").pipe(Effect.exit, Effect.forkChild)
    yield* Effect.promise(() => f.received.promise)
    yield* adjust(60_001)
    const blocked = yield* Fiber.join(pending)
    release.resolve()
    yield* BackendToolkit.ensure("sqlc").pipe(f.provide)
    expect(refusal(blocked)).toMatchObject({
      _tag: "ToolSafety.Denied", reason: "backend-toolkit-not-ready", detail: "toolkit-not-ready:fetching:sqlc",
    })
    expect(yield* BackendToolkit.status("sqlc").pipe(f.provide)).toMatchObject([{ status: "ready" }])
    expect(f.hits).toHaveLength(1)
  }), 30_000,
)

it.live("toolkit preparation does not bypass the hosted sandbox's existing fail-closed checks", () =>
  Effect.gen(function* () {
    const f = yield* fixture()
    const profile: ToolSafety.Profile = { sandbox: { enabled: true, allowedUnixSockets: "invalid" as unknown as [] } }
    const blocked = yield* f.call("backend").pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, profile),
      Effect.exit,
    )
    expect(refusal(blocked)).toMatchObject({ _tag: "ToolSafety.Denied", reason: "sandbox-unix-socket-invalid-grants" })
    expect(profile.sandbox?.allowedUnixSockets as unknown).toBe("invalid")
    expect(ToolSafetySandbox.environment({ BACKEND_TOOLKIT_BIN: "untrusted" })).not.toHaveProperty("BACKEND_TOOLKIT_BIN")
  }), 30_000,
)

const runnerRoot = realpathSync(mkdtempSync(path.join(tmpdir(), "hosted-toolkit-runner-")))
afterAll(() => rmSync(runnerRoot, { recursive: true, force: true }))
const permission = { denied: true, calls: [] as string[] }
const seen: { permission?: unknown; blocked?: unknown; allowed?: ExecutionHost.Authorization } = {}
const host: ExecutionHost.Interface = {
  id: "claude-code", stateKey: "claudeCode",
  describeModel: () => Effect.succeed({ status: "ready" as const }),
  stream: (turn) => Stream.unwrap(Effect.gen(function* () {
    const authorize = (callID: string, text: string) => turn.authorize({
      callID, tool: "Bash", action: "bash", resources: [text], safety: { tool: "bash", args: { command: text } },
    })
    seen.permission = refusal(yield* authorize("permission", command).pipe(Effect.exit))
    permission.denied = false
    seen.blocked = refusal(yield* authorize("unsupported", command).pipe(Effect.exit))
    seen.allowed = yield* authorize("ready", "printf ordinary")
    return Stream.fromIterable([
      LLMEvent.stepStart({ index: 0 }),
      LLMEvent.toolCall({ id: "ready", name: "bash", input: { command: "printf ordinary" }, providerExecuted: true }),
      LLMEvent.toolResult({ id: "ready", name: "bash", result: { type: "text", value: "ordinary" }, providerExecuted: true }),
      LLMEvent.stepFinish({ index: 0, reason: "stop" }),
    ])
  }).pipe(
    Effect.provideService(BackendToolkit.Root, path.join(runnerRoot, "toolkit")),
    Effect.provideService(BackendToolkit.Target, { unsupported: "fixture-target" }),
    Effect.orDie,
  )),
}
const runner = Harness.make({
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("unused"), stream: () => Stream.die("unexpected model call"), generate: () => Effect.die("unused"),
  })),
  models: SessionRunnerModel.layerWith(() => Effect.die("hosted turns do not resolve a provider model")),
  echo: Layer.empty,
  permissions: Layer.mock(PermissionV2.Service, {
    authorize: (input) => Effect.suspend(() => {
      permission.calls.push(input.action)
      return permission.denied ? Effect.fail(new PermissionV2.BlockedError({ rules: [] })) : Effect.void
    }),
  }),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([host])),
  directory: runnerRoot,
  replacements: [[Global.node, Global.layerWith({ data: path.join(runnerRoot, "data") })]],
})

runner.live("the runner binds the configured toolkit after permission and before built-in Bash handoff", () =>
  Effect.gen(function* () {
    yield* Harness.setupAt(runnerRoot)
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
      agent.engine = "claude-code"
      agent.mode = "primary"
      agent.toolkit = "backend"
    }))
    permission.denied = true
    permission.calls.length = 0
    const sessions = yield* SessionV2.Service
    yield* sessions.prompt({ sessionID, prompt: Prompt.make({ text: "Check the toolkit" }), resume: false })
    yield* sessions.resume(sessionID)
    expect(seen.permission).toBeInstanceOf(PermissionV2.BlockedError)
    expect(seen.blocked).toMatchObject({
      _tag: "ToolSafety.Denied", reason: "backend-toolkit-not-ready", detail: "unsupported-target:fixture-target",
    })
    expect(seen.allowed?.input?.command).toContain(`BACKEND_TOOLKIT_BIN=${path.join(runnerRoot, "toolkit", "bin")}`)
    expect(permission.calls).toEqual(["bash", "bash", "bash"])
  }), 30_000,
)

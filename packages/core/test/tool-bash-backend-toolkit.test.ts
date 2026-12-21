import { expect } from "bun:test"
import { createHash } from "crypto"
import fs from "fs/promises"
import path from "path"
import { Effect, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AgentV2 } from "../src/agent"
import { BackendToolkit } from "../src/backend-toolkit"
import { BackendToolkitManifest } from "../src/backend-toolkit/manifest"
import { BackendToolkitTarget } from "../src/backend-toolkit/target"
import { Config } from "../src/config"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNode } from "../src/effect/layer-node"
import { EventV2 } from "../src/event"
import { Location } from "../src/location"
import { LocationMutation } from "../src/location-mutation"
import { PermissionV2 } from "../src/permission"
import { AppProcess } from "../src/process"
import { Pty } from "../src/pty"
import { AbsolutePath } from "../src/schema"
import { SessionV2 } from "../src/session"
import { SessionProcess } from "../src/session-process"
import { BashTool } from "../src/tool/bash"
import { ToolRegistry } from "../src/tool/registry"
import { ToolOutputStore } from "../src/tool-output-store"
import { ToolSafety } from "../src/tool-safety"
import { location } from "./fixture/location"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"
import { it } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const windows = process.platform === "win32"
const backend = AgentV2.ID.make("fixture-backend")
const sessionID = SessionV2.ID.make("ses_bash_backend_toolkit_test")
const command = '"$BACKEND_TOOLKIT_BIN/sqlc" probe'
const call = (input: typeof BashTool.Input.Type, agent = backend) => ({
  sessionID,
  ...toolIdentity,
  agent,
  call: { type: "tool-call" as const, id: "call-backend-toolkit", name: "bash", input },
})

const environment = (values: Record<string, string | undefined>) => Effect.acquireRelease(
  Effect.sync(() => {
    const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]))
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    return previous
  }),
  (previous) => Effect.sync(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }),
)

// The manifest serves a tiny pinned native executable, so a cold Bash call exercises the real acquisition and shim.
const fixture = Effect.gen(function* () {
  const tmp = yield* Effect.acquireRelease(
    Effect.promise(() => tmpdir()),
    (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  )
  yield* environment({ ORCHESTRA_AGENT_TERMINAL: undefined })
  const project = path.join(tmp.path, "project")
  const root = path.join(tmp.path, "toolkit with spaces")
  const outside = path.join(tmp.path, "outside")
  const sentinel = path.join(outside, "sentinel")
  yield* Effect.promise(async () => {
    await fs.mkdir(project)
    await fs.mkdir(outside)
    await fs.writeFile(sentinel, "synthetic-private-control")
  })
  const name = windows ? "sqlc.cmd" : "sqlc"
  const script = windows ? "@echo backend-fixture %FIXTURE_GREETING%\r\n"
    : '#!/bin/sh\nprintf "backend-fixture %s\\n" "$FIXTURE_GREETING"\nif cat "$FIXTURE_SENTINEL" >/dev/null 2>&1; then printf "outside-readable\\n"; else printf "outside-denied\\n"; fi\n'
  const hits: string[] = []
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      port: 0,
      fetch: (request) => {
        const route = new URL(request.url).pathname
        hits.push(route)
        return route === "/" + name ? new Response(script) : new Response("missing", { status: 404 })
      },
    })),
    (server) => Effect.promise(() => server.stop(true)),
  )
  const manifest = (missing = false): Readonly<Record<string, BackendToolkitManifest.Engine>> => {
    const pin = {
      executable: name,
      artifact: {
        url: `http://127.0.0.1:${server.port}/${missing ? "missing/" : ""}${name}`,
        integrity: `sha256-${createHash("sha256").update(script).digest("base64")}` as const,
        format: "raw" as const,
        entries: [{ from: name, to: name, executable: true }],
      },
    }
    return { sqlc: {
      id: "sqlc", version: "fixture-shell-v1", license: "MIT", upstream: "fixture/engine", dependencies: [],
      env: { FIXTURE_GREETING: "hello", FIXTURE_SENTINEL: sentinel },
      targets: { "darwin-arm64": pin, "darwin-x64": pin, "linux-arm64": pin, "linux-x64": pin, "win32-x64": pin },
    } }
  }
  const within = <A, E, R>(self: Effect.Effect<A, E, R>) => self.pipe(
    Effect.provideService(BackendToolkit.Root, root),
    Effect.provideService(BackendToolkit.Manifest, manifest()),
    Effect.provideService(BackendToolkit.Target, BackendToolkitTarget.detect()),
  )
  return { project, root, outside, sentinel, hits, manifest, within }
})

const recording = (runs: ChildProcess.Command[]) => Layer.succeed(
  AppProcess.Service,
  AppProcess.Service.of({
    run: (command: ChildProcess.Command) => Effect.sync(() => {
      runs.push(command)
      return { command: "fixture", exitCode: 0, output: Buffer.from("fixture\n"), stdout: Buffer.alloc(0),
        stderr: Buffer.alloc(0), outputTruncated: false, stdoutTruncated: false, stderrTruncated: false }
    }),
  } as unknown as AppProcess.Interface),
)

const withTool = <A, E, R>(
  directory: string,
  body: (registry: ToolRegistry.Interface) => Effect.Effect<A, E, R>,
  options: {
    deny?: string
    assertions?: PermissionV2.AssertInput[]
    process?: Layer.Layer<AppProcess.Service>
    pty?: Layer.Layer<Pty.Service>
  } = {},
) => Effect.gen(function* () {
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => {
    // Selection is host metadata, not the agent id or its display name.
    draft.update(backend, (info) => { info.toolkit = "backend" })
    draft.update(AgentV2.ID.make("backend"), () => {})
  })
  const registry = yield* ToolRegistry.Service
  return yield* body(registry)
}).pipe(Effect.provide(AppNodeBuilder.build(
  LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, LocationMutation.node, BashTool.node, Location.node, EventV2.node, AgentV2.node]),
  [
    [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(directory) })))],
    [PermissionV2.node, Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
      evaluate: () => Effect.die("unused permission evaluation"),
      authorize: () => Effect.die("unused permission authorization"),
      askExplicit: () => Effect.die("unused explicit permission"),
      assert: (input) => Effect.sync(() => { options.assertions?.push(input) }).pipe(Effect.andThen(
        input.action === options.deny ? Effect.fail(new PermissionV2.BlockedError({
          rules: [{ action: input.action, resource: "*", effect: "deny" }],
        })) : Effect.void,
      )),
      ask: () => Effect.die("unused permission ask"),
      reply: () => Effect.die("unused permission reply"),
      cancelSession: () => Effect.void,
      get: () => Effect.die("unused permission get"),
      forSession: () => Effect.die("unused permission session"),
      list: () => Effect.die("unused permission list"),
    }))],
    [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
    [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    ...(options.process ? [[AppProcess.node, options.process] as const] : []),
    ...(options.pty ? [[Pty.node, options.pty] as const] : []),
  ],
)))

const childEnvironment = (command: ChildProcess.Command) => {
  if (command._tag !== "StandardCommand") throw new Error("expected a standard command")
  expect(command.options.extendEnv).toBe(false)
  return command.options.env
}

it.live("only host toolkit metadata injects its cache; ordinary commands do not acquire or change PATH", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    yield* environment({ BACKEND_TOOLKIT_BIN: "untrusted-host-value", GH_TOKEN: "synthetic-private-token" })
    const runs: ChildProcess.Command[] = []
    yield* withTool(f.project, (registry) => Effect.gen(function* () {
      for (const agent of [AgentV2.ID.make("backend"), AgentV2.ID.make("missing")]) {
        yield* settleTool(registry, call({ command }, agent))
      }
      yield* settleTool(registry, call({ command: "echo ordinary" }))
    }), { process: recording(runs) }).pipe(f.within)
    expect(runs).toHaveLength(3)
    expect(childEnvironment(runs[0]!)).not.toHaveProperty("BACKEND_TOOLKIT_BIN")
    expect(childEnvironment(runs[1]!)).not.toHaveProperty("BACKEND_TOOLKIT_BIN")
    expect(childEnvironment(runs[2]!)).toMatchObject({ BACKEND_TOOLKIT_BIN: path.join(f.root, "bin") })
    expect(childEnvironment(runs[2]!)?.PATH).toBe(childEnvironment(runs[0]!)?.PATH)
    for (const run of runs) expect(childEnvironment(run)).not.toHaveProperty("GH_TOKEN")
    expect(f.hits).toEqual([])
  }), 30_000,
)

it.live("permission, safety and background preflight denials do not acquire engines or launch commands", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const runs: ChildProcess.Command[] = []
    for (const deny of ["bash", "external_directory"]) {
      const assertions: PermissionV2.AssertInput[] = []
      const settled = yield* withTool(f.project, (registry) => settleTool(registry, call({
        command, ...(deny === "external_directory" ? { workdir: f.outside } : {}),
      })), { process: recording(runs), deny, assertions }).pipe(f.within)
      expect(settled.result.type).toBe("error")
      expect(JSON.stringify(settled)).toContain("permission rules deny")
      expect(assertions.at(-1)?.action).toBe(deny)
    }
    const held = yield* withTool(f.project, (registry) => settleTool(registry, call({
      command: "git reset --hard; " + command,
    })), { process: recording(runs) }).pipe(f.within)
    expect(held.result.type).toBe("error")
    for (const profile of [
      undefined,
      { requireSandbox: true, sandbox: { enabled: true, readRoots: [f.project] } } satisfies ToolSafety.Profile,
    ]) {
      const settled = yield* withTool(f.project, (registry) => settleTool(registry, call({
        command, background: true,
      })), { process: recording(runs) }).pipe(f.within, Effect.provideService(ToolSafety.RuntimeProfile, profile))
      expect(settled.result.type).toBe("error")
      expect(JSON.stringify(settled)).toContain(profile ? "background-process-sandbox-unbound" : "Session process registry is unavailable")
    }
    expect(f.hits).toEqual([])
    expect(runs).toEqual([])
  }), 30_000,
)

it.live("named acquisition and unsupported-target failures reach the model unchanged without a spawn", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    const runs: ChildProcess.Command[] = []
    const invoke = withTool(f.project, (registry) => settleTool(registry, call({ command })), { process: recording(runs) })
    const failed = yield* invoke.pipe(
      Effect.provideService(BackendToolkit.Manifest, f.manifest(true)),
      Effect.provideService(BackendToolkit.Root, f.root),
      Effect.provideService(BackendToolkit.Target, BackendToolkitTarget.detect()),
    )
    expect(failed.result).toEqual({ type: "error", value: "toolkit-not-ready:failed:sqlc:download:404" })
    expect(f.hits).toEqual(["/missing/" + (windows ? "sqlc.cmd" : "sqlc")])
    const unsupported = yield* invoke.pipe(
      Effect.provideService(BackendToolkit.Manifest, f.manifest()),
      Effect.provideService(BackendToolkit.Root, f.root),
      Effect.provideService(BackendToolkit.Target, { unsupported: "fixture-host" }),
    )
    expect(unsupported.result).toEqual({ type: "error", value: "unsupported-target:fixture-host" })
    expect(f.hits).toHaveLength(1)
    expect(runs).toEqual([])
  }), 30_000,
)

// A missing real backend fails this witness on supported Unix hosts; it must never silently skip the denial.
it.live.skipIf(windows)("a real Bash call acquires an external engine and read confinement still denies an unrelated sentinel", () =>
  Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const f = yield* fixture
    expect(yield* Effect.promise(() => fs.readFile(f.sentinel, "utf8"))).toBe("synthetic-private-control")
    yield* withTool(f.project, (registry) => Effect.gen(function* () {
      const control = yield* settleTool(registry, call({ command }))
      expect(control.output?.structured).toMatchObject({ exit: 0, truncated: false })
      expect(JSON.stringify(control)).toContain("backend-fixture hello")
      expect(JSON.stringify(control)).toContain("outside-readable")
      const confined = yield* settleTool(registry, call({ command })).pipe(
        Effect.provideService(ToolSafety.RuntimeProfile, {
          requireSandbox: true, writeRoots: [],
          sandbox: { enabled: true, readRoots: [f.project], unconfinedFallback: false },
        }),
      )
      expect(confined.output?.structured).toMatchObject({ exit: 0, truncated: false })
      expect(JSON.stringify(confined)).toContain("backend-fixture hello")
      expect(JSON.stringify(confined)).toContain("outside-denied")
      expect(JSON.stringify(confined)).not.toContain("outside-readable")
      expect(JSON.stringify(confined)).not.toContain("synthetic-private-control")
      const denied = yield* settleTool(registry, call({ command })).pipe(
        Effect.provideService(ToolSafety.RuntimeProfile, {
          requireSandbox: true, writeRoots: [],
          sandbox: { enabled: true, readRoots: [f.project], denyPaths: [f.root], unconfinedFallback: false },
        }),
      )
      const detail = JSON.stringify(denied)
      const structured = denied.output?.structured
      const exit = structured && typeof structured === "object" && "exit" in structured ? structured.exit : undefined
      expect(typeof exit, detail).toBe("number")
      expect(exit, detail).not.toBe(0)
      expect(detail).not.toContain("backend-fixture hello")
    })).pipe(f.within)
    expect(f.hits).toEqual(["/sqlc"])
    expect(yield* Effect.promise(() => fs.readFile(f.sentinel, "utf8"))).toBe("synthetic-private-control")
  }), 240_000,
)

it.live.skipIf(windows)("the terminal receives the prepared environment through the existing exact sandbox boundary", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    yield* environment({ ORCHESTRA_AGENT_TERMINAL: "1", GH_TOKEN: "synthetic-private-token" })
    const created: Array<{ input: Pty.CreateInput; options?: Pty.CreateOptions }> = []
    const runs: ChildProcess.Command[] = []
    const pty = Layer.succeed(Pty.Service, Pty.Service.of({
      create: (input: Pty.CreateInput, options?: Pty.CreateOptions) => Effect.sync(() => {
        created.push({ input, options })
        queueMicrotask(() => {
          options?.observe?.onData("terminal-fixture\r\n")
          options?.observe?.onExit(0)
        })
        return { id: "pty_backend_fixture", title: input.title ?? "", command: "", args: [], cwd: "", status: "running", pid: 1 }
      }),
      remove: () => Effect.void,
    } as unknown as Pty.Interface))
    const settled = yield* withTool(f.project, (registry) => settleTool(registry, call({ command })),
      { process: recording(runs), pty }).pipe(f.within)
    expect(settled.output?.structured).toMatchObject({ exit: 0 })
    expect(created).toHaveLength(1)
    expect(created[0]?.options).toMatchObject({ exact: true })
    expect(created[0]?.input.env).toMatchObject({ BACKEND_TOOLKIT_BIN: path.join(f.root, "bin") })
    expect(created[0]?.input.env?.PATH).toStartWith(path.join(f.root, "bin") + path.delimiter)
    expect(created[0]?.input.env).not.toHaveProperty("GH_TOKEN")
    expect(f.hits).toEqual(["/sqlc"])
    expect(runs).toEqual([])
  }), 30_000,
)

it.live("an allowed background launch retains the prepared environment and its credential scrub", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    yield* environment({ GH_TOKEN: "synthetic-private-token" })
    const prepared: ChildProcess.Command[] = []
    const runs: ChildProcess.Command[] = []
    const processes = SessionProcess.Service.of({
      launch: (input) => Effect.scoped(Effect.gen(function* () {
        if (typeof input.command === "string" || !input.prepare) throw new Error("expected a bound background command")
        prepared.push(yield* input.prepare(input.command))
        return { id: "job_fixture", processID: "job_fixture", pid: 1, title: "", started: 0, processes: [], output: "", written: 0 }
      })),
      list: () => Effect.succeed([]),
      get: () => Effect.succeed(undefined),
      wait: () => Effect.succeed({ timedOut: false }),
      cancel: () => Effect.succeed(false),
      stopSession: () => Effect.void,
    })
    const settled = yield* withTool(f.project, (registry) => settleTool(registry, call({
      command, background: true,
    })), { process: recording(runs) }).pipe(f.within, Effect.provideService(SessionProcess.Service, processes))
    expect(settled.result.type).toBe("content")
    expect(JSON.stringify(settled)).toContain("Started background process job_fixture")
    expect(prepared).toHaveLength(1)
    expect(childEnvironment(prepared[0]!)).toMatchObject({ BACKEND_TOOLKIT_BIN: path.join(f.root, "bin") })
    expect(childEnvironment(prepared[0]!)?.PATH).toStartWith(path.join(f.root, "bin") + path.delimiter)
    expect(childEnvironment(prepared[0]!)).not.toHaveProperty("GH_TOKEN")
    expect(f.hits).toEqual(["/" + (windows ? "sqlc.cmd" : "sqlc")])
    expect(runs).toEqual([])
  }), 30_000,
)

import fs from "fs/promises"
import { realpathSync } from "node:fs"
import path from "path"
import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { ChildProcess } from "effect/unstable/process"
import { FSUtil } from "@orchestra/core/fs-util"
import { Config } from "@orchestra/core/config"
import { EventV2 } from "@orchestra/core/event"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { Pty } from "@orchestra/core/pty"
import { PermissionV2 } from "@orchestra/core/permission"
import { AppProcess } from "@orchestra/core/process"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { SessionProcess } from "@orchestra/core/session-process"
import { BashTool, MAX_CAPTURE_BYTES } from "@orchestra/core/tool/bash"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { toolIdentity, executeTool, settleTool, toolDefinitions } from "./lib/tool"

const sessionID = SessionV2.ID.make("ses_bash_tool_test")
const assertions: PermissionV2.AssertInput[] = []
const runs: Array<{
  readonly command: string
  readonly cwd?: string
  readonly shell?: string | boolean
  readonly options?: AppProcess.RunOptions
}> = []
let denyAction: string | undefined
let denyError: PermissionV2.CorrectedError | PermissionV2.BlockedError | undefined
let result: AppProcess.RunResult = {
  command: "mock",
  exitCode: 0,
  output: Buffer.from("hello\n"),
  stdout: Buffer.from("hello\n"),
  stderr: Buffer.alloc(0),
  outputTruncated: false,
  stdoutTruncated: false,
  stderrTruncated: false,
}
let runFailure: AppProcess.AppProcessError | undefined
let streamed: string[] = []
let afterPermission = (_input: PermissionV2.AssertInput): Effect.Effect<void> => Effect.void

const permission = Layer.succeed(
  PermissionV2.Service,
  PermissionV2.Service.of({
    evaluate: () => Effect.die("unused permission evaluation"),
    authorize: () => Effect.die("unused permission authorization"),
    askExplicit: () => Effect.die("Native askExplicit is unavailable in this normal-path fixture"),
    assert: (input) =>
      Effect.sync(() => assertions.push(input)).pipe(
        Effect.andThen(Effect.suspend(() => afterPermission(input))),
        Effect.andThen(
          input.action === denyAction
            ? Effect.fail(denyError ?? new PermissionV2.BlockedError({ rules: [] }))
            : Effect.void,
        ),
      ),
    ask: () => Effect.die("unused"),
    reply: () => Effect.die("unused"),
    cancelSession: () => Effect.void,
    get: () => Effect.die("unused"),
    forSession: () => Effect.die("unused"),
    list: () => Effect.die("unused"),
  }),
)
const appProcess = Layer.succeed(
  AppProcess.Service,
  AppProcess.Service.of({
    run: (command: ChildProcess.Command, options?: AppProcess.RunOptions) =>
      Effect.suspend(() => {
        if (command._tag !== "StandardCommand") throw new Error("expected standard command")
        runs.push({ command: command.command, cwd: command.options.cwd, shell: command.options.shell, options })
        // The real process feeds every raw chunk to `inspect` before it settles or times out.
        streamed.forEach((chunk) => options?.inspect?.(Buffer.from(chunk)))
        return runFailure ? Effect.fail(runFailure) : Effect.succeed(result)
      }),
  } as unknown as AppProcess.Interface),
)
const config = Layer.succeed(
  Config.Service,
  Config.Service.of({
    entries: () => Effect.succeed([]),
  }),
)

const reset = () => {
  assertions.length = 0
  runs.length = 0
  denyAction = undefined
  denyError = undefined
  runFailure = undefined
  streamed = []
  afterPermission = () => Effect.void
  result = {
    command: "mock",
    exitCode: 0,
    output: Buffer.from("hello\n"),
    stdout: Buffer.from("hello\n"),
    stderr: Buffer.alloc(0),
    outputTruncated: false,
    stdoutTruncated: false,
    stderrTruncated: false,
  }
}

const withTool = <A, E, R>(
  directory: string,
  body: (registry: ToolRegistry.Interface) => Effect.Effect<A, E, R>,
  processLayer: Layer.Layer<AppProcess.Service> = appProcess,
  ptyLayer?: Layer.Layer<Pty.Service>,
) => {
  const activeLocation = Layer.succeed(
    Location.Service,
    Location.Service.of(location({ directory: AbsolutePath.make(directory) })),
  )
  return Effect.gen(function* () {
    return yield* body(yield* ToolRegistry.Service)
  }).pipe(
    Effect.provide(
      AppNodeBuilder.build(
        // Location.node and EventV2.node must be exported: the registry reads them with serviceOption at call time.
        LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, LocationMutation.node, BashTool.node, Location.node, EventV2.node]),
        [
          [Location.node, activeLocation],
          [PermissionV2.node, permission],
          [AppProcess.node, processLayer],
          [Config.node, config],
          [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
          ...(ptyLayer ? [[Pty.node, ptyLayer] as const] : []),
        ],
      ),
    ),
  )
}

const call = (input: typeof BashTool.Input.Type, id = "call-bash") => ({
  sessionID,
  ...toolIdentity,
  call: { type: "tool-call" as const, id, name: "bash", input },
})

// Records launches instead of spawning; the bash tool hands the registry its command and confinement.
const backgroundProcesses = (launches: SessionProcess.LaunchInput[]) =>
  SessionProcess.Service.of({
    launch: (input) =>
      Effect.sync(() => {
        launches.push(input)
        return { id: "job_test", processID: "job_test", pid: 1, title: input.title ?? "", started: 0, processes: [], output: "", written: 0 }
      }),
    list: () => Effect.succeed([]),
    get: () => Effect.succeed(undefined),
    wait: () => Effect.succeed({ timedOut: false }),
    cancel: () => Effect.succeed(false),
    stopSession: () => Effect.void,
  })

const it = testEffect(Layer.empty)

describe("BashTool", () => {
  it.live("registers and returns structured successful output from the active Location", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        return withTool(tmp.path, (registry) =>
          Effect.gen(function* () {
            const definitions = yield* toolDefinitions(registry)
            expect(definitions.map((tool) => tool.name)).toEqual(["bash"])
            expect(definitions[0]?.inputSchema).not.toHaveProperty("properties.description")
            expect(definitions[0]?.outputSchema).not.toHaveProperty("properties.output")
            expect(definitions[0]?.outputSchema).not.toHaveProperty("properties.command")
            expect(definitions[0]?.outputSchema).not.toHaveProperty("properties.cwd")
            expect(yield* toolDefinitions(registry, [{ action: "bash", resource: "*", effect: "deny" }])).toEqual([])
            expect(yield* settleTool(registry, call({ command: "pwd" }))).toEqual({
              result: {
                type: "content",
                value: [
                  { type: "text", text: "hello\n" },
                  { type: "text", text: "Command exited with code 0." },
                ],
              },
              output: {
                structured: {
                  exit: 0,
                  truncated: false,
                },
                content: [
                  { type: "text", text: "hello\n" },
                  { type: "text", text: "Command exited with code 0." },
                ],
              },
            })
            expect(runs).toMatchObject([{ command: "pwd", cwd: realpathSync(tmp.path) }])
            expect(runs[0]?.options).toMatchObject({
              combineOutput: true,
              maxOutputBytes: BashTool.MAX_CAPTURE_BYTES,
            })
            expect(assertions).toEqual([{
              sessionID,
              agent: AgentV2.ID.make("general"),
              action: "bash",
              resources: ["pwd"],
              save: ["literal:pwd"],
              source: { type: "tool", messageID: "msg_tool_test", callID: "call-bash" },
            }])
          }),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("resolves a relative workdir from the active Location", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        return Effect.promise(() => fs.mkdir(path.join(tmp.path, "src"))).pipe(
          Effect.andThen(
            withTool(tmp.path, (registry) => executeTool(registry, call({ command: "pwd", workdir: "src" }))),
          ),
          Effect.andThen(
            Effect.sync(() => expect(runs).toMatchObject([{ cwd: realpathSync(path.join(tmp.path, "src")) }])),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("rejects a workdir that stops being a directory during approval", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        const workdir = path.join(tmp.path, "src")
        afterPermission = (input) =>
          input.action === "bash"
            ? Effect.promise(async () => {
                await fs.rm(workdir, { recursive: true })
                await fs.writeFile(workdir, "not a directory")
              }).pipe(Effect.orDie)
            : Effect.void
        return Effect.promise(() => fs.mkdir(workdir)).pipe(
          Effect.andThen(
            withTool(tmp.path, (registry) => executeTool(registry, call({ command: "pwd", workdir: "src" }))),
          ),
          Effect.andThen((outcome) =>
            Effect.sync(() => {
              expect(outcome).toEqual({
                type: "error",
                value: `Working directory is not a directory: ${realpathSync(workdir)}`,
              })
              expect(runs).toEqual([])
              expect(assertions.map((input) => input.action)).toEqual(["bash"])
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  if (process.platform !== "win32") {
    it.live("executes a real shell command through AppProcess", () =>
      Effect.acquireUseRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => {
          reset()
          return withTool(
            tmp.path,
            (registry) => settleTool(registry, call({ command: "printf core-bash" })),
            LayerNode.compile(AppProcess.node),
          ).pipe(
            Effect.andThen((settled) =>
              Effect.sync(() => {
                expect(settled.result).toEqual({
                  type: "content",
                  value: [
                    { type: "text", text: "core-bash" },
                    { type: "text", text: "Command exited with code 0." },
                  ],
                })
                expect(settled.output?.structured).toMatchObject({
                  exit: 0,
                })
                expect(settled.output?.structured).not.toHaveProperty("output")
              }),
            ),
          )
        },
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ),
    )
  }

  // The agent terminal is off on Windows (AgentTerminal.enabled), so these run on posix only.
  ;(process.platform === "win32" ? it.live.skip : it.live)("runs a foreground command in the agent terminal only when the flag is on", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        const created: Array<{ command?: string; env?: Record<string, string>; title?: string }> = []
        const fakePty = Pty.Service.of({
          create: (input: Pty.CreateInput, options?: Pty.CreateOptions) =>
            Effect.sync(() => {
              created.push(input)
              queueMicrotask(() => {
                options?.observe?.onData("\x1b[1mfrom pty\x1b[0m\r\n")
                options?.observe?.onExit(4)
              })
              return { id: "pty_test", title: input.title ?? "", command: "", args: [], cwd: "", status: "running", pid: 1 }
            }),
          remove: () => Effect.void,
        } as unknown as Pty.Interface)
        const previous = process.env.ORCHESTRA_AGENT_TERMINAL
        const exec = () =>
          withTool(tmp.path, (registry) => settleTool(registry, call({ command: "echo hi" })), appProcess, Layer.succeed(Pty.Service, fakePty))
        return Effect.gen(function* () {
          delete process.env.ORCHESTRA_AGENT_TERMINAL
          yield* exec()
          expect(created).toEqual([])
          expect(runs).toHaveLength(1)

          process.env.ORCHESTRA_AGENT_TERMINAL = "1"
          const settled = yield* exec()
          expect(runs).toHaveLength(1)
          expect(created).toHaveLength(1)
          expect(created[0]?.title).toBe("agent: echo hi")
          expect(JSON.stringify(settled)).toContain("from pty")
          expect(JSON.stringify(settled)).not.toContain("\\u001b")
          expect(JSON.stringify(settled)).toContain("code 4")
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              if (previous === undefined) delete process.env.ORCHESTRA_AGENT_TERMINAL
              else process.env.ORCHESTRA_AGENT_TERMINAL = previous
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  ;(process.platform === "win32" ? it.live.skip : it.live)("a real foreground call under the flag runs in a retained, titled tab and returns clean output", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        const previous = process.env.ORCHESTRA_AGENT_TERMINAL
        process.env.ORCHESTRA_AGENT_TERMINAL = "1"
        const activeLocation = Layer.succeed(
          Location.Service,
          Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })),
        )
        return Effect.gen(function* () {
          const registry = yield* ToolRegistry.Service
          const pty = yield* Pty.Service
          const settled = yield* settleTool(registry, call({ command: "printf '\\033[31mhello\\033[0m\\n'; exit 5" }))
          expect(runs).toHaveLength(0)
          expect(JSON.stringify(settled)).toContain("hello")
          expect(JSON.stringify(settled)).not.toContain("\\u001b")
          expect(JSON.stringify(settled)).toContain("code 5")
          const tab = (yield* pty.list()).find((info) => info.title.startsWith("agent: printf"))
          expect(tab).toMatchObject({ status: "exited", exitCode: 5, cwd: realpathSync(tmp.path) })
        }).pipe(
          Effect.provide(
            AppNodeBuilder.build(
              LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, LocationMutation.node, BashTool.node, Pty.node, EventV2.node]),
              [
                [Location.node, activeLocation],
                [PermissionV2.node, permission],
                [AppProcess.node, appProcess],
                [Config.node, config],
                [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
              ],
            ),
          ),
          Effect.ensuring(
            Effect.sync(() => {
              if (previous === undefined) delete process.env.ORCHESTRA_AGENT_TERMINAL
              else process.env.ORCHESTRA_AGENT_TERMINAL = previous
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("launches a background command with the scrubbed environment", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        const launches: SessionProcess.LaunchInput[] = []
        const previous = process.env.GH_TOKEN
        process.env.GH_TOKEN = "ghp_background_test_token"
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "env", background: true, timeout: 1500 }))).pipe(
          Effect.provideService(SessionProcess.Service, backgroundProcesses(launches)),
          Effect.andThen((settled) =>
            Effect.gen(function* () {
              expect(settled.output?.structured).toMatchObject({ truncated: false })
              expect(launches).toHaveLength(1)
              const launched = launches[0]!
              expect(launched.prepare).toBeDefined()
              expect(launched.timeoutMs).toBe(1500)
              if (typeof launched.command === "string") throw new Error("expected a built command")
              const spawned = yield* Effect.scoped(launched.prepare!(launched.command))
              if (spawned._tag !== "StandardCommand") throw new Error("expected standard command")
              expect(spawned.options.extendEnv).toBe(false)
              expect(spawned.options.env).not.toHaveProperty("GH_TOKEN")
            }),
          ),
          Effect.ensuring(
            Effect.sync(() => {
              if (previous === undefined) delete process.env.GH_TOKEN
              if (previous !== undefined) process.env.GH_TOKEN = previous
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("approves an explicit external workdir before bash execution", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => Promise.all([tmpdir(), tmpdir()])),
      ([active, outside]) => {
        reset()
        return withTool(active.path, (registry) =>
          executeTool(registry, call({ command: "pwd", workdir: outside.path })),
        ).pipe(
          Effect.andThen(
            Effect.sync(() => {
              expect(assertions.map((item) => item.action)).toEqual(["external_directory", "bash"])
              expect(assertions[0]).toMatchObject({
                resources: [path.join(realpathSync(outside.path), "*").replaceAll("\\", "/")],
              })
              expect(runs).toHaveLength(1)
            }),
          ),
        )
      },
      ([active, outside]) =>
        Effect.promise(() =>
          Promise.all([active[Symbol.asyncDispose](), outside[Symbol.asyncDispose]()]).then(() => undefined),
        ),
    ),
  )

  it.live("tells the model the owner's feedback and the deny rules that refused the command", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) =>
        Effect.gen(function* () {
          reset()
          denyAction = "bash"
          denyError = new PermissionV2.CorrectedError({ feedback: "use the project script instead" })
          expect(yield* withTool(tmp.path, (registry) => executeTool(registry, call({ command: "make" })))).toEqual({
            type: "error",
            value: "The owner declined this call and said: use the project script instead",
          })

          reset()
          denyAction = "bash"
          denyError = new PermissionV2.BlockedError({ rules: [{ action: "bash", resource: "make", effect: "deny" }] })
          expect(yield* withTool(tmp.path, (registry) => executeTool(registry, call({ command: "make" })))).toEqual({
            type: "error",
            value:
              "Orchestra's permission rules deny this call (deny rules: bash make). Continue with the tools you are allowed to use, or say what you need.",
          })
          expect(runs).toEqual([])
        }),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("does not execute after external-directory or bash denial", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => Promise.all([tmpdir(), tmpdir()])),
      ([active, outside]) =>
        Effect.gen(function* () {
          reset()
          denyAction = "external_directory"
          yield* withTool(active.path, (registry) =>
            executeTool(registry, call({ command: "pwd", workdir: outside.path })),
          )
          expect(assertions.map((item) => item.action)).toEqual(["external_directory"])
          expect(runs).toEqual([])

          reset()
          denyAction = "bash"
          yield* withTool(active.path, (registry) => executeTool(registry, call({ command: "pwd" })))
          expect(assertions.map((item) => item.action)).toEqual(["bash"])
          expect(runs).toEqual([])
        }),
      ([active, outside]) =>
        Effect.promise(() =>
          Promise.all([active[Symbol.asyncDispose](), outside[Symbol.asyncDispose]()]).then(() => undefined),
        ),
    ),
  )

  it.live("refuses a background process under a profile that confines shells", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) =>
        Effect.gen(function* () {
          reset()
          const background = (profile: ToolSafety.Profile | undefined) =>
            withTool(tmp.path, (registry) => executeTool(registry, call({ command: "sleep 1", background: true }))).pipe(
              Effect.provideService(ToolSafety.RuntimeProfile, profile),
              Effect.map((output) => JSON.stringify(output)),
            )
          expect(yield* background({ requireSandbox: true, sandbox: { enabled: true, readRoots: [tmp.path] } })).toContain(
            "background-process-sandbox-unbound",
          )
          expect(yield* background(undefined)).toContain("Session process registry is unavailable")
          expect(runs).toEqual([])
        }),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("confines the explore agent's shell as a sandbox with no write root, so it refuses a background process", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) =>
        Effect.gen(function* () {
          reset()
          const background = (agent: string) =>
            withTool(tmp.path, (registry) =>
              executeTool(registry, { ...call({ command: "sleep 1", background: true }), agent: AgentV2.ID.make(agent) }),
            ).pipe(
              Effect.provideService(ToolSafety.RuntimeProfile, undefined),
              Effect.map((output) => JSON.stringify(output)),
            )
          // An unconfined agent reaches the process registry; explore's profile requires the sandbox first.
          expect(yield* background("general")).toContain("Session process registry is unavailable")
          expect(yield* background("explore")).toContain("background-process-sandbox-unbound")
          expect(runs).toEqual([])
        }),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("reports external command arguments as advisory warnings without enforcing approval", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => Promise.all([tmpdir(), tmpdir()])),
      ([active, outside]) => {
        reset()
        denyAction = "external_directory"
        const target = path.join(outside.path, "secret.txt")
        return withTool(active.path, (registry) => settleTool(registry, call({ command: `cat ${target}` }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(assertions.map((item) => item.action)).toEqual(["bash"])
              expect(runs).toHaveLength(1)
              expect(settled.output?.structured).toMatchObject({
                truncated: false,
              })
              expect(settled.output?.structured).not.toHaveProperty("warnings")
              expect(settled.output?.content[1]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Warnings:"),
              })
            }),
          ),
        )
      },
      ([active, outside]) =>
        Effect.promise(() =>
          Promise.all([active[Symbol.asyncDispose](), outside[Symbol.asyncDispose]()]).then(() => undefined),
        ),
    ),
  )

  it.live("keeps non-zero exits useful", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        result = { ...result, exitCode: 7, output: Buffer.from("HEAD full output TAIL") }
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "false" }, "call-overflow"))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(settled.output?.content[1]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Command exited with code 7"),
              })
              expect(settled.output?.structured).toMatchObject({
                exit: 7,
                truncated: false,
              })
              expect(settled.output?.content[0]).toEqual({ type: "text", text: "HEAD full output TAIL" })
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("surfaces bounded process-capture truncation", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        result = { ...result, outputTruncated: true }
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "verbose" }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(settled.output?.structured).toMatchObject({ truncated: true })
              expect(settled.output?.content[0]).toMatchObject({
                type: "text",
                text: expect.stringContaining("output capture truncated"),
              })
              expect(settled.output?.structured).not.toHaveProperty("resource")
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("keeps the start and the end of output past the capture limit", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        streamed = ["FIRST-LINE\n", "x".repeat(MAX_CAPTURE_BYTES * 2), "\nerror: LAST-LINE\n"]
        result = { ...result, output: Buffer.from("FIRST-LINE\n"), outputTruncated: true }
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "verbose" }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              const text = settled.output?.content[0]
              expect(text).toMatchObject({ type: "text" })
              const body = text?.type === "text" ? text.text : ""
              expect(body).toContain("FIRST-LINE")
              expect(body).toContain("error: LAST-LINE")
              expect(settled.output?.structured).toMatchObject({ truncated: true })
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("returns what the command printed, tail included, when it times out", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        streamed = ["FIRST-LINE\n", "x".repeat(MAX_CAPTURE_BYTES * 2), "\nwaiting on LAST-LINE\n"]
        runFailure = new AppProcess.AppProcessError({ command: "sleep", cause: new Error("Timed out") })
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "slow", timeout: 10 }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              const parts = settled.output?.content.flatMap((part) => (part.type === "text" ? [part.text] : [])) ?? []
              const body = parts.join("\n")
              expect(body).toContain("FIRST-LINE")
              expect(body).toContain("waiting on LAST-LINE")
              expect(body).toContain("Command timed out")
              expect(settled.output?.structured).toMatchObject({ timeout: true, truncated: true })
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )

  it.live("returns a useful timeout settlement", () =>
    Effect.acquireUseRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => {
        reset()
        runFailure = new AppProcess.AppProcessError({ command: "sleep", cause: new Error("Timed out") })
        return withTool(tmp.path, (registry) => settleTool(registry, call({ command: "sleep 60", timeout: 10 }))).pipe(
          Effect.andThen((settled) =>
            Effect.sync(() => {
              expect(settled.output?.content[1]).toMatchObject({
                type: "text",
                text: expect.stringContaining("Command timed out"),
              })
              expect(settled.output?.structured).toMatchObject({
                timeout: true,
                truncated: false,
              })
            }),
          ),
        )
      },
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    ),
  )
})

test("keeps locked deferred parity TODOs visible", async () => {
  const source = await fs.readFile(new URL("../src/tool/bash.ts", import.meta.url), "utf8")
  for (const todo of [
    "Port tree-sitter bash / PowerShell parser-based approval reduction.",
    "Port BashArity reusable command-prefix approvals.",
    "Replace token-based command-argument external-directory advisories with parser-based detection.",
    "Restore PowerShell and cmd-specific invocation/path handling on Windows.",
    "Add plugin shell.env environment augmentation once V2 plugin hooks exist.",
    "Add durable/live progress metadata streaming for long-running commands once V2 tool invocation progress context is wired.",
    "Persist background job status and define restart recovery before exposing remote observation.",
    "Revisit process-group cleanup and platform coverage with shell-specific tests if current AppProcess semantics do not fully cover it.",
    "Revisit binary output handling if stdout/stderr decoding is text-only.",
    "Stream full shell output into managed storage while retaining only a bounded in-memory preview.",
  ]) {
    expect(source).toContain(`TODO: ${todo}`)
  }
})

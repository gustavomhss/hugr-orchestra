import { expect, test } from "bun:test"
import path from "node:path"
import os from "node:os"
import http from "node:http"
import { chmod, mkdtemp, mkdir, readFile, realpath, rm } from "node:fs/promises"
import { createHash } from "node:crypto"
import { Deferred, Effect, Fiber, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"
import type { LeanDashboard } from "@orchestra/schema/lean-dashboard"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"

// The V2 CLI product end to end: apps/cli/script/build.ts builds the real binary, `serve` runs it with a password, a
// loopback provider drives the npm-installed CLI through its native Bash process capture and Lean projection.
const cli = path.resolve(import.meta.dir, "../../../apps/cli")
const pinnedArchive = path.join(cli, "../../packages/core/vendor/hugr-lean-0.6.0-aa1535d9d925.tgz")
const agent = "lean-proof"
const password = "lean-native-product-password"
const authorization = `Basic ${Buffer.from(`orchestra:${password}`).toString("base64")}`
const killDiagnostic = "Lean retained this interrupted command output: café 🔥"
const failDiagnostic = "Lean retained this test failure: café 🔥"

if (process.env.LEAN_NATIVE_PRODUCT_URL === undefined) {
  test("production V2 CLI Lean persistence reaches the dashboard route and real Solid consumers", async () => {
    expectSpawn(import.meta.path)
    if (!process.env.CI && !process.env.GITHUB_RUN_ID) throw new Error("Package builds require CI")
    if (!Bun.which("go")) throw new Error("The Lean native proof needs a Go toolchain")
    await Effect.runPromise(Effect.scoped(proof()).pipe(Effect.provide(LayerNode.compile(AppProcess.node))))
  }, 900_000)
} else {
  await import("./lean-native-product.dom")
}

function proof() {
  return Effect.gen(function* () {
    const app = yield* AppProcess.Service
    const run = (command: string, args: string[], cwd: string, env: Record<string, string>) =>
      app.run(ChildProcess.make(command, args, { cwd, env, extendEnv: false }), { timeout: 600_000 })
    const hostEnv = { ...(process.env as Record<string, string>), ORCHESTRA_CHANNEL: "dev" }
    const distribution = (args: string[]) =>
      run(process.execPath, ["test/fixture/lean-native-distribution.ts", ...args], cli, hostEnv)

    // 1. Build the shipped CLI for this host, without the install step or the compile evidence.
    const built = yield* run(process.execPath, ["script/build.ts", "--single", "--skip-install", "--no-compile-evidence"], cli, hostEnv)
    expect(built.exitCode, built.stdout.toString() + built.stderr.toString()).toBe(0)
    const targets = (yield* Effect.promise(() => Array.fromAsync(new Bun.Glob("cli-*").scan({ cwd: path.join(cli, "dist"), onlyFiles: false }))))
    expect(targets).toHaveLength(1)
    const target = targets[0]!.slice("cli-".length)
    const dist = path.join(cli, "dist")
    const native = process.platform !== "win32"

    // 3. A loopback provider that invokes the native tool once per turn and records what the model received.
    const scratch = yield* Effect.acquireRelease(
      Effect.promise(async () => realpath(await mkdtemp(path.join(os.tmpdir(), "lean-native-product-")))),
      (dir) => Effect.promise(() => rm(dir, { recursive: true, force: true })),
    )
    const project = path.join(scratch, "project")
    const globalProject = path.join(scratch, "global-lean-project")
    const unsafeProject = path.join(scratch, "workspace-shell-project")
    const workspaceBin = path.join(unsafeProject, "bin")
    const shell = path.join(scratch, "configured-shell")
    const globalConfig = path.join(scratch, "global-config")
    const hits: {
      messages: { role: string; tool_call_id?: string; content: string; tool_calls?: { id?: string; function?: { name?: string } }[] }[]
      tools?: { function?: { name?: string } }[]
    }[] = []
    const requests: string[] = []
    const opened = new Set<string>()
    const confirmed = new Set<string>()
    const turn = { callID: "call_enabled", directory: project, command: "go test -v ." }
    const provider = http.createServer((req, res) => {
      requests.push(req.url ?? "(missing route)")
      const bytes: Buffer[] = []
      req.on("data", (chunk) => bytes.push(Buffer.from(chunk)))
      req.on("end", () => {
        if (!req.url?.endsWith("/chat/completions")) return void res.writeHead(400).end("unexpected provider route")
        const body = JSON.parse(Buffer.concat(bytes).toString("utf8"))
        hits.push(body)
        const received = (id: string) => body.messages.filter((message: { role: string; tool_call_id?: string }) => message.role === "tool" && message.tool_call_id === id)
        const complete = received(turn.callID).length > 0
        const offered = (body.tools ?? []).map((tool: { function?: { name?: string } }) => tool.function?.name)
        const discoverID = turn.callID + "_discover"
        const invoke = !complete && offered.includes("bash")
        const discover = !complete && !invoke && offered.includes("discover_tools") && !opened.has(turn.callID)
        // Naming has no tool surface. The actual task must either use admitted Bash
        // or open that exact tool through the real discovery navigator first.
        if (!complete && offered.length && !invoke && !discover)
          return void res.writeHead(400).end("Fixture Bash was not admitted after discovery")
        if (discover) opened.add(turn.callID)
        if (invoke && opened.has(turn.callID)) {
          const pages = received(discoverID)
          let admitted = false
          try {
            const page = pages.length === 1 ? JSON.parse(pages[0].content) : undefined
            admitted = Array.isArray(page?.children) && page.children.length === 0 &&
              Array.isArray(page?.tools) && page.tools.length === 1 && page.tools[0] === "bash"
          } catch {}
          if (!admitted) return void res.writeHead(400).end("Fixture did not receive actual Bash discovery evidence")
          confirmed.add(turn.callID)
        }
        const delta = discover ? { tool_calls: [{ index: 0, id: discoverID, type: "function", function: {
          name: "discover_tools", arguments: JSON.stringify({ path: "bash" }),
        } }] } : invoke ? { tool_calls: [{ index: 0, id: turn.callID, type: "function", function: {
          name: "bash", arguments: JSON.stringify({ command: turn.command, workdir: turn.directory, timeout: 120000 }),
        } }] } : { content: "done" }
        res.writeHead(200, { "content-type": "text/event-stream" })
        res.end([{ role: "assistant", ...delta }, {}].map((delta, index) => `data: ${JSON.stringify({ id: "completion", object: "chat.completion.chunk", created: 1,
          model: "test-model", choices: [{ index: 0, delta, finish_reason: index ? (invoke || discover ? "tool_calls" : "stop") : null }] })}\n\n`).join("") + "data: [DONE]\n\n")
      })
    })
    yield* Effect.acquireRelease(
      Effect.promise(() => new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve))),
      () => Effect.promise(() => new Promise<void>((resolve) => { provider.closeAllConnections(); provider.close(() => resolve()) })),
    )
    const address = provider.address()
    if (!address || typeof address === "string") throw new Error("Missing loopback provider port")
    yield* Effect.promise(async () => {
      await mkdir(project, { recursive: true })
      await mkdir(globalConfig, { recursive: true })
      await Bun.write(path.join(globalConfig, "orchestra.json"), JSON.stringify({ trusted_projects: [project, globalProject, unsafeProject] }))
      await Bun.write(path.join(project, "go.mod"), "module example.test\n\ngo 1.20\n")
      await Bun.write(path.join(project, "native_test.go"), `package example\nimport "testing"\n${Array.from({ length: 30 }, (_, i) => `func TestCase${i}(t *testing.T) {}`).join("\n")}\n`)
      await Bun.write(path.join(project, "orchestra.json"), JSON.stringify({ model: "test/test-model", autoupdate: false,
        default_agent: agent, plugin: [], formatter: false,
        ...(native ? { shell } : {}),
        permission: { "*": "allow" }, agent: { [agent]: { mode: "primary", model: "test/test-model", permission: { "*": "allow" } } },
        tool_output: { max_lines: 2000, max_bytes: 50000, lean: { enabled: true } },
        provider: { test: { id: "test", name: "Test", env: [], npm: "@ai-sdk/openai-compatible", options: { apiKey: "synthetic-key", baseURL: `http://127.0.0.1:${address.port}/v1` },
          models: { "test-model": { id: "test-model", name: "Test", tool_call: true, limit: { context: 100000, output: 10000 }, cost: { input: 0, output: 0 } } } } } }))
    })

    // 4. The shipped binary, serving.
    const env: Record<string, string> = { PATH: process.env.PATH!, HOME: scratch, USERPROFILE: scratch, ORCHESTRA_TEST_HOME: scratch,
      ...(native ? { SHELL: "/bin/bash", LC_ALL: "C", LEAN_PROOF_TOOLCHAIN_PATH: `${workspaceBin}${path.delimiter}${process.env.PATH!}` } : {}),
      XDG_DATA_HOME: path.join(scratch, "data"), XDG_CACHE_HOME: path.join(scratch, "cache"), XDG_CONFIG_HOME: path.join(scratch, "config"), XDG_STATE_HOME: path.join(scratch, "state"),
      ORCHESTRA_CONFIG_DIR: globalConfig,
      ORCHESTRA_SERVER_PASSWORD: password, ORCHESTRA_INHERIT_CREDENTIALS: "0", ORCHESTRA_DISABLE_MODELS_FETCH: "true",
      ORCHESTRA_CREDENTIAL_KEY_FILE: path.join(scratch, "credential.key"),
      ORCHESTRA_DISABLE_AUTOUPDATE: "true", ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: "true",
      ...(process.platform === "darwin" ? { ORCHESTRA_LOG_LEVEL: "DEBUG", ORCHESTRA_PRINT_LOGS: "1" } : {}),
      ORCHESTRA_DISABLE_LSP_DOWNLOAD: "true", GOTOOLCHAIN: "local", GOPROXY: "off", GOSUMDB: "off", CGO_ENABLED: "0", GOFLAGS: "-count=1",
      GOCACHE: path.join(scratch, "go-cache"), GOPATH: path.join(scratch, "go"), TMPDIR: path.join(scratch, "tmp"), TMP: path.join(scratch, "tmp"), TEMP: path.join(scratch, "tmp"),
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), ...(process.env.PATHEXT ? { PATHEXT: process.env.PATHEXT } : {}),
    }
    yield* Effect.promise(() => mkdir(env.TMPDIR!, { recursive: true }))
    if (native) yield* Effect.promise(() => prepareShellFixture(project, shell))
    const goWarmup = yield* run("go", ["test", "-v", "."], project, env)
    expect(goWarmup.exitCode, goWarmup.stdout.toString() + goWarmup.stderr.toString()).toBe(0)

    const npm = path.join(scratch, "npm")
    const { version } = yield* Effect.promise(() => Bun.file(path.join(dist, targets[0]!, "package.json")).json())
    const prepared = yield* distribution(["prepare", dist, target, version, scratch])
    expect(prepared.exitCode, prepared.stdout.toString() + prepared.stderr.toString()).toBe(0)
    const pack = (name: string) => run("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", scratch], path.join(npm, name), env)
    const packages = yield* Effect.all([pack("cli"), pack(targets[0]!)], { concurrency: 2 })
    const tarballs = packages.map((packed) => {
      expect(packed.exitCode, packed.stderr.toString()).toBe(0)
      return path.join(scratch, JSON.parse(packed.stdout.toString())[0].filename)
    })
    const install = yield* run("npm", ["install", "--prefix", path.join(scratch, "install"),
      "--ignore-scripts", "--offline", "--no-audit", "--no-fund", "--no-package-lock", ...tarballs], scratch, env)
    expect(install.exitCode, install.stdout.toString() + install.stderr.toString()).toBe(0)
    const modules = path.join(scratch, "install/node_modules")
    const installedPlatform = path.join(modules, "@humanguardrail", targets[0]!)
    const verified = yield* distribution(["verify", installedPlatform, target, version])
    expect(verified.exitCode, verified.stdout.toString() + verified.stderr.toString()).toBe(0)
    yield* Effect.promise(() => verifyInstalledLean(path.join(installedPlatform, "bin")))
    console.log(`Installed native CLI payload verified for ${target}`)
    const launcher = path.join(modules, native ? ".bin/orchestra" : "@humanguardrail/cli/bin/orchestra.cjs")
    const serve = ["serve", "--port", "0", "--hostname", "127.0.0.1"]
    const leanPrefix = path.join(scratch, "lean-install")
    const leanCli = path.join(leanPrefix, "node_modules/.bin/hugr-lean")
    const activate = (verb: "on" | "off" | "status" | "--version") => run(leanCli, [verb], scratch, env)
    if (native) {
      // System login profiles may reset PATH and drop the Node and Go versions set up by CI.
      yield* Effect.promise(() => Bun.write(path.join(scratch, ".bash_profile"), 'export PATH="$LEAN_PROOF_TOOLCHAIN_PATH"\n'))
      const leanInstall = yield* run("npm", ["install", "--prefix", leanPrefix, "--ignore-scripts", "--offline", "--no-audit",
        "--no-fund", "--no-package-lock", pinnedArchive], scratch, env)
      expect(leanInstall.exitCode, leanInstall.stderr.toString()).toBe(0)
      const version = yield* activate("--version")
      expect(version.exitCode, version.stderr.toString()).toBe(0)
      expect(version.stdout.toString().trim()).toBe("0.6.0")
      const on = yield* activate("on")
      expect(on.exitCode, on.stderr.toString()).toBe(0)
      expect(on.stdout.toString().trim()).toBe("on")
      // A fresh login loads the PATH entry written by the installer. The child is the standard installed launcher.
      const selector = yield* run("/bin/bash", ["-lc", "command -v sh"], scratch, env)
      expect(selector.exitCode, selector.stderr.toString()).toBe(0)
      expect(selector.stdout.toString().trim()).toBe(path.join(env.XDG_CONFIG_HOME!, "hugr-lean/global/bin/sh"))
      yield* Effect.promise(async () => {
        await mkdir(globalProject, { recursive: true })
        const { shell: _configuredShell, ...config } = await Bun.file(path.join(project, "orchestra.json")).json()
        const defaultConfig = JSON.stringify({ ...config,
          tool_output: { ...config.tool_output, lean: { enabled: false } },
        })
        await mkdir(workspaceBin, { recursive: true })
        await Bun.write(path.join(globalProject, "orchestra.json"), defaultConfig)
        await Bun.write(path.join(unsafeProject, "orchestra.json"), defaultConfig)
        await Bun.write(path.join(globalProject, "status-fixture.txt"), "ordinary untracked file\n")
      })
      for (const directory of [globalProject, unsafeProject]) {
        const init = yield* run("git", ["init", "--initial-branch=main"], directory, env)
        expect(init.exitCode, init.stderr.toString()).toBe(0)
      }
    }
    const server = yield* app.spawn(ChildProcess.make(native ? "/bin/bash" : "node",
      native ? ["-lc", 'exec "$@"', "bash", launcher, ...serve] : [launcher, ...serve], {
      cwd: project, env, extendEnv: false,
    }))
    const listening = yield* Deferred.make<string>()
    const logs: string[] = []
    yield* Effect.forkScoped(server.all.pipe(Stream.decodeText, Stream.splitLines, Stream.runForEach((line) => {
      logs.push(line)
      if (logs.length > 140) logs.shift()
      const url = line.match(/listening on (http:\/\/\S+)/)?.[1]
      return url ? Deferred.succeed(listening, url) : Effect.void
    })))
    const base = yield* Deferred.await(listening).pipe(Effect.timeout("120 seconds"))

    const call = async <T>(route: string, method = "GET", body?: unknown, directory = project, timeout = 180_000): Promise<T> => {
      const target = new URL(route, base)
      target.searchParams.set("location[directory]", directory)
      const response = await fetch(target, { method, signal: AbortSignal.timeout(timeout),
        headers: { "content-type": "application/json", authorization },
        body: body === undefined ? undefined : JSON.stringify(body) })
        .catch((cause) => { throw new Error(`${method} ${route} after ${requests.length} provider requests and ${hits.length} complete bodies\n${logs.join("\n")}`, { cause }) })
      const text = await response.text()
      if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${text}`)
      return text ? JSON.parse(text) : (undefined as T)
    }
    const dashboard = async (directory = project) => (await call<{ data: LeanDashboard.Info }>("/api/lean", "GET", undefined, directory)).data
    const invokeTool = async (callID: string, directory = project, command = "go test -v .") => {
      const hitStart = hits.length
      const requestStart = requests.length
      turn.callID = callID
      turn.directory = directory
      turn.command = command
      const session = (await call<{ data: { id: string; location: { directory: string } } }>("/api/session", "POST", {
        agent, model: { providerID: "test", id: "test-model" }, location: { directory },
      }, directory)).data
      expect(session.location.directory).toBe(directory)
      await call(`/api/session/${session.id}/prompt`, "POST", { prompt: { text: "Run native tests once." }, delivery: "steer", resume: true }, directory)
      try {
        await call(`/api/session/${session.id}/wait`, "POST", undefined, directory, process.platform === "darwin" ? 75_000 : 180_000)
      } catch (cause) {
        const events = await call(`/api/session/${session.id}/message`, "GET", undefined, directory, 5_000).catch(() => [])
        console.error(`Session events at timeout: ${JSON.stringify(events).slice(0, 4_000)}`)
        throw cause
      }
      const received = hits.flatMap((hit) => hit.messages).filter((message) => message.role === "tool" && message.tool_call_id === callID)
      if (received.length !== 1) {
        // This subprocess/server/project graph is disposable and synthetic.
        // Diagnostics are best-effort and can never replace the original assertion.
        try {
          const record = (value: unknown): Record<string, unknown> =>
            value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
          const list = (value: unknown, max: number) => Array.isArray(value) ? value.slice(0, max) : []
          const redact = (value: string) => value.replaceAll(authorization, "[fixture authorization]")
            .replaceAll(password, "[fixture password]").replaceAll("synthetic-key", "[fixture key]")
          const label = (value: unknown) => typeof value === "string" ? redact(value).slice(0, 96) : undefined
          const wire = hits.slice(hitStart, hitStart + 8).map((entry) => {
            const hit = record(entry)
            return {
              tools: list(hit.tools, 20).map((tool) => label(record(record(tool).function).name)),
              messages: list(hit.messages, 20).map((entry) => {
                const message = record(entry)
                return { role: label(message.role), result: label(message.tool_call_id),
                  calls: list(message.tool_calls, 8).map((tool) => ({ id: label(record(tool).id),
                    name: label(record(record(tool).function).name) })) }
              }),
            }
          })
          const [context, history] = await Promise.all([
            call<unknown>(`/api/session/${session.id}/context`, "GET", undefined, directory, 5_000).catch(() => ({ unavailable: true })),
            call<unknown>(`/api/session/${session.id}/history?limit=60`, "GET", undefined, directory, 5_000).catch(() => ({ unavailable: true })),
          ])
          const diagnostic = { callID, expected: 1, received: received.length,
            requestCount: requests.length - requestStart, hitCount: hits.length - hitStart,
            requests: requests.slice(requestStart, requestStart + 12).map(label), wire,
            context: redact(JSON.stringify(context)).slice(0, 6_000),
            history: { unavailable: record(history).unavailable === true, hasMore: record(history).hasMore === true,
              events: list(record(history).data, 60).map((event) => ({ type: label(record(event).type), seq: typeof record(event).seq === "number" ? record(event).seq : undefined })) },
            server: logs.slice(-20).map((line) => redact(line).slice(0, 240)) }
          console.error("Lean native synthetic failure: " + JSON.stringify(diagnostic))
        } catch {
          console.error("Lean native synthetic failure diagnostics unavailable: " + callID)
        }
      }
      expect(received).toHaveLength(1)
      if (opened.has(callID)) expect(confirmed.has(callID)).toBe(true)
      return received[0]!.content
    }

    // 5. Lean enabled: the model receives the reduced Go output, and the dashboard counts the call.
    const reduced = yield* Effect.promise(() => invokeTool("call_enabled"))
    expect(reduced).not.toContain("=== RUN")
    expect(reduced).toContain("PASS")
    expect(reduced).toContain("Command exited with code 0")
    const first = yield* Effect.promise(() => dashboard())
    expect(first.enabled).toBe(true)
    expect(first.scope.directory).toBe(project)
    expect(first.items).toHaveLength(37)
    expect(first.savings.calls).toBe(1)
    expect(first.savings.bytesSaved).toBeGreaterThan(0)
    expect(first.items.find((item) => item.id === "go")!.savings.calls).toBe(1)

    // 6. The Solid consumers render this server and switch the Go item off through the real PATCH.
    const dom = yield* run(process.execPath, ["--conditions=browser", "test", "--preload", "./happydom.ts", import.meta.path], path.resolve(import.meta.dir, ".."), {
      ...(process.env as Record<string, string>), LEAN_NATIVE_PRODUCT_URL: base, LEAN_NATIVE_PRODUCT_PASSWORD: password, LEAN_NATIVE_PRODUCT_DIR: project,
    })
    const domOutput = dom.stdout.toString() + dom.stderr.toString()
    expect(dom.exitCode, domOutput).toBe(0)
    expect(domOutput).toMatch(/\b[1-9]\d* pass\b/)
    expect(domOutput).not.toMatch(/\b[1-9]\d* skip\b/)

    // 7. Lean switched off: the next turn passes the full output through and adds a second call without savings.
    const raw = yield* Effect.promise(() => invokeTool("call_disabled"))
    expect(raw.match(/=== RUN   TestCase\d+/g)).toHaveLength(30)
    expect(first.savings.bytesSaved).toBe(Buffer.byteLength(raw) - Buffer.byteLength(reduced))
    const second = yield* Effect.promise(() => dashboard())
    expect(second.items.find((item) => item.id === "go")!.enabled).toBe(false)
    expect(second.savings.calls).toBe(2)
    expect(second.savings.bytesSaved).toBe(first.savings.bytesSaved)
    const preference = yield* Effect.promise(() => Bun.file(path.join(scratch, "data/orchestra/lean/profiles", `${first.scope.profileID}.json`)).json())
    expect(preference.items.go).toBe(false)
    const history = (yield* Effect.promise(() => call<{ data: LeanDashboard.History }>("/api/lean/history/go"))).data
    expect(history.executions).toHaveLength(2)
    expect(history.executions.map((execution) => execution.command)).toEqual(["go test -v .", "go test -v ."])

    // 8. Another directory is another profile: no savings, and the switch is still on.
    const other = path.join(scratch, "profile-b")
    yield* Effect.promise(() => mkdir(other))
    const third = yield* Effect.promise(() => dashboard(other))
    expect(third.scope.projectID).toBe(first.scope.projectID)
    expect(third.scope.profileID).not.toBe(first.scope.profileID)
    expect(third.savings).toEqual({ bytesSaved: 0, tokensSaved: 0, calls: 0, tokenCalls: 0 })
    expect(third.items.find((item) => item.id === "go")!.enabled).toBe(true)

    if (native) {
      yield* Effect.promise(() => call("/api/lean", "PATCH", { itemID: "go", enabled: true }))
      const reenabled = yield* Effect.promise(() => dashboard())
      expect(reenabled.items.find((item) => item.id === "go")?.enabled).toBe(true)
      yield* Effect.promise(() => Bun.write(path.join(project, "lean-outcome"), "failure"))
      const failure = yield* Effect.promise(() => invokeTool("call_collector_failure"))
      expect(failure).toContain(failDiagnostic)
      expect(failure.match(/=== RUN   TestCase\d+/g)).toHaveLength(30)
      expect(failure).toContain("Command exited with code 1")

      yield* Effect.promise(() => Bun.write(path.join(project, "lean-outcome"), "kill"))
      const installedServer = path.join(installedPlatform, "bin/orchestra")
      const group = yield* Effect.forkScoped(killShellGroup(project, shell, server.pid, installedServer))
      const interrupted = yield* Effect.promise(() => invokeTool("call_collector_killed"))
      console.log(`Installed CLI native shell model-visible bytes: ${JSON.stringify({
        reduced: Buffer.byteLength(reduced), optedOut: Buffer.byteLength(raw), failure: Buffer.byteLength(failure), interrupted: Buffer.byteLength(interrupted),
      })}`)
      expect(interrupted).toContain(killDiagnostic)
      expect(interrupted.match(/=== RUN   TestCase\d+/g)).toHaveLength(30)
      expect(interrupted).toContain("Command exited with code 137")
      yield* Fiber.join(group)
      const shellCalls = yield* Effect.promise(() => readFile(path.join(project, "lean-shell-args"), "utf8"))
      expect(shellCalls).toBe("-c\ngo test -v .\n\n".repeat(4))
      const settled = yield* Effect.promise(() => dashboard())
      expect(settled.savings.calls).toBe(4)
      expect(settled.savings.bytesSaved).toBe(first.savings.bytesSaved)

      // Same running Orchestra, same native Bash tool and exact command in both states.
      const disabled = yield* Effect.promise(() => dashboard(globalProject))
      expect(disabled.enabled).toBe(false)
      const globalOn = yield* Effect.promise(() => invokeTool("call_global_on", globalProject, "git status"))
      const failedCommand = "git status --orchestra-fixture-unknown-option"
      const failureOn = yield* Effect.promise(() => invokeTool("call_global_failure_on", globalProject, failedCommand))
      const workspaceShell = path.join(workspaceBin, "sh")
      yield* Effect.promise(async () => {
        await Bun.write(workspaceShell, "#!/bin/sh\nprintf 'unexpected workspace shell\\n'\n")
        await chmod(workspaceShell, 0o700)
      })
      const shellCommand = 'printf "%s\\n" "system shell"'
      const workspaceOn = yield* Effect.promise(() => invokeTool("call_workspace_on", unsafeProject, shellCommand))
      const off = yield* activate("off")
      expect(off.exitCode, off.stderr.toString()).toBe(0)
      expect(off.stdout.toString().trim()).toBe("off")
      const workspaceOff = yield* Effect.promise(() => invokeTool("call_workspace_off", unsafeProject, shellCommand))
      yield* Effect.promise(() => rm(workspaceShell))
      expect(workspaceOn).toContain("system shell\n")
      expect(workspaceOn).not.toContain("unexpected workspace shell")
      expect(workspaceOn).toBe(workspaceOff)
      const globalOff = yield* Effect.promise(() => invokeTool("call_global_off", globalProject, "git status"))
      const failureOff = yield* Effect.promise(() => invokeTool("call_global_failure_off", globalProject, failedCommand))
      const hint = '  (use "git add <file>..." to include in what will be committed)\n'
      expect(globalOff).toContain(hint)
      expect(globalOn).toBe(globalOff.replace(hint, ""))
      expect(globalOn).toContain("status-fixture.txt")
      expect(globalOn).toContain("Command exited with code 0")
      expect(failureOn).toMatch(/error: unknown option .*orchestra-fixture-unknown-option/)
      expect(failureOn).toContain("Command exited with code 129.")
      expect(failureOn).toBe(failureOff)
      const external = yield* Effect.promise(() => dashboard(globalProject))
      expect(external.enabled).toBe(false)
      expect(external.savings.bytesSaved).toBe(0)
      console.log(`Installed Orchestra native bash / Lean 0.6.0 global PATH: ${JSON.stringify({
        command: "git status", on: Buffer.byteLength(globalOn), off: Buffer.byteLength(globalOff),
        failure: Buffer.byteLength(failureOn), failureExact: failureOn === failureOff, bundledLeanEnabled: external.enabled,
      })}`)
    }
  })
}

async function verifyInstalledLean(bin: string) {
  const archive = new Uint8Array(await Bun.file(pinnedArchive).arrayBuffer())
  const digest = createHash("sha256").update(archive).digest("hex")
  expect(digest).toBe("72b237195ec3fc2f57a391dfcadceb448bb6b3e97ee8904600f9d92f3f43f477")
  const licenses = path.join(bin, "licenses/hugr-lean")
  const manifest = await Bun.file(path.join(licenses, "manifest.json")).json()
  expect(manifest).toMatchObject({ version: "0.6.0", commit: "aa1535d9d9252cf19b90f9cbe98af98431987ef9", sha256: digest })
  const files = await new Bun.Archive(archive).files()
  const paths = manifest.materials.map((material: { path: string }) => material.path)
  expect(paths).toContain("LICENSE")
  expect(paths).toContain("NOTICE")
  for (const material of manifest.materials) {
    const original = new Uint8Array(await files.get(`package/${material.path}`)!.arrayBuffer())
    const copied = new Uint8Array(await Bun.file(path.join(licenses, material.path)).arrayBuffer())
    expect(copied).toEqual(original)
    expect(createHash("sha256").update(original).digest("hex")).toBe(material.sha256)
  }
}

async function prepareShellFixture(project: string, shell: string) {
  await Bun.write(shell, `#!/bin/sh
printf '%s\n' "$@" "" >> lean-shell-args
/bin/sh "$@"
`)
  await chmod(shell, 0o700)
  await Bun.write(path.join(project, "lean-outcome"), "success")
  await Bun.write(path.join(project, "outcome_test.go"), `package example
import ("fmt"; "os"; "testing"; "time")
func TestOutcome(t *testing.T) {
  outcome, _ := os.ReadFile("lean-outcome")
  if string(outcome) == "failure" { t.Fatal(${JSON.stringify(failDiagnostic)}) }
  if string(outcome) != "kill" { return }
  fmt.Println(${JSON.stringify(killDiagnostic)})
  if err := os.WriteFile("lean-kill-worker", []byte(fmt.Sprint(os.Getpid())), 0600); err != nil { t.Fatal(err) }
  if err := os.Rename("lean-kill-worker", "lean-kill-ready"); err != nil { t.Fatal(err) }
  time.Sleep(30 * time.Second)
  t.Fatal("host did not send SIGKILL")
}
`)
}

function killShellGroup(project: string, shell: string, launcherPid: number, installedServer: string) {
  return Effect.gen(function* () {
    const app = yield* AppProcess.Service
    const marker = path.join(project, "lean-kill-ready")
    const readMarker = () => readFile(marker, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error
      return undefined
    })
    let pid = yield* Effect.promise(readMarker)
    while (pid === undefined) {
      yield* Effect.sleep("50 millis")
      pid = yield* Effect.promise(readMarker)
    }
    const worker = Number(pid)
    const result = yield* app.run(ChildProcess.make("ps", ["-e", "-ww", "-o", "pid=", "-o", "ppid=", "-o", "pgid=", "-o", "command="]))
    expect(result.exitCode).toBe(0)
    const rows = result.stdout.toString().split("\n").flatMap((line) => {
      const match = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)
      return match ? [{ pid: Number(match[1]), parent: Number(match[2]), group: Number(match[3]), args: match[4]! }] : []
    })
    const group = rows.find((row) => row.pid === worker)?.group
    const leader = rows.find((row) => row.pid === group && row.args.includes(shell))
    let parent = leader?.parent
    let foundServer = false
    for (let remaining = rows.length; parent && parent !== launcherPid && remaining > 0; remaining--) {
      const ancestor = rows.find((row) => row.pid === parent)
      if (ancestor?.group !== group && ancestor?.args.startsWith(`${installedServer} serve `)) foundServer = true
      parent = ancestor?.parent
    }
    if (!leader || group === undefined || group < 2 ||
      !foundServer || parent !== launcherPid ||
      rows.some((row) => (row.pid === process.pid || row.pid === launcherPid) && row.group === group)) {
      const members = rows.filter((row) => row.group === group || row.parent === group)
      throw new Error(`No isolated shell group for worker ${worker}: ${JSON.stringify({ group, leader, members })}`)
    }
    process.kill(-group, "SIGKILL")
    console.log(`Installed CLI native shell proof sent SIGKILL to group ${group}`)
  }).pipe(Effect.timeoutOrElse({ duration: "30 seconds", orElse: () => Effect.die(new Error("The Go fixture did not publish its PID")) }))
}

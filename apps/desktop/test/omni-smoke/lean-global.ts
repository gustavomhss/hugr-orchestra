import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { ROOT, identity, isolated, provider, table, until, writeConfig } from "@orchestra/omni-campaign/lib"
import { logs, provenance } from "./build"
import { events, type Report } from "./fixtures"
import { emergency, owned } from "./inventory"
import { keychain } from "./keychain"

assert.equal(process.platform, "darwin")
assert.ok(process.env.CI && process.env.GITHUB_RUN_ID, "Desktop Lean proof requires hosted CI")
const build = provenance()
const scratch = isolated("desktop-lean", {})
const directory = scratch.project
const config = path.join(scratch.home, "orchestra-user-config")
const report = path.join(scratch.home, "desktop.json")
const temporary = path.join(scratch.home, "tmp")
const pinnedArchive = path.join(ROOT, "packages/core/vendor/hugr-lean-0.6.0-aa1535d9d925.tgz")
const basePath = scratch.env.PATH!
const leanSh = path.join(scratch.env.XDG_CONFIG_HOME!, "hugr-lean/global/bin/sh")
const leanCli = path.join(scratch.home, "lean-install/node_modules/.bin/hugr-lean")
const env: Record<string, string> = { ...scratch.env, PATH: basePath, SHELL: "/bin/bash", LC_ALL: "C", LEAN_PROOF_TOOLCHAIN_PATH: basePath,
  TMPDIR: temporary, ORCHESTRA_TEST_ONBOARDING: "1", ORCHESTRA_CONFIG_DIR: config, ORCHESTRA_DESKTOP_OMNI_SMOKE: report }
delete env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER

type ToolMessage = { role: string; tool_call_id?: string; content: string }
const turn = { id: "", command: "", outputs: [] as string[], opened: false, invoked: false, refusal: "" }
const discovery: string[] = []
const peer = Bun.serve({
  hostname: "127.0.0.1", port: 0,
  async fetch(request) {
    if (new URL(request.url).pathname !== "/v1/chat/completions") return new Response("route", { status: 404 })
    const body = await request.json() as { messages: ToolMessage[]; tools?: { function?: { name: string } }[] }
    const outputs = body.messages.filter((message) => message.role === "tool" && message.tool_call_id === turn.id)
    turn.outputs.push(...outputs.map((output) => output.content))
    const offered = body.tools?.map((tool) => tool.function?.name) ?? []
    const task = !!turn.id && !outputs.length && offered.length > 0
    const discover = task && !turn.opened && !turn.invoked && !offered.includes("bash") && offered.includes("discover_tools")
    const invoke = task && !turn.invoked && offered.includes("bash")
    const discoveryID = `${turn.id}_discover`
    const refuse = (reason: string) => {
      turn.refusal = reason
      return new Response(reason, { status: 400 })
    }
    if (task && !discover && !invoke) return refuse("No admitted Bash call or repeated invocation")
    if (discover) turn.opened = true
    if (invoke && turn.opened) {
      const pages = body.messages.filter((message) => message.role === "tool" && message.tool_call_id === discoveryID)
      if (pages.length !== 1) return refuse("Expected one Bash discovery result")
      try {
        const page: { children?: unknown; tools?: unknown } = JSON.parse(pages[0]!.content)
        assert.deepEqual(page.children, [])
        assert.deepEqual(page.tools, ["bash"])
      } catch {
        return refuse("Expected exact Bash discovery evidence")
      }
      discovery.push(turn.id)
    }
    if (invoke) turn.invoked = true
    const delta = discover ? { tool_calls: [{ index: 0, id: discoveryID, type: "function", function: {
      name: "discover_tools", arguments: JSON.stringify({ path: "bash" }),
    } }] } : invoke ? { tool_calls: [{ index: 0, id: turn.id, type: "function", function: {
      name: "bash", arguments: JSON.stringify({ command: turn.command, workdir: directory, timeout: 120_000 }),
    } }] } : { content: "done" }
    const event = (delta: object, finish_reason: string | null) => `data: ${JSON.stringify({
      id: "desktop-lean", object: "chat.completion.chunk", created: 1, model: "test-model",
      choices: [{ index: 0, delta, finish_reason }],
    })}\n\n`
    return new Response(event({ role: "assistant", ...delta }, null) + event({}, invoke || discover ? "tool_calls" : "stop") +
      "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } })
  },
})

type Dashboard = { data: { enabled: boolean; savings: { bytesSaved: number } } }
const evidence: Record<string, unknown> = { status: "running", sourceSHA: build.sourceSHA, sourceTree: build.sourceTree,
  executableSha256: build.executableSha256, archiveSha256: build.archiveSha256, run: process.env.GITHUB_RUN_ID,
  platform: process.platform, arch: process.arch, discovery }
const identities: ReturnType<typeof identity>[] = []
let app: ReturnType<typeof spawn> | undefined
let server: Report | undefined
let store: ReturnType<typeof keychain> | undefined
let stage = "fixture setup"

const run = (...args: string[]) => {
  const child = Bun.spawnSync(args, { cwd: scratch.home, env, timeout: 60_000 })
  assert.equal(child.exitCode, 0, `${path.basename(args[0]!)} ${args[1]} failed: ${child.stderr.toString().slice(-2000)}`)
  return child.stdout.toString().trim()
}

try {
  mkdirSync(temporary)
  mkdirSync(config)
  renameSync(path.join(directory, "a.ts"), path.join(directory, "status-fixture.txt"))
  writeConfig(config, { trusted_projects: [directory], provider: provider(new URL("v1", peer.url).href),
    model: "test/test-model", default_agent: "lean-proof", plugin: [], formatter: false, share: "disabled",
    permission: { "*": "allow" }, agent: { "lean-proof": { mode: "primary", permission: { "*": "allow" } } },
    tool_output: { lean: { enabled: false } },
  })
  assert.equal(existsSync(path.join(directory, "orchestra.json")), false)
  assert.ok(!basePath.split(":").includes(path.dirname(leanSh)))
  // Preserve the CI toolchain across the OS login profile. The installer alone adds its shim directory.
  writeFileSync(path.join(scratch.home, ".bash_profile"), 'export PATH="$LEAN_PROOF_TOOLCHAIN_PATH"\n')
  run("npm", "install", "--prefix", path.join(scratch.home, "lean-install"), "--ignore-scripts", "--offline",
    "--no-audit", "--no-fund", "--no-package-lock", pinnedArchive)
  assert.equal(run(leanCli, "--version"), "0.6.0")
  assert.equal(run(leanCli, "on"), "on")
  assert.equal(run("/bin/bash", "-lc", "command -v sh"), leanSh)

  stage = "packaged Desktop startup"
  store = keychain(scratch.home, env)
  app = spawn(build.executable, [], { cwd: directory, env, stdio: "ignore" })
  const launched = app
  let launchError: Error | undefined
  launched.once("error", (error) => { launchError = error })
  if (launched.pid) identities.push(identity(launched.pid))
  server = await until(120_000, "packaged Desktop owned sidecar", () => {
    if (launchError || launched.exitCode !== null || launched.signalCode !== null)
      throw launchError ?? new Error("Packaged Desktop exited before its owned sidecar was ready")
    return existsSync(report) ? JSON.parse(readFileSync(report, "utf8")) as Report : undefined
  })
  assert.ok(server.packaged && server.versions.electron)
  assert.equal(server.pid, launched.pid)
  assert.equal(server.home, scratch.home)
  assert.equal(path.resolve(server.resources), path.resolve(build.resources))
  const rows = table()
  const sidecar = identity(server.utilityPID, rows)
  assert.ok(owned(rows, identities).some((row) => row.pid === sidecar.pid && row.startTime === sidecar.startTime))
  identities.push(sidecar)
  const desktopPID = server.pid
  await until(30_000, "visible Desktop window", () => events(report).find((event) =>
    event.name === "gui-visible" && event.pid === desktopPID && event.windows?.some((window) => window.visible) && event.displays?.length))
  const base = new URL(server.url)
  assert.equal(base.origin, `http://127.0.0.1:${base.port}`)
  const authorization = `Basic ${Buffer.from(`${server.username}:${server.password}`).toString("base64")}`
  const call = async <T>(route: string, method = "GET", body?: unknown): Promise<T> => {
    const url = new URL(route, base)
    url.searchParams.set("location[directory]", directory)
    const response = await fetch(url, { method, headers: { authorization, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(75_000) })
    assert.ok(response.ok, `${method} ${url.pathname}: HTTP ${response.status}`)
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }
  const invoke = async (name: string, command: string) => {
    Object.assign(turn, { id: `call_${name}`, command, outputs: [], opened: false, invoked: false, refusal: "" })
    const { data: session } = await call<{ data: { id: string; location: { directory: string } } }>("/api/session", "POST", {
      agent: "lean-proof", model: { providerID: "test", id: "test-model" }, location: { directory },
    })
    assert.equal(session.location.directory, directory)
    await call(`/api/session/${session.id}/prompt`, "POST", { prompt: { text: "Run the native shell command once." }, delivery: "steer", resume: true })
    await call(`/api/session/${session.id}/wait`, "POST")
    assert.equal(turn.refusal, "")
    assert.ok(turn.invoked, `Bash not offered for ${name}; discovery requested: ${turn.opened}`)
    assert.equal(turn.outputs.length, 1, `expected one model-visible Bash result for ${name}`)
    return turn.outputs[0]!
  }

  stage = "native Bash A/B"
  assert.equal((await call<Dashboard>("/api/lean")).data.enabled, false)
  const command = "git status"
  const failed = "git status --orchestra-fixture-unknown-option"
  const on = await invoke("on", command)
  const failureOn = await invoke("failure_on", failed)
  assert.equal(run(leanCli, "off"), "off")
  const off = await invoke("off", command)
  const failureOff = await invoke("failure_off", failed)
  const advice = '  (use "git add <file>..." to include in what will be committed)\n'
  assert.ok(off.includes(advice))
  assert.equal(on, off.replace(advice, ""))
  assert.equal(Buffer.byteLength(off) - Buffer.byteLength(on), 65)
  assert.match(on, /status-fixture\.txt/)
  assert.match(on, /Command exited with code 0\./)
  assert.match(failureOn, /error: unknown option .*orchestra-fixture-unknown-option/)
  assert.match(failureOn, /Command exited with code 129\./)
  assert.equal(failureOn, failureOff)
  const bundled = (await call<Dashboard>("/api/lean")).data
  assert.equal(bundled.enabled, false)
  assert.equal(bundled.savings.bytesSaved, 0)
  const after = table()
  assert.ok(owned(after, identities.slice(0, 1)).some((row) => row.pid === sidecar.pid && row.startTime === sidecar.startTime))
  Object.assign(evidence, { status: "pass", command, onBytes: Buffer.byteLength(on), offBytes: Buffer.byteLength(off),
    failureBytes: Buffer.byteLength(failureOn), failureExit: 129, failureExact: true, bundledLeanEnabled: false,
    packaged: true, visibleWindow: true, desktopPID, sidecarPID: sidecar.pid, defaultShell: true, cleanLaunchPath: true })
} catch (error) {
  evidence.status = "fail"
  evidence.stage = stage
  throw error
} finally {
  try {
    if (app) {
      const rows = table()
      if (identities.length) owned(rows, identities).forEach((row) => identities.push(identity(row.pid, rows)))
      if (server && app.exitCode === null && app.signalCode === null) {
        assert.equal(server.quit, `${report}.quit`)
        writeFileSync(server.quit, JSON.stringify({ token: server.token, actionID: randomUUID() }), { mode: 0o600 })
        await until(15_000, "Desktop quit", () => app!.exitCode !== null || app!.signalCode !== null ? true : undefined).catch(() => undefined)
      }
    }
  } finally {
    try {
      try { if (app) await emergency(app, identities, [], []) }
      finally { store?.dispose() }
      evidence.cleanup = "pass"
    } catch (error) {
      evidence.status = "fail"
      evidence.cleanup = "fail"
      throw error
    } finally {
      await peer.stop(true)
      mkdirSync(logs, { recursive: true })
      writeFileSync(path.join(logs, "lean-global.json"), JSON.stringify(evidence, null, 2))
      rmSync(scratch.home, { recursive: true, force: true })
    }
  }
}
console.log(`LEAN_GLOBAL_DESKTOP ${JSON.stringify(evidence)}`)

import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fakeLLM, isolated, provider, until, writeConfig } from "@orchestra/omni-campaign/lib"
import { WindowsInventory } from "@orchestra/omni-campaign/windows-inventory"
import { connect, packagedRenderer } from "../activity-packaged-ui.hosted"
import { events, type Report } from "./fixtures"
import { emergency } from "./inventory"

assert.equal(process.platform, "win32")
assert.equal(process.arch, process.env.INSTALLER_ARCH)
assert.equal(process.env.CI, "true")
assert.match(process.env.PRODUCT_SHA ?? "", /^[0-9a-f]{40}$/)
assert.match(process.env.PRODUCER_RUN ?? "", /^[0-9]+$/)
const executable = path.resolve(process.env.INSTALLED_DESKTOP!)
const resources = path.join(path.dirname(executable), "resources")
const executableHash = createHash("sha256")
for await (const bytes of createReadStream(executable)) executableHash.update(bytes)
const installReceipt = JSON.parse(readFileSync(process.env.INSTALL_RECEIPT!, "utf8"))

const scratch = isolated("windows-release", {})
const temporary = mkdtempSync(path.join(process.env.RUNNER_TEMP!, "or-"))
const config = path.join(scratch.home, "config")
const report = path.join(scratch.home, "desktop.json")
const marker = "installed-windows-" + randomUUID() + ".txt"
const command = "git status --porcelain"
const peer = await fakeLLM([{ name: "bash", args: { command, workdir: scratch.project, timeout: 30_000, description: "Check the isolated worktree" } }])
const evidence: Record<string, unknown> = {
  sourceSHA: process.env.PRODUCT_SHA, producerRun: process.env.PRODUCER_RUN, run: process.env.GITHUB_RUN_ID,
  platform: process.platform, arch: process.arch, exeSha256: executableHash.digest("hex"), installer: installReceipt,
  status: "running",
}
let stage = "fixture setup"
let app: ReturnType<typeof spawn> | undefined
let server: Report | undefined
let cdp: Awaited<ReturnType<typeof connect>> | undefined
const identities: NonNullable<Awaited<ReturnType<typeof WindowsInventory.capture>>>[] = []

try {
  mkdirSync(config, { recursive: true })
  writeFileSync(path.join(scratch.project, marker), "Windows packaged tool control\n")
  writeConfig(config, {
    trusted_projects: [scratch.project], provider: provider(peer.url),
    model: "test/test-model", default_agent: "campaign",
    agent: { campaign: { mode: "primary", permission: { "*": "allow" } } },
    permission: { "*": "allow" }, plugin: [], formatter: false, share: "disabled",
  })
  await WindowsInventory.prepare()

  stage = "installed application startup"
  const launchedAt = performance.now()
  const launched = app = spawn(executable, ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"], {
    cwd: scratch.project, windowsHide: false, stdio: ["ignore", "ignore", "pipe"],
    env: { ...scratch.env, TMP: temporary, TEMP: temporary, TMPDIR: temporary,
      ORCHESTRA_TEST_ONBOARDING: "1", ORCHESTRA_CONFIG_DIR: config, ORCHESTRA_DESKTOP_OMNI_SMOKE: report,
      ELECTRON_ENABLE_LOGGING: "1" },
  })
  let debugPort: string | undefined
  let startupTail = ""
  launched.stderr?.on("data", (chunk: Buffer) => {
    startupTail = (startupTail + chunk.toString()).slice(-512)
    debugPort ??= /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(startupTail)?.[1]
  })
  let launchError: Error | undefined
  launched.once("error", (error) => { launchError = error })
  assert.ok(launched.pid, "installer did not launch an Electron process")
  const desktop = await WindowsInventory.capture(launched.pid)
  assert.ok(desktop, "installed Desktop process identity was not captured")
  identities.push(desktop)
  const ready = server = await until(120_000, "owned packaged server", () => {
    if (launchError || launched.exitCode !== null) throw launchError ?? new Error("Installed Desktop exited before reporting its server")
    if (!existsSync(report)) return
    return JSON.parse(readFileSync(report, "utf8")) as Report
  })
  const sidecar = await WindowsInventory.capture(ready.utilityPID)
  assert.ok(sidecar, "the Desktop sidecar process identity was not captured")
  identities.push(sidecar)
  assert.equal(ready.pid, launched.pid)
  assert.notEqual(ready.utilityPID, ready.pid)
  assert.equal(ready.packaged, true)
  assert.ok(ready.versions.electron)
  assert.equal(path.resolve(ready.resources), resources)
  assert.ok(path.resolve(ready.userData).startsWith(path.resolve(temporary) + path.sep))
  const base = new URL(ready.url)
  assert.equal(base.origin, `http://127.0.0.1:${base.port}`)
  const visible = await until(45_000, "visible native Desktop window", () => events(report).find((event) =>
    event.name === "gui-visible" && event.pid === ready.pid && event.displays?.length
      && event.windows?.some((window) => window.visible)))
  Object.assign(evidence, { packaged: ready.packaged, versions: ready.versions, visibleWindow: true,
    displays: visible.displays?.length, sidecarPID: sidecar.pid, desktopPID: desktop.pid,
    startupObservedMs: Math.round(performance.now() - launchedAt) })

  stage = "installed product renderer DOM"
  const portFile = path.join(ready.userData, "DevToolsActivePort")
  const port = await until(60_000, "loopback renderer debugger", () => {
    if (debugPort) return debugPort
    if (existsSync(portFile)) return /^(\d+)\r?\n/.exec(readFileSync(portFile, "utf8"))?.[1]
  })
  const endpoint = new URL("http://127.0.0.1:" + port + "/json/list")
  const target = await until(60_000, "packaged Electron renderer target", async () => {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(2_000), redirect: "error" }).catch(() => undefined)
    if (!response?.ok) return
    const targets = await response.json() as { type: string; url: string; webSocketDebuggerUrl?: string }[]
    return targets.find((entry) => entry.type === "page" && packagedRenderer(entry.url) && entry.webSocketDebuggerUrl)
  })
  const socket = new URL(target.webSocketDebuggerUrl!)
  assert.equal(socket.origin, "ws://127.0.0.1:" + port)
  const renderer = cdp = await connect(socket)
  type RendererState = { url: string; visible: boolean; mounted: boolean; loading: boolean; splash: boolean }
  const mounted = await until(60_000, "visible mounted application past the splash", async () => {
    const reply = await renderer.send<{ result: { value?: RendererState }; exceptionDetails?: { text: string } }>(
      "Runtime.evaluate", { expression: `({
        url: location.href,
        visible: document.visibilityState === "visible",
        mounted: !!document.querySelector("#root")?.childElementCount,
        loading: !!document.querySelector("[data-app-loading]"),
        splash: !!document.querySelector(".comet-splash")
      })`, returnByValue: true },
    )
    assert.ok(!reply.exceptionDetails, reply.exceptionDetails?.text)
    const state = reply.result.value
    evidence.rendererState = state
    return state?.visible && state.mounted && !state.loading && !state.splash && packagedRenderer(state.url) ? state : undefined
  })
  evidence.renderer = mounted.url
  evidence.rendererObservedMs = Math.round(performance.now() - launchedAt)

  async function api<T>(route: string, method = "GET", body?: unknown): Promise<T> {
    const url = new URL(route, base)
    url.searchParams.set("location[directory]", scratch.project)
    const response = await fetch(url, { method, headers: {
      authorization: "Basic " + Buffer.from(ready.username + ":" + ready.password).toString("base64"),
      "content-type": "application/json",
    }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60_000), redirect: "error" })
    assert.ok(response.ok, method + " " + url.pathname + " returned HTTP " + response.status)
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  stage = "installed sidecar health"
  const health = await api<{ healthy: boolean; pid: number; version: string }>("/api/health")
  assert.deepEqual(health, { healthy: true, pid: ready.utilityPID, version: installReceipt.version })
  evidence.installedVersion = health.version

  stage = "session native shell tool"
  const { data: session } = await api<{ data: { id: string } }>("/api/session", "POST", {
    agent: "campaign", model: { providerID: "test", id: "test-model" }, location: { directory: scratch.project },
  })
  await api("/api/session/" + session.id + "/prompt", "POST", { prompt: { text: "Run the isolated git control." }, resume: true })
  type ToolState = { status: string; content?: { type: string; text?: string }[]; structured?: { exit?: number } }
  const result = await until(90_000, "completed native Bash tool", async () => {
    const messages = await api<{ data: { content?: { type: string; name?: string; state?: ToolState }[] }[] }>(
      "/api/session/" + session.id + "/message?order=asc&limit=100",
    )
    const calls = messages.data.flatMap((message) => message.content ?? []).filter((part) => part.type === "tool" && part.name === "bash")
    assert.ok(calls.length <= 1 && !calls.some((part) => part.state?.status === "error"), "native Bash tool did not execute once successfully")
    return calls[0]?.state?.status === "completed" ? calls[0].state : undefined
  })
  assert.equal(peer.seen.filter((event) => event === "tools").length, 1)
  const output = result.content?.filter((part) => part.type === "text").map((part) => part.text).join("\n") ?? ""
  assert.ok(output.includes(marker), "native Bash output is missing the isolated Git marker")
  assert.match(output, /Command exited with code 0\./)
  assert.equal(result.structured?.exit, 0)
  Object.assign(evidence, { status: "pass", command, nativeTool: "bash", nativeToolExit: 0, isolatedGitOutput: true })
} catch (error) {
  Object.assign(evidence, { status: "fail", stage, error: error instanceof Error ? error.message : String(error) })
  throw error
} finally {
  cdp?.close()
  peer.stop()
  try {
    if (app) {
      if (server && app.exitCode === null) {
        assert.equal(server.quit, report + ".quit")
        writeFileSync(server.quit, JSON.stringify({ token: server.token, actionID: randomUUID() }), { mode: 0o600 })
        await until(15_000, "installed Desktop quit", () => app?.exitCode !== null ? true : undefined).catch(() => undefined)
      }
      await emergency(app, identities, [], [])
    }
    evidence.cleanup = "pass"
  } catch (error) {
    Object.assign(evidence, { status: "fail", cleanup: "fail" })
    throw error
  } finally {
    writeFileSync(process.env.RUNTIME_RECEIPT!, JSON.stringify(evidence, null, 2))
    rmSync(scratch.home, { recursive: true, force: true })
    rmSync(temporary, { recursive: true, force: true })
  }
}

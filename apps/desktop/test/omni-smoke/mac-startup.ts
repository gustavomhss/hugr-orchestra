import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { setTimeout } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { command } from "../atlas-delivery/launch.command"
import { prepareProfile } from "../atlas-delivery/launch.profile"
import { digest } from "../atlas-delivery/package.manifest"
import { chromium, type Browser, type Page, type Response } from "../atlas-delivery/playwright"

assert.equal(process.env.GITHUB_ACTIONS, "true")
assert.equal(process.env.STARTUP_HOST, "github-hosted")
assert.equal(process.platform, "darwin")
assert.equal(process.arch, "x64")
assert.ok(process.env.RUNNER_TEMP && process.env.GITHUB_WORKSPACE && process.env.BUN_BIN)
const driverSha256 = await digest(fileURLToPath(import.meta.url))
assert.equal(driverSha256, process.env.STARTUP_DRIVER_SHA256)
const core = join(process.env.GITHUB_WORKSPACE, "packages/core")
const fixture = join(core, "test/fixture/mac-startup-profile.ts")
if (process.argv[2] === "--preflight") {
  assert.equal(typeof chromium.connectOverCDP, "function")
  assert.equal(await digest(join(import.meta.dirname, "launch.shell")),
    await digest(join(import.meta.dirname, "../atlas-delivery/launch.shell")))
  assert.ok(existsSync(fixture))
  const runtime = await command(process.env.BUN_BIN, ["--version"], { cwd: core })
  console.log("MAC_STARTUP_PREFLIGHT", JSON.stringify({ driverSha256, node: process.version, bun: runtime.stdout.trim() }))
  process.exit(0)
}
assert.deepEqual(process.argv.slice(2), ["--observe"])
const evidence = join(process.cwd(), ".omni-desktop-evidence")
const build = JSON.parse(await readFile(join(evidence, "build.json"), "utf8"))
assert.equal(build.sourceSHA, process.env.GITHUB_SHA)
assert.equal(build.run, process.env.GITHUB_RUN_ID)
assert.equal(build.os, process.platform)
assert.equal(build.arch, process.arch)
assert.equal(await digest(build.executable), build.executableSha256)
assert.equal(await digest(join(build.resources, "app.asar")), build.archiveSha256)
const identifier = await command("/usr/bin/plutil", ["-extract", "CFBundleIdentifier", "raw", "-o", "-", join(dirname(build.resources), "Info.plist")])
const appId = identifier.stdout.trim()
assert.equal(appId, "ai.hugr.orchestra.beta")
const native = await prepareProfile({
  profile: join(process.env.RUNNER_TEMP, "mac-startup"), appId, cellId: "mac-startup",
  packageSha256: build.archiveSha256, generation: 1,
})
// Keep the disposable native user's real login shell and Keychain. Never inject a server or a ready flag.
delete native.environment.ORCHESTRA_TEST_HOME
delete native.environment.SHELL
delete native.environment.ENV
delete native.environment.BASH_ENV
const env = { ...native.environment, HOME: homedir() }
await mkdir(native.userData, { recursive: true, mode: 0o700 })
await writeFile(join(native.userData, "orchestra.settings"),
  JSON.stringify({ firstLaunchOnboardingComplete: true, oldLayoutEligible: false }), { flag: "wx" })
await command(process.env.BUN_BIN, [fixture], {
  cwd: core, timeout: 120_000,
  env: { ...env, GITHUB_ACTIONS: "true", RUNNER_TEMP: process.env.RUNNER_TEMP },
})
const manifest = JSON.parse(await readFile(native.database + ".migration-backups.json", "utf8"))
assert.equal(manifest.active, null)
assert.equal(manifest.legacyPins.length, 4)
const pinnedBytes = manifest.legacyPins.reduce((sum: number, pin: { bytes: number }) => sum + pin.bytes, 0)
assert.ok(pinnedBytes >= 1_380_000_000)

const privateReport = join(native.profile, "owned.json")
const timings: Record<string, number> = {}
const observations: Record<string, unknown> = {}
const result = {
  source: build.sourceSHA, run: build.run, attempt: process.env.GITHUB_RUN_ATTEMPT, scope: build.scope, appId,
  platform: build.platform, driverSha256, archiveSha256: build.archiveSha256, migratedProfile: true, pinnedBytes,
  limitMs: 5_000, timings, observations, step: "attach", passed: false,
}
const state: { browser?: Browser; page?: Page; exited?: boolean } = {}
const epoch = Date.now()
const started = performance.now()
const child = command(build.executable, ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US"], {
  cwd: native.profile, timeout: 120_000,
  env: { ...env, ORCHESTRA_DESKTOP_OMNI_SMOKE: privateReport, ORCHESTRA_DESKTOP_STARTUP_TRACE: "1" },
}).then((exit) => exit.pid, (error: unknown) => {
  // Retain exit diagnostics without exposing the child's stderr or private server report.
  const exit = error instanceof Error && /exit=(-?\d+|null); signal=([A-Z]+|null); timeout=(true|false); overflow=(true|false)/.exec(error.message)
  observations.launchFailure = exit ? exit[0] : "native-command-failed"
  return undefined
}).finally(() => { state.exited = true })

try {
  const browser = state.browser = await chromium.connectOverCDP(await debuggerEndpoint(), { timeout: 20_000 })
  const pages = browser.contexts().flatMap((context) => context.pages())
    .filter((page) => /^oc:\/\/renderer\/index\.html(?:\?splash)?$/.test(page.url()))
  assert.equal(pages.length, 1)
  const page = state.page = pages[0]!
  page.setDefaultTimeout(25_000)
  result.step = "interactive-sidebar"
  const selector = 'nav#orchestra-navigation button[aria-controls="orchestra-advanced-navigation"]'
  // Sample every frame. A long backoff in the observer would distort first interactivity.
  await page.waitForFunction((selector) => {
    if (!isSecureContext || location.protocol !== "oc:" || document.visibilityState !== "visible") return false
    const button = document.querySelector(selector)
    if (!(button instanceof HTMLButtonElement) || button.disabled || !button.getClientRects().length) return false
    button.scrollIntoView({ block: "nearest" })
    const box = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
  }, selector)
  timings.sidebarReadyMs = performance.now() - started

  result.step = "first-monitor-visit"
  const extensions = page.locator(selector)
  if (await extensions.getAttribute("aria-expanded") !== "true") await extensions.click()
  const monitor = page.locator('#orchestra-advanced-navigation button[aria-label="Monitor"]')
  // Observe only the renderer's own reads. An explicit API probe would prime the sampler.
  const responses: Response[] = []
  page.on("response", (response) => {
    if (response.request().method() === "GET" && new URL(response.url()).pathname === "/api/activity")
      responses.push(response)
  })
  const clicked = performance.now()
  await monitor.click()
  result.step = "visible-cpu"
  const value = await page.waitForFunction(() => {
    const cpu = document.querySelector(".activity-cpu strong")
    if (!(cpu instanceof HTMLElement) || document.hidden || !cpu.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return
    const value = cpu.innerText.trim()
    return /^\d+\.\d%$/.test(value) ? value : undefined
  })
  const visible = performance.now()
  timings.monitorReadyMs = visible - clicked
  timings.launchToReadingMs = visible - started
  const hostCPU = await value.jsonValue()
  assert.ok(hostCPU)
  observations.hostCPU = hostCPU

  result.step = "correlate-visible-reading"
  const report = JSON.parse(await readFile(privateReport, "utf8"))
  assert.equal(report.db, native.database)
  assert.equal(report.packaged, true)
  assert.equal(await realpath(report.resources), await realpath(build.resources))
  assert.equal(await realpath(report.userData), await realpath(native.userData))
  assert.ok(report.utilityPID > 0 && report.utilityPID !== report.pid)
  const address = new URL(report.url)
  assert.equal(address.hostname, "127.0.0.1")
  observations.activityResponses = responses.length
  result.step = "renderer-activity-response"
  const snapshots = await Promise.all(responses.map(async (response) => {
    assert.equal(new URL(response.url()).origin, address.origin)
    assert.equal(response.status(), 200)
    return response.json()
  }))
  result.step = "match-first-cpu-sample"
  const first = snapshots.find((snapshot) => snapshot.cpu)
  assert.ok(first)
  assert.equal(first.source, "orchestra.omni.ledger")
  assert.match(first.instanceID, /^[0-9a-f-]{36}$/)
  assert.equal(first.cpu.source, "node.os.cpus")
  assert.ok(Number.isFinite(first.cpu.windowMs) && first.cpu.windowMs >= 250)
  assert.ok(first.cpu.sampledAt >= epoch && first.cpu.sampledAt <= first.readAt && first.readAt <= Date.now())
  assert.ok(first.cpu.percent >= 0 && first.cpu.percent <= 100)
  assert.equal(hostCPU, first.cpu.percent.toFixed(1) + "%")
  observations.reading = { source: first.source, instanceID: first.instanceID, readAt: first.readAt,
    cpu: { source: first.cpu.source, sampledAt: first.cpu.sampledAt, windowMs: first.cpu.windowMs, percent: first.cpu.percent } }
  result.step = "technical-source"
  await page.locator(".activity-technical input").check()
  await page.locator(".activity-cpu").getByText("node.os.cpus", { exact: true }).waitFor({ state: "visible" })
  result.step = "shutdown"
} catch (error) {
  // Raw CDP errors and process logs may contain the ephemeral server's credentials.
  observations.failure = error instanceof assert.AssertionError ? "assertion"
    : error instanceof Error && error.name === "TimeoutError" ? "timeout" : "observer"
  if (error instanceof Error) observations.driverLocation = /mac-startup\.node\.mjs:\d+:\d+/.exec(error.stack ?? "")?.[0]
  process.exitCode = 1
} finally {
  const screenshot = await state.page?.screenshot({ path: join(evidence, "monitor.png"), timeout: 5_000 }).catch(() => undefined)
  const report = await readFile(privateReport, "utf8").then((raw) => JSON.parse(raw)).catch(() => undefined)
  if (report?.token) await writeFile(privateReport + ".quit",
    JSON.stringify({ token: report.token, actionID: randomUUID() }), { mode: 0o600, flag: "wx" })
  const pid = await child
  await state.browser?.close().catch(() => undefined)
  observations.cleanExit = !!pid && report?.pid === pid
  observations.screenshot = !!screenshot
  observations.credentialFileFallback = existsSync(join(native.paths.coreData, "credential.key"))
  const logs = join(native.userData, "logs")
  const directories = await readdir(logs).catch(() => [])
  const main = (await Promise.all(directories.map((dir) =>
    readFile(join(logs, dir, "main.log"), "utf8").catch(() => "")))).join("\n")
  const phases = Object.fromEntries(main.split("\n").flatMap((line) => {
    const match = /^\[([^\]]+)\] \[info\]\s+(app starting|native app ready|owned sidecar acquisition started|desktop shell environment ready|owned sidecar environment ready|owned Dock channel ready|v2 CLI executable resolved|owned serve starting|owned sidecar authenticated|server ready)\b/.exec(line)
    return match ? [[match[2], Date.parse(match[1]!) - epoch]] : []
  }))
  observations.phasesMs = phases
  const server = (await Promise.all(directories.map((dir) =>
    readFile(join(logs, dir, "server.log"), "utf8").catch(() => "")))).join("\n")
  observations.cliPhasesMs = Object.fromEntries([...server.matchAll(/orchestra-desktop-startup (\{[^}\r\n]+\})/g)].flatMap((match) => {
    const phase = /"phase":"([a-z0-9-]+)"/.exec(match[1]!)?.[1]
    const time = /"epochMs":(\d+)/.exec(match[1]!)?.[1]
    return phase && time ? [[phase, Number(time) - epoch]] : []
  }))
  timings.authenticatedMs = phases["owned sidecar authenticated"]
  observations.stockStartup = /onboardingTest: false/.test(main) && /owned serve starting/.test(main) &&
    !/v2 CLI command started/.test(main) && Number.isFinite(phases["server ready"])
  result.passed = result.step === "shutdown" && !!screenshot && observations.cleanExit === true &&
    observations.stockStartup === true && !observations.credentialFileFallback &&
    [timings.sidebarReadyMs, timings.authenticatedMs, timings.monitorReadyMs].every((ms) => ms >= 0 && ms <= result.limitMs)
  await writeFile(join(evidence, "mac-startup.json"), JSON.stringify(result, null, 2))
  console.log("MAC_STARTUP", JSON.stringify(result))
  if (!result.passed) process.exitCode = 1
}

async function debuggerEndpoint() {
  while (!state.exited && performance.now() - started < 40_000) {
    const port = await readFile(join(native.userData, "DevToolsActivePort"), "utf8").catch(() => "")
    const number = port.split(/\r?\n/)[0]!
    if (/^\d+$/.test(number)) {
      const url = "http://127.0.0.1:" + number
      const response = await fetch(url + "/json/list", { redirect: "error", signal: AbortSignal.timeout(1_000) }).catch(() => undefined)
      const targets = response?.ok ? await response.json().catch(() => []) as { type: string; url: string }[] : []
      if (targets.some((target) => target.type === "page" && target.url.startsWith("oc://renderer/index.html"))) return url
    }
    await setTimeout(25)
  }
  throw new Error("No packaged renderer target")
}

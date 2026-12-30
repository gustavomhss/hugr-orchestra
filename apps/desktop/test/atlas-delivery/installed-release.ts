import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join } from "node:path"
import { fileURLToPath } from "node:url"
import timers from "node:timers/promises"
import { nativeCliTarget, verifyCliArtifact } from "../../src/main/cli-artifact-integrity"
import { rendererCsp } from "../../src/main/renderer-origin"
import { prepareWindowsFallbackAcl } from "../installed-release/windows-acl"
import { command, systemEnvironment } from "./launch.command"
import { emergency, identity, normalMacQuit, observe, remaining } from "./launch.process"
import type { Identity } from "./launch.process"
import { prepareProfile } from "./launch.profile"
import { chromium, expect } from "./playwright"
import type { Browser, Page } from "./playwright"

assert.equal(process.env.CI, "true")
assert.equal(process.env.GITHUB_ACTIONS, "true")
assert.ok(process.platform === "darwin" || process.platform === "win32")
assert.equal(process.release.name, "node")
assert.equal(process.versions.bun, undefined)

function required(name: string) {
  const value = process.env[name]
  assert.ok(value && isAbsolute(value), `${name} must be an absolute path`)
  return value
}

async function hash(file: string) {
  const digest = createHash("sha256")
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  return digest.digest("hex")
}

async function waitFor<T>(label: string, read: () => Promise<T | undefined>, timeout = 120_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const result = await read()
    if (result !== undefined) return result
    await timers.setTimeout(250)
  }
  throw new Error(`Timed out waiting for ${label}`)
}

async function startMacOwner(native: Awaited<ReturnType<typeof prepareProfile>>) {
  assert.equal(process.platform, "darwin")
  assert.equal(native.environment.ORCHESTRA_SIDECAR, undefined)
  const cli = await verifyCliArtifact(join(resources, "cli"), nativeCliTarget(process.platform, process.arch))
  assert.equal(cli.version, receipt.version)
  const registrationFile = join(native.paths.coreState, "server.json")
  const read = async () => JSON.parse(await readFile(registrationFile, "utf8")) as {
    pid: number; database: string; version: string; id: string; url: string
  }
  const env = {
    ...native.environment,
    HUGR_FABRIC_ADDON: join(resources, "omni", "hugr_fabric.node"),
    HUGR_FABRIC_SUPERVISOR: join(resources, "omni", "hugr-fabric-supervisor"),
  }
  const service = async (...args: string[]) =>
    (await command(cli.path, ["service", ...args], { env, cwd: profile, timeout: 75_000 })).stdout.trim()
  assert.equal(await service("status"), "stopped")
  const url = await service("start")
  const verify = async () => {
    assert.equal(await service("status", "--same-database"), "running " + url)
    const registration = await read()
    assert.equal(registration.database, native.database)
    assert.equal(registration.version, receipt.version)
    assert.equal(registration.url, url)
    assert.ok(registration.id)
    const processInfo = await identity(registration.pid)
    assert.ok(processInfo)
    assert.equal(await realpath(processInfo.executable), await realpath(cli.path))
    return { registration, startTicks: processInfo.startTicks }
  }
  const original = await verify().catch(async (error: unknown) => {
    await service("stop")
    throw error
  })
  return {
    pid: original.registration.pid, url,
    async afterQuit() {
      assert.deepEqual(await verify(), original)
      const logs = join(native.userData, "logs")
      const files = await readdir(logs)
      const main = await Promise.all(files.map((dir) => readFile(join(logs, dir, "main.log"), "utf8").catch(() => "")))
      assert.ok(main.some((log) => log.includes("using the registered CLI server after session ownership conflict")),
        "Expected automatic recovery from the initial ownership refusal")
      result.observations.owner = { observer: process.env.GITHUB_SHA, pid: original.registration.pid,
        startTicks: original.startTicks, automatic: true, sameRegistrationAfterQuit: true }
    },
    async stop() {
      assert.deepEqual(await read(), original.registration)
      await service("stop")
      assert.equal(await service("status"), "stopped")
    },
  }
}

const receiptFile = required("ORCHESTRA_INSTALL_RECEIPT")
const evidence = join(required("ORCHESTRA_DELIVERY_EVIDENCE"), "installed-journey")
const profile = required("ORCHESTRA_DELIVERY_PROFILE")
const executable = required("ORCHESTRA_INSTALLED_EXECUTABLE")
const resources = required("ORCHESTRA_INSTALLED_RESOURCES")
const receipt: {
  schemaVersion: number; source: string; tree: string; platform: string; arch: string; version: string;
  producerRun: string; producerAttempt: string; proofRun: string; proofAttempt: string; appId: string;
  installedRoot: string; resources: string; installer: { path: string; bytes: number; sha256: string };
  executable: { path: string; bytes: number; sha256: string }; trust: { qualification: string };
} = JSON.parse(await readFile(receiptFile, "utf8"))
const result: {
  status: string; step: string; source: string; tree: string; installerSha256: string;
  executableSha256: string; observations: Record<string, unknown>; failure?: string; cleanup?: unknown;
} = { status: "failed", step: "receipt", source: receipt.source, tree: receipt.tree,
  installerSha256: receipt.installer.sha256, executableSha256: receipt.executable.sha256, observations: {} }
await mkdir(evidence, { recursive: false })
const state: { browser?: Browser; page?: Page; main?: Identity; exited?: { code: number | null; signal: string | null };
  error?: Error; cdp?: string; tail: string; cleanup: string[] } = { tail: "", cleanup: [] }
const known = new Map<string, Identity>()
let owner: Awaited<ReturnType<typeof startMacOwner>> | undefined
let app: ReturnType<typeof spawn> | undefined
let observer: ReturnType<typeof setInterval> | undefined
let observing: Promise<void> | undefined

try {
  assert.equal(receipt.schemaVersion, 1)
  assert.equal(receipt.source, process.env.ORCHESTRA_RELEASE_SOURCE)
  assert.equal(receipt.tree, process.env.ORCHESTRA_RELEASE_TREE)
  assert.match(receipt.source, /^[0-9a-f]{40}$/)
  assert.match(receipt.tree, /^[0-9a-f]{40}$/)
  assert.match(receipt.producerRun, /^[1-9]\d*$/)
  assert.match(receipt.producerAttempt, /^[1-9]\d*$/)
  assert.equal(receipt.producerRun, process.env.ORCHESTRA_RELEASE_RUN)
  assert.equal(receipt.producerAttempt, process.env.ORCHESTRA_RELEASE_ATTEMPT)
  assert.equal(receipt.version, process.env.ORCHESTRA_RELEASE_VERSION)
  assert.match(receipt.proofRun, /^[1-9]\d*$/)
  assert.equal(receipt.proofRun, process.env.GITHUB_RUN_ID)
  assert.equal(receipt.proofAttempt, process.env.GITHUB_RUN_ATTEMPT)
  assert.equal(receipt.platform, process.platform)
  assert.equal(receipt.arch, process.arch)
  assert.equal(receipt.appId, "ai.hugr.orchestra")
  assert.ok(process.platform === "darwin" ? receipt.trust.qualification === "signed-notarized"
    : ["unsigned-functional", "signed-functional"].includes(receipt.trust.qualification))
  assert.equal(await realpath(receipt.executable.path), await realpath(executable))
  assert.equal(await realpath(receipt.resources), await realpath(resources))
  const installedRoot = await realpath(receipt.installedRoot)
  assert.ok((await realpath(executable)).startsWith(installedRoot + (process.platform === "win32" ? "\\" : "/")), "Executable must belong to the installed root")
  assert.ok((await realpath(resources)).startsWith(installedRoot + (process.platform === "win32" ? "\\" : "/")), "Resources must belong to the installed root")
  for (const file of [receipt.installer, receipt.executable]) {
    assert.ok(isAbsolute(file.path))
    assert.equal((await stat(file.path)).size, file.bytes)
    assert.equal(await hash(file.path), file.sha256)
  }
  const entry = fileURLToPath(import.meta.url)
  const driver = await readFile(entry)
  await writeFile(join(evidence, "driver.node.mjs"), driver, { flag: "wx" })
  result.observations.driver = { bytes: driver.length, sha256: createHash("sha256").update(driver).digest("hex") }
  const native = await prepareProfile({ profile, appId: receipt.appId, cellId: `${receipt.platform}-${receipt.arch}-release`,
    packageSha256: receipt.installer.sha256, generation: 1 })
  const observeFallbackAcl = process.platform === "win32" ? await prepareWindowsFallbackAcl(profile, native.environment) : undefined
  delete native.environment.ORCHESTRA_TEST_HOME
  delete native.environment.SHELL
  delete native.environment.ENV
  delete native.environment.BASH_ENV
  const project = join(dirname(profile), `installed-project-${receipt.proofRun}`)
  await mkdir(project, { recursive: false })
  await writeFile(join(project, "README.md"), "Disposable installed Desktop qualification project.\n", { flag: "wx" })
  await writeFile(join(project, "sample.ts"), "export const installedAtlasSample = 'Atlas qualification'\n", { flag: "wx" })
  const expectedProject = await realpath(project)
  const gitControls = join(evidence, "git-controls")
  await mkdir(gitControls)
  await mkdir(join(gitControls, "hooks"))
  await writeFile(join(gitControls, "config"), "", { flag: "wx" })
  const gitEnv = { ...systemEnvironment(), GIT_CONFIG_GLOBAL: join(gitControls, "config"), GIT_CONFIG_NOSYSTEM: "1" }
  const git = (args: string[]) => command("git", ["-c", `core.hooksPath=${join(gitControls, "hooks")}`, ...args],
    { cwd: expectedProject, env: gitEnv })
  await git(["init"])
  await git(["add", "README.md", "sample.ts"])
  await git(["-c", "user.name=Atlas qualification", "-c", "user.email=atlas@example.invalid", "-c", "commit.gpgsign=false",
    "commit", "-m", "Create disposable qualification project"])
  const revision = (await git(["rev-parse", "HEAD"])).stdout.trim()
  if (process.env.ORCHESTRA_PROVE_MAC_OWNER === "1") {
    result.step = "start-registered-cli"
    native.environment.HOME = homedir()
    owner = await startMacOwner(native)
  }
  result.step = "launch-installed-app"
  app = spawn(executable, ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US"], {
    cwd: receipt.installedRoot, env: native.environment, stdio: ["ignore", "pipe", "pipe"], windowsHide: false,
  })
  app.on("error", (error) => { state.error = error })
  app.on("exit", (code, signal) => { state.exited = { code, signal } })
  for (const stream of [app.stdout!, app.stderr!]) stream.on("data", (chunk: Buffer) => {
    state.tail = (state.tail + chunk.toString()).slice(-4096)
    const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(state.tail)?.[1]
    if (port) state.cdp = `http://127.0.0.1:${port}`
  })
  const pid = app.pid
  assert.ok(pid)
  const main = await waitFor("installed main process identity", () => identity(pid), 15_000)
  state.main = main
  known.set(`${main.pid}:${main.startTicks}`, main)
  assert.equal(await realpath(main.executable), await realpath(executable))
  assert.equal(main.flags.available, true)
  assert.equal(main.flags.noSandbox, false)
  const sample = async () => { await observe(known, main) }
  observer = setInterval(() => {
    if (!observing) observing = sample().finally(() => { observing = undefined })
    void observing.catch((error: unknown) => { state.error = error instanceof Error ? error : new Error("Process observation failed") })
  }, 1_000)
  const cdp = await waitFor("installed renderer debugger", async () => {
    if (state.error) throw state.error
    if (state.exited) throw new Error("Installed application exited during startup")
    if (!state.cdp) return
    const port = await readFile(join(native.userData, "DevToolsActivePort"), "utf8").catch(() => "")
    if (port.split(/\r?\n/)[0] !== new URL(state.cdp).port) return
    const response = await fetch(`${state.cdp}/json/list`, { redirect: "error", signal: AbortSignal.timeout(2_000) }).catch(() => undefined)
    if (!response?.ok) return
    const targets = await response.json() as { type: string; url: string }[]
    if (targets.some((target) => target.type === "page" && target.url.startsWith("oc://renderer/"))) return state.cdp
  })
  result.step = "first-run-window-and-connection"
  state.browser = await chromium.connectOverCDP(cdp, { timeout: 60_000 })
  const contexts = state.browser.contexts()
  assert.equal(contexts.length, 1)
  const pages = () => contexts[0]!.pages().filter((page) => /^oc:\/\/renderer\/index\.html(?:\?splash)?$/.test(page.url()))
  await expect.poll(() => pages().length, { timeout: 120_000 }).toBe(1)
  const page = state.page = pages()[0]!
  page.setDefaultTimeout(60_000)
  await expect(page.locator(".comet-splash")).toHaveCount(0)
  await expect(page.locator('[data-component="home-start"][data-step="folder"]')).toBeVisible()
  assert.equal(await page.evaluate(() => document.visibilityState), "visible")
  const backend = await page.evaluate(async () => {
    const api = (window as unknown as { api: { awaitInitialization(): Promise<{ url: string; username: string; password: string; healthChecked: boolean }> } }).api
    const connection = await api.awaitInitialization()
    const address = new URL(connection.url)
    const response = await fetch(new URL("/api/health", address), { headers: {
      authorization: `Basic ${btoa(`${connection.username}:${connection.password}`)}`,
    }, redirect: "error", signal: AbortSignal.timeout(15_000) })
    const health = await response.json() as { healthy: boolean; pid: number; version: string }
    return { origin: address.origin, protocol: address.protocol, hostname: address.hostname,
      userinfo: Boolean(address.username || address.password), healthChecked: connection.healthChecked,
      status: response.status, health }
  })
  assert.equal(backend.protocol, "http:")
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(backend.hostname))
  assert.equal(backend.userinfo, false)
  assert.equal(backend.healthChecked, !owner)
  assert.equal(backend.status, 200)
  const healthBody = backend.health
  assert.equal(healthBody.healthy, true)
  assert.equal(healthBody.version, receipt.version)
  await sample()
  if (owner) {
    assert.equal(backend.origin, owner.url)
    assert.equal(healthBody.pid, owner.pid)
    assert.ok(![...known.values()].some((item) => item.pid === healthBody.pid))
  } else {
    assert.ok([...known.values()].some((item) => item.pid === healthBody.pid), "The healthy backend must belong to the launched process tree")
  }
  if (observeFallbackAcl) {
    result.step = "windows-fallback-file-acl"
    result.observations.windowsFallbackAcl = await observeFallbackAcl()
  }
  result.observations.window = { visible: true, renderer: page.url(), mainPID: main.pid, backendPID: healthBody.pid,
    healthVersion: healthBody.version, nativeProfileFresh: true, projectArgument: false,
    isolation: "Fresh hosted native user; isolated Core XDG roots and database; updater disabled; no test onboarding or custom shell" }
  await page.screenshot({ path: join(evidence, "first-run.png"), animations: "disabled" })
  result.step = "packaged-renderer-policy"
  const policy = await page.evaluate(async () => {
    const response = await fetch("oc://renderer/index.html", { cache: "no-store" })
    return { status: response.status, url: response.url, enforced: response.headers.get("content-security-policy"),
      reportOnly: response.headers.get("content-security-policy-report-only") }
  })
  assert.equal(policy.status, 200)
  assert.equal(policy.url, "oc://renderer/index.html")
  assert.equal(policy.enforced, rendererCsp)
  assert.equal(policy.reportOnly, null)
  result.observations.rendererPolicy = { ...policy, scope: "Positive observation of the installed renderer document response; no execution or bypass probe" }
  result.step = "choose-and-trust-folder"
  // The Home controller opens the project optimistically. Observe its own bootstrap before accepting the selection.
  const observeProject = (route: string) => page.waitForResponse(async (response) => {
    const url = new URL(response.url())
    if (url.origin !== backend.origin || url.pathname !== route || response.request().method() !== "GET") return false
    const directory = url.searchParams.get("location[directory]")
    return !!directory && await realpath(directory).catch(() => undefined) === expectedProject
  }, { timeout: 90_000 }).then((response) => ({ response }), (error: unknown) => ({ error }))
  const files = observeProject("/api/fs/list")
  const location = observeProject("/api/location")
  const trust = page.waitForResponse((response) => response.url().startsWith(backend.origin + "/api/trust/approve") && response.request().method() === "POST", { timeout: 60_000 })
    .then((response) => ({ response }), (error: unknown) => ({ error }))
  await page.getByRole("button", { name: "Choose folder and trust it", exact: true }).click({ noWaitAfter: true })
  const macPicker = process.platform === "darwin"
  if (macPicker) {
    const current = await identity(main.pid)
    assert.equal(current?.startTicks, main.startTicks, "The native picker must belong to the launched process")
    assert.equal(current?.executable, main.executable)
  }
  // Native helpers receive a restricted environment. Bind the fixture to this run with an explicit argument.
  const picker = macPicker
    ? await command("osascript", [join(import.meta.dirname, "installed-release-picker.applescript"), String(main.pid), expectedProject, receipt.proofRun], { timeout: 45_000 })
    : await command("pwsh.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", join(import.meta.dirname, "installed-release-picker.ps1"), "-DesktopPID", String(pid), "-Directory", expectedProject], { timeout: 45_000 })
  const trustResult = await trust
  if ("error" in trustResult) throw trustResult.error
  const approved = trustResult.response
  assert.ok(approved.ok(), `The UI trust action returned HTTP ${approved.status()}`)
  const request = approved.request().postDataJSON() as { directory?: string }
  assert.equal(await realpath(request.directory ?? ""), expectedProject)
  await expect(page.locator('[data-component="home-start"][data-step="folder"]')).toHaveCount(0)
  const list = await page.evaluate(async (project) => {
    const api = (window as unknown as { api: { awaitInitialization(): Promise<{ url: string; username: string; password: string }> } }).api
    const connection = await api.awaitInitialization()
    const response = await fetch(new URL("/api/trust", connection.url), { headers: {
      authorization: `Basic ${btoa(`${connection.username}:${connection.password}`)}`,
    }, redirect: "error", signal: AbortSignal.timeout(15_000) })
    const projects = await response.json() as string[]
    return { status: response.status, trusted: projects.includes(project) }
  }, expectedProject)
  assert.equal(list.status, 200)
  assert.equal(list.trusted, true)
  const listing = await files
  if ("error" in listing) throw listing.error
  assert.ok(listing.response.ok(), "Home could not list the selected folder")
  const entries = await listing.response.json() as { data: { path: string }[] }
  assert.ok(entries.data.some((file) => basename(file.path) === "README.md"))
  const opened = await location
  if ("error" in opened) throw opened.error
  assert.ok(opened.response.ok(), "Home could not resolve the selected project")
  const current = await opened.response.json() as { directory: string; project: { id: string } }
  assert.equal(await realpath(current.directory), expectedProject)
  assert.ok(current.project.id)
  const title = page.locator('[data-component="orchestra-kpis"] .home-kicker')
  await expect(title).toBeVisible()
  await expect(title).toContainText(basename(expectedProject))
  await expect(page.locator('[data-component="toast"][data-variant="error"]')).toHaveCount(0)
  await page.screenshot({ path: join(evidence, "project-selected.png"), animations: "disabled" })
  result.observations.folder = { path: expectedProject, dialog: picker.stdout.trim(), approvalStatus: approved.status(),
    trusted: true, projectID: current.project.id, listingStatus: listing.response.status(), visible: true }
  result.step = "atlas-code-map"
  const extensions = page.getByRole("button", { name: "Extensions", exact: true })
  if (await extensions.getAttribute("aria-expanded") === "false") await extensions.click()
  await expect(extensions).toHaveAttribute("aria-expanded", "true")
  const atlas = page.locator("#orchestra-advanced-navigation").getByRole("button", { name: "Atlas", exact: true })
  const openedAt = performance.now()
  const snapshotReading = page.waitForResponse(async (response) => {
    const url = new URL(response.url())
    if (url.origin !== backend.origin || url.pathname !== "/api/atlas/snapshot" || response.request().method() !== "GET") return false
    const directory = url.searchParams.get("location[directory]")
    return !!directory && await realpath(directory).catch(() => undefined) === expectedProject
  }, { timeout: 8000 })
  const [snapshotResponse] = await Promise.all([snapshotReading, atlas.click()])
  assert.ok(snapshotResponse.ok(), `Atlas snapshot returned HTTP ${snapshotResponse.status()}`)
  const snapshot = await snapshotResponse.json() as { data: { state: string; catalog?: { nodes: { id: string; tracked: boolean }[] };
    readManifest?: { code?: { revision?: string } } } }
  const snapshotMs = Math.round(performance.now() - openedAt)
  await writeFile(join(evidence, "atlas-snapshot.json"), JSON.stringify(snapshot, null, 2) + "\n", { flag: "wx" })
  assert.equal(snapshot.data.state, "ok")
  assert.equal(snapshot.data.readManifest?.code?.revision, revision)
  assert.ok(snapshot.data.catalog?.nodes.some((node) => node.id === "sample.ts" && node.tracked), "Atlas must discover the tracked sample file")
  const navigation = page.locator('[data-atlas-v2="navigation"]')
  const mapLink = navigation.locator('a[data-atlas-destination="explore"]')
  await expect(navigation).toBeVisible()
  if (await navigation.locator('[data-atlas-nav-toggle][aria-expanded="false"]').isVisible())
    await navigation.locator('[data-atlas-nav-toggle]').click()
  await mapLink.click()
  await expect(mapLink).toHaveAttribute("aria-current", "page")
  const explorer = page.locator('[data-atlas-v2="explorer"]')
  await expect(explorer).toHaveAttribute("data-presentation", "map")
  await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
  const file = explorer.locator('article[data-node-id="sample.ts"] button.atv-node-select')
  await expect(file).toBeVisible()
  await file.click()
  const inspector = page.locator('[data-atlas-v2="inspector"]')
  await expect(inspector).toHaveAttribute("data-selected-id", "sample.ts")
  await expect(inspector.getByRole("heading", { level: 2, name: "sample.ts", exact: true })).toBeVisible()
  await page.screenshot({ path: join(evidence, "atlas-code-map.png"), animations: "disabled" })
  result.observations.atlas = { snapshotMs, inspectorMs: Math.round(performance.now() - openedAt), revision, snapshotStatus: snapshotResponse.status(), file: "sample.ts", selected: true,
    scope: "Structural code map from a fresh project; no SCIP index or knowledge store is prepopulated" }
  result.step = "normal-quit"
  await sample()
  if (process.platform === "darwin") await normalMacQuit(main, receipt.installedRoot)
  else await page.evaluate(() => (window as unknown as { api: { runDesktopMenuAction(action: "window.close"): Promise<void> } }).api.runDesktopMenuAction("window.close"))
  await waitFor("normal application exit", async () => state.exited, 30_000)
  assert.deepEqual(state.exited, { code: 0, signal: null })
  if (state.error) throw state.error
  assert.equal(await hash(executable), receipt.executable.sha256)
  await owner?.afterQuit()
  result.observations.exit = state.exited
  result.status = "passed"
  result.step = "completed"
} catch (error) {
  result.failure = error instanceof Error ? error.message : String(error)
  if (state.page && !state.page.isClosed()) await state.page.screenshot({ path: join(evidence, "failure.png"), animations: "disabled" }).catch(() => undefined)
} finally {
  if (observer) clearInterval(observer)
  await observing?.catch(() => undefined)
  await state.browser?.close().catch(() => { state.cleanup.push("CDP close failed") })
  if (app && !state.main) state.cleanup.push("Launched process identity was not observed; termination could not be verified")
  if (known.size) {
    const alive = await remaining(known).catch(() => undefined)
    if (!alive || alive.some((item) => !item.terminated)) {
      result.cleanup = await emergency(known).catch(() => ({ qualification: "failure-cleanup-failed" }))
      state.cleanup.push("Observed processes needed emergency cleanup or could not be verified")
    } else result.cleanup = { qualification: "observed-processes-terminated", processes: alive }
  }
  await owner?.stop().catch(() => { state.cleanup.push("CLI owner cleanup failed") })
  if (state.cleanup.length) { result.status = "failed"; result.observations.cleanupFailures = state.cleanup }
  await writeFile(join(evidence, "journey.json"), JSON.stringify({ ...result, installationReceipt: receiptFile,
    limits: ["This journey covers the named installed platform and artifact only", "Windows signing is not qualified",
      "A CSP response header is observed; this does not establish a sandbox or all browser policy behavior",
      "Live model provider behavior and update migration are separate qualifications"] }, null, 2) + "\n", { flag: "wx" })
  console.log(JSON.stringify({ kind: "installed-release-journey", status: result.status, step: result.step, evidence }))
  if (result.status !== "passed") process.exitCode = 1
}

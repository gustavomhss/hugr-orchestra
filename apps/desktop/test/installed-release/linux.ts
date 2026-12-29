import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { DatabaseSync } from "node:sqlite"
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout } from "node:timers/promises"
import { appearance } from "./appearance"
import { dailyTask } from "./daily-task"
import { rendererCsp } from "../../src/main/renderer-origin"
import { command, systemEnvironment } from "../atlas-delivery/launch.command"
import { emergency, identity, observe, remaining, type Identity } from "../atlas-delivery/launch.process"
import { prepareProfile } from "../atlas-delivery/launch.profile"
import { chromium, expect, type Browser, type Page } from "../atlas-delivery/playwright"
import { verifyFile, writeJSON, type FileReceipt } from "../atlas-platform-delivery/package.manifest"
import { requireCI, required } from "../atlas-platform-delivery/platforms"

requireCI()
assert.equal(`${process.platform}-${process.arch}`, "linux-x64")
assert.equal(process.release.name, "node")
assert.ok(required("DISPLAY"))
assert.ok(required("DBUS_SESSION_BUS_ADDRESS"))
const temp = await realpath(required("RUNNER_TEMP"))
const evidence = join(temp, "evidence")
assert.equal(evidence, required("ORCHESTRA_DELIVERY_EVIDENCE"))
const known = new Map<string, Identity>()
const result = {
  schemaVersion: 1,
  kind: process.env.GITHUB_WORKFLOW === "installed-linux-rehearsal" ? "linux-deb-installed-rehearsal" : "linux-deb-installed-release",
  status: "failed", step: "verify-installation",
  observations: {} as Record<string, unknown>, failure: undefined as string | undefined,
}
let app: ReturnType<typeof spawn> | undefined
let main: Identity | undefined
let browser: Browser | undefined
let page: Page | undefined

try {
  const receipt = JSON.parse(await readFile(join(evidence, "install.json"), "utf8")) as {
    source: string; tree: string; version: string; appId: string; platform: string; arch: string;
    producerRun: string; producerAttempt: string; proofRun: string; proofAttempt: string;
    installedRoot: string; launcher: string; installer: FileReceipt; executable: FileReceipt; archive: FileReceipt;
  }
  assert.deepEqual([
    receipt.source, receipt.tree, receipt.version, receipt.producerRun, receipt.producerAttempt, receipt.proofRun, receipt.proofAttempt,
  ], ["GITHUB_SHA", "ORCHESTRA_RELEASE_TREE", "ORCHESTRA_RELEASE_VERSION", "ORCHESTRA_RELEASE_RUN", "ORCHESTRA_RELEASE_ATTEMPT",
    "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"].map(required))
  assert.equal(`${receipt.platform}-${receipt.arch}`, "linux-x64")
  assert.equal(receipt.appId, "ai.hugr.orchestra")
  assert.equal(await realpath(receipt.launcher), receipt.executable.path)
  await Promise.all([receipt.installer, receipt.executable, receipt.archive].map(verifyFile))
  result.observations.installation = { source: receipt.source, tree: receipt.tree, version: receipt.version,
    producerRun: receipt.producerRun, producerAttempt: receipt.producerAttempt, installerSha256: receipt.installer.sha256,
    executable: receipt.executable, archive: receipt.archive }

  const project = join(temp, "atlas-release-project")
  const sample = "sample.ts"
  await mkdir(project)
  await writeFile(join(project, sample), 'export const installedAtlasSample = "Atlas qualification"\n', { flag: "wx" })
  const gitEnv = { ...systemEnvironment(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
  const git = (args: string[]) => command("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Atlas qualification",
    "-c", "user.email=atlas@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: project, env: gitEnv })
  await git(["init"])
  await git(["add", sample])
  await git(["commit", "-m", "Create disposable qualification project"])
  const revision = (await git(["rev-parse", "HEAD"])).stdout.trim()
  const projectPath = await realpath(project)

  const launch = async (generation: 1 | 2 | 3 | 4) => {
    const native = await prepareProfile({ profile: join(temp, "linux-release-profile"), appId: receipt.appId,
      cellId: "release-linux-x64-deb", packageSha256: receipt.installer.sha256, generation })
    for (const name of ["ORCHESTRA_TEST_HOME", "SHELL", "ENV", "BASH_ENV"]) delete native.environment[name]

    result.step = generation === 1 ? "launch-installed-desktop" : "reopen-installed-desktop"
    const child = app = spawn(receipt.executable.path, ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US"], {
      cwd: receipt.installedRoot, env: native.environment, stdio: ["ignore", "ignore", "pipe"],
    })
    const lifecycle: { error?: Error; exit?: { code: number | null; signal: string | null }; port?: string } = {}
    child.once("error", (error) => { lifecycle.error = error })
    child.once("exit", (code, signal) => { lifecycle.exit = { code, signal } })
    let tail = ""
    child.stderr?.on("data", (chunk: Buffer) => {
      tail = (tail + chunk.toString()).slice(-4096)
      const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(tail)?.[1]
      if (port) lifecycle.port = port
    })
    const pid = child.pid
    assert.ok(pid)
    const observedMain = await waitFor("installed image", () => identity(pid), 10_000)
    main = observedMain
    known.set(`${main.pid}:${main.startTicks}`, main)
    assert.equal(main.executable, receipt.executable.path)
    assert.equal(main.flags.noSandbox, false)
    const cdp = await waitFor("private renderer debugger", async () => {
      if (lifecycle.error) throw lifecycle.error
      if (lifecycle.exit) throw new Error(`Installed Desktop exited before renderer attachment (${JSON.stringify(lifecycle.exit)})`)
      if (!lifecycle.port) return
      const active = await readFile(join(native.userData, "DevToolsActivePort"), "utf8").catch(() => "")
      if (active.split(/\r?\n/)[0] === lifecycle.port) return `http://127.0.0.1:${lifecycle.port}`
    }, 90_000)

    result.step = "production-renderer"
    browser = await chromium.connectOverCDP(cdp, { timeout: 8000 })
    const contexts = browser.contexts()
    assert.equal(contexts.length, 1)
    const renderers = () => contexts[0]!.pages().filter((candidate) => /^oc:\/\/renderer\/index\.html(?:\?splash)?$/.test(candidate.url()))
    await expect.poll(() => renderers().length).toBe(1)
    const renderer = page = renderers()[0]!
    await expect(renderer.locator('.comet-splash')).toHaveCount(0)
    if (generation === 1) await expect(renderer.locator('[data-component="home-start"][data-step="folder"]')).toBeVisible()
    const health = await renderer.evaluate(async () => {
      const main = (window as unknown as { api: { awaitInitialization(): Promise<{
        url: string; username: string; password: string; healthChecked: boolean
      }> } }).api
      const connection = await main.awaitInitialization()
      const url = new URL(connection.url)
      if (url.protocol !== "http:" || !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) || url.username || url.password)
        throw new Error("Desktop did not expose a loopback backend")
      const response = await fetch(new URL("/api/health", url), {
        headers: { authorization: `Basic ${btoa(`${connection.username}:${connection.password}`)}` },
        redirect: "error", signal: AbortSignal.timeout(15_000),
      })
      return { visible: document.visibilityState === "visible", origin: url.origin, healthChecked: connection.healthChecked,
        status: response.status, body: await response.json() as { healthy: boolean; pid: number; version: string } }
    })
    assert.equal(health.visible, true)
    assert.equal(health.healthChecked, true)
    assert.equal(health.status, 200)
    assert.equal(health.body.healthy, true)
    assert.equal(health.body.version, receipt.version)
    await observe(known, observedMain)
    assert.ok([...known.values()].some((process) => process.pid === health.body.pid), "The healthy backend must belong to the installed app")
    const policy = await renderer.evaluate(async () => {
      const response = await fetch("oc://renderer/index.html", { cache: "no-store" })
      return { status: response.status, url: response.url, enforced: response.headers.get("content-security-policy") }
    })
    assert.deepEqual(policy, { status: 200, url: "oc://renderer/index.html", enforced: rendererCsp })
    const quit = async () => {
      await observe(known, observedMain)
      assert.equal(lifecycle.exit, undefined)
      // The window may disappear before Electron can return its own close acknowledgement.
      const closeRequest = renderer.evaluate(() => (window as unknown as { api: { runDesktopMenuAction(action: "window.close"): Promise<void> } })
        .api.runDesktopMenuAction("window.close")).then(() => "acknowledged", () => "renderer-disconnected")
      const exit = await waitFor("normal Desktop quit", async () => lifecycle.exit, 30_000)
      assert.deepEqual(exit, { code: 0, signal: null })
      await waitFor("observed processes to stop", async () => {
        const processes = await remaining(known)
        if (processes.every((entry) => entry.terminated)) return processes
      }, 15_000)
      await verifyFile(receipt.executable)
      return { ...exit, closeRequest: await closeRequest }
    }
    const interrupt = async () => {
      assert.equal(process.env.GITHUB_WORKFLOW, "installed-linux-rehearsal")
      assert.ok(!process.env.ORCHESTRA_INSTALLED_RELAY, "No live relay during interruption qualification")
      assert.equal(generation, 3)
      await observe(known, observedMain)
      const backend = [...known.values()].find((item) => item.pid === health.body.pid)
      assert.ok(backend && backend.pid !== observedMain.pid)
      const currentMain = await identity(observedMain.pid)
      const currentBackend = await identity(backend.pid)
      assert.equal(currentMain?.startTicks, observedMain.startTicks)
      assert.equal(currentBackend?.startTicks, backend.startTicks)
      assert.equal(lifecycle.exit, undefined)
      // Only the exact two observed children of this disposable installed rehearsal are interrupted.
      process.kill(backend.pid, "SIGKILL")
      assert.equal(child.kill("SIGKILL"), true)
      const mainExit = await waitFor("interrupted Desktop exit", async () => lifecycle.exit, 15_000)
      assert.deepEqual(mainExit, { code: null, signal: "SIGKILL" })
      const cleanup = await emergency(known)
      const ended = await remaining(known)
      assert.ok(ended.every((item) => item.terminated))
      await verifyFile(receipt.executable)
      return { mainPID: observedMain.pid, backendPID: backend.pid, mainExit, allObservedIdentitiesTerminated: true,
        cleanupScope: cleanup.qualification }
    }
    return { renderer, health, pid, native, policy, quit, interrupt }
  }
  const first = await launch(1)
  const { renderer, health, pid, native, policy } = first
  result.observations.renderer = { initialUrl: renderer.url(), mainPID: pid, backendPID: health.body.pid,
    backendVersion: health.body.version, visible: health.visible, launcher: receipt.launcher, policy }
  await renderer.screenshot({ path: join(evidence, "first-run.png"), animations: "disabled" })

  result.step = "open-project-and-atlas"
  const link = `orchestra://open-project?directory=${encodeURIComponent(projectPath)}`
  await command(receipt.launcher, [link], { cwd: receipt.installedRoot, env: native.environment, timeout: 30_000 })
  await expect(renderer.locator('.orchestra-profile small')).toHaveAttribute("title", projectPath)
  const extensions = renderer.getByRole("button", { name: "Extensions", exact: true })
  if (await extensions.getAttribute("aria-expanded") === "false") await extensions.click()
  await expect(extensions).toHaveAttribute("aria-expanded", "true")
  const atlas = renderer.locator("#orchestra-advanced-navigation").getByRole("button", { name: "Atlas", exact: true })
  const openedAt = performance.now()
  const [snapshot] = await Promise.all([
    renderer.waitForResponse((response) => {
      const url = new URL(response.url())
      return url.origin === health.origin && url.pathname === "/api/atlas/snapshot" && response.request().method() === "GET" &&
        url.searchParams.get("location[directory]") === projectPath
    }, { timeout: 8000 }),
    atlas.click(),
  ])
  const body = await snapshot.body()
  const snapshotMs = Math.round(performance.now() - openedAt)
  await writeFile(join(evidence, "atlas-snapshot.json"), body, { flag: "wx" })
  assert.equal(snapshot.status(), 200)
  const snapshotData = (JSON.parse(body.toString()) as { data: { state: string; readManifest?: { code: { revision: string } };
    catalog?: { nodes: { id: string; tracked: boolean }[] } } }).data
  assert.equal(snapshotData.state, "ok")
  assert.equal(snapshotData.readManifest?.code.revision, revision)
  assert.ok(snapshotData.catalog?.nodes.some((node) => node.id === sample && node.tracked))

  const navigation = renderer.locator('[data-atlas-v2="navigation"]')
  const map = navigation.locator('a[data-atlas-destination="explore"]')
  await expect(navigation).toBeVisible()
  if (await navigation.locator('[data-atlas-nav-toggle][aria-expanded="false"]').isVisible())
    await navigation.locator('[data-atlas-nav-toggle]').click()
  await map.click()
  await expect(map).toHaveAttribute("aria-current", "page")
  const explorer = renderer.locator('[data-atlas-v2="explorer"]')
  await expect(explorer).toHaveAttribute("data-presentation", "map")
  await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
  await explorer.locator(`article[data-node-id="${sample}"] button.atv-node-select`).click()
  const inspector = renderer.locator('[data-atlas-v2="inspector"]')
  await expect(inspector).toHaveAttribute("data-selected-id", sample)
  await expect(inspector.getByRole("heading", { name: sample, level: 2, exact: true })).toBeVisible()
  await renderer.screenshot({ path: join(evidence, "atlas-code-map.png"), animations: "disabled" })
  result.observations.atlas = { snapshotMs, inspectorMs: Math.round(performance.now() - openedAt), projectPath, revision, snapshotStatus: snapshot.status(), sample, tracked: true,
    inspected: true, projectEntry: "native open-project deep link", coverage: "fresh Git structural read" }

  result.step = "maestro-mcp-delivery"
  const task = await dailyTask({
    page: renderer, temp, evidence, origin: health.origin, backendPID: health.body.pid,
    open: async (directory) => {
      await command(receipt.launcher, [`orchestra://open-project?directory=${encodeURIComponent(directory)}`], {
        cwd: receipt.installedRoot, env: native.environment, timeout: 30_000,
      })
    },
  })

  result.observations.delivery = task.receipt
  if (process.env.GITHUB_WORKFLOW === "installed-linux-rehearsal") {
    result.step = "renderer-theme-preload"
    result.observations.appearance = await appearance(renderer, evidence)
  }

  result.step = "normal-quit"
  result.observations.exit = await first.quit()
  if (process.env.GITHUB_WORKFLOW === "installed-linux-rehearsal" && !process.env.ORCHESTRA_INSTALLED_RELAY) {
    result.step = "reopen-installed-profile"
    // Only descendants of the second launch can witness its backend.
    known.clear()
    const reopened = await launch(2)
    assert.notEqual(reopened.pid, pid)
    assert.notEqual(reopened.health.body.pid, health.body.pid)
    result.step = "recover-installed-task"
    const recovery = await task.recover(reopened.renderer, reopened.health.origin)
    await reopened.renderer.screenshot({ path: join(evidence, "reopened.png"), animations: "disabled" })
    result.step = "reopened-normal-quit"
    result.observations.recovery = { ...recovery, mainPID: reopened.pid, backendPID: reopened.health.body.pid,
      exit: await reopened.quit() }

    // The normal restart evidence remains separate. A third launch admits only local, unscheduled data.
    known.clear()
    const interrupted = await launch(3)
    result.step = "admit-durable-interruption-witness"
    const witness = await task.prepareInterruption(interrupted.renderer, interrupted.health.origin)
    result.step = "interrupt-owned-installed-processes"
    const crash = await interrupted.interrupt()
    result.observations.interruption = { crash, witness: { sessionID: witness.sessionID, messageID: witness.messageID,
      admittedSeq: witness.admittedSeq } }

    known.clear()
    const recovered = await launch(4)
    assert.notEqual(recovered.pid, interrupted.pid)
    assert.notEqual(recovered.health.body.pid, interrupted.health.body.pid)
    assert.equal(recovered.native.userData, interrupted.native.userData)
    assert.equal(recovered.native.database, interrupted.native.database)
    result.step = "verify-interrupted-installed-profile"
    const durable = await witness.verify(recovered.renderer, recovered.health.origin)
    const original = await task.recover(recovered.renderer, recovered.health.origin)
    await expect(recovered.renderer.locator("html")).toHaveAttribute("data-color-scheme", "dark")
    const profile = await recovered.renderer.evaluate(() => localStorage.getItem("orchestra-color-scheme"))
    assert.equal(profile, "dark")
    await recovered.renderer.screenshot({ path: join(evidence, "interrupted-profile-recovered.png"), animations: "disabled" })
    const exit = await recovered.quit()
    // Inspect only the isolated rehearsal database after all owned processes have stopped.
    const db = new DatabaseSync(recovered.native.database, { readOnly: true })
    try {
      const check = db.prepare("PRAGMA quick_check").all().map((row) => row.quick_check)
      assert.deepEqual(check, ["ok"])
    } finally {
      db.close()
    }
    result.observations.interruption = { crash, durable, original,
      reopenedMainPID: recovered.pid, reopenedBackendPID: recovered.health.body.pid,
      profilePreference: profile, databaseQuickCheck: "ok", exit }
  }
  result.status = "passed"
  result.step = "completed"
} catch (error) {
  result.failure = error instanceof Error ? error.message : String(error)
  if (page && !page.isClosed()) await page.screenshot({ path: join(evidence, "failure.png"), timeout: 5_000 }).catch(() => undefined)
} finally {
  if (app && result.status !== "passed") {
    if (main) await observe(known, main).catch(() => undefined)
    if (known.size > 0) result.observations.cleanup = await emergency(known).catch(() => ({ status: "cleanup-failed" }))
    if (app.exitCode === null && app.signalCode === null) app.kill("SIGKILL")
  }
  await browser?.close().catch(() => undefined)
  await writeJSON(join(evidence, "journey.json"), result)
  console.log(`Installed Linux DEB journey ${result.status} at ${result.step}`)
  if (result.status !== "passed") process.exitCode = 1
}

async function waitFor<T>(label: string, read: () => Promise<T | undefined>, timeout: number) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await read()
    if (value !== undefined) return value
    await setTimeout(200)
  }
  throw new Error(`Timed out waiting for ${label}`)
}

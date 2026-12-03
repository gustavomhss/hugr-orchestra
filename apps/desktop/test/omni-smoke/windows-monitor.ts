import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { BUN, fakeLLM, identity, isolated, matches, provider, table, writeConfig } from "@orchestra/omni-campaign/lib"
import { WindowsInventory } from "@orchestra/omni-campaign/windows-inventory"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { connect, packagedRenderer, waitFor } from "../activity-packaged-ui.hosted"
import { logs, provenance } from "./build"
import type { Report } from "./fixtures"
import { emergency } from "./inventory"

assert.equal(process.platform, "win32")
assert.equal(process.env.CI, "true")
assert.ok(process.env.GITHUB_RUN_ID && /^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA ?? ""))
assert.ok(process.env.RUNNER_TEMP)
const build = provenance()
assert.equal(build.sourceSHA, process.env.DESKTOP_PR_HEAD || process.env.GITHUB_SHA)
assert.ok(/^[0-9a-f]{40}$/.test(process.env.WINDOWS_MONITOR_BASE ?? ""))
const scratch = isolated("windows-monitor", {})
const config = path.join(scratch.home, "config")
// The fresh Electron profile includes a UUID and a hash-qualified CLI install directory.
const temporary = await mkdtemp(path.join(process.env.RUNNER_TEMP, "om-"))
const toolkit = path.join(scratch.home, "toolkit")
const sentinel = path.join(toolkit, "windows-monitor-retained-sentinel.txt")
const sentinelText = "windows-monitor-retained-sentinel-" + randomUUID()
const report = path.join(scratch.home, "monitor.json")
const output = path.join(logs, "activity-monitor-windows")
const archiveName = "gitleaks_8.30.1_windows_x64.zip"
const archivePin = "d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e"
const executable = path.join(toolkit, "engines", "gitleaks", "8.30.1-win32-x64", "gitleaks.exe")
const roots: ReturnType<typeof identity>[] = []
const children: ReturnType<typeof identity>[] = []
const dialogs: { title: string; decision: string; elapsedMs: number; image?: string; ocrImage?: string; imageDiagnostic?: string; detail: string }[] = []
const receiptFailures: string[] = []
const stopProvider = await fakeLLM(["selected", "kept"].map((target) => ({
  name: "process_control",
  args: { action: "start", argv: [BUN, "-e", "setInterval(() => {}, 1000)", "windows-monitor-" + target], mode: "pipe" },
})))
const archiveProvider = await fakeLLM([{ name: "atlas_memory_recall", args: { kind: "task", taskId: "windows-monitor-fixture" } }])
const evidence: Record<string, unknown> = {
  sourceSHA: build.sourceSHA, sourceTree: build.sourceTree, productBase: process.env.WINDOWS_MONITOR_BASE,
  run: process.env.GITHUB_RUN_ID, dialogs, status: "running",
}
let cdp: Awaited<ReturnType<typeof connect>> | undefined
let app: ReturnType<typeof spawn> | undefined
let stage = "fixture setup"
let primary: unknown
let launchLog = ""
const launchEnv: Record<string, string> = { ...scratch.env, TMP: temporary, TEMP: temporary, TMPDIR: temporary,
  ORCHESTRA_TEST_ONBOARDING: "1", ORCHESTRA_CONFIG_DIR: config, ORCHESTRA_DESKTOP_OMNI_SMOKE: report,
  BACKEND_TOOLKIT_ROOT: toolkit, ELECTRON_ENABLE_LOGGING: "1" }
// Match the existing packaged launcher's default native-spawner configuration.
delete launchEnv.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER
try {
  await Promise.all([config, output].map((directory) => mkdir(directory, { recursive: true })))
  await mkdir(toolkit, { recursive: true })
  await writeFile(sentinel, sentinelText, { flag: "wx" })
  const commit = spawnSync("git", ["-c", "user.name=Monitor Fixture", "-c", "user.email=monitor@example.invalid",
    "commit", "--allow-empty", "-qm", "Monitor fixture"], { cwd: scratch.project, env: scratch.env })
  assert.equal(commit.status, 0, "isolated repository did not get a HEAD")
  writeConfig(config, {
    trusted_projects: [scratch.project],
    provider: { ...provider(stopProvider.url), archive: { ...provider(archiveProvider.url).test, id: "archive" } },
    model: "test/test-model", default_agent: "campaign",
    agent: {
      campaign: { mode: "primary", permission: { "*": "allow" } },
      backend: { model: "archive/test-model", permission: { "*": "allow" } },
    },
    permission: { "*": "allow" }, plugin: [], formatter: false, share: "disabled",
  })
  await WindowsInventory.prepare()
  let debugPort: string | undefined
  stage = "packaged Desktop startup"
  app = spawn(build.executable, ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US"], {
    cwd: scratch.project, windowsHide: false, stdio: ["ignore", "pipe", "pipe"], env: launchEnv,
  })
  const launched = app
  const captureLaunch = (chunk: Buffer) => {
    launchLog = (launchLog + chunk.toString()).slice(-20_000)
    debugPort ??= /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(launchLog)?.[1]
  }
  launched.stderr?.on("data", captureLaunch)
  launched.stdout?.on("data", captureLaunch)
  let launchError: Error | undefined
  launched.once("error", (error) => { launchError = error })
  if (launched.pid) {
    const root = await WindowsInventory.capture(launched.pid)
    if (root) roots.push(root)
  }
  const server = await waitFor("packaged owned sidecar report", async () => {
    if (launchError || launched.exitCode !== null) throw launchError ?? new Error("Packaged Desktop exited before the sidecar report")
    return readFile(report, "utf8").then((data) => JSON.parse(data) as Report, () => undefined)
  }, 120_000)
  const rows = table()
  roots.push(identity(server.utilityPID, rows))
  assert.equal(server.pid, launched.pid)
  const desktopIdentity = roots.find((root) => root.pid === server.pid)
  if (!desktopIdentity) throw new Error("packaged Desktop process identity was not captured")
  const desktopBirth = desktopIdentity.startTime
  assert.notEqual(server.utilityPID, server.pid)
  assert.equal(server.packaged, true)
  assert.equal(server.db, ":memory:")
  assert.equal(path.resolve(server.resources), path.resolve(build.resources))
  assert.ok(path.resolve(server.userData).startsWith(path.resolve(temporary) + path.sep), "Electron profile escaped fixture root")
  const ownURL = new URL(server.url)
  assert.equal(ownURL.hostname, "127.0.0.1")
  evidence.ownedRuntime = { packaged: server.packaged, desktop: desktopIdentity, sidecarPID: server.utilityPID }

  async function api<T>(route: string, body?: unknown): Promise<T> {
    const url = new URL(route, ownURL)
    url.searchParams.set("location[directory]", scratch.project)
    const response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: "Basic " + Buffer.from(server.username + ":" + server.password).toString("base64"),
        "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000), redirect: "error",
    })
    assert.ok(response.ok, route + " returned HTTP " + response.status)
    return await response.json() as T
  }

  async function toolSession(agent: string, providerID: string, tool: string, count: number) {
    const session = (await api<{ data: { id: string } }>("/api/session", {
      agent, model: { providerID, id: "test-model" }, location: { directory: scratch.project },
    })).data.id
    await api("/api/session/" + session + "/prompt", { prompt: { text: "Run the disposable Monitor fixture." }, resume: true })
    await waitFor(tool + " fixture calls", async () => {
      const messages = await api<{ data: { content?: { type: string; name?: string; state?: { status?: string } }[] }[] }>(
        "/api/session/" + session + "/message?order=asc&limit=100",
      )
      const calls = messages.data.flatMap((message) => message.content ?? []).filter((part) => part.type === "tool" && part.name === tool)
      assert.ok(calls.length <= count && !calls.some((part) => part.state?.status === "error"), tool + " fixture call failed")
      return calls.length === count && calls.every((part) => part.state?.status === "completed") ? true : undefined
    }, 100_000).catch((error) => {
      const offered = providerID === "test" ? stopProvider.offered : archiveProvider.offered
      throw new Error(String(error) + " (offered the requested tool: " + offered.some((list) => list.includes(tool)) + ")")
    })
    return session
  }

  stage = "two real sidecar Omni workloads"
  const sessionID = await toolSession("campaign", "test", "process_control", 2)
  const snapshot = await api<ActivityMonitor.Snapshot>("/api/activity")
  const records = snapshot.records.filter((row) => row.sessionID === sessionID && row.tool === "process_control")
  assert.equal(records.length, 2)
  assert.ok(records.every((row) => row.supervisorID && row.state === "alive"))
  assert.equal(new Set(records.map((row) => row.supervisorID)).size, 2)
  const inventory = table()
  children.push(...records.map((row) => identity(row.pid, inventory)))
  const selected = records[0]!
  const kept = records[1]!
  if (!selected.owner || !selected.executable || !selected.recordID || !selected.supervisorID) {
    throw new Error("selected Omni member lacks its native confirmation identity")
  }
  const stopOwner = selected.owner
  const stopExecutable = selected.executable
  const stopRecordID = selected.recordID
  const stopSupervisorID = selected.supervisorID
  function bothRemain() {
    const current = table()
    return children.map((child) => {
      const row = current.find((candidate) => matches(candidate, child))
      assert.ok(row, "cancelling Stop changed the owned workloads")
      return { pid: child.pid, startTime: child.startTime, state: "alive" }
    })
  }
  bothRemain()
  evidence.workloads = records.map((row, index) => ({ identity: children[index], recordID: row.recordID,
    supervisorID: row.supervisorID, owner: row.owner, executable: row.executable }))

  stage = "packaged renderer and Monitor navigation"
  const port = await waitFor("loopback renderer debugger", async () => {
    if (debugPort) return debugPort
    const file = await readFile(path.join(server.userData, "DevToolsActivePort"), "utf8").catch(() => "")
    return /^(\d+)\r?\n/.exec(file)?.[1]
  }, 60_000)
  const endpoint = new URL("http://127.0.0.1:" + port)
  const target = await waitFor("normal packaged renderer", async () => {
    const response = await fetch(new URL("/json/list", endpoint), { signal: AbortSignal.timeout(2_000), redirect: "error" }).catch(() => undefined)
    if (!response?.ok) return undefined
    const targets = await response.json() as { url: string; type: string; webSocketDebuggerUrl?: string }[]
    return targets.find((page) => page.type === "page" && packagedRenderer(page.url) && page.webSocketDebuggerUrl)
  }, 90_000)
  const socket = new URL(target.webSocketDebuggerUrl!)
  assert.equal(socket.origin, "ws://127.0.0.1:" + port)
  const page = cdp = await connect(socket)
  async function evaluate<T>(expression: string) {
    const reply = await page.send<{ result: { value?: T }; exceptionDetails?: { text: string } }>("Runtime.evaluate", { expression, returnByValue: true })
    assert.ok(!reply.exceptionDetails, reply.exceptionDetails?.text)
    return reply.result.value
  }
  async function statusNodes() {
    return evaluate<{ text: string; html: string; parent: string }[]>(
      "[...document.querySelectorAll('[role=\"status\"]')].map(node => ({ text: node.textContent.trim(), html: node.outerHTML.slice(0, 1200), parent: node.parentElement?.outerHTML.slice(0, 1200) ?? '' }))")
  }
  async function captureReceiptDiagnostic(name: string) {
    const screenshot = await page.send<{ data: string }>("Page.captureScreenshot", { format: "png" }).catch(() => undefined)
    if (screenshot) await writeFile(path.join(output, name), Buffer.from(screenshot.data, "base64"))
    return { statusNodes: await statusNodes(), panelText: await evaluate<string>(selector(panel) + "?.innerText.slice(0, 3000) || ''") }
  }
  const selector = (value: string) => "document.querySelector(" + JSON.stringify(value) + ")"
  const panel = '#activity-panel[role="tabpanel"]'
  const memberRow = "[...document.querySelectorAll(" + JSON.stringify(panel + " tbody tr") + ")].find(row => row.querySelector('summary small')?.textContent.trim() === " + JSON.stringify("PID " + selected.pid) + ")"
  function button(label: string, container = selector(panel)) {
    return "[...( " + container + " )?.querySelectorAll('button') ?? []].find(node => node.textContent.trim() === " + JSON.stringify(label) + ")"
  }
  async function click(label: string, expression: string) {
    const point = await waitFor(label, () => evaluate<{ x: number; y: number }>("(() => { const node = " + expression +
      "; if (!node || node.disabled || !node.getClientRects().length) return; node.scrollIntoView({block:'center', inline:'nearest'});" +
      " const rect = node.getBoundingClientRect(); const x = rect.left + rect.width / 2; const y = rect.top + rect.height / 2;" +
      " return node.contains(document.elementFromPoint(x, y)) ? {x, y} : undefined })()"))
    await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", buttons: 1, clickCount: 1 })
    await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", buttons: 0, clickCount: 1 })
  }
  async function text(needle: string) {
    await waitFor(needle, () => evaluate<boolean>(selector(panel) + "?.innerText.includes(" + JSON.stringify(needle) + ") || undefined"))
  }
  const extension = 'nav#orchestra-navigation button[aria-controls="orchestra-advanced-navigation"]'
  // The loading window keeps its startup URL as the normal content takes over.
  await waitFor("normal Extensions sidebar", () => evaluate<boolean>("Boolean(" + selector(extension) + ") || undefined"), 120_000)
  evidence.renderer = { url: target.url, extensionsSidebar: true }
  if (!await evaluate<number>(selector(extension) + ".getClientRects().length"))
    await click("reveal sidebar", selector('button[aria-controls="orchestra-navigation"][aria-expanded="false"]'))
  if (await evaluate<string>(selector(extension) + '.getAttribute("aria-expanded")') === "false")
    await click("Extensions", selector(extension))
  await click("Monitor", selector('#orchestra-advanced-navigation button[aria-label="Monitor"]'))

  async function dialog(title: string, label: string, expected: { text: string[]; generation?: string; targetUUID?: string; archiveName?: string; archiveUUID?: string; memberPid?: number; cimBirth?: string }, control: string) {
    const startedAt = Date.now()
    await click(title, control)
    const file = path.join(output, (title.startsWith("Stop") ? "stop-" : "empty-") + (label === "Cancel" ? "cancel" : "confirm") + ".png")
    const child = Bun.spawn(["powershell.exe", "-NoLogo", "-NoProfile", "-File", path.join(import.meta.dir, "windows-monitor-dialog.ps1"),
      String(server.pid), desktopBirth, title, label, Buffer.from(JSON.stringify(expected)).toString("base64"), file],
      { stdout: "pipe", stderr: "pipe", timeout: 30_000 })
    const [code, out, err] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
    if (code !== 0) {
      const panelState = "(() => { const node = " + control + "; return { button: node?.innerText," +
        " disabled: node?.disabled, panel: " + selector(panel) + "?.innerText.slice(0, 1800) } })()"
      evidence.dialogFailure = { title, decision: label, renderer: await evaluate(panelState).catch(() => undefined) }
      const screenshot = await page.send<{ data: string }>("Page.captureScreenshot", { format: "png" }).catch(() => undefined)
      if (screenshot) await writeFile(path.join(output, "renderer-at-dialog-failure.png"), Buffer.from(screenshot.data, "base64"))
    }
    assert.equal(code, 0, title + " native dialog failed: " + err)
    const witness = JSON.parse(out.trim()) as { invoked: boolean; title: string; decision: string; owner: number; detail: string; ocrImage: string }
    assert.ok(witness.invoked && witness.title === title && witness.decision === label && witness.owner === server.pid)
    const image = await lstat(file).then(() => path.basename(file), () => undefined)
    dialogs.push({ title, decision: label, elapsedMs: Date.now() - startedAt, image, ocrImage: witness.ocrImage,
      imageDiagnostic: err.trim() || undefined, detail: witness.detail })
  }

  stage = "native Stop cancellation and confirmation"
  await click("read members of the chosen Omni tree", button("Read members", memberRow))
  const stop = button("Stop members…", memberRow)
  const stopStatement = {
    memberPid: selected.pid,
    cimBirth: children[0]!.startTime,
    text: ["Stop the listed processes in this", stopOwner, stopExecutable,
      "Target:", "Omni tree:", stopSupervisorID, "Processes (1):"],
    targetUUID: stopRecordID,
    generation: "1",
  }
  await dialog("Stop activity members", "Cancel", stopStatement, stop)
  const stopCancellationSnapshot = bothRemain()
  await dialog("Stop activity members", "Stop members", stopStatement, stop)
  await waitFor("only the chosen workload exits", async () => {
    const current = table()
    assert.ok(current.some((row) => matches(row, children[1]!)), "unmatched Omni workload exited")
    return current.some((row) => matches(row, children[0]!)) ? undefined : true
  })
  const stopReceipt = await waitFor("Stop outcome appears in rendered status", () => evaluate<{ text: string; html: string } | undefined>(
    "(() => { const node = [...document.querySelectorAll('[role=\"status\"]')].find(node => " +
    "['Exit confirmed for all selected members.', 'Exit remains unconfirmed for one or more selected members. Read members again.'].includes(node.textContent.trim())); " +
    "return node ? { text: node.textContent.trim(), html: node.outerHTML.slice(0, 1200) } : undefined })()"), 5_000).catch(() => undefined)
  const stopReceiptText = stopReceipt?.text
  const rendererConfirmed = stopReceiptText === "Exit confirmed for all selected members."
  const stopReceiptDiagnostic = stopReceiptText ? undefined : await captureReceiptDiagnostic("stop-receipt-result.png")
  if (!stopReceiptText) receiptFailures.push("Stop process effects passed, but the rendered Stop status was absent")
  else if (!rendererConfirmed) receiptFailures.push("Stop process effects passed, but the rendered receipt did not confirm the selected members exited")
  evidence.stop = { cancellationSnapshot: stopCancellationSnapshot,
    verified: [
      { pid: selected.pid, startTime: children[0]!.startTime, state: "exited" },
      { pid: kept.pid, startTime: children[1]!.startTime, state: "alive" },
    ], receipt: stopReceiptText ?? null, rendererConfirmed,
    receiptObservation: stopReceipt ?? stopReceiptDiagnostic }

  stage = "verified pinned installer archive arrives in Quarantine"
  await toolSession("backend", "archive", "atlas_memory_recall", 1)
  await click("Quarantine tab", selector("#activity-tab-7"))
  await text(archiveName)
  const source = await evaluate<string>("[...document.querySelectorAll(" + JSON.stringify(panel + " tbody tr") +
    ")].find(row => row.cells[0]?.textContent === " + JSON.stringify(archiveName) + ")?.querySelector('code')?.textContent")
  assert.ok(source && path.resolve(source).startsWith(path.resolve(toolkit) + path.sep))
  const parent = path.dirname(path.dirname(source))
  const custody = (await readdir(parent)).filter((entry) => entry.startsWith(".quarantine-"))
  assert.equal(custody.length, 1)
  const custodyPath = path.join(parent, custody[0]!)
  const archiveEntries = await readdir(custodyPath)
  assert.equal(archiveEntries.length, 1)
  const archive = path.join(custodyPath, archiveEntries[0]!)
  const sha = async (filename: string) => createHash("sha256").update(await readFile(filename)).digest("hex")
  const sentinelHash = await sha(sentinel)
  assert.equal(await sha(archive), archivePin)
  await assert.rejects(lstat(source), { code: "ENOENT" })
  const toolHash = await sha(executable)
  const emptyCancellationSnapshot = { archiveSha256: await sha(archive), retainedArchive: path.basename(archive),
    installedExeSha256: toolHash, sentinelSha256: sentinelHash }

  stage = "native Empty cancellation and confirmation"
  const empty = button("Empty quarantine…")
  const emptyStatement = { text: ["Permanently empty quarantine for every listed",
    "Pinned artifact installer", "Original path:"], archiveName, archiveUUID: archiveEntries[0]!, generation: "1" }
  await dialog("Empty quarantine", "Cancel", emptyStatement, empty)
  await text("No emptying receipt was returned")
  await text(archiveName)
  assert.equal(await sha(archive), archivePin)
  assert.equal(await sha(executable), toolHash)
  assert.equal(await sha(sentinel), sentinelHash)
  await dialog("Empty quarantine", "Empty quarantine", emptyStatement, empty)
  await waitFor("confirmed Empty removes the retained archive", async () =>
    lstat(archive).then(() => undefined, (error: NodeJS.ErrnoException) => error.code === "ENOENT" ? true : Promise.reject(error)))
  assert.equal(await sha(executable), toolHash)
  assert.equal(await sha(sentinel), sentinelHash)
  const emptyReceipt = await waitFor("Empty receipt appears in rendered status", () => evaluate<string | undefined>(
    "(() => { const status = [...document.querySelectorAll('[role=\"status\"]')].find(node => " +
    "node.querySelector(':scope > p')?.textContent.trim() === \"Emptying verified for 1 entries.\"); " +
    "if (!status) return; const row = [...status.querySelectorAll('details li')].find(item => " +
    "item.querySelector('code')?.textContent.trim() === " + JSON.stringify(archiveEntries[0]!) +
    " && item.textContent.includes('Generation 1')); " +
    "return row ? status.querySelector(':scope > p')?.textContent.trim() : undefined })()"), 5_000).catch(() => undefined)
  const emptyListNotice = await waitFor("Quarantine tab reports no retained entries", () => evaluate<boolean>(
    "document.body.innerText.includes('No registered quarantine entries.') || undefined"), 5_000).catch(() => undefined)
  const emptyReceiptDiagnostic = emptyReceipt && emptyListNotice ? undefined : await captureReceiptDiagnostic("empty-receipt-result.png")
  if (!emptyReceipt) receiptFailures.push("The retained archive was removed, but the rendered Empty success receipt was absent")
  if (!emptyListNotice) receiptFailures.push("The retained archive was removed, but the Quarantine tab did not show its empty state")
  evidence.quarantine = { cancelled: emptyCancellationSnapshot,
    verifiedSha256: archivePin, confirmed: { archivePresent: false, installedExeSha256: toolHash,
      retainedSentinel: { path: path.basename(sentinel), sha256: sentinelHash } }, receipt: emptyReceipt ?? null,
    emptyStateVisible: Boolean(emptyListNotice), receiptObservation: emptyReceiptDiagnostic }
  await writeFile(server.quit, JSON.stringify({ token: server.token, actionID: randomUUID() }), { flag: "wx" })
  evidence.status = receiptFailures.length ? "fail" : "pass"
  if (receiptFailures.length) {
    stage = "rendered Stop and Empty receipt verification after both mutation checks"
    throw new Error(receiptFailures.join("; "))
  }
} catch (error) {
  primary = error
  evidence.status = "fail"
  evidence.stage = stage
  evidence.error = String(error)
  const files = await readdir(temporary, { recursive: true }).catch(() => [])
  const transcripts = files.filter((file) => /(?:^|[\\/])(?:main|server)\.log$/i.test(file)).slice(0, 8)
  const outputLogs = await Promise.all(transcripts.map((file) => readFile(path.join(temporary, file), "utf8").catch(() => "")))
  evidence.startup = [...outputLogs, launchLog].flatMap((log) => log.split(/\r?\n/))
    .filter((line) => !/password|secret|token|authorization|basic\s|cookie|credential|api.key/i.test(line)).slice(-45)
  console.error("Windows Monitor stage " + stage + ": " + String(error), evidence.startup)
  throw error
} finally {
  cdp?.close()
  stopProvider.stop()
  archiveProvider.stop()
  try {
    if (app && roots.length) await emergency(app, roots, children, [])
    else {
      app?.kill()
      await WindowsInventory.stop()
    }
    await Promise.all([scratch.home, temporary].map((directory) => rm(directory, { recursive: true, force: true })))
  } catch (error) {
    evidence.status = "fail"
    evidence.cleanup = String(error)
    if (!primary) throw error
  } finally {
    await writeFile(path.join(output, "proof.json"), JSON.stringify(evidence, null, 2))
  }
}

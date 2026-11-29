import assert from "node:assert/strict"
import { createServer } from "node:http"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { createRequire } from "node:module"
import { setTimeout as delay } from "node:timers/promises"

type FixtureReport = {
  controlPort: number
  querySelected: { file: string; recordID: string; pid: number }
  queryKept: { file: string; recordID: string; pid: number }
  uid?: number
  inheritedOmniVariables: string[]
}


const desktopRoot = process.cwd()
const source = join(desktopRoot, "test/activity-stop-query-sidecar-e2e.hosted.ts")
const fixtureCLI = join(desktopRoot, "../cli/test/activity-stop-query-sidecar.fixture.ts")
let childStage = "entry"

function requireHostedEnvironment() {
  const required = ["ORCHESTRA_ACTIVITY_SIDECAR_CI", "HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR", "ORCHESTRA_ACTIVITY_SIDECAR_WORKLOAD_UID"]
  const missing = required.filter((key) => !process.env[key])
  if (process.platform !== "linux" || missing.length || process.env.ORCHESTRA_ACTIVITY_SIDECAR_CI !== "1" || process.env.CI !== "true" ||
    process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER !== "strict" || process.getuid?.() === 0)
    throw new Error(`Linux sidecar qualification requires the hosted non-root runner, strict Omni, Xvfb, and native runtime; missing=${missing.join(",")}`)
  if (!Bun.which("xdotool"))
    throw new Error("Linux sidecar qualification requires xdotool for real native confirmation controls")
}

async function parent() {
  requireHostedEnvironment()
  const root = await mkdtemp(join(tmpdir(), "activity-freeze-sidecar-"))
  const build = join(root, "build")
  await mkdir(build)
  try {
    const electron = createRequire(join(desktopRoot, "package.json")).resolve("electron")
    const preload = await Bun.build({
      entrypoints: [join(desktopRoot, "src/preload/index.ts")], outdir: build,
      naming: "activity-freeze-preload.cjs", target: "node", format: "cjs", external: ["electron"],
    })
    if (!preload.success || !preload.outputs[0]) throw new Error(`production preload bundle failed: ${preload.logs.map((log) => log.message).join("\n")}`)
    const hosted = await Bun.build({
      entrypoints: [source], outdir: build, naming: "activity-freeze-sidecar-e2e.cjs",
      target: "node", format: "cjs", external: ["electron", "node:sqlite"],
      define: { "import.meta.env.ORCHESTRA_CHANNEL": '"dev"', "import.meta.env.ORCHESTRA_MAC_SIGNED": '"false"' },
    })
    if (!hosted.success || !hosted.outputs[0]) throw new Error(`Electron fixture bundle failed: ${hosted.logs.map((log) => log.message).join("\n")}`)
    // Match the Vite environment in the CJS bundle, including optional accesses in dependencies.
    const entry = hosted.outputs[0].path
    await writeFile(entry, (await readFile(entry, "utf8")).replaceAll(/import\.meta\??\.env/g, "({})"))
    const electronPath = join(dirname(electron), "dist", (await readFile(join(dirname(electron), "path.txt"), "utf8")).trim())
    const bunPath = Bun.which("bun")
    if (!bunPath) throw new Error("Bun executable was not found on hosted PATH")
    const reportPath = join(root, "sidecar-result.json")
    const fixtureReportPath = join(root, "fixture-report.json")
    const child = Bun.spawn([electronPath, entry, "activity-freeze-sidecar-e2e-child"], {
      stdout: "pipe", stderr: "pipe",
      env: {
        ...process.env,
        ORCHESTRA_ACTIVITY_E2E_ROOT: root,
        ORCHESTRA_ACTIVITY_E2E_REPORT: reportPath,
        ORCHESTRA_ACTIVITY_E2E_FIXTURE_REPORT: fixtureReportPath,
        ORCHESTRA_ACTIVITY_E2E_PRELOAD: preload.outputs[0]!.path,
        ORCHESTRA_ACTIVITY_E2E_FIXTURE_CLI: fixtureCLI,
        ORCHESTRA_ACTIVITY_E2E_BUN: bunPath,
        ELECTRON_DISABLE_SECURITY_WARNINGS: "true",
      },
    })
    const stdout = new Response(child.stdout).text()
    const stderr = new Response(child.stderr).text()
    let dialogsDone = false
    const dialogs = handleNativeDialogs(() => dialogsDone, join(root, "dialog-request.json"))
    const timer = setTimeout(() => child.kill("SIGKILL"), 165_000)
    const status = await child.exited
    clearTimeout(timer)
    dialogsDone = true
    await dialogs
    if (status !== 0)
      throw new Error(`Electron sidecar fixture failed (${status}):\n${await stderr}\n${await stdout}`)
    const resultText = await readFile(reportPath, "utf8").catch(async (error) => {
      const failure = await readFile(join(root, "electron-error.txt"), "utf8").catch(() => "no Electron error report")
      throw new Error(`Electron fixture exited without a result: ${String(error)}\n${failure}\n${await stderr}\n${await stdout}`)
    })
    const result = JSON.parse(resultText) as { status: string; selected: unknown; kept: unknown; querySubmitted: boolean }
    assert.equal(result.status, "pass", JSON.stringify(result))
    assert.ok(result.selected)
    assert.ok(result.kept)
    assert.equal(result.querySubmitted, true)
    process.stdout.write(`${JSON.stringify(result)}\n`)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function child() {
  childStage = "load-electron"
  const { app, BrowserWindow, dialog, ipcMain } = await import("electron")
  const { registerActivityArmIpc } = await import("../src/main/activity-arm-ipc")
  const { startOwnedServe } = await import("../src/main/owned-serve")
  assert.ok(process.versions.electron, "this proof must run in the real Electron main process")
  assert.equal(process.platform, "linux")
  assert.notEqual(process.getuid?.(), 0, "the desktop and sidecar run as the unprivileged fixture user")

  const root = process.env.ORCHESTRA_ACTIVITY_E2E_ROOT!
  const reportPath = process.env.ORCHESTRA_ACTIVITY_E2E_REPORT!
  const fixtureReportPath = process.env.ORCHESTRA_ACTIVITY_E2E_FIXTURE_REPORT!
  const preload = process.env.ORCHESTRA_ACTIVITY_E2E_PRELOAD!
  const fixtureCLI = process.env.ORCHESTRA_ACTIVITY_E2E_FIXTURE_CLI!
  const bun = process.env.ORCHESTRA_ACTIVITY_E2E_BUN!
  const fixtureEnv = {
    PATH: process.env.PATH ?? "",
    HOME: join(root, "home"),
    USERPROFILE: join(root, "home"),
    TMPDIR: root,
    TMP: root,
    TEMP: root,
    ORCHESTRA_DB: join(root, "activity.sqlite"),
    ORCHESTRA_CONFIG_DIR: join(root, "config"),
    ORCHESTRA_ACTIVITY_E2E_REPORT: fixtureReportPath,
    ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES: JSON.stringify(["/usr/bin/cat"]),
    ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "strict",
    ORCHESTRA_DISABLE_MODELS_FETCH: "1",
    ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: "true",
    ORCHESTRA_INHERIT_CREDENTIALS: "0",
  }
  await Promise.all([mkdir(fixtureEnv.HOME), mkdir(fixtureEnv.ORCHESTRA_CONFIG_DIR), mkdir(join(root, "electron-user-data"))])
  childStage = "start-owned-server"
  app.setPath("userData", join(root, "electron-user-data"))
  app.commandLine.appendSwitch("disable-gpu")
  await app.whenReady()
  app.on("window-all-closed", () => {})

  const page = createServer((_request, response) => response.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html>
    <meta charset="utf-8"><title>Activity freeze IPC fixture</title>
    <button id="read">Read member</button><button id="freeze">Freeze member</button>
    <script>
      window.fixtureRead = (recordID) => window.api.readActivityFreeze(window.fixtureServer, { recordID });
      window.fixtureFreeze = (recordID, action) => window.api.freezeActivityMember(window.fixtureServer, { recordID, action });
      window.fixtureStop = (recordID) => window.api.stopActivityTree(window.fixtureServer, { recordID });
      window.fixtureServer = "";
    </script>`))
  await new Promise<void>((resolvePage, rejectPage) => {
    page.once("error", rejectPage)
    page.listen(0, "127.0.0.1", resolvePage)
  })
  const address = page.address()
  if (!address || typeof address === "string") throw new Error("renderer fixture listener failed")
  const rendererURL = `http://127.0.0.1:${address.port}`

  const log: string[] = []
  const owned = await startOwnedServe({
    logger: { log: (message, meta) => log.push(`${message} ${JSON.stringify(meta ?? {})}`), error: (message, meta) => log.push(`${message} ${JSON.stringify(meta ?? {})}`) },
    command: [bun, fixtureCLI],
    env: fixtureEnv,
    cwd: "/tmp",
    privateActivityApproval: true,
    privateActivityHumanID: "desktop-fixture-user",
    privateActivityOwnerID: "desktop-fixture-user",
    write: (_stream, message) => log.push(message),
  })
  let window: InstanceType<typeof BrowserWindow> | undefined
  let completed = false
  let dialogStep = 0
  try {
    await owned.health.wait
    childStage = "register-ipc-and-window"
    assert.equal(await owned.probeActivityApproval(), true, "private activity channel must verify its signed stdin challenge")
    registerActivityArmIpc({ ipcMain, BrowserWindow, dialog: { ...dialog, showMessageBox: async (dialogWindow, options) => {
      dialogStep++
      await writeFile(join(root, "query-dialog-detail.txt"), options.detail ?? "")
      await writeFile(join(root, "dialog-request.json"), JSON.stringify({ step: dialogStep, title: options.title,
        button: dialogStep === 1 ? "default" : "confirm" }))
      return dialog.showMessageBox(dialogWindow, options)
    } }, rendererDevURL: rendererURL, getOwned: () => owned })
    window = new BrowserWindow({
      width: 800,
      height: 600,
      show: true,
      webPreferences: { preload, sandbox: true, nodeIntegration: false, contextIsolation: true },
    })
    await window.loadURL(rendererURL)
    childStage = "read-fixture-report"
    await window.webContents.executeJavaScript(`window.fixtureServer = ${JSON.stringify(owned.url)}; true`)
    assert.equal(await window.webContents.executeJavaScript("typeof window.api.freezeActivityMember"), "function")

    const report = await waitFor<FixtureReport>(async () => {
      try { return JSON.parse(await readFile(fixtureReportPath, "utf8")) as FixtureReport } catch { return undefined }
    }, "fixture process report")
    assert.equal(report.uid, process.getuid?.(), "sidecar must keep the desktop user's non-root identity")
    assert.deepEqual(report.inheritedOmniVariables, [], "Omni socket/runtime secrets must not reach the sidecar's child environment")
    const selected = report.querySelected
    const kept = report.queryKept
    assert.notEqual(selected.pid, kept.pid)
    const selectedIdentity = await readMemberIdentity(selected.pid)
    const keptIdentity = await readMemberIdentity(kept.pid)
    assert.equal(selectedIdentity.uid, Number(process.env.ORCHESTRA_ACTIVITY_SIDECAR_WORKLOAD_UID))
    assert.equal(keptIdentity.uid, selectedIdentity.uid)
    assert.equal((await control(report.controlPort, "query-selected", "selected-before\n")).result, "selected-before\n")
    assert.equal((await control(report.controlPort, "query-kept", "kept-before\n")).result, "kept-before\n")
    const { DatabaseSync } = await import("node:sqlite")
    const reservations = () => {
      const database = new DatabaseSync(fixtureEnv.ORCHESTRA_DB, { readOnly: true })
      try {
        return database.prepare("SELECT r.reservation_id, r.phase, t.target_id, t.tree_id, t.members FROM activity_stop_reservation r JOIN activity_stop_reservation_target t ON t.reservation_id = r.reservation_id").all()
      } finally { database.close() }
    }
    const session = owned.openActivityStopQueryConfirmation()
    assert.ok(session, "fixture-owned sidecar must expose the private query session")
    const preview = await waitFor(async () => {
      const value = await session.preview({ ownerID: session.ownerID, query: "query-selected" })
      return value?.selected.some((item) => item.recordID === selected.recordID) &&
        value.kept.some((item) => item.recordID === kept.recordID) ? value : undefined
    }, "real isolated cohort enrollment").catch(async (error) => {
      const database = new DatabaseSync(fixtureEnv.ORCHESTRA_DB, { readOnly: true })
      try {
        const targets = database.prepare("SELECT target_id, generation, observation FROM activity_action_ledger").all()
        const response = await fetch(`${owned.url}/api/activity`, {
          headers: { authorization: `Basic ${Buffer.from(`${owned.username}:${owned.password}`).toString("base64")}` },
        })
        const source = await readFile(`${fixtureReportPath}.source.json`, "utf8").catch(() => "<missing>")
        throw new Error(`${String(error)}; report=${JSON.stringify(report)}; source=${source}; targets=${JSON.stringify(targets)}; snapshot=${await response.text()}; sidecar=${log.join("\n").replaceAll(owned.password, "[redacted]")}`)
      } finally { database.close() }
    })
    assert.equal(preview.selected.length, 1)
    assert.equal(preview.kept.length, 1)
    assert.equal(await window.webContents.executeJavaScript(`window.api.stopActivityQuery(window.fixtureServer, "query-selected")`), undefined,
      "default native button must cancel")
    const details = await readFile(join(root, "query-dialog-detail.txt"), "utf8")
    for (const value of ["Scope: owned isolated activity cohort", "ENTERING STOP", "KEPT OUT", "query-selected", "query-kept", selected.recordID, kept.recordID,
      preview.selected[0]!.treeID, preview.kept[0]!.treeID, ...preview.selected[0]!.members, ...preview.kept[0]!.members])
      assert.ok(details.includes(value), `native query dialog must show ${value}`)
    assert.equal(reservations().length, 0, "cancel must not reserve a batch")
    assert.equal((await control(report.controlPort, "query-selected", "after-cancel\n")).result, "after-cancel\n")
    const submitted = await window.webContents.executeJavaScript(`window.api.stopActivityQuery(window.fixtureServer, "query-selected")`)
    assert.equal(submitted, "submitted")
    const rows = reservations()
    assert.equal(rows.length, 1, "one durable reservation and target must be recorded")
    assert.equal(rows[0]?.phase, "submitted")
    assert.equal(rows[0]?.target_id, selected.recordID)
    assert.equal(rows[0]?.tree_id, preview.selected[0]!.treeID)
    assert.deepEqual(JSON.parse(String(rows[0]?.members)), preview.selected[0]!.members)
    await waitFor(async () => {
      try { return ["Z", "X"].includes((await readMemberIdentity(selected.pid)).state) ? true : undefined }
      catch { return true }
    }, "selected owned child exit")
    assert.equal((await control(report.controlPort, "query-kept", "kept-after\n")).result, "kept-after\n")
    const result = {
      status: "pass", selected: { member: selected, identity: selectedIdentity },
      kept: { member: kept, identity: keptIdentity },
      queryDialogCancelNoReservation: true, querySubmitted: true,
      selectedExitedAfterConfirmation: true, keptResponsiveAfterStop: true,
      reservation: rows[0], desktopUID: process.getuid?.(), sidecarUID: report.uid,
    }
    await writeFile(reportPath, JSON.stringify(result))
    childStage = "completed"
    completed = true
    if (log.join("\n").includes(owned.password)) throw new Error("owned-sidecar credential entered desktop diagnostics")
    process.stdout.write(`${JSON.stringify(result)}\n`)
  } finally {
    window?.destroy()
    page.close()
    await owned.listener.stop()
    if (completed) app.quit()
  }
}

async function control(port: number, name: string, text: string) {
  const response = await fetch(`http://127.0.0.1:${port}/${name}`, { method: "POST", body: text })
  assert.equal(response.status, 200)
  return await response.json() as { result?: string; timeout?: true }
}

async function readMemberIdentity(pid: number) {
  const stat = await readFile(`/proc/${pid}/stat`, "utf8")
  const close = stat.lastIndexOf(")")
  const fields = stat.slice(close + 2).split(" ")
  const state = fields[0]
  const startTime = fields[19]
  const status = await readFile(`/proc/${pid}/status`, "utf8")
  const uid = Number(/^Uid:\s+(\d+)/m.exec(status)?.[1])
  assert.ok(state)
  assert.ok(startTime)
  return { pid, state, startTime, uid }
}

async function handleNativeDialogs(stopping: () => boolean, requestPath: string) {
  let handledStep = 0
  while (!stopping()) {
    const request = await readFile(requestPath, "utf8")
      .then((value) => JSON.parse(value) as { step: number; title: string; button: "default" | "confirm" })
      .catch(() => undefined)
    if (request && request.step > handledStep) {
      const found = await commandOutput("xdotool", ["search", "--name", request.title])
      const id = found.status === 0 ? found.stdout.trim().split("\n").at(-1) : undefined
      if (id) {
        await runCommand("xdotool", ["windowfocus", "--sync", id])
        await runCommand("xdotool", request.button === "default" ? ["key", "Return"] : ["key", "Tab", "Return"])
        handledStep = request.step
      }
    }
    await delay(100)
  }
}

async function commandOutput(file: string, args: string[]) {
  const process = Bun.spawn([file, ...args], { stdout: "pipe", stderr: "ignore" })
  return { status: await process.exited, stdout: await new Response(process.stdout).text() }
}

async function runCommand(file: string, args: string[]) {
  const result = await commandOutput(file, args)
  assert.equal(result.status, 0, `${file} ${args.join(" ")} failed`)
}

async function waitFor<A>(read: () => Promise<A | undefined> | A | undefined, name: string) {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const value = await read()
    if (value !== undefined) return value
    await delay(100)
  }
  throw new Error(`timed out waiting for ${name}`)
}

process.stdout.write(`electron fixture argv: ${JSON.stringify(process.argv)}\n`)
if (process.argv.includes("activity-freeze-sidecar-e2e-child"))
  void child().catch(async (error) => {
    const detail = `stage=${childStage}\n${error instanceof Error ? error.stack : String(error)}`
    await writeFile(join(process.env.ORCHESTRA_ACTIVITY_E2E_ROOT!, "electron-error.txt"), detail)
    process.stderr.write(`Electron fixture error: ${detail}\n`)
    const { app } = await import("electron")
    app.exit(1)
  })
else
  void parent().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })


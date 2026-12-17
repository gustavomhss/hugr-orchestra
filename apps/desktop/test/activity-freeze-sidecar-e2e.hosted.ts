import assert from "node:assert/strict"
import { createServer } from "node:http"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { createRequire } from "node:module"
import { setTimeout as delay } from "node:timers/promises"

type FixtureReport = {
  controlPort: number
  selected: { file: string; recordID: string; pid: number; member: string }
  sibling: { file: string; recordID: string; pid: number }
  uid?: number
  inheritedOmniVariables: string[]
}

type QueryPreview = import("@orchestra/schema/activity-stop-query").ActivityStopQuery.Preview

const desktopRoot = process.cwd()
const source = join(desktopRoot, "test/activity-freeze-sidecar-e2e.hosted.ts")
const fixtureCLI = join(desktopRoot, "../cli/test/activity-freeze-sidecar.fixture.ts")
let childStage = "entry"

function requireHostedEnvironment() {
  const required = ["ORCHESTRA_ACTIVITY_SIDECAR_CI", "HUGR_FABRIC_ADDON", "HUGR_FABRIC_SUPERVISOR", "ORCHESTRA_ACTIVITY_SIDECAR_WORKLOAD_UID"]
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
    const result = JSON.parse(resultText) as { status: string; selected: unknown; sibling: unknown; sameMark: boolean }
    assert.equal(result.status, "pass", JSON.stringify(result))
    assert.ok(result.selected)
    assert.ok(result.sibling)
    assert.equal(result.sameMark, true)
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
    activityStopQueryHarness: true,
    privateActivityHumanID: "desktop-user-fixture",
    privateActivityOwnerID: "fixture-owner",
    write: (_stream, message) => log.push(message),
  })
  let window: InstanceType<typeof BrowserWindow> | undefined
  let completed = false
  let dialogStep = 0
  const queryDialog = async (session: NonNullable<ReturnType<typeof owned.openActivityStopQueryConfirmation>>,
    preview: QueryPreview, button: "default" | "confirm") => {
    dialogStep++
    const realDialog = dialog.showMessageBox.bind(dialog)
    return import("../src/main/activity-stop-query-confirmation").then(({ confirmActivityStopQuery }) =>
      confirmActivityStopQuery({
        window: window!,
        dialog: { showMessageBox: async (_window, options) => {
          await writeFile(join(root, "query-dialog-detail.txt"), options.detail ?? "")
          await writeFile(join(root, "dialog-request.json"), JSON.stringify({ step: dialogStep, title: options.title, button }))
          return realDialog(_window, options)
        } },
        session,
        preview,
        humanID: session.humanID,
        isCurrent: () => true,
      }))
  }
  const invokeFreeze = async (recordID: string, action: "suspend" | "resume", button: "default" | "confirm") => {
    dialogStep++
    await writeFile(join(root, "dialog-request.json"), JSON.stringify({
      step: dialogStep,
      title: action === "suspend" ? "Suspend activity member" : "Resume activity member",
      button,
    }))
    return window!.webContents.executeJavaScript(`window.fixtureFreeze(${JSON.stringify(recordID)}, ${JSON.stringify(action)})`)
  }
  const invokeStop = async (recordID: string, button: "default" | "confirm") => {
    dialogStep++
    await writeFile(join(root, "dialog-request.json"), JSON.stringify({ step: dialogStep, title: "Stop activity members", button }))
    return window!.webContents.executeJavaScript(`window.fixtureStop(${JSON.stringify(recordID)})`)
  }
  try {
    await owned.health.wait
    childStage = "register-ipc-and-window"
    assert.equal(await owned.probeActivityApproval(), true, "private activity channel must verify its signed stdin challenge")
    registerActivityArmIpc({ ipcMain, BrowserWindow, dialog, rendererDevURL: rendererURL, getOwned: () => owned })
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
    const snapshot = await waitFor(async () => {
      const response = await fetch(`${owned.url}/api/activity`, {
        headers: { authorization: `Basic ${Buffer.from(`${owned.username}:${owned.password}`).toString("base64")}` },
      })
      if (!response.ok) return undefined
      const value = await response.json() as { records?: Array<{ recordID: string; pid: number; owner: string }> }
      return value.records?.some((record) => record.recordID === report.selected.recordID) ? value : undefined
    }, "production activity snapshot registration")
    const selectedRecord = snapshot.records!.find((record) => record.recordID === report.selected.recordID)!
    assert.equal(selectedRecord.pid, report.selected.pid)
    assert.equal(selectedRecord.owner, "activity-freeze-sidecar-fixture")

    const selectedIdentity = await readMemberIdentity(report.selected.pid)
    assert.equal(selectedIdentity.startTime, report.selected.member.split(":")[1])
    assert.equal(selectedIdentity.uid, Number(process.env.ORCHESTRA_ACTIVITY_SIDECAR_WORKLOAD_UID))
    const siblingIdentity = await readMemberIdentity(report.sibling.pid)
    assert.equal(siblingIdentity.uid, process.getuid?.(), "unlisted sibling must retain the sidecar runner uid")
    const siblingRead = await window.webContents.executeJavaScript(`window.fixtureRead(${JSON.stringify(report.sibling.recordID)})`)
    assert.equal(siblingRead, undefined, "unlisted /bin/cat sibling must not receive a freeze control")

    const { DatabaseSync } = await import("node:sqlite")
    const journal = () => {
      const database = new DatabaseSync(fixtureEnv.ORCHESTRA_DB, { readOnly: true })
      try {
        return database.prepare("SELECT mark_id, phase FROM activity_suspension_ledger WHERE tree_id = ?")
          .get(report.selected.recordID)
      } finally {
        database.close()
      }
    }
    const selectedBefore = await control(report.controlPort, "selected", "before-freeze\n")
    assert.equal(selectedBefore.result, "before-freeze\n", "selected sidecar child made progress before freeze")
    const stateBefore = await window.webContents.executeJavaScript(`window.fixtureRead(${JSON.stringify(report.selected.recordID)})`)
    assert.equal(stateBefore?.next, "suspend")

    const cancelled = invokeFreeze(report.selected.recordID, "suspend", "default")
    assert.equal(await cancelled, undefined, "default native button must cancel without an effect")
    assert.equal(journal(), undefined, "cancelling must leave no suspension mark")
    assert.notEqual((await readMemberIdentity(report.selected.pid)).state, "T", "default cancel must leave the selected process running")
    const afterCancel = await control(report.controlPort, "selected", "after-cancel\n")
    assert.equal(afterCancel.result, "after-cancel\n", "default cancel must leave member progress intact")
    assert.equal((await window.webContents.executeJavaScript(`window.fixtureRead(${JSON.stringify(report.selected.recordID)})`))?.next, "suspend")

    const pending = invokeFreeze(report.selected.recordID, "suspend", "confirm")
    const suspended = await pending
    assert.equal(suspended?.action, "suspend")
    assert.equal(suspended?.phase, "suspended")
    assert.ok(suspended?.markID)
    const savedSuspension = journal()
    assert.equal(savedSuspension?.mark_id, suspended.markID)
    assert.equal(savedSuspension?.phase, "suspended")
    const blocked = await control(report.controlPort, "selected", "while-suspended\n")
    assert.equal(blocked.timeout, true, "selected process must stop making stdin/stdout progress while suspended")
    const siblingProgress = await control(report.controlPort, "sibling", "sibling-progress\n")
    assert.equal(siblingProgress.result, "sibling-progress\n", "unselected sibling must remain responsive while selected member is stopped")

    const resuming = invokeFreeze(report.selected.recordID, "resume", "confirm")
    const resumed = await resuming
    assert.equal(resumed?.action, "resume")
    assert.equal(resumed?.phase, "resumed")
    assert.equal(resumed?.markID, suspended.markID, "resume must settle the same suspension mark")
    const savedResume = journal()
    assert.equal(savedResume?.mark_id, suspended.markID)
    assert.equal(savedResume?.phase, "resumed")
    const buffered = await control(report.controlPort, "selected", "")
    assert.equal(buffered.result, "while-suspended\n", "buffered input must progress after same-mark resume")
    const selectedAfter = await control(report.controlPort, "selected", "after-resume\n")
    assert.equal(selectedAfter.result, "after-resume\n", "selected process must make progress after same-mark resume")

    const cancelledStop = await invokeStop(report.selected.recordID, "default")
    assert.equal(cancelledStop, undefined, "native Stop cancellation must leave the owned tree running")
    assert.equal((await control(report.controlPort, "selected", "after-stop-cancel\n")).result, "after-stop-cancel\n")
    assert.equal((await control(report.controlPort, "sibling", "sibling-after-stop-cancel\n")).result, "sibling-after-stop-cancel\n")
    const stopped = await invokeStop(report.selected.recordID, "confirm")
    assert.equal(stopped?.target.targetID, report.selected.recordID)
    assert.ok(stopped?.previewID)
    assert.ok(stopped?.treeID)
    assert.equal(stopped?.outcomes.length, 1)
    assert.equal(stopped?.outcomes[0]?.member, report.selected.member)
    assert.equal(stopped?.outcomes[0]?.state, "exited", "supervisor must confirm selected-member exit before the Desktop accepts the receipt")
    assert.equal((await control(report.controlPort, "sibling", "sibling-after-stop\n")).result, "sibling-after-stop\n",
      "affirmative Stop must leave the unselected sibling responsive")
    await waitFor(async () => {
      try { return ["Z", "X"].includes((await readMemberIdentity(report.selected.pid)).state) ? true : undefined }
      catch { return true }
    }, "selected owned child exit")

    const querySession = owned.openActivityStopQueryConfirmation()!
    const cancelledPreview = await querySession.preview({ ownerID: "fixture-owner", query: "selected cat" })
    assert.ok(cancelledPreview)
    assert.equal(cancelledPreview.instanceID, querySession.sidecarSessionID)
    assert.equal(cancelledPreview.selected[0]?.recordID, "fixture-selected-record")
    assert.equal(cancelledPreview.kept[0]?.recordID, "fixture-sibling-record")
    const cancelledQuery = await queryDialog(querySession, cancelledPreview, "default")
    assert.equal(cancelledQuery, undefined, "native query Stop cancel must not mint a confirmation")
    const cancelDetails = await readFile(join(root, "query-dialog-detail.txt"), "utf8")
    for (const value of ["ENTERING STOP", "selected cat", "fixture-selected-record", "fixture-selected-tree", "1",
      "4701:12001", "KEPT OUT", "sibling cat", "fixture-sibling-record", "fixture-sibling-tree", "1",
      "4702:12002", "filter-miss"])
      assert.ok(cancelDetails.includes(value), `native query dialog must list ${value}`)

    const affirmativePreview = await querySession.preview({ ownerID: "fixture-owner", query: "selected cat" })
    assert.ok(affirmativePreview)
    const affirmed = await queryDialog(querySession, affirmativePreview, "confirm")
    assert.equal(affirmed?.token, affirmativePreview.token)
    assert.equal(affirmed?.humanID, "desktop-user-fixture")
    assert.deepEqual(affirmed?.selected, affirmativePreview.selected)
    assert.deepEqual(affirmed?.kept, affirmativePreview.kept)
    const proof = affirmed?.proof as { version?: string; sidecarSessionID?: string; nonce?: string; body?: string; mac?: string }
    assert.equal(proof.version, "orchestra.activity.stop-query-human.v1")
    assert.ok(proof.sidecarSessionID)
    assert.ok(proof.nonce)
    assert.ok(proof.mac)
    const proofBody = JSON.parse(proof.body!) as { version: string; sidecarSessionID: string; decision: string; humanID: string; preview: QueryPreview }
    assert.equal(proofBody.version, proof.version)
    assert.equal(proofBody.sidecarSessionID, proof.sidecarSessionID)
    assert.equal(proofBody.decision, "affirmative")
    assert.equal(proofBody.humanID, "desktop-user-fixture")
    assert.deepEqual(proofBody.preview, affirmativePreview)
    assert.equal(await querySession.verifyProof({ nonce: proof.nonce!, body: proof.body!, mac: proof.mac! },
      (await import("@orchestra/schema/activity-private-channel")).ActivityPrivateChannel.stopQueryHumanPath), true)
    assert.equal(await querySession.verifyProof({ nonce: proof.nonce!, body: proof.body!, mac: proof.mac! },
      (await import("@orchestra/schema/activity-private-channel")).ActivityPrivateChannel.stopConfirmPath), false,
      "query confirmation MAC must not validate in the tree Stop confirmation domain")
    const { confirmActivityStopQuery } = await import("../src/main/activity-stop-query-confirmation")
    let expiredDialogCalls = 0
    const expired = await confirmActivityStopQuery({ window: window!, dialog: { showMessageBox: async () => {
      expiredDialogCalls++
      return { response: 1, checkboxChecked: false }
    } }, session: querySession, preview: { ...affirmativePreview, expiresAt: Date.now() - 1 },
      humanID: querySession.humanID, isCurrent: () => true })
    assert.equal(expired, undefined)
    assert.equal(expiredDialogCalls, 0, "expired challenge must not show a confirmation or authorize")
    const confirmation = await querySession.confirm(affirmed!)
    assert.equal(confirmation, "refused", "missing durable reservation fence must fail closed")
    const replay = await querySession.confirm(affirmed!)
    assert.equal(replay, "refused", "the Core authority must reject a consumed preview token")
    const queryStatsResponse = await fetch(`http://127.0.0.1:${report.controlPort}/query-stats`)
    assert.equal(queryStatsResponse.status, 200)
    const queryStats = await queryStatsResponse.json() as {
      verifierCalls?: number; reservations?: number; finishes?: number; stopBatchCalls?: number
    }
    assert.equal(queryStats.verifierCalls, 1, "Main-signed proof must reach the real Core human verifier exactly once")
    assert.equal(queryStats.reservations, 1)
    assert.equal(queryStats.finishes, 0)
    assert.equal(queryStats.stopBatchCalls, 0, "missing registry fence must not run a stop effect")
    assert.equal(await window.webContents.executeJavaScript(`window.api.stopActivityQuery(window.fixtureServer, "4701")`), undefined,
      "a numeric PID query must not open a Stop confirmation")
    dialogStep++
    await writeFile(join(root, "dialog-request.json"), JSON.stringify({ step: dialogStep, title: "Confirm activity Stop query", button: "confirm" }))
    assert.equal(await window.webContents.executeJavaScript(`window.api.stopActivityQuery(window.fixtureServer, "selected cat")`), "refused",
      "renderer-to-Main query must reach the native confirmation and refuse without a durable fence")
    let current = true
    const invalidated = await confirmActivityStopQuery({ window: window!, dialog: { showMessageBox: async () => {
      current = false
      return { response: 1, checkboxChecked: false }
    } }, session: querySession, preview: affirmativePreview, humanID: querySession.humanID, isCurrent: () => current })
    assert.equal(invalidated, undefined)

    const result = {
      status: "pass",
      selected: { member: report.selected, identity: selectedIdentity, suspended: suspended.phase, resumed: resumed.phase },
      sibling: { member: report.sibling, identity: siblingIdentity, responsiveWhileSelectedStopped: true },
      sameMark: suspended.markID === resumed.markID,
      defaultCancelNoop: true,
      stopReceipt: stopped,
      selectedExitedAfterConfirmation: true,
      siblingResponsiveAfterStop: true,
      queryDialogCancelNoProof: true,
      queryDialogAffirmProofBound: true,
      queryProofRejectedByTreeStopDomain: true,
      challengeExpiryNoAuthorization: true,
      queryPrivateVerifierAcceptedMainProof: queryStats.verifierCalls === 1,
      queryRefusedWithoutFence: queryStats.stopBatchCalls === 0,
      queryReplayRefused: replay === "refused",
      sessionInvalidationNoAuthorization: invalidated === undefined,
      signedPrivateChannel: true,
      durableJournal: true,
      desktopUID: process.getuid?.(),
      sidecarUID: report.uid,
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


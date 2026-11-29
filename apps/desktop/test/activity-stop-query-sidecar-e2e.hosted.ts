import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { createServer, request } from "node:http"
import { chmod, chown, copyFile, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { createRequire } from "node:module"
import { setTimeout as delay } from "node:timers/promises"
import { ActivityPrivateChannel } from "@orchestra/schema/activity-private-channel"
import { activityDemoPage, saveActivityDemoEvents, showActivityDemoStage } from "./activity-desktop-demo.hosted"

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
    process.env.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER !== "strict" || process.getuid?.() !== 0 || !process.env.ACTIVITY_CUSTODY_CLI || !process.env.ACTIVITY_ARM_UID || !process.env.ACTIVITY_ARM_GID)
    throw new Error(`Linux sidecar qualification requires the hosted non-root runner, strict Omni, Xvfb, and native runtime; missing=${missing.join(",")}`)
  if (!Bun.which("xdotool") || !Bun.which("xwd"))
    throw new Error("Linux sidecar qualification requires xdotool and xwd for native confirmation")
}

async function parent() {
  requireHostedEnvironment()
  const uid = Number(process.env.ACTIVITY_ARM_UID)
  const gid = Number(process.env.ACTIVITY_ARM_GID)
  const id = `activity-stop-${process.pid}`
  const custodyRoot = join("/var/lib", id)
  const runtime = join("/run", id)
  const root = join(runtime, "session")
  const build = join(runtime, "build")
  const socket = join(runtime, "custody.sock")
  const credential = join(custodyRoot, "desktop.credential")
  const wayland = join(runtime, "wayland.sock")
  await mkdir(custodyRoot, { mode: 0o700 })
  await mkdir(runtime, { mode: 0o755 })
  await mkdir(root, { mode: 0o700 })
  await chown(root, uid, gid)
  await mkdir(build, { mode: 0o755 })
  for (const dir of ["repositories", "worktrees", "quarantine", "omni"]) await mkdir(join(custodyRoot, dir), { mode: 0o700 })
  await writeFile(join(custodyRoot, "registrations.json"), "[]", { mode: 0o600 })
  const addon = join(custodyRoot, "omni", "libhugr_omni_node.so")
  const supervisor = join(custodyRoot, "omni", "hugr-omni-supervisor")
  const brokerPath = join(custodyRoot, "omni", "orchestra-activity-custody")
  await copyFile(process.env.HUGR_OMNI_ADDON!, addon)
  await copyFile(process.env.HUGR_OMNI_SUPERVISOR!, supervisor)
  await copyFile(process.env.ACTIVITY_CUSTODY_CLI!, brokerPath)
  await chmod(addon, 0o600)
  await chmod(supervisor, 0o700)
  await chmod(brokerPath, 0o700)
  const secret = crypto.getRandomValues(new Uint8Array(32))
  const frame = ActivityPrivateChannel.frame(secret)
  secret.fill(0)
  await writeFile(credential, frame, { mode: 0o600 })
  const broker = Bun.spawn([brokerPath, "--root", custodyRoot, "--socket", socket], {
    stdin: "pipe", stdout: "inherit", stderr: "inherit",
    env: { PATH: process.env.PATH, HOME: custodyRoot, HUGR_OMNI_ADDON: addon, HUGR_OMNI_SUPERVISOR: supervisor },
  })
  broker.stdin.write(frame)
  broker.stdin.end()
  let weston: ReturnType<typeof Bun.spawn> | undefined
  try {
    await waitFor(async () => (await lstat(socket).catch(() => undefined))?.isSocket() ? true : undefined, "custody broker socket")
    frame.fill(0)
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
    const bunPath = process.execPath
    const reportPath = join(root, "sidecar-result.json")
    const fixtureReportPath = join(root, "fixture-report.json")
    const westonRuntime = join(runtime, "weston")
    await mkdir(westonRuntime, { mode: 0o700 })
    weston = Bun.spawn(["weston", "--backend=x11", "--renderer=pixman", "--no-config", "--idle-time=0",
      "--width=1280", "--height=900", `--socket=${wayland}`], {
      stdout: "inherit", stderr: "inherit", env: { ...process.env, XDG_RUNTIME_DIR: westonRuntime, WAYLAND_DISPLAY: undefined },
    })
    await waitFor(async () => (await lstat(wayland).catch(() => undefined))?.isSocket() ? true : undefined, "Weston socket")
    await chmod(wayland, 0o666)
    const launcher = `import os, sys
fd = os.open(sys.argv[1], os.O_RDONLY | os.O_NOFOLLOW)
os.dup2(fd, 42)
os.set_inheritable(42, True)
os.setgroups([])
os.setgid(int(sys.argv[3]))
os.setuid(int(sys.argv[2]))
os.execv(sys.argv[4], sys.argv[4:])`
    const demo = process.env.ACTIVITY_DESKTOP_DEMO === "1"
    const child = Bun.spawn(["/usr/bin/python3", "-c", launcher, credential, String(uid), String(gid), electronPath,
      "--ozone-platform=wayland", "--disable-gpu", entry, "activity-freeze-sidecar-e2e-child"], {
      stdout: demo ? "inherit" : "pipe", stderr: demo ? "inherit" : "pipe",
      env: {
        ...process.env,
        ORCHESTRA_ACTIVITY_E2E_ROOT: root,
        ORCHESTRA_ACTIVITY_E2E_REPORT: reportPath,
        ORCHESTRA_ACTIVITY_E2E_FIXTURE_REPORT: fixtureReportPath,
        ORCHESTRA_ACTIVITY_E2E_PRELOAD: preload.outputs[0]!.path,
        ORCHESTRA_ACTIVITY_E2E_FIXTURE_CLI: fixtureCLI,
        ORCHESTRA_ACTIVITY_E2E_BUN: bunPath,
        ELECTRON_DISABLE_SECURITY_WARNINGS: "true",
        HOME: root, XDG_RUNTIME_DIR: root, XDG_SESSION_TYPE: "wayland", WAYLAND_DISPLAY: wayland,
        GDK_BACKEND: "wayland", DISPLAY: undefined, XAUTHORITY: undefined,
        ORCHESTRA_ACTIVITY_CUSTODY_SOCKET: socket, ORCHESTRA_ACTIVITY_CUSTODY_FD: "42",
      },
    })
    const stdout = demo ? Promise.resolve("") : new Response(child.stdout).text()
    const stderr = demo ? Promise.resolve("") : new Response(child.stderr).text()
    let dialogsDone = false
    const dialogs = handleNativeDialogs(() => dialogsDone, root).catch((error: unknown) => {
      child.kill("SIGKILL")
      return error
    })
    const timer = setTimeout(() => child.kill("SIGKILL"), 165_000)
    const status = await child.exited
    clearTimeout(timer)
    dialogsDone = true
    const dialogError = await Promise.race([dialogs, delay(8_000, new Error("The native dialog observer did not exit"), { ref: false })])
    if (dialogError) throw dialogError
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
    await saveActivityDemoEvents(root, "stop")
    process.stdout.write(`${JSON.stringify(result)}\n`)
  } finally {
    weston?.kill("SIGTERM")
    if (weston) await weston.exited
    broker.kill("SIGTERM")
    await broker.exited
    await rm(runtime, { recursive: true, force: true })
    await rm(custodyRoot, { recursive: true, force: true })
  }
}

async function child() {
  childStage = "load-electron"
  const { app, BrowserWindow, dialog, ipcMain } = await import("electron")
  const { registerActivityArmIpc } = await import("../src/main/activity-arm-ipc")
  const { startOwnedServe } = await import("../src/main/owned-serve")
  const { loadActivityCustody } = await import("../src/main/activity-custody")
  const { DesktopOmni } = await import("../src/main/omni-process")
  const custody = await loadActivityCustody()
  assert.ok(custody, "root-owned inherited credential must load in ordinary Desktop Main")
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
  childStage = "reject-self-minted-bootstrap"
  const { ActivityStopBootstrap } = await import("@orchestra/core/activity-stop-bootstrap")
  const { ActivityStopLocalTrust } = await import("@orchestra/core/activity-stop-local-trust")
  const attackerSession = crypto.randomUUID()
  const humanID = "desktop-fixture-user"
  const forgedSecret = crypto.getRandomValues(new Uint8Array(32))
  const forgedFrame = ActivityPrivateChannel.frame(forgedSecret, attackerSession, humanID)
  forgedSecret.fill(0)
  const attack = async (token: string) => {
    const forged = ActivityStopBootstrap.encode({ frame: forgedFrame, socketPath: custody.socketPath, token })
    const attacker = DesktopOmni.spawn(bun, [fixtureCLI, "serve", "--hostname", "127.0.0.1", "--port", "39019"], {
      stdin: "pipe", env: { ...process.env, ...fixtureEnv }, cwd: "/tmp",
    })
    let output = ""
    attacker.stdout.on("data", (chunk: Buffer) => { output += chunk.toString() })
    attacker.stderr.on("data", (chunk: Buffer) => { output += chunk.toString() })
    const timer = setTimeout(() => attacker.kill("SIGKILL"), 20_000)
    const status = new Promise<number | null>((resolve, reject) => {
      attacker.once("error", reject)
      attacker.once("close", resolve)
    })
    attacker.stdin.end(forged)
    assert.notEqual(await status, 0, "same-UID attacker bootstrap must be rejected")
    clearTimeout(timer)
    assert.match(output, /Activity Stop bootstrap was refused/)
    forged.fill(0)
  }
  await attack("a".repeat(64))
  const startTicks = await ActivityStopLocalTrust.processBirth(process.pid)
  assert.ok(startTicks)
  const body = JSON.stringify({ sidecarSessionID: attackerSession, pid: process.pid, startTicks,
    previewDigest: ActivityStopBootstrap.bootstrapDigest({ sidecarSessionID: attackerSession, humanID }), expiresAt: Date.now() + 60_000 })
  const endpoint = ActivityPrivateChannel.stopCredentialIssuePath
  const nonce = ActivityPrivateChannel.applyNonce()
  const mac = await custody.signer.signArm("arm-request", endpoint, nonce, body)
  const issued = await new Promise<{ status: number | undefined; body: string; mac: string | undefined }>((resolve, reject) => {
    const outgoing = request({ socketPath: custody.socketPath, path: endpoint, method: "POST", headers: {
      "content-type": "application/json", "content-length": Buffer.byteLength(body),
      [ActivityPrivateChannel.nonceHeader]: nonce, [ActivityPrivateChannel.macHeader]: mac,
    } }, (response) => {
      let value = ""
      response.on("data", (chunk: Buffer) => { value += chunk.toString() })
      response.on("end", () => resolve({ status: response.statusCode, body: value,
        mac: response.headers[ActivityPrivateChannel.macHeader] as string | undefined }))
      response.on("error", reject)
    })
    outgoing.on("error", reject)
    outgoing.end(body)
  })
  assert.equal(issued.status, 200)
  assert.ok(await custody.signer.verifyArm("arm-response", endpoint, nonce, issued.mac ?? null, issued.body))
  const token: unknown = JSON.parse(issued.body).token
  assert.ok(ActivityStopBootstrap.validToken(token))
  await attack(token)
  forgedFrame.fill(0)
  childStage = "start-owned-server"
  app.setPath("userData", join(root, "electron-user-data"))
  app.commandLine.appendSwitch("disable-gpu")
  await app.whenReady()
  app.on("window-all-closed", () => {})

  const page = createServer((_request, response) => response.writeHead(200, { "content-type": "text/html" }).end(process.env.ACTIVITY_DESKTOP_DEMO === "1" ? `${activityDemoPage("Parada de atividade por consulta")}<script>window.fixtureServer = "";</script>` : `<!doctype html>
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
    custody,
    privateActivityHumanID: "desktop-fixture-user",
    privateActivityOwnerID: "desktop-fixture-user",
    write: (_stream, message) => log.push(message),
  })
  let window: InstanceType<typeof BrowserWindow> | undefined
  let completed = false
  let dialogStep = 0
  try {
    await owned.health.wait
    console.log("Protected Stop sidecar accepted its bootstrap")
    childStage = "register-ipc-and-window"
    assert.equal(await owned.probeActivityApproval(), true, "private activity channel must verify its signed stdin challenge")
    registerActivityArmIpc({ ipcMain, BrowserWindow, dialog: { ...dialog, showMessageBox: async (dialogWindow, options) => {
      dialogStep++
      await writeFile(join(root, "query-dialog-detail.txt"), options.detail ?? "")
      await writeFile(join(root, "dialog-request.json"), JSON.stringify({ step: dialogStep, title: options.title,
        button: dialogStep === 1 ? "default" : "confirm" }))
      await waitFor(() => lstat(join(root, `dialog-ready-${dialogStep}`)).catch(() => undefined), "native dialog observer")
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
    const session = await waitFor(() => owned.openActivityStopQueryConfirmation(), "protected Stop session")
    assert.ok(session, "protected sidecar must expose the private query session")
    const preview = await waitFor(async () => {
      const value = await session.preview({ ownerID: session.ownerID, query: "query-selected" })
      return value?.selected.some((item) => item.recordID === selected.recordID) &&
        value.kept.some((item) => item.recordID === kept.recordID) ? value : undefined
    }, "real isolated cohort enrollment")
    console.log("Protected Stop preview contains the enrolled selected and kept members")
    assert.equal(preview.selected.length, 1)
    assert.equal(preview.kept.length, 1)
    await showActivityDemoStage(window, root, "stop-start", {
      label: "Fixture Electron · interface de demonstração",
      title: "Parar a atividade selecionada",
      detail: "A consulta será enviada pelo preload e IPC reais. Primeiro, vamos cancelar a confirmação nativa.",
      facts: [
        { label: "Consulta", value: "query-selected" },
        { label: "PID selecionado", value: String(selected.pid) },
        { label: "PID preservado", value: String(kept.pid) },
      ],
    })
    assert.equal(await window.webContents.executeJavaScript(`window.api.stopActivityQuery(window.fixtureServer, "query-selected")`), undefined,
      "default native button must cancel")
    const details = await readFile(join(root, "query-dialog-detail.txt"), "utf8")
    for (const value of ["Scope: owned isolated activity cohort", "ENTERING STOP", "KEPT OUT", "query-selected", "query-kept", selected.recordID, kept.recordID,
      preview.selected[0]!.treeID, preview.kept[0]!.treeID, ...preview.selected[0]!.members, ...preview.kept[0]!.members])
      assert.ok(details.includes(value), `native query dialog must show ${value}`)
    assert.equal(reservations().length, 0, "cancel must not reserve a batch")
    assert.equal((await control(report.controlPort, "query-selected", "after-cancel\n")).result, "after-cancel\n")
    await showActivityDemoStage(window, root, "stop-cancelled", {
      label: "Fixture Electron · interface de demonstração",
      title: "Cancelamento confirmado",
      detail: "Nenhuma reserva foi criada e a atividade selecionada continuou respondendo. Agora vamos confirmar a mesma consulta.",
      facts: [
        { label: "Consulta", value: "query-selected" },
        { label: "Reservas após cancelar", value: String(reservations().length) },
        { label: "PID selecionado", value: String(selected.pid) },
      ],
    })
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
    const nextPreview = await waitFor(async () => {
      const value = await session.preview({ ownerID: session.ownerID, query: "query-kept" })
      return value?.selected.length === 1 && value.selected[0]?.recordID === kept.recordID &&
        value.kept.length === 0 ? value : undefined
    }, "fresh Stop preview after selected member exits")
    assert.deepEqual(nextPreview.selected[0]?.members, preview.kept[0]?.members)
    const result = {
      status: "pass", selected: { member: selected, identity: selectedIdentity },
      kept: { member: kept, identity: keptIdentity },
      queryDialogCancelNoReservation: true, querySubmitted: true, sameUidForgedBootstrapRejected: true, validTokenWrongPeerRejected: true,
      selectedExitedAfterConfirmation: true, keptResponsiveAfterStop: true, freshPreviewAfterExit: true,
      reservation: rows[0], desktopUID: process.getuid?.(), sidecarUID: report.uid,
    }
    await showActivityDemoStage(window, root, "stop-result", {
      label: "Fixture Electron · interface de demonstração",
      title: "Resultado da confirmação",
      detail: "A atividade selecionada terminou; a preservada respondeu e apareceu em uma nova prévia.",
      facts: [
        { label: "PID selecionado", value: `${selected.pid} · encerrado` },
        { label: "Cancelamento", value: "Sem reserva; atividade respondeu" },
        { label: "Reserva confirmada", value: `${rows.length} · ${String(rows[0]?.phase)}` },
        { label: "PID preservado", value: `${kept.pid} · respondeu` },
        { label: "Nova prévia", value: "query-kept · 1 selecionado" },
      ],
    })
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

async function handleNativeDialogs(stopping: () => boolean, root: string) {
  let handledStep = 0
  while (handledStep < 2 && !stopping()) {
    const request = await readFile(join(root, "dialog-request.json"), "utf8")
      .then((value) => JSON.parse(value) as { step: number; title: string; button: "default" | "confirm" })
      .catch(() => undefined)
    if (request && request.step > handledStep) {
      const found = await commandOutput("xdotool", ["search", "--onlyvisible", "--class", "^Weston Compositor$"])
      const id = found.status === 0 ? found.stdout.trim().split("\n").at(-1) : undefined
      if (id) {
        await runCommand("xdotool", ["windowfocus", "--sync", id])
        const baseline = await westonFrame(id)
        await writeFile(join(root, `dialog-ready-${request.step}`), "", { flag: "wx" })
        let previous = baseline
        await waitFor(async () => {
          const frame = await westonFrame(id)
          const painted = frame !== baseline && frame === previous
          previous = frame
          return painted ? true : undefined
        }, "native Stop dialog to paint")
        if (process.env.ACTIVITY_DESKTOP_DEMO === "1") await delay(2_000)
        await runCommand("xdotool", request.button === "default" ? ["key", "Return"] : ["key", "Tab", "Return"])
        if (process.env.ACTIVITY_DESKTOP_DEMO === "1") console.log(`Native Stop input sent for dialog ${request.step}`)
        handledStep = request.step
        if (handledStep === 2) return
      }
    }
    await delay(100)
  }
}

async function westonFrame(window: string) {
  const capture = Bun.spawn(["xwd", "-silent", "-id", window], { stdout: "pipe", stderr: "inherit" })
  const image = await new Response(capture.stdout).arrayBuffer()
  assert.equal(await capture.exited, 0, "could not capture the outer Weston window")
  assert.ok(image.byteLength > 100_000)
  return createHash("sha256").update(new Uint8Array(image)).digest("hex")
}

async function commandOutput(file: string, args: string[]) {
  const process = Bun.spawn(["timeout", "-k", "1s", "5s", file, ...args], { stdout: "pipe", stderr: "ignore" })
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


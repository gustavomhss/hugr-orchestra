import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createWriteStream } from "node:fs"
import { lstat, mkdir, mkdtemp, readFile, realpath, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import timers from "node:timers/promises"
import { redactLog } from "../../src/main/log-redact"
import { verifyInstalled, verifyPayload, type InstalledReceipt } from "../atlas-platform-delivery/install.receipt"
import { digest, fileReceipt } from "../atlas-platform-delivery/package.manifest"
import { binaryArchitecture } from "./launch.binary"
import { bindBackend } from "./launch.backend"
import { emergency, identity, macHelper, nativeHost, normalMacQuit, observe, observerSource, remaining } from "./launch.process"
import type { Identity } from "./launch.process"
import { prepareProfile, protocolFiles } from "./launch.profile"

async function waitFor<T>(label: string, get: () => Promise<T | undefined>, timeout = 120_000): Promise<T> {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    const result = await get()
    if (result !== undefined) return result
    await timers.setTimeout(100)
  }
  throw new Error(`ATLAS_DELIVERY_TIMEOUT: ${label}`)
}

export async function launch(input: {
  installation: InstalledReceipt; profile: string; evidence: string; directory?: string; generation: number
}) {
  const installed = input.installation
  assert.equal(process.env.CI, "true", "Native delivery runs only in CI")
  assert.ok(process.env.RUNNER_TEMP && [1, 2].includes(input.generation))
  assert.equal(process.platform, installed.target.platform)
  assert.equal(process.arch, installed.target.arch)
  assert.equal(installed.candidate.source, process.env.ATLAS_DELIVERY_SOURCE)
  assert.ok([installed.launch.executable, input.profile, input.evidence].every(path.isAbsolute))
  assert.ok(!input.directory || path.isAbsolute(input.directory))
  assert.ok(input.generation !== 2 || !input.directory, "Reopen must not supply the project again")
  assert.deepEqual(installed.launch.args, [], "No installer-specific automation or sandbox flags are accepted")
  await verifyInstalled(installed)
  const host = await nativeHost()
  assert.equal(host.arch, installed.target.arch)
  if (installed.launch.kind === "appimage") {
    for (const suffix of [".home", ".config"]) assert.equal(await exists(installed.launch.executable + suffix), false,
      "AppImage portable directories must not override the native profile")
  }
  const nativeProfile = await prepareProfile({ profile: input.profile, appId: installed.appId,
    cellId: installed.cellId, packageSha256: installed.package.sha256, generation: input.generation })
  const userData = nativeProfile.userData
  const protocolBefore = await protocolFiles(input.profile)
  const privateLogs = await mkdtemp(path.join(process.env.RUNNER_TEMP!, `atlas-private-${input.generation}-`))
  await mkdir(input.evidence, { recursive: true })
  const output = path.join(input.evidence, `launch-${input.generation}`)
  const helperSource = observerSource()
  const observerFiles = helperSource ? [await fileReceipt(helperSource)] : []
  if (process.platform === "darwin") observerFiles.push(await fileReceipt(macHelper()))
  for (const [index, file] of observerFiles.entries()) await writeFile(`${output}-observer-${index}-${path.basename(file.path)}`,
    await readFile(file.path), { flag: "wx" })
  const streams = ["stdout", "stderr"].map((name) => ({ name, file: path.join(privateLogs, `${name}.log`),
    writer: createWriteStream(path.join(privateLogs, `${name}.log`), { flags: "wx", mode: 0o600 }) }))
  const argv = ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US",
    ...(input.directory ? [`orchestra://open-project?directory=${encodeURIComponent(input.directory)}`] : [])]
  const app = spawn(installed.launch.executable, argv, {
    cwd: installed.installed.root ?? path.dirname(installed.launch.executable),
    env: nativeProfile.environment, stdio: ["ignore", "pipe", "pipe"], windowsHide: false,
  })
  const state = { endpoint: undefined as string | undefined, error: undefined as Error | undefined, tail: "",
    exited: undefined as { code: number | null; signal: string | null } | undefined, closed: false,
    observerError: undefined as unknown, observing: undefined as Promise<void> | undefined }
  const known = new Map<string, Identity>()
  app.on("error", (error) => { state.error = error })
  app.on("exit", (code, signal) => { state.exited = { code, signal } })
  app.on("close", () => { state.closed = true })
  for (const [index, stream] of [app.stdout!, app.stderr!].entries()) stream.on("data", (chunk: Buffer) => {
    streams[index]!.writer.write(chunk)
    state.tail = (state.tail + chunk.toString()).slice(-4_096)
    const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(state.tail)?.[1]
    if (port) state.endpoint = `http://127.0.0.1:${port}`
  })
  const observer = { timer: undefined as ReturnType<typeof setInterval> | undefined }

  async function retainLogs() {
    await waitFor("application stdio closure", async () => state.closed ? true : undefined, 5_000).catch(() => undefined)
    app.stdout?.removeAllListeners("data")
    app.stderr?.removeAllListeners("data")
    for (const stream of streams) {
      await new Promise<void>((resolve) => stream.writer.end(resolve))
      const raw = await readFile(stream.file, "utf8")
      const exported = redactLog(raw).replace(/((?:password|token|secret|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s"',}\]]+/gi, "$1[redacted]")
      await writeFile(`${output}-${stream.name}.log`, exported)
      await writeFile(`${output}-${stream.name}-custody.json`, JSON.stringify({ originalBytes: (await stat(stream.file)).size,
        originalSha256: await digest(stream.file), exportSha256: await digest(`${output}-${stream.name}.log`),
        credentialsRedacted: exported !== raw, applicationStdioClosed: state.closed,
        originalLocation: "private runner temporary directory, excluded from artifacts" }, null, 2) + "\n")
    }
  }

  try {
    const root = await waitFor("owned application process birth", async () => {
      if (state.error) throw state.error
      if (state.exited) throw new Error("ATLAS_APP_EXITED_BEFORE_STARTUP")
      return app.pid ? identity(app.pid) : undefined
    }, 10_000)
    known.set(`${root.pid}:${root.startTicks}`, root)
    async function sample() {
      if (state.observing) await state.observing
      if (state.observerError) throw state.observerError
      state.observing = observe(known, root).finally(() => { state.observing = undefined })
      return state.observing
    }
    observer.timer = setInterval(() => {
      if (state.observing) return
      void sample().catch((error: unknown) => { state.observerError = error })
    }, 200)
    const cdpURL = await waitFor("packaged renderer discovery", async () => {
      if (state.error) throw state.error
      if (state.exited) throw new Error("ATLAS_APP_EXITED_BEFORE_CDP")
      if (state.observerError) throw state.observerError
      if (!state.endpoint) return undefined
      const response = await fetch(`${state.endpoint}/json/list`, { redirect: "error", signal: AbortSignal.timeout(2_000) }).catch(() => undefined)
      if (!response?.ok) return undefined
      const targets = await response.json() as { type: string; url: string }[]
      if (!targets.some((target) => target.type === "page" && target.url.startsWith("oc://renderer/"))) return undefined
      const port = await readFile(path.join(userData, "DevToolsActivePort"), "utf8").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined
        throw error
      })
      if (!port) return undefined
      assert.equal(port.split("\n")[0]!.trim(), new URL(state.endpoint).port, "The CDP endpoint must belong to the native profile")
      return state.endpoint
    })
    await sample()
    const observedMain = await identity(root.pid)
    assert.ok(observedMain && observedMain.startTicks === root.startTicks, "The launched identity must be the actual Electron main process")
    const main: Identity = observedMain
    assert.equal(main.pid, app.pid)
    assert.equal(main.flags.available, true, "Actual main arguments must be observable")
    assert.equal(main.flags.noSandbox, false, "The delivered app must retain its production sandbox")
    assert.ok(argv.slice(0, 3).every((value) => main.flags.recognized?.includes(value)))
    let mount: Awaited<ReturnType<typeof appImageMount>> | null = null
    let payloadRoot = installed.installed.root
    if (installed.launch.kind === "appimage") {
      assert.equal(process.platform, "linux")
      payloadRoot = main.executable
      for (const _ of installed.expectedMain.relativePath.split("/")) payloadRoot = path.dirname(payloadRoot)
      mount = await appImageMount(main, payloadRoot)
    }
    assert.ok(payloadRoot)
    const payload = await verifyPayload(installed, payloadRoot)
    assert.equal(await realpath(main.executable), await realpath(payload.executable), "Live main executable must be the installed payload")
    assert.equal(await digest(main.executable), installed.expectedMain.sha256)
    const architectures = { main: await binaryArchitecture(main.executable), cli: await binaryArchitecture(payload.cli) }
    assert.equal(architectures.main.arch, installed.target.arch)
    assert.equal(architectures.cli.arch, installed.target.arch)
    const { environment: _environment, ...profileReceipt } = nativeProfile
    await writeFile(`${output}.json`, JSON.stringify({ source: installed.candidate.source, tree: installed.candidate.tree,
      cellId: installed.cellId, target: installed.target, generation: input.generation, mainPID: main.pid,
      startTicks: main.startTicks, launchPID: root.pid, launchBirth: root.startTicks, launchExecutable: installed.launch.executable,
      executable: main.executable, mainArguments: main.flags, sameLaunchedIdentity: true,
      deliveredPackage: installed.package, manifest: installed.manifest, installed: payload, mount, architectures, host,
      observerFiles, cdpURL, userData, nativeProfile: profileReceipt, suppliedProject: input.directory ?? null,
      environment: "allowlist; native Electron appData; isolated Core roots; disk DB; no inherited build credentials, HOME rewrite, onboarding or smoke hooks" }, null, 2) + "\n")
    const closeState = { promise: undefined as Promise<unknown> | undefined }
    async function finish(requestClose: () => Promise<unknown>) {
      try {
        await sample()
        const backends = (await remaining(known)).filter((item) => !item.terminated && item.pid !== main.pid &&
          path.basename(item.executable).toLowerCase().startsWith("orchestra"))
        const backendHashes = await Promise.all(backends.map(async (item) => ({ ...item, sha256: await digest(item.executable) })))
        const bundled = backendHashes.filter((item) => item.sha256 === installed.cli.sha256)
        assert.ok(bundled.length > 0, "A live owned backend must match the delivered CLI")
        const backendBindings = await Promise.all(bundled.map(async (item) => ({ pid: item.pid, birth: item.startTicks,
          ...await bindBackend({ executable: item.executable, bundled: payload.cli, userData,
            evidencePrefix: `${output}-backend-${item.pid}`, version: installed.candidate.version,
            target: installed.target, cli: installed.cli }) })))
        await writeFile(`${output}-backend-bindings.json`, JSON.stringify(backendBindings, null, 2) + "\n", { flag: "wx" })
        const requestTimer = { value: undefined as ReturnType<typeof setTimeout> | undefined }
        const request = await Promise.race([
          Promise.resolve().then(() => process.platform === "darwin" ? normalMacQuit(main, payload.root) : requestClose())
            .then((receipt) => ({ acknowledged: true, native: receipt ?? null, error: undefined as string | undefined }),
              (error: unknown) => ({ acknowledged: false, native: null, error: error instanceof Error ? error.message : String(error) })),
          new Promise<{ acknowledged: boolean; native: null; error: string }>((resolve) => {
            requestTimer.value = setTimeout(() => resolve({ acknowledged: false, native: null, error: "ATLAS_CLOSE_REQUEST_TIMEOUT" }), 8_000)
          }),
        ]).finally(() => clearTimeout(requestTimer.value))
        if (process.platform === "darwin") assert.equal(request.acknowledged, true,
          "The native Quit request must be observed before normal macOS termination can pass")
        const ended = await waitFor("normal application and backend termination", async () => {
          await sample()
          const rows = await remaining(known)
          return state.exited && state.closed && rows.every((item) => item.terminated) ? rows : undefined
        }, 20_000)
        assert.equal(state.exited?.code, 0, "Normal main exit must be zero")
        assert.equal(state.exited?.signal, null)
        const database = await fileReceipt(nativeProfile.database)
        assert.ok(database.bytes > 0, "The backend must persist a nonempty on-disk database")
        const receipt = { status: "passed", generation: input.generation,
          action: process.platform === "darwin" ? "normal native Quit via NSRunningApplication.terminate" : "window.close via production preload API",
          request, mainPID: main.pid, mainBirth: main.startTicks, launchPID: root.pid, sameLaunchedIdentity: true,
          mainExit: state.exited, processes: ended, backendHashes, backendBindings,
          database,
          protocolAssociations: { before: protocolBefore, after: await protocolFiles(input.profile),
            installationReceipt: installed.installation, scope: "XDG files only; other native registration is described by the installation receipt" },
          scope: "Observed process identities terminated; zombie states mean terminated, not necessarily reaped. Main exit is the same spawned PID and birth, including normal AppImage exec." }
        await writeFile(`${output}-termination.json`, JSON.stringify(receipt, null, 2) + "\n")
        return receipt
      } catch (error) {
        clearInterval(observer.timer)
        await state.observing?.catch(() => undefined)
        await writeFile(`${output}-termination.json`, JSON.stringify({ status: "failed", generation: input.generation,
          reason: error instanceof Error ? error.message : String(error), known: [...known.values()],
          processes: await remaining(known).catch((cause: unknown) => ({ observationFailure: String(cause) })) }, null, 2) + "\n")
        await writeFile(`${output}-emergency.json`, JSON.stringify(await emergency(known), null, 2) + "\n")
        throw error
      } finally {
        clearInterval(observer.timer)
        await state.observing?.catch(() => undefined)
        await retainLogs()
      }
    }
    return { cdpURL, mainPID: main.pid, userData, executable: main.executable, payload,
      close: (requestClose: () => Promise<unknown>) => closeState.promise ??= finish(requestClose) }
  } catch (error) {
    clearInterval(observer.timer)
    await state.observing?.catch(() => undefined)
    await writeFile(`${output}-startup-failure.json`, JSON.stringify({ status: "failed", reason: error instanceof Error ? error.message : String(error),
      known: [...known.values()], mainExit: state.exited ?? null,
      cleanup: await emergency(known).catch((cause: unknown) => ({ failure: String(cause) })) }, null, 2) + "\n")
    await retainLogs()
    throw error
  }
}

async function exists(file: string) {
  return lstat(file).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return false
    throw error
  })
}

async function appImageMount(main: Identity, root: string) {
  const bytes = await readFile(`/proc/${main.pid}/mountinfo`, "utf8")
  const decode = (value: string) => value.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(Number.parseInt(octal, 8)))
  const matching = bytes.trim().split("\n").flatMap((line) => {
    const [before, after] = line.split(" - ")
    const left = before!.split(" "), right = after?.split(" ")
    return decode(left[4]!) === root && right ? [{ mountId: left[0], parentId: left[1], device: left[2],
      root: decode(left[3]!), mountPoint: decode(left[4]!), options: left[5], filesystem: right[0], source: decode(right[1]!) }] : []
  })
  assert.equal(matching.length, 1, "The live AppImage executable must belong to its observed FUSE mount")
  assert.ok(matching[0]!.filesystem === "fuse" || matching[0]!.filesystem?.startsWith("fuse."))
  assert.ok(matching[0]!.options?.split(",").includes("ro"), "The delivered AppImage payload must remain read-only")
  return { ...matching[0]!, observedMainPID: main.pid, observedMainBirth: main.startTicks,
    scope: "Mount containing the executable of the same process spawned from the delivered outer AppImage; extraction fallback is forbidden" }
}

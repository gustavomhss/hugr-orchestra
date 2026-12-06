import { spawn } from "node:child_process"
import { createWriteStream } from "node:fs"
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import timers from "node:timers/promises"
import { redactLog } from "../../src/main/log-redact"
import { digest, verifyDirectory } from "./package.manifest"
import { emergency, identity, observe, remaining } from "./launch.process"
import type { Identity } from "./launch.process"
import { protocolFiles } from "./launch.profile"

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
  executable: string; profile: string; evidence: string; directory?: string; generation: number
}) {
  if (process.env.CI !== "true" || process.platform !== "linux" || !process.env.RUNNER_TEMP || ![1, 2].includes(input.generation))
    throw new Error("ATLAS_LAUNCH_REQUIRES_LINUX_CI")
  if (![input.executable, input.profile, input.evidence].every(path.isAbsolute) || input.directory && !path.isAbsolute(input.directory))
    throw new Error("ATLAS_LAUNCH_REQUIRES_ABSOLUTE_PATHS")
  if (input.generation === 2 && input.directory) throw new Error("REOPEN_MUST_NOT_SUPPLY_PROJECT_AGAIN")
  const candidate = path.resolve(path.dirname(input.executable), "..")
  const manifest = await verifyDirectory(candidate, await readFile(path.join(candidate, "CANDIDATE.json"), "utf8"))
  if (manifest.source !== process.env.ATLAS_DELIVERY_SOURCE || path.join(candidate, manifest.executable) !== input.executable)
    throw new Error("ATLAS_LAUNCH_SOURCE_MISMATCH")
  const expectedCli = manifest.files.find((entry) => entry.path === "app/resources/cli/orchestra-linux-x64-baseline")
  if (expectedCli?.kind !== "file") throw new Error("ATLAS_BUNDLED_CLI_NOT_IN_MANIFEST")
  const expectedCliSha256 = expectedCli.sha256
  const userData = path.join(input.profile, "config/ai.hugr.orchestra.beta")
  const protocolBefore = await protocolFiles(input.profile)
  const privateLogs = await mkdtemp(path.join(process.env.RUNNER_TEMP, `atlas-private-${input.generation}-`))
  await mkdir(input.evidence, { recursive: true })
  const output = path.join(input.evidence, `launch-${input.generation}`)
  const streams = ["stdout", "stderr"].map((name) => ({ name, file: path.join(privateLogs, `${name}.log`),
    writer: createWriteStream(path.join(privateLogs, `${name}.log`), { flags: "wx", mode: 0o600 }) }))
  const argv = ["--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0", "--lang=en-US",
    ...(input.directory ? [`orchestra://open-project?directory=${encodeURIComponent(input.directory)}`] : [])]
  const env = Object.fromEntries(["DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS"].flatMap((key) =>
    process.env[key] === undefined ? [] : [[key, process.env[key]!]]))
  const app = spawn(path.join(candidate, "launch.sh"), argv, {
    cwd: candidate, env: { ...env, PATH: "/usr/bin:/bin", ATLAS_DELIVERY_PROFILE: input.profile }, stdio: ["ignore", "pipe", "pipe"],
  })
  const state = { endpoint: undefined as string | undefined, error: undefined as Error | undefined, tail: "",
    exited: undefined as { code: number | null; signal: string | null } | undefined, closed: false,
    observing: false, observerError: undefined as unknown }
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
    // A failed startup can close stdio just after its exit event. Preserve that tail before closing the log sinks.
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
    observer.timer = setInterval(() => {
      if (state.observing) return
      state.observing = true
      void observe(known, root).catch((error: unknown) => { state.observerError = error }).finally(() => { state.observing = false })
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
      if ((await identity(root.pid))?.executable !== input.executable) throw new Error("ATLAS_CDP_EXECUTABLE_MISMATCH")
      const port = await readFile(path.join(userData, "DevToolsActivePort"), "utf8").catch(() => undefined)
      if (!port) return undefined
      if (port.split("\n")[0] !== new URL(state.endpoint).port) throw new Error("ATLAS_ELECTRON_PROFILE_MISMATCH")
      return state.endpoint
    })
    await writeFile(`${output}.json`, JSON.stringify({ source: manifest.source, generation: input.generation, mainPID: root.pid,
      startTicks: root.startTicks, executable: input.executable, cdpURL, userData, profile: input.profile,
      database: path.join(input.profile, "data/orchestra/atlas-delivery.sqlite"), suppliedProject: input.directory ?? null,
      environment: "allowlist; isolated XDG; disk database; no inherited credentials; no onboarding or smoke hooks" }, null, 2) + "\n")
    const closeState = { promise: undefined as Promise<unknown> | undefined }
    async function finish(requestClose: () => Promise<unknown>) {
      try {
        await observe(known, root)
        if (state.observerError) throw state.observerError
        const backends = (await remaining(known)).filter((item) => !item.terminated && item.pid !== root.pid &&
          path.basename(item.executable).startsWith("orchestra"))
        const backendHashes = await Promise.all(backends.map(async (item) => ({ ...item, sha256: await digest(item.executable) })))
        if (!backendHashes.some((item) => item.sha256 === expectedCliSha256)) throw new Error("ATLAS_OWNED_BUNDLED_CLI_NOT_OBSERVED")
        // The driver invokes window.api.runDesktopMenuAction("window.close") on the actual packaged main page.
        // Its IPC reply can lose its page while that normal close succeeds; termination remains the independent oracle.
        const requestTimer = { value: undefined as ReturnType<typeof setTimeout> | undefined }
        const request = await Promise.race([
          Promise.resolve().then(requestClose).then(() => ({ acknowledged: true, error: undefined as string | undefined }),
            (error: unknown) => ({ acknowledged: false, error: error instanceof Error ? error.message : String(error) })),
          new Promise<{ acknowledged: boolean; error: string }>((resolve) => {
            requestTimer.value = setTimeout(() => resolve({ acknowledged: false, error: "ATLAS_CLOSE_REQUEST_TIMEOUT" }), 8_000)
          }),
        ]).finally(() => clearTimeout(requestTimer.value))
        const ended = await waitFor("normal application and backend termination", async () => {
          await observe(known, root)
          if (state.observerError) throw state.observerError
          const rows = await remaining(known)
          return state.exited && state.closed && rows.every((item) => item.terminated) ? rows : undefined
        }, 20_000)
        if (state.exited?.code !== 0 || state.exited.signal) throw new Error("ATLAS_NORMAL_CLOSE_EXIT_FAILED")
        const receipt = { status: "passed", generation: input.generation, action: "window.close via production preload API",
          request, mainExit: state.exited, processes: ended,
          backendHashes, database: { bytes: (await stat(path.join(input.profile, "data/orchestra/atlas-delivery.sqlite"))).size },
          protocolAssociations: { before: protocolBefore, after: await protocolFiles(input.profile),
            scope: "isolated XDG locations only; launcher installs no desktop entry; production registration call is unchanged" },
          scope: "observed process identities terminated; zombie states are reported as terminated, not claimed reaped" }
        await writeFile(`${output}-termination.json`, JSON.stringify(receipt, null, 2) + "\n")
        return receipt
      } catch (error) {
        await writeFile(`${output}-termination.json`, JSON.stringify({ status: "failed", generation: input.generation,
          reason: error instanceof Error ? error.message : String(error), processes: await remaining(known),
          protocolAssociations: { before: protocolBefore, after: await protocolFiles(input.profile) } }, null, 2) + "\n")
        await writeFile(`${output}-emergency.json`, JSON.stringify(await emergency(known), null, 2) + "\n")
        throw error
      } finally {
        clearInterval(observer.timer)
        await retainLogs()
      }
    }
    return { cdpURL, mainPID: root.pid, userData, close: (requestClose: () => Promise<unknown>) => closeState.promise ??= finish(requestClose) }
  } catch (error) {
    clearInterval(observer.timer)
    await writeFile(`${output}-startup-failure.json`, JSON.stringify({ status: "failed", reason: error instanceof Error ? error.message : String(error),
      cleanup: await emergency(known) }, null, 2) + "\n")
    await retainLogs()
    throw error
  }
}

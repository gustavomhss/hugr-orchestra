import { mkdirSync } from "node:fs"
import { join } from "node:path"
import type { Event } from "electron"
import { app } from "electron"
import {
  configureDesktopChromium,
  ensureLoopbackNoProxy,
  registerDesktopScheme,
  setDesktopIdentity,
  showDesktopStartupFailure,
  useEnvProxy,
} from "./desktop-bootstrap"
import { hasActivityCustody, sidecarMode } from "./desktop-startup"
import { applyDiskCacheCap } from "./disk-cache"
import { startMacOwnedWorker } from "./mac-owned-worker"
import { desktopEnv } from "./sidecar-env"

type DesktopLogger = ReturnType<typeof import("./logging").initLogging>
type StartupLog = { level: "log" | "warn"; args: [message: string, meta?: unknown] }
type EarlyLink = { type: "open-url"; url: string } | { type: "second-instance"; argv: string[] }

export type PreparedMacDesktop = {
  onboardingTestRoot: string | undefined
  logger?: DesktopLogger
  nativeReady?: Promise<void>
  worker?: Promise<ReturnType<typeof startMacOwnedWorker>>
  cancelWorker(reason: unknown): void
  closeWorker(): Promise<void>
  isQuitting(): boolean
  handoff(): EarlyLink[]
}

await startMacDesktop()

async function startMacDesktop() {
  const bootstrapStartedAt = Date.now()
  const cancellation = new AbortController()
  const queued: EarlyLink[] = []
  const workerLogs: StartupLog[] = []
  const state: {
    worker?: PreparedMacDesktop["worker"]
    closing?: Promise<void>
    logging?: Promise<DesktopLogger>
    logger?: DesktopLogger
  } = {}
  const recordWorkerLog = (level: StartupLog["level"], ...args: StartupLog["args"]) => {
    if (state.logger) state.logger[level](...args)
    else workerLogs.push({ level, args })
  }
  const workerLogger = {
    log: (...args: StartupLog["args"]) => recordWorkerLog("log", ...args),
    warn: (...args: StartupLog["args"]) => recordWorkerLog("warn", ...args),
  }
  const openURL = (event: Event, url: string) => {
    event.preventDefault()
    queued.push({ type: "open-url", url })
  }
  const secondInstance = (_event: Event, argv: string[]) => {
    queued.push({ type: "second-instance", argv })
  }
  const quit = () => app.quit()
  const closeWorker = async () => {
    cancellation.abort()
    const worker = await state.worker?.catch(() => undefined)
    await worker?.close()
  }
  const reportStartupError = async (message: string, details: Record<string, unknown>) => {
    await state.logging?.catch(() => undefined)
    const logging = await import("./logging").catch(() => undefined)
    logging?.write("main", message, details, "error")
  }
  const cleanupFailed = (error: unknown) => reportStartupError("Mac startup cleanup failed", { error })
  const beforeQuit = (event: Event) => {
    event.preventDefault()
    state.closing ??= closeWorker().catch(cleanupFailed).then(async () => {
      await state.logging?.catch(() => undefined)
      detach()
      app.quit()
    })
  }
  function detach() {
    app.removeListener("open-url", openURL)
    app.removeListener("second-instance", secondInstance)
    app.removeListener("before-quit", beforeQuit)
    process.removeListener("SIGINT", quit)
    process.removeListener("SIGTERM", quit)
  }

  try {
    // Keep the pre-ready settings and the instance lock in the entry's first tick.
    registerDesktopScheme()
    const onboardingTestRoot = setDesktopIdentity()
    applyDiskCacheCap(app.commandLine)
    configureDesktopChromium()
    if (!app.requestSingleInstanceLock()) {
      app.quit()
      return
    }

    app.on("open-url", openURL)
    app.on("second-instance", secondInstance)
    app.on("before-quit", beforeQuit)
    process.on("SIGINT", quit)
    process.on("SIGTERM", quit)

    const earlyOwned = app.isPackaged && process.platform === "darwin" &&
      sidecarMode(process.env.ORCHESTRA_SIDECAR) === "owned" && !hasActivityCustody(process.env)
    const nativeReady = earlyOwned ? app.whenReady().then(() => workerLogger.log("native app ready")) : undefined
    const userDataPath = app.getPath("userData")
    if (earlyOwned) {
      ensureLoopbackNoProxy()
      Object.assign(process.env, desktopEnv(userDataPath))
      // Construct synchronously before loading the runtime. The Worker starts verification
      // immediately and waits for the runtime to supply the authenticated Dock channel.
      state.worker = new Promise<ReturnType<typeof startMacOwnedWorker>>((resolve) => {
        const cwd = join(userDataPath, "global")
        mkdirSync(cwd, { recursive: true })
        resolve(startMacOwnedWorker({
          resourcesPath: process.resourcesPath,
          userDataPath,
          version: app.getVersion(),
          cwd,
        }, workerLogger, cancellation.signal))
        workerLogger.log("owned sidecar launch worker started", { bootstrapStartedAt, workerStartedAt: Date.now() })
      })
      void state.worker.catch(() => undefined)
      useEnvProxy(workerLogger)
      // Only launch milestones can queue here; the runtime handles child output after the Dock handoff.
      state.logging = import("./logging").then((logging) => {
        const logger = logging.initLogging(Boolean(onboardingTestRoot))
        state.logger = logger
        for (const entry of workerLogs.splice(0)) logger[entry.level](...entry.args)
        logging.initCrashReporter()
        return logger
      })
    }
    const [{ startDesktop }, logger] = await Promise.all([import("./index"), state.logging])
    if (state.closing) return
    startDesktop({
      onboardingTestRoot,
      logger,
      nativeReady,
      worker: state.worker,
      cancelWorker: (reason) => cancellation.abort(reason),
      closeWorker,
      isQuitting: () => state.closing !== undefined,
      handoff: () => {
        detach()
        return queued.splice(0)
      },
    })
  } catch (error) {
    if (state.closing) return
    await closeWorker().catch(cleanupFailed)
    if (state.closing) return
    detach()
    const reason = error instanceof Error ? error.message : String(error)
    await reportStartupError("desktop startup failed", { reason })
    await showDesktopStartupFailure(reason)
  }
}

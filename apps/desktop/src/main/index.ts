import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { getCACertificates, setDefaultCACertificates } from "node:tls"
import type { Event } from "electron"
import { app, BrowserWindow, dialog, ipcMain } from "electron"

import { Cause, Deferred, Effect, Exit, Fiber } from "effect"

import type { ServerReadyData } from "../preload/types"
import { checkAppExists, resolveAppPath } from "./apps"
import { forwardInitializationFailure } from "./initialization"
import { cleanupOldLogs, exportDebugLogs, initCrashReporter, initLogging, startNetLog, write as writeLog } from "./logging"
import {
  confirmFirstLaunchOnboarding,
  initializeOldLayoutEligibility,
  isFirstLaunchOnboardingPending,
  isOldLayoutEligible,
} from "./onboarding"
import {
  getDefaultServerUrl,
  loadDesktopShellEnv,
  setDefaultServerUrl,
  sidecarLaunchEnv,
} from "./server"
import { revealWindow, safeWebContentsURL } from "./window-state"
import { cleanupStoreFiles } from "./store-cleanup"
import { resolveOwnedCli, startBackgroundCli } from "./background-cli"
import type { startOwnedServe } from "./owned-serve"
import { startDockChannel } from "./dock-channel"
import { nativeT, setNativeTranslations } from "./native-translations"
import { applyDiskCacheCap } from "./disk-cache"
import { OmniBoot } from "./omni-boot"
import { OmniSmoke } from "./omni-smoke"
import { createDeepLinkDelivery } from "./deep-links"
import type { LiveDeliveryOwner } from "./live-delivery-owner-contract"
import type { LiveDeliveryConnection } from "./live-delivery-contract"
import { createStartupFence, hasActivityCustody, prioritizeOwnedStartup, sidecarMode } from "./desktop-startup"
import {
  configureDesktopChromium,
  ensureLoopbackNoProxy,
  registerDesktopScheme,
  setDesktopIdentity,
  showDesktopStartupFailure,
  useEnvProxy,
} from "./desktop-bootstrap"
import type { PreparedMacDesktop } from "./mac-bootstrap"
import { desktopEnv } from "./sidecar-env"

// Default: a desktop-owned `orchestra serve` V2 child; "1" uses the shared background daemon. See apps/desktop/README.md.
const SIDECAR_MODE = sidecarMode(process.env.ORCHESTRA_SIDECAR)
let logger: ReturnType<typeof initLogging>
let server: { stop: () => Promise<void> } | null = null
// Every caller of killSidecar awaits the same stop, so none returns while the server still holds its port and database.
let stopping: Promise<void> | undefined
const startup = {
  windowsRestored: false,
  windows: undefined as typeof import("./windows") | undefined,
  closing: false,
  failureCleanup: undefined as (() => Promise<void>) | undefined,
}

const deepLinks = createDeepLinkDelivery(process.argv, (target, urls) => {
  const win = BrowserWindow.getAllWindows().find((window) => window.webContents.id === target)
  if (win && !win.isDestroyed()) startup.windows?.sendDeepLinks(win, urls)
})

function useSystemCertificates() {
  try {
    setDefaultCACertificates([...new Set([...getCACertificates("default"), ...getCACertificates("system")])])
  } catch (error) {
    logger.warn("failed to load system certificates", error)
  }
}

function emitDeepLinks(urls: string[]) {
  if (urls.length === 0) return
  const win = startup.windows?.getLastFocusedWindow()
  deepLinks.enqueue(urls, win?.webContents.id)
}

async function killSidecar() {
  if (stopping) return stopping
  const current = server
  if (!current) return
  stopping = current.stop().finally(() => {
    if (server === current) server = null
    stopping = undefined
  })
  return stopping
}

const main = (prepared?: PreparedMacDesktop) => Effect.gen(function* () {
  const onboardingTestRoot = prepared ? prepared.onboardingTestRoot : setDesktopIdentity()
  initializeOldLayoutEligibility(app.getPath("userData"))
  logger = prepared?.logger ?? initLogging(Boolean(onboardingTestRoot))
  OmniBoot.setup()
  const custodyRequired = hasActivityCustody(process.env)
  const custody = custodyRequired ? yield* Effect.promise(async () => {
    const { loadActivityCustody } = await import("./activity-custody")
    return loadActivityCustody(app.isPackaged && SIDECAR_MODE === "owned" &&
      !app.commandLine.hasSwitch("no-sandbox") && process.env.ELECTRON_DISABLE_SANDBOX !== "1" &&
      (!app.commandLine.hasSwitch("ozone-platform") || app.commandLine.getSwitchValue("ozone-platform") === "wayland"))
  }) : undefined
  if (prepared?.isQuitting()) return
  if (custodyRequired && !custody) logger.warn("activity custody unavailable")
  if (custody) {
    app.commandLine.appendSwitch("ozone-platform", "wayland")
    process.env.GDK_BACKEND = "wayland"
  }
  // Crashpad can capture this process's memory when an Activity custody key is present.
  if (!custody && !prepared?.logger) initCrashReporter()

  if (!prepared) applyDiskCacheCap(app.commandLine)
  const wslServers = process.platform === "win32" ? yield* Effect.promise(async () => {
    const [{ readWslExpectedVersion }, { createWslServersController }, { spawnWslSidecar }] = await Promise.all([
      import("./cli-version"), import("./wsl/servers"), import("./wsl/sidecar"),
    ])
    const version = await readWslExpectedVersion(
      process.platform,
      app.isPackaged ? join(process.resourcesPath, "cli") : join(import.meta.dirname, "../../resources/cli"),
      app.getVersion(),
    )
    return createWslServersController(
      version,
      (distro) => {
        logger.log("spawning wsl sidecar", { distro })
        return spawnWslSidecar(distro, {
          onLine: (line) => logger.log("wsl sidecar", { distro, stream: line.stream, text: line.text }),
        })
      },
      { logger },
    )
  }) : undefined
  const stopSidecars = async () => {
    await killSidecar().finally(() => Promise.all([
      wslServers?.stopAll(), shutdown.dock?.close(), prepared?.closeWorker(),
    ]))
  }
  const shutdown = {
    runtimeStop: undefined as (() => Promise<void>) | undefined,
    promise: undefined as Promise<void> | undefined,
    live: undefined as LiveDeliveryOwner | undefined,
    liveJobs: new Set<Promise<void>>(),
    startup: createStartupFence(),
    dock: undefined as Awaited<ReturnType<typeof startDockChannel>> | undefined,
    done: false,
  }
  const closeStartup = () => Promise.all([
    shutdown.startup.close().catch((error: unknown) => logger.error("desktop startup cleanup failed", error)),
    server ? undefined : prepared?.closeWorker().catch((error: unknown) => logger.error("Mac startup cleanup failed", error)),
  ])
  if (prepared) startup.failureCleanup = async () => {
    await closeStartup()
    await stopSidecars()
  }
  // Every quit path lets the windows save unsaved work (at most 3 s) before the sidecars stop.
  const relaunch = () => {
    startup.windows?.setAppQuitting()
    app.relaunch()
    app.quit()
  }

  const earlyMacOwned = app.isPackaged && process.platform === "darwin" && SIDECAR_MODE === "owned"
  if (!earlyMacOwned) useSystemCertificates()

  if (!prepared?.worker) {
    ensureLoopbackNoProxy()
    useEnvProxy(logger)
  }
  if (!prepared) {
    configureDesktopChromium()
    if (!app.requestSingleInstanceLock()) {
      app.quit()
      return
    }
  }
  if (!prepared?.worker) Object.assign(process.env, desktopEnv(app.getPath("userData")))
  const traceDesktopStartup = process.platform === "darwin" && process.env.ORCHESTRA_DESKTOP_STARTUP_TRACE === "1"
  const useMacWorker = Boolean(prepared?.worker)
  if (!useMacWorker && traceDesktopStartup) logger.log("desktop shell environment started")
  const shellEnvReady = useMacWorker ? Promise.resolve(null) : loadDesktopShellEnv(app.getPath("userData")).then((environment) => {
    if (traceDesktopStartup) logger.log("desktop shell environment ready")
    return environment
  })

  const secondInstance = (argv: string[]) => {
    const urls = argv.filter((arg: string) => arg.startsWith("orchestra://"))
    if (urls.length) {
      logger.log("deep link received via second-instance", { urls })
      emitDeepLinks(urls)
    }
    const windows = startup.windows
    if (!windows) return
    const win = windows.getLastFocusedWindow() ?? BrowserWindow.getAllWindows().find(windows.isMainWindow)
    if (win) return revealWindow(win)
    // macOS keeps running with no window; reopen one so the launch (and any
    // queued deep link) lands somewhere. Before startup restores its windows,
    // startup will open them itself.
    if (startup.windowsRestored) windows.restoreMainWindows()
  }

  const openURL = (url: string) => {
    logger.log("deep link received via open-url", { url })
    emitDeepLinks([url])
  }
  app.on("second-instance", (_event: Event, argv: string[]) => secondInstance(argv))
  app.on("open-url", (event: Event, url: string) => {
    event.preventDefault()
    openURL(url)
  })
  app.on("browser-window-created", (_event, win) => {
    const id = win.webContents.id
    win.webContents.on("did-start-navigation", (_event, _url, _inPlace, mainFrame) => {
      if (mainFrame) deepLinks.pause(id)
    })
    win.on("closed", () => deepLinks.pause(id))
  })

  app.on("before-quit", (event) => {
    startup.windows?.setAppQuitting()
    if (shutdown.done) return
    event.preventDefault()
    if (shutdown.promise) return
    const completed = Promise.withResolvers<void>()
    shutdown.promise = completed.promise
    startup.closing = true
    const acquisitions = closeStartup()
    const flushWindows = () => startup.windows?.flushWindows() ?? Promise.resolve()
    const stopping = shutdown.live?.shutdown(flushWindows) ?? Promise.resolve().then(flushWindows)
    void stopping
      .catch((error: unknown) => logger.error("failed to flush Live and windows", error))
      .then(() => acquisitions)
      .then(() => Promise.allSettled([...shutdown.liveJobs]))
      .then(() =>
        Promise.all([
          stopSidecars().catch((error: unknown) => logger.error("failed to stop sidecars", error)),
          Promise.resolve()
            .then(() => shutdown.runtimeStop?.())
            .catch((error: unknown) => logger.error("failed to stop Linux runtime", error)),
        ]),
      )
      .then(() => {
        shutdown.done = true
        app.quit()
      })
      .then(completed.resolve, completed.reject)
    void shutdown.promise.catch((error: unknown) => logger.error("desktop shutdown failed", error))
  })

  app.on("will-quit", () => {
    startup.windows?.setAppQuitting()
    void shutdown.live?.shutdown().catch((error: unknown) => logger.error("Live fallback shutdown failed", error))
    void stopSidecars()
  })

  app.on("child-process-gone", (_event, details) => {
    writeLog("utility", "child process gone", { details }, "error")
  })

  app.on("render-process-gone", (_event, webContents, details) => {
    writeLog("window", "app render process gone", { url: safeWebContentsURL(webContents), details }, "error")
  })

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      // before-quit owns the order: flush the windows, then stop the sidecars.
      app.quit()
    })
  }

  const serverReady = Deferred.makeUnsafe<ServerReadyData, unknown>()

  const liveConnection = {
    epoch: {},
    pid: undefined as number | undefined,
    server: undefined as LiveDeliveryConnection["server"] | undefined,
  }
  const trackLive = (job: Promise<void>) => {
    const observed = job.catch((error: unknown) => logger.error("Live connection transition failed", error))
      .finally(() => shutdown.liveJobs.delete(observed))
    shutdown.liveJobs.add(observed)
  }
  const dockReady = Promise.withResolvers<void>()
  const dockRuntime: {
    rpc?: typeof import("./app-dock-rpc")
    workspace?: typeof import("./linux-workspace-rpc")
  } = {}
  app.once("before-quit", () => dockReady.resolve())
  // The lightweight entry keeps ownership until the runtime can handle quit and deep links.
  for (const link of prepared?.handoff() ?? []) {
    if (link.type === "second-instance") secondInstance(link.argv)
    else openURL(link.url)
  }

  function acquireOwnedSidecar() {
    logger.log("owned sidecar acquisition started")
    // The app's global reads (providers, models) name no directory, so the server boots a Location for its cwd. In the
    // home directory that Location watched the whole home and cost about three more seconds of startup; an empty
    // directory of the app's own boots fast and watches nothing.
    const cwd = join(app.getPath("userData"), "global")
    return shutdown.startup.acquire(async (signal) => {
      if (!useMacWorker) mkdirSync(cwd, { recursive: true })
      const dockChannel = shutdown.startup.acquire(() => startDockChannel({
          onMessage: (message, reply) => {
            void dockReady.promise.then(() => {
              if (shutdown.promise) return
              if (!dockRuntime.workspace?.LinuxWorkspaceRPC.handle(message, reply)) dockRuntime.rpc?.handleDockRPC(message, reply)
            }).catch((error: unknown) => logger.warn("failed to handle Dock startup message", error))
          },
          onClose: () =>
            void dockRuntime.workspace?.LinuxWorkspaceRPC.close().catch(() => writeLog("utility", "linux access cleanup failed", {}, "warn")),
        }), (channel) => {
          shutdown.dock = channel
          if (traceDesktopStartup) logger.log("owned Dock channel ready")
        }, (channel) => channel.close())
      void dockChannel.catch(() => undefined)
      const cancelWorker = () => prepared?.cancelWorker(signal.reason)
      if (useMacWorker) signal.addEventListener("abort", cancelWorker, { once: true })
      try {
        const worker = prepared?.worker ? await prepared.worker : undefined
        const normalPreparation = async () => {
          const environmentReady = earlyMacOwned
            ? sidecarLaunchEnv(app.getPath("userData"), shellEnvReady)
            : shellEnvReady.then(() => sidecarLaunchEnv(app.getPath("userData")))
          const [cli, env] = await Promise.allSettled([
            resolveOwnedCli(logger, () => shellEnvReady.then((shellEnv) => shellEnv?.XDG_STATE_HOME), signal),
            environmentReady.then((environment) => {
              if (traceDesktopStartup) logger.log("owned sidecar environment ready")
              return environment
            }),
          ])
          if (cli.status === "rejected") throw cli.reason
          if (env.status === "rejected") throw env.reason
          return { cli: cli.value, env: env.value }
        }
        const [preparation, dock, owned] = await Promise.allSettled([
          worker ? dockChannel.then((channel) => {
            worker.setDock(channel.env)
            return worker.ready
          }).then((firstLaunch) => ({
            cli: firstLaunch.cli,
            env: firstLaunch.env,
            shellPath: firstLaunch.shellPath,
            firstLaunch: {
              child: worker.child,
              port: firstLaunch.port,
              password: firstLaunch.password,
              startedAt: firstLaunch.startedAt,
              bootstrapSecret: firstLaunch.bootstrapSecret,
            },
          })) : normalPreparation(),
          dockChannel,
          import("./owned-serve"),
        ])
        if (preparation.status === "rejected") throw preparation.reason
        if (dock.status === "rejected") throw dock.reason
        if (owned.status === "rejected") throw owned.reason
        signal.throwIfAborted()
        const resources = preparation.value
        if ("shellPath" in resources && resources.shellPath) process.env.PATH = resources.shellPath
        const sidecarEnv: Record<string, string | undefined> = { ...resources.env, ...dock.value.env }
        const uid = process.getuid?.()
        const sidecar = await owned.value.startOwnedServe({
          firstLaunch: "firstLaunch" in resources ? resources.firstLaunch : undefined,
          logger,
          privateActivityApproval: app.isPackaged,
          ...(app.isPackaged && process.platform === "linux" && uid && process.geteuid?.() && custody &&
            sidecarEnv.ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES?.trim() ? {
              privateActivityHumanID: `desktop-local-uid-${uid}`,
              privateActivityOwnerID: `desktop-local-uid-${uid}`,
            } : {}),
          custody,
          custodyRequired,
          command: [resources.cli.path],
          expectedCliVersion: resources.cli.expectedVersion,
          env: sidecarEnv,
          cwd,
          write: (stream, message) =>
            writeLog("server", stream, { message }, stream === "stderr" ? "warn" : "info"),
          onSpawn: (pid) => {
            const epoch = {}
            liveConnection.epoch = epoch
            liveConnection.pid = pid
            const live = shutdown.live
            if (live) trackLive(live.invalidate().then(() => {
              if (liveConnection.epoch !== epoch || !liveConnection.server) return
              return live.setConnection({ mode: "owned", epoch, server: liveConnection.server })
            }))
            OmniSmoke.utilityStarted(pid)
          },
          onEvent: (name, data) => {
            if (name === "utility-exit" && (liveConnection.pid === undefined || data.utilityPID === liveConnection.pid)) {
              liveConnection.epoch = {}
              if (shutdown.live) trackLive(shutdown.live.invalidate())
            }
            OmniSmoke.event(name, data)
          },
        })
        worker?.adopt()
        const authenticated = sidecar.health.wait.then(() => logger.log("owned sidecar authenticated"))
        // A fast failure can precede app.whenReady and the normal renderer admission wait.
        void authenticated.catch(() => undefined)
        return { ...sidecar, health: { ...sidecar.health, wait: authenticated }, listener: {
          stop: () => sidecar.listener.stop().finally(() => worker?.close()),
        } }
      } catch (error) {
        await prepared?.closeWorker()
        throw error
      } finally {
        signal.removeEventListener("abort", cancelWorker)
      }
    }, (resource) => { server = { stop: () => resource.listener.stop() } }, (resource) => {
      // A late acquisition skips the normal health await below. Observe before stop aborts that startup.
      const health = resource.health.wait.catch(() => undefined)
      return resource.listener.stop().finally(() => health)
    })
  }

  const nativeReady = prepared?.nativeReady ?? app.whenReady().then(() => logger.log("native app ready"))
  // Give the verified Mac CLI, login shell and Dock callbacks a chance to finish before evaluating Desktop modules.
  // Once the child has started, its authenticated HTTP startup overlaps the remaining Electron work.
  const earlyOwned = earlyMacOwned ? acquireOwnedSidecar() : undefined
  if (earlyOwned) {
    const acquired = yield* Effect.promise(() => prioritizeOwnedStartup(earlyOwned, nativeReady))
    if (shutdown.promise) return
    if (!acquired && traceDesktopStartup) logger.log("desktop startup priority elapsed")
    // The sidecar imports system CAs in its own process. Set Electron's CAs before loading features that use HTTPS.
    useSystemCertificates()
  }
  if (traceDesktopStartup) logger.log("desktop feature imports started")

  const [
    ,
    windowRuntime,
    { createMenu },
    appDockRPC,
    linuxWorkspaceRPC,
    { registerWslIpcHandlers },
    { default: contextMenu },
    { setupAutoUpdater, showUpdaterDialog },
    { registerActivityArmIpc },
    { registerActivityAttestationIpc },
    { registerIpcHandlers },
    { registerLiveLoop },
    { registerLiveTray },
    { registerLiveOverlay },
    { createLiveDeliveryOwner },
    { exportLiveRecovery },
  ] = yield* Effect.promise(() => Promise.all([
    nativeReady,
    import("./windows"),
    import("./menu"),
    import("./app-dock-rpc"),
    import("./linux-workspace-rpc"),
    import("./wsl/ipc"),
    import("electron-context-menu"),
    import("./updater"),
    import("./activity-arm-ipc"),
    import("./activity-attestation-ipc"),
    import("./ipc"),
    import("./live-loop"),
    import("./live-tray"),
    import("./live-overlay"),
    import("./live-delivery-owner"),
    import("./live-recovery-export"),
  ]))
  if (shutdown.promise) return
  startup.windows = windowRuntime
  dockRuntime.rpc = appDockRPC
  dockRuntime.workspace = linuxWorkspaceRPC
  const {
    getLastFocusedWindow, isMainWindow, registerRendererProtocol, sendMenuCommand, setRelaunchHandler,
    setBackgroundColor, setDockIcon, restoreMainWindows,
  } = windowRuntime
  setRelaunchHandler(relaunch)

  contextMenu({ showSaveImageAs: true, showLookUpSelection: false, showSearchWithGoogle: false })
  app.setAsDefaultProtocolClient("orchestra")
  registerRendererProtocol()
  const liveOverlay = registerLiveOverlay()
  app.once("will-quit", liveOverlay.destroy)
  setDockIcon()
  // The About panel would show the inherited process name (APP_NAMES); it names the product instead. Its icon is
  // still the bundle's, until HuGR desktop icons exist.
  app.setAboutPanelOptions({ applicationName: nativeT("desktop.menu.app"), applicationVersion: app.getVersion() })
  const updater = setupAutoUpdater()
  const menuDeps = {
    trigger: (id: string) => {
      const win = getLastFocusedWindow()
      if (win) sendMenuCommand(win, id)
    },
    checkForUpdates: () => void showUpdaterDialog(updater, true),
    relaunch,
  }
  const liveOwner = createLiveDeliveryOwner({
    userData: app.getPath("userData"),
    deferStorage: earlyMacOwned,
    stopCapture: (reason): Promise<void> => liveLoop.stop(reason),
    exportData: (data, signal) => exportLiveRecovery(data, {
      signal,
      choose: async () => {
        const result = await dialog.showSaveDialog({
          defaultPath: "orchestra-live-recovery.json",
          filters: [{ name: "JSON", extensions: ["json"] }],
        })
        return result.canceled ? undefined : result.filePath
      },
    }),
  })
  const liveLoop = registerLiveLoop({
    overlay: liveOverlay,
    delivery: liveOwner,
    server: (signal?: AbortSignal) => liveOwner.connection(signal ?? new AbortController().signal).then((value) => value.server),
    logDirectory: join(app.getPath("userData"), "logs", "live"),
    openSettings: () => menuDeps.trigger("settings.open"),
  })
  shutdown.live = liveOwner
  app.once("will-quit", liveLoop.destroy)
  registerLiveTray({ loop: liveLoop })
  // Windows can end an OS session without waiting for renderer flushing. Keep those draft writes synchronous.
  const draftStorage = process.platform === "darwin" ? undefined : yield* Effect.promise(() => import("./draft-store"))
  if (shutdown.promise) return
  shutdown.runtimeStop = registerIpcHandlers({
    liveLoop,
    liveRecovery: liveOwner.recovery,
    createDraftStore: draftStorage?.createDesktopDraftStore,
    killSidecar: () => killSidecar(),
    relaunch,
    awaitInitialization: Effect.fnUntraced(
      function* () {
        logger.log("awaiting server ready")
        const res = yield* Deferred.await(serverReady)
        logger.log("server ready", { url: res.url })
        return res
      },
      (e) => Effect.runPromise(e),
    ),
    consumeInitialDeepLinks: (target) => deepLinks.consume(target),
    getDefaultServerUrl: () => getDefaultServerUrl(),
    setDefaultServerUrl: (url) => setDefaultServerUrl(url),
    isFirstLaunchOnboardingPending,
    confirmFirstLaunchOnboarding,
    isOldLayoutEligible,
    getDisplayBackend: async () => null,
    setDisplayBackend: async () => { throw new Error("Unsupported display backend setting") },
    checkAppExists: (appName) => checkAppExists(appName),
    resolveAppPath: async (appName) => resolveAppPath(appName),
    updater,
    showUpdater: () => showUpdaterDialog(updater, true),
    setBackgroundColor: (color) => setBackgroundColor(color),
    exportDebugLogs: () => exportDebugLogs(),
    recordFatalRendererError: (error) => writeLog("renderer", "fatal renderer error", { ...error }, "error"),
    setNativeTranslations: (bundle) => {
      if (setNativeTranslations(bundle)) createMenu(menuDeps)
    },
  }).stopLinuxRuntime
  registerWslIpcHandlers(wslServers)
  const activityArm = { owned: undefined as Awaited<ReturnType<typeof startOwnedServe>> | undefined }
  registerActivityArmIpc({
    ipcMain,
    BrowserWindow,
    dialog,
    rendererDevURL: undefined,
    getOwned: () => activityArm.owned,
  })
  registerActivityAttestationIpc({ ipcMain, BrowserWindow, dialog, rendererDevURL: undefined, getOwned: () => activityArm.owned })
  dockReady.resolve()

  const loadingTask = yield* Effect.gen(function* () {
    logger.log("sidecar connection started", { mode: SIDECAR_MODE })

    ensureLoopbackNoProxy()
    useEnvProxy(logger)

    if (SIDECAR_MODE === "shared") {
      logger.log("starting shared background sidecar")
      const sidecar = yield* Effect.promise(() => shutdown.startup.acquire(
        (signal) => shellEnvReady.then((shellEnv) => startBackgroundCli(logger, shellEnv?.XDG_STATE_HOME, signal)),
        () => {},
        // This daemon is shared and deliberately outlives this desktop. Only its startup request is joined.
        async () => {},
      ))
      yield* Effect.promise(() => liveOwner.setConnection({
        mode: "shared", epoch: liveConnection.epoch,
        server: { url: sidecar.url, username: sidecar.username, password: sidecar.password },
      }))
      yield* Deferred.succeed(serverReady, {
        url: sidecar.url,
        username: sidecar.username,
        password: sidecar.password,
        healthChecked: false,
      })

      if (wslServers) {
        void wslServers.initialize().catch((error) => logger.error("wsl server initialization failed", error))
      }

      logger.log("loading task finished")
      return
    }

    const owned = yield* Effect.promise(() => earlyOwned ?? acquireOwnedSidecar())

    if (wslServers) {
      void wslServers.initialize().catch((error) => logger.error("wsl server initialization failed", error))
    }

    const liveServer = { url: owned.url, username: owned.username, password: owned.password }
    // A server that failed or retired before renderer admission cannot publish a previously checked connection.
    yield* Effect.tryPromise({
      try: async () => {
        await owned.health.wait
        if (!owned.health.initialChildCurrent()) throw new Error("Owned server exited before Desktop initialization")
        const epoch = liveConnection.epoch
        await liveOwner.setConnection({ mode: "owned", epoch, server: liveServer })
        if (liveConnection.epoch !== epoch || !owned.health.initialChildCurrent())
          throw new Error("Owned server changed during Desktop initialization")
      },
      catch: (e) => (e instanceof Error ? e : new Error(String(e))),
    }).pipe(Effect.tapError((e) => Effect.sync(() => logger.error("owned serve health check failed", e.message))))
    if (app.isPackaged) activityArm.owned = owned
    liveConnection.server = liveServer
    yield* Deferred.succeed(serverReady, {
      url: owned.url,
      username: owned.username,
      password: owned.password,
      healthChecked: true,
    })
    yield* Effect.promise(() => OmniBoot.report({ url: owned.url, username: owned.username, password: owned.password }, logger))
    logger.log("loading task finished")
  }).pipe(forwardInitializationFailure(serverReady), Effect.forkChild)

  app.on("window-all-closed", () => {
    if (process.platform === "darwin") return
    app.quit()
  })
  app.on("activate", () => {
    const open = BrowserWindow.getAllWindows().filter(isMainWindow)
    if (open.length === 0) return void restoreMainWindows()
    // Electron tells AppKit not to reopen when no window is visible, so a dock
    // click with every window minimized would otherwise do nothing.
    if (open.every((win) => win.isMinimized())) revealWindow(getLastFocusedWindow() ?? open[0])
  })

  // The renderer shows its splash and waits for the sidecar through awaitInitialization.
  const windows = restoreMainWindows()
  startup.windowsRestored = true
  if (windows.length) createMenu(menuDeps)
  // Start maintenance only after the first window can paint. Store cleanup re-checks files changed by the renderer.
  const afterFirstShow = () => {
    void startNetLog().catch((error) => logger.warn("failed to start net log", error))
    void cleanupOldLogs().catch((error: unknown) => logger.warn("failed to clean old logs", error))
    void cleanupStoreFiles(app.getPath("userData"))
      .then((result) => {
        if (result.deleted.length === 0) return
        logger.log("cleaned scoped store files", { count: result.deleted.length, scanned: result.scanned })
      })
      .catch((error) => logger.warn("failed to clean scoped store files", error))
    void updater.start()
    const updateTimer = setInterval(() => void updater.check(), 10 * 60 * 1000)
    updateTimer.unref()
    app.once("will-quit", () => clearInterval(updateTimer))
  }
  const startMaintenance = () => {
    if (!earlyMacOwned) return afterFirstShow()
    // The macOS splash can paint while Bun is still loading the server graph.
    // Keep update checks and store maintenance off that interval.
    void Effect.runPromise(Fiber.await(loadingTask)).then(() => {
      if (!shutdown.promise) afterFirstShow()
    })
  }
  const first = windows[0]
  if (!first || (process.platform === "linux" && first.isVisible())) startMaintenance()
  else if (process.platform === "linux") first.once("show", startMaintenance)
  else first.once("ready-to-show", startMaintenance)

  // Returning would interrupt the sidecar boot, which is a child fiber of this one.
  yield* Fiber.await(loadingTask)
})

export function startDesktop(prepared?: PreparedMacDesktop) {
  if (!prepared) registerDesktopScheme()
  Effect.runFork(main(prepared)).addObserver((exit) => {
    if (Exit.isSuccess(exit)) return
    const reason = Cause.pretty(exit.cause)
    writeLog("main", "desktop startup failed", { reason }, "error")
    // A window is already up: the initialization deferred carries the failure to the renderer.
    if (startup.windows && BrowserWindow.getAllWindows().some(startup.windows.isMainWindow)) return
    if (startup.closing || prepared?.isQuitting()) return
    // app.exit bypasses before-quit, so a fatal startup error must join the early Worker first.
    const cleanup = startup.failureCleanup?.() ?? prepared?.closeWorker()
    void Promise.resolve(cleanup).catch((error: unknown) => {
      writeLog("main", "desktop startup cleanup failed", { error }, "error")
    }).then(() => {
      if (!startup.closing && !prepared?.isQuitting()) return showDesktopStartupFailure(reason)
    })
  })
}

if (process.platform !== "darwin") startDesktop()

import { randomUUID } from "node:crypto"
import { mkdirSync, rmSync } from "node:fs"
import http from "node:http"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { getCACertificates, setDefaultCACertificates } from "node:tls"
import type { Event } from "electron"
import { app, BrowserWindow, dialog, ipcMain, protocol } from "electron"

import { Cause, Deferred, Effect, Exit, Fiber } from "effect"

import type { ServerReadyData } from "../preload/types"
import { checkAppExists, resolveAppPath } from "./apps"
import { CHANNEL } from "./constants"
import { forwardInitializationFailure } from "./initialization"
import { cleanupOldLogs, exportDebugLogs, initCrashReporter, initLogging, startNetLog, write } from "./logging"
import { existingAppState } from "./install-state"
import { applyDesktopEnv, loadDesktopShellEnv, sidecarLaunchEnv } from "./server"
import { revealWindow, safeWebContentsURL } from "./window-state"
import { cleanupStoreFiles } from "./store-cleanup"
import { existingBackgroundCli, resolveOwnedCli, startBackgroundCli } from "./background-cli"
import type { startOwnedServe } from "./owned-serve"
import { startDockChannel } from "./dock-channel"
import { nativeT, setNativeTranslations } from "./native-translations"
import { applyDiskCacheCap } from "./disk-cache"
import { startupFailureDialog } from "./startup-failure"
import { OmniBoot } from "./omni-boot"
import { OmniSmoke } from "./omni-smoke"
import { createDeepLinkDelivery } from "./deep-links"
import type { LiveDeliveryOwner } from "./live-delivery-owner-contract"
import type { LiveDeliveryConnection } from "./live-delivery-contract"
import {
  createMacLaunchHandoff, createShutdownRequest, createStartupFence, ensureLoopbackNoProxy, hasActivityCustody, prioritizeOwnedStartup, sidecarMode,
} from "./desktop-startup"
import { rendererProtocol } from "./renderer-origin"

// These process names keep their inherited values: Electron names the macOS Keychain item that encrypts saved browser
// data "<name> Safe Storage", so renaming them would sign the MCP Dock out of every site. Menus, window titles and
// dialogs name "HuGR Orchestra" through the desktop.menu.* translations instead.
const APP_NAMES: Record<string, string> = {
  dev: "HuGR Orchestra Dev",
  beta: "HuGR Orchestra Beta",
  prod: "HuGR Orchestra",
}
const APP_IDS: Record<string, string> = {
  dev: "ai.hugr.orchestra.dev",
  beta: "ai.hugr.orchestra.beta",
  prod: "ai.hugr.orchestra",
}
// Deliberately honored in packaged builds: the hosted packaged omni smoke (test/omni-smoke/fixtures.ts) launches the
// packaged app with it to get an isolated, onboarded profile. It only redirects state to a temp dir and an in-memory DB.
const TEST_ONBOARDING = process.env.ORCHESTRA_TEST_ONBOARDING === "1"
// The default tries an owned server first. Explicit mode choices never switch modes.
const SIDECAR_MODE = sidecarMode(process.env.ORCHESTRA_SIDECAR)
const jsCallStackFeature = "DocumentPolicyIncludeJSCallStacksInCrashReports"

// Electron requires the privileged scheme before app.ready. The window runtime
// registers the handler later, once the app and owned-server acquisition are ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: rendererProtocol,
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
])

let logger: ReturnType<typeof initLogging>
let server: { stop: () => Promise<void> } | null = null
// Every caller of killSidecar awaits the same stop, so none returns while the server still holds its port and database.
let stopping: Promise<void> | undefined
const startup = {
  windowsRestored: false, windows: undefined as typeof import("./windows") | undefined,
  fatalExit: () => app.exit(1),
}

const deepLinks = createDeepLinkDelivery(process.argv, (target, delivery) => {
  const win = BrowserWindow.getAllWindows().find((window) => window.webContents.id === target)
  return !!win && startup.windows?.sendDeepLinks(win, delivery) === true
})

function useEnvProxy() {
  try {
    // Electron 41.2 runs Node 24.14.1; latest @types/node@24 is 24.12.2.
    const proxy = http as typeof http & { setGlobalProxyFromEnv(): void }
    proxy.setGlobalProxyFromEnv()
  } catch (error) {
    logger.warn("failed to load proxy environment", error)
  }
}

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
  const rejected = deepLinks.enqueue(urls, win?.webContents.id)
  if (rejected) logger.warn("Deep links rejected by admission limits", { count: rejected })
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

const earlyMacOwned = app.isPackaged && process.platform === "darwin" && SIDECAR_MODE === "owned"
const macLaunch = earlyMacOwned && !hasActivityCustody(process.env) ? createMacLaunchHandoff() : undefined

const main = Effect.gen(function* () {
  // on macOS apps run in `/` which can cause issues with ripgrep
  try {
    process.chdir(homedir())
  } catch {}

  process.env.ORCHESTRA_DISABLE_EMBEDDED_WEB_UI = "true"

  const appId = app.isPackaged ? APP_IDS[CHANNEL] : "ai.hugr.orchestra.dev"
  const onboardingTestRoot = ((): string | undefined => {
    if (!TEST_ONBOARDING) return

    const root = join(tmpdir(), `orchestra-onboarding-${randomUUID()}`)
    rmSync(root, { recursive: true, force: true })
    ;["data", "config", "cache", "state", "desktop", "session"].forEach((dir) =>
      mkdirSync(join(root, dir), { recursive: true }),
    )
    process.env.ORCHESTRA_DB = ":memory:"
    process.env.ORCHESTRA_INHERIT_CREDENTIALS = "0"
    process.env.XDG_DATA_HOME = join(root, "data")
    process.env.XDG_CONFIG_HOME = join(root, "config")
    process.env.XDG_CACHE_HOME = join(root, "cache")
    process.env.XDG_STATE_HOME = join(root, "state")
    return root
  })()
  app.setName(app.isPackaged ? APP_NAMES[CHANNEL] : "HuGR Orchestra Dev")
  app.setAppUserModelId(appId)
  app.setPath(
    "userData",
    onboardingTestRoot ? join(onboardingTestRoot, "desktop") : join(app.getPath("appData"), appId),
  )
  if (onboardingTestRoot) {
    app.setPath("appData", join(onboardingTestRoot, "config"))
    app.setPath("sessionData", join(onboardingTestRoot, "session"))
  }
  // Capture the install state before logging, Chromium or the sidecar can create profile files.
  const previousInstall = existingAppState(app.getPath("userData"))
  logger = initLogging()
  if (deepLinks.initialRejected) logger.warn("Initial deep links rejected by admission limits", { count: deepLinks.initialRejected })
  logger.log("app starting", {
    version: app.getVersion(),
    packaged: app.isPackaged,
    onboardingTest: Boolean(onboardingTestRoot),
  })
  OmniBoot.setup()
  const custodyRequired = hasActivityCustody(process.env)
  const custody = custodyRequired ? yield* Effect.promise(async () => {
    const { loadActivityCustody } = await import("./activity-custody")
    return loadActivityCustody(app.isPackaged && SIDECAR_MODE === "owned" &&
      !app.commandLine.hasSwitch("no-sandbox") && process.env.ELECTRON_DISABLE_SANDBOX !== "1" &&
      (!app.commandLine.hasSwitch("ozone-platform") || app.commandLine.getSwitchValue("ozone-platform") === "wayland"))
  }) : undefined
  if (custodyRequired && !custody) logger.warn("activity custody unavailable")
  if (custody) {
    app.commandLine.appendSwitch("ozone-platform", "wayland")
    process.env.GDK_BACKEND = "wayland"
  }
  // Crashpad can capture this process's memory when an Activity custody key is present.
  if (!custody && !macLaunch) initCrashReporter()

  applyDiskCacheCap(app.commandLine)
  const wslServers = process.platform === "win32" ? yield* Effect.promise(async () => {
    const [{ readWslExpectedVersion }, { createWslServersController }, { spawnWslSidecar }] = await Promise.all([
      import("./cli-version"), import("./wsl/servers"), import("./wsl/sidecar"),
    ])
    const version = await readWslExpectedVersion(
      process.platform,
      app.isPackaged ? join(process.resourcesPath, "cli") : join(app.getAppPath(), "resources/cli"),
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
    await killSidecar().finally(async () => {
      const results = await Promise.allSettled([wslServers?.stopAll(), shutdown.dock?.close()])
      for (const result of results) if (result.status === "rejected") logger.error("failed to stop sidecar resource", result.reason)
    })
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
  // Every quit path lets the windows save unsaved work (at most 3 s) before the sidecars stop.
  const relaunch = () => {
    startup.windows?.setAppQuitting()
    app.relaunch()
    app.quit()
  }

  if (!earlyMacOwned) useSystemCertificates()

  ensureLoopbackNoProxy()
  useEnvProxy()
  app.commandLine.appendSwitch("proxy-bypass-list", "<-loopback>")
  const features = app.commandLine.getSwitchValue("enable-features")
  // The live seat's system audio is display-media loopback; on macOS Chromium serves it only through the Core Audio
  // tap feature, and without it the loopback track ends as soon as it starts.
  const ownFeatures = `${jsCallStackFeature},MacCatapLoopbackAudioForScreenShare`
  app.commandLine.appendSwitch("enable-features", features ? `${ownFeatures},${features}` : ownFeatures)
  if (!app.isPackaged && !app.commandLine.hasSwitch("remote-debugging-port"))
    app.commandLine.appendSwitch("remote-debugging-port", "9222")

  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }

  applyDesktopEnv(app.getPath("userData"))
  const traceDesktopStartup = process.platform === "darwin" && process.env.ORCHESTRA_DESKTOP_STARTUP_TRACE === "1"
  if (traceDesktopStartup) logger.log("desktop shell environment started")
  const shellEnvReady = loadDesktopShellEnv(app.getPath("userData")).then((environment) => {
    if (traceDesktopStartup) logger.log("desktop shell environment ready")
    return environment
  })

  // Run synchronous Crashpad initialization while the login shell is already executing.
  if (macLaunch) initCrashReporter()

  app.on("second-instance", (_event: Event, argv: string[]) => {
    const urls = argv.filter((arg: string) => arg.startsWith("orchestra://"))
    if (urls.length) {
      logger.log("deep link received via second-instance", { count: urls.length })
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
  })

  app.on("open-url", (event: Event, url: string) => {
    event.preventDefault()
    logger.log("deep link received via open-url")
    emitDeepLinks([url])
  })
  app.on("browser-window-created", (_event, win) => {
    const id = win.webContents.id
    win.webContents.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
      if (mainFrame && !inPlace) deepLinks.pause(id)
    })
    win.webContents.on("render-process-gone", () => deepLinks.pause(id))
    win.on("closed", () => deepLinks.pause(id))
  })

  const requestShutdown = createShutdownRequest(shutdown, async () => {
    const acquisitions = shutdown.startup.close()
      .catch((error: unknown) => logger.error("desktop startup cleanup failed", error))
    const flushWindows = () => startup.windows?.flushWindows() ?? Promise.resolve()
    try {
      await (shutdown.live?.shutdown(flushWindows) ?? Promise.resolve().then(flushWindows))
    } catch (error) {
      logger.error("failed to flush Live and windows", error)
    }
    await acquisitions
    await Promise.allSettled([...shutdown.liveJobs])
    await Promise.all([
      stopSidecars().catch((error: unknown) => logger.error("failed to stop sidecars", error)),
      Promise.resolve()
        .then(() => shutdown.runtimeStop?.())
        .catch((error: unknown) => logger.error("failed to stop Linux runtime", error)),
    ])
  }, (code) => code === 1 ? app.exit(1) : app.quit(), (error) => logger.error("desktop shutdown failed", error))
  startup.fatalExit = () => {
    startup.windows?.setAppQuitting()
    void requestShutdown(1)
  }
  app.on("before-quit", (event) => {
    macLaunch?.release()
    startup.windows?.setAppQuitting()
    if (shutdown.done) return
    event.preventDefault()
    void requestShutdown(0)
  })

  app.on("will-quit", () => {
    startup.windows?.setAppQuitting()
    if (shutdown.promise) return
    void shutdown.live?.shutdown().catch((error: unknown) => logger.error("Live fallback shutdown failed", error))
    void stopSidecars()
  })

  app.on("child-process-gone", (_event, details) => {
    write("utility", "child process gone", { details }, "error")
  })

  app.on("render-process-gone", (_event, webContents, details) => {
    write("window", "app render process gone", { url: safeWebContentsURL(webContents), details }, "error")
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

  function acquireOwnedSidecar() {
    logger.log("owned sidecar acquisition started")
    // The app's global reads (providers, models) name no directory, so the server boots a Location for its cwd. In the
    // home directory that Location watched the whole home and cost about three more seconds of startup; an empty
    // directory of the app's own boots fast and watches nothing.
    const cwd = join(app.getPath("userData"), "global")
    return shutdown.startup.acquire(async (signal) => {
      mkdirSync(cwd, { recursive: true })
      const environmentReady = earlyMacOwned
        ? sidecarLaunchEnv(app.getPath("userData"), shellEnvReady)
        : shellEnvReady.then(() => sidecarLaunchEnv(app.getPath("userData")))
      const [cli, env, dock, owned] = await Promise.allSettled([
        resolveOwnedCli(logger, () => shellEnvReady.then((shellEnv) => shellEnv?.XDG_STATE_HOME), signal),
        environmentReady.then((environment) => {
          if (traceDesktopStartup) logger.log("owned sidecar environment ready")
          return environment
        }),
        shutdown.startup.acquire(() => startDockChannel({
          onMessage: (message, reply) => {
            void dockReady.promise.then(() => {
              if (shutdown.promise) return
              if (!dockRuntime.workspace?.LinuxWorkspaceRPC.handle(message, reply)) dockRuntime.rpc?.handleDockRPC(message, reply)
            }).catch((error: unknown) => logger.warn("failed to handle Dock startup message", error))
          },
          onClose: () =>
            void dockRuntime.workspace?.LinuxWorkspaceRPC.close().catch(() => write("utility", "linux access cleanup failed", {}, "warn")),
        }), (channel) => {
          shutdown.dock = channel
          if (traceDesktopStartup) logger.log("owned Dock channel ready")
        }, (channel) => channel.close()),
        import("./owned-serve"),
      ])
      if (cli.status === "rejected") throw cli.reason
      if (env.status === "rejected") throw env.reason
      if (dock.status === "rejected") throw dock.reason
      if (owned.status === "rejected") throw owned.reason
      signal.throwIfAborted()
      const sidecarEnv: Record<string, string | undefined> = { ...env.value, ...dock.value.env }
      const uid = process.getuid?.()
      const sidecar = await owned.value.startOwnedServe({
        logger,
        privateActivityApproval: app.isPackaged,
        ...(app.isPackaged && process.platform === "linux" && uid && process.geteuid?.() && custody &&
          sidecarEnv.ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES?.trim() ? {
            privateActivityHumanID: `desktop-local-uid-${uid}`,
            privateActivityOwnerID: `desktop-local-uid-${uid}`,
          } : {}),
        custody,
        custodyRequired,
        command: [cli.value.path],
        expectedCliVersion: cli.value.expectedVersion,
        env: sidecarEnv,
        cwd,
        write: (stream, message) =>
          write("server", stream, { message }, stream === "stderr" ? "warn" : "info"),
        onSpawn: (pid) => {
          // DesktopOmni returns the handle before the native supervisor starts the process.
          macLaunch?.release()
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
      const authenticated = sidecar.health.wait.then(() => logger.log("owned sidecar authenticated"))
      // A fast failure can precede app.whenReady and the normal renderer admission wait.
      void authenticated.catch(() => macLaunch?.release())
      const expectedVersion = cli.value.expectedVersion
      const recover = async (error: unknown) => {
        if (!(error instanceof owned.value.SessionOwnerLiveError) || !earlyMacOwned || custodyRequired ||
          process.env.ORCHESTRA_SIDECAR !== undefined || !expectedVersion ||
          sidecarEnv.ORCHESTRA_DB !== process.env.ORCHESTRA_DB || sidecarEnv.XDG_DATA_HOME !== process.env.XDG_DATA_HOME ||
          sidecarEnv.HOME !== process.env.HOME) throw error
        await sidecar.listener.stop()
        const shell = await shellEnvReady
        const connection = await shutdown.startup.acquire(async (pending) => {
          const shared = await existingBackgroundCli(cli.value.path, logger, shell?.XDG_STATE_HOME, pending)
          if (!shared || !await owned.value.probeOwnedServeHealth(
            Number(new URL(shared.url).port), shared.password, pending, expectedVersion,
          )) throw error
          return shared
        }, () => {}, async () => {})
        logger.log("using the registered CLI server after session ownership conflict")
        return connection
      }
      return { ...sidecar, recover, health: { ...sidecar.health, wait: authenticated } }
    }, (resource) => { server = { stop: () => resource.listener.stop() } }, (resource) => {
      // A late acquisition skips the normal health await below. Observe before stop aborts that startup.
      const health = resource.health.wait.catch(() => undefined)
      return resource.listener.stop().finally(() => health)
    })
  }

  const nativeReady = app.whenReady().then(() => logger.log("native app ready"))
  // Give the verified Mac CLI, login shell and Dock callbacks a chance to finish before evaluating Desktop modules.
  // Once the child has started, its authenticated HTTP startup overlaps the remaining Electron work.
  const earlyOwned = earlyMacOwned ? acquireOwnedSidecar() : undefined
  if (earlyOwned) {
    if (macLaunch) {
      void earlyOwned.catch(macLaunch.release)
      yield* Effect.promise(() => macLaunch.released)
    }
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
    { initializeOldLayoutEligibility, confirmFirstLaunchOnboarding, isFirstLaunchOnboardingPending, isOldLayoutEligible },
    { getDefaultServerUrl, setDefaultServerUrl },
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
    import("./onboarding"),
    import("./store"),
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
  initializeOldLayoutEligibility(previousInstall)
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
  registerLiveTray({
    loop: liveLoop,
    open: (url) => {
      const win = getLastFocusedWindow()
      if (!win) return
      revealWindow(win)
      emitDeepLinks([url])
    },
  })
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
    acknowledgeDeepLinks: (target, id) => deepLinks.acknowledge(target, id),
    getDefaultServerUrl,
    setDefaultServerUrl,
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
    recordFatalRendererError: (error) => write("renderer", "fatal renderer error", { ...error }, "error"),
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
    useEnvProxy()

    const owned = SIDECAR_MODE === "shared" ? undefined : yield* Effect.promise(() => earlyOwned ?? acquireOwnedSidecar())
    const recovered = owned && (yield* Effect.tryPromise({
      try: () => owned.health.wait.then(() => undefined, owned.recover),
      catch: (e) => (e instanceof Error ? e : new Error(String(e))),
    }))
    if (!owned || recovered) {
      const sidecar = recovered ?? (yield* Effect.promise(() => shutdown.startup.acquire(
        (signal) => shellEnvReady.then((shellEnv) => startBackgroundCli(logger, shellEnv?.XDG_STATE_HOME, signal)),
        () => {},
        // This daemon is shared and deliberately outlives this desktop. Only its startup request is joined.
        async () => {},
      )))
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

    if (wslServers) {
      void wslServers.initialize().catch((error) => logger.error("wsl server initialization failed", error))
    }

    const liveServer = { url: owned.url, username: owned.username, password: owned.password }
    // A server that failed or retired before renderer admission cannot publish a previously checked connection.
    yield* Effect.tryPromise({
      try: async () => {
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

// A failure before any window exists would otherwise leave a process with nothing on screen.
Effect.runFork(main).addObserver((exit) => {
  macLaunch?.release()
  if (Exit.isSuccess(exit)) return
  const reason = Cause.pretty(exit.cause)
  // A window already up receives the failure through its initialization deferred.
  const visible = startup.windows && BrowserWindow.getAllWindows().some(startup.windows.isMainWindow)
  try {
    write("main", "desktop startup failed", { reason }, "error")
    if (visible) return
    const failure = startupFailureDialog(reason, join(app.getPath("userData"), "logs"))
    dialog.showErrorBox(failure.title, failure.message)
  } finally {
    if (!visible) startup.fatalExit()
  }
})

// The main fiber owns the full boot. Only this bounded signal is observed by the Electron entry.
export const launchHandoff = macLaunch?.released

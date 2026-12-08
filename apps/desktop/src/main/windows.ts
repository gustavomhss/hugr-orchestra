import windowState from "electron-window-state"
import { resolveThemeVariant } from "@orchestra/ui/theme/resolve"
import type { DesktopTheme } from "@orchestra/ui/theme/types"
import type { NativeTitlebarFrame } from "@orchestra/app/native-titlebar"
import type { DeepLinkDelivery } from "@orchestra/app/deep-link-admission"
import oc2ThemeJson from "@orchestra/ui/theme/oc-2"
import { randomUUID } from "node:crypto"
import { rmSync } from "node:fs"
import { app, BrowserWindow, dialog, net, nativeImage, nativeTheme, protocol, session, shell, type Rectangle } from "electron"
import { isAbsolute, join, relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import type { TitlebarTheme } from "../preload/types"
import { exportDebugLogs, write as writeLog } from "./logging"
import { isLaunchableTarget } from "./ipc-validate"
import { getStore, removeStoreFile } from "./store"
import { PINCH_ZOOM_ENABLED_KEY, WINDOW_IDS_KEY } from "./store-keys"
import { createUnresponsiveSampler } from "./unresponsive"
import { nativeT } from "./native-translations"
import { createWindowRegistry } from "./window-registry"
import { safeWindowURL } from "./window-state"
import { resolveExternalURL, resolveLocalFilePath } from "./external-url"
import { registerAppDockWindow } from "./app-dock-rpc"
import { requireTitlebarFrame, titlebarFramePosition } from "./titlebar-frame"
import { registerRendererPermissions } from "./window-permissions"
import { createWindowFlusher } from "./window-flush"
import {
  isRendererOrigin,
  rendererDevFilter,
  rendererDevUrl,
  rendererDocumentHeaders,
  rendererHost,
  rendererProtocol,
  withRendererDocumentHeaders,
} from "./renderer-origin"

const out = join(app.getAppPath(), "out")
const rendererRoot = join(out, "renderer")
const oc2Theme = oc2ThemeJson as DesktopTheme
const oc2Background = {
  light: resolveThemeVariant(oc2Theme.light, false)["background-base"],
  dark: resolveThemeVariant(oc2Theme.dark, true)["background-base"],
}

export function sendMenuCommand(win: BrowserWindow, id: string) {
  win.webContents.send("menu-command", id)
}

export function sendDeepLinks(win: BrowserWindow, delivery: DeepLinkDelivery) {
  if (!isMainWindow(win) || win.isDestroyed() || win.webContents.isDestroyed() || win.webContents.isCrashed()) return false
  if (!isRendererOrigin(safeWindowURL(win), rendererDevUrl(app.isPackaged, process.env.ELECTRON_RENDERER_URL))) return false
  try {
    win.webContents.send("deep-link", delivery)
    return true
  } catch {
    // A renderer may disappear between the readiness check and IPC send.
    return false
  }
}

let backgroundColor: string | undefined
let relaunchHandler = () => {
  setAppQuitting()
  app.relaunch()
  app.exit(0)
}
const titlebarThemes = new WeakMap<BrowserWindow, Partial<TitlebarTheme>>()
const titlebarFrames = new WeakMap<BrowserWindow, NativeTitlebarFrame>()
const pinchZoomEnabled = new WeakMap<BrowserWindow, boolean>()
const windowIDs = new WeakMap<BrowserWindow, string>()
const registry = createWindowRegistry<BrowserWindow>({
  read: () => getStore().get(WINDOW_IDS_KEY),
  write: (ids) => getStore().set(WINDOW_IDS_KEY, ids),
  cleanup: (id) => {
    rmSync(join(app.getPath("userData"), windowStateFile(id)), { force: true })
    removeStoreFile(windowDataFile(id))
  },
})
const titlebarHeight = 40
const maxZoomLevel = 10
const minZoomLevel = 0.2
const flusher = createWindowFlusher<BrowserWindow>()

export function setRelaunchHandler(handler: () => void) {
  relaunchHandler = handler
}

export function setAppQuitting(quitting = true) {
  registry.setQuitting(quitting)
}

export function setBackgroundColor(color: string) {
  backgroundColor = color
  BrowserWindow.getAllWindows().filter(isMainWindow).forEach((win) => {
    win.setBackgroundColor(color)
    if (process.platform === "darwin") win.invalidateShadow()
  })
}

export function getBackgroundColor(): string | undefined {
  return backgroundColor
}

export function iconsDir() {
  return app.isPackaged ? join(process.resourcesPath, "icons") : join(app.getAppPath(), "resources/icons")
}

function iconPath() {
  const ext = process.platform === "win32" ? "ico" : "png"
  return join(iconsDir(), `icon.${ext}`)
}

function tone() {
  return nativeTheme.shouldUseDarkColors ? "dark" : "light"
}

function defaultBackgroundColor() {
  return oc2Background[tone()]
}

function overlay(theme: Partial<TitlebarTheme> = {}, zoom = 1) {
  const mode = theme.mode ?? tone()
  return {
    color: "#00000000",
    symbolColor: mode === "dark" ? "white" : "black",
    height: Math.max(titlebarHeight, Math.round(titlebarHeight * zoom)),
  }
}

export function setTitlebar(win: BrowserWindow, theme: Partial<TitlebarTheme> = {}) {
  titlebarThemes.set(win, theme)
  // macOS draws the window frame hairline and shadow using the NSWindow
  // appearance, which follows nativeTheme rather than the rendered content.
  // Align it with the app theme so a light app on a dark system does not get
  // the dark-appearance border and shadow. A "system" scheme must map to
  // "system" (not the resolved mode) or prefers-color-scheme stops tracking
  // OS appearance changes in the renderer.
  if (process.platform === "darwin") nativeTheme.themeSource = theme.scheme ?? theme.mode ?? "system"
  updateTitlebar(win)
}

export function updateTitlebar(win: BrowserWindow) {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return
  if (process.platform === "darwin") {
    if (win.isFullScreen()) return
    win.setWindowButtonPosition(titlebarFramePosition(titlebarFrames.get(win), win.webContents.getZoomFactor()))
    return
  }
  if (process.platform !== "win32") return
  win.setTitleBarOverlay(overlay(titlebarThemes.get(win), win.webContents.getZoomFactor()))
}

export function setTitlebarFrame(win: BrowserWindow, value: unknown) {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return
  const frame = requireTitlebarFrame(value, win.getContentBounds(), win.webContents.getZoomFactor())
  if (frame) titlebarFrames.set(win, frame)
  if (!frame) titlebarFrames.delete(win)
  updateTitlebar(win)
}

export function setPinchZoomEnabled(enabled: boolean) {
  getStore().set(PINCH_ZOOM_ENABLED_KEY, enabled)
  for (const win of BrowserWindow.getAllWindows().filter(isMainWindow)) {
    pinchZoomEnabled.set(win, enabled)
    win.webContents.send("pinch-zoom-enabled-changed", enabled)
    if (!enabled && win.webContents.getZoomFactor() !== 1) win.webContents.setZoomFactor(1)
    updateZoom(win)
  }
}

export function getPinchZoomEnabled() {
  return getStore().get(PINCH_ZOOM_ENABLED_KEY) === true
}

export function getWindowID(win: BrowserWindow) {
  return windowIDs.get(win)
}

// Main windows only: the live overlay is not one, and is never the window a menu command or a reopen targets.
export function isMainWindow(win: BrowserWindow) {
  return windowIDs.has(win)
}

export function getLastFocusedWindow() {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && isMainWindow(focused)) return focused
  const win = registry.lastFocused()
  if (!win || win.isDestroyed()) return null
  return win
}

export function restoreMainWindows() {
  const ids = registry.persisted()
  return (ids.length ? ids : [randomUUID()]).map((id) => createMainWindow(id, process.platform !== "darwin"))
}

export function setDockIcon() {
  if (process.platform !== "darwin") return
  const icon = nativeImage.createFromPath(join(iconsDir(), "dock.png"))
  if (!icon.isEmpty()) app.dock?.setIcon(icon)
}

// Only the windows that open with the app play the opening splash; a window opened later does not.
export function createMainWindow(id: string = randomUUID(), splash = false) {
  const state = windowState({
    file: windowStateFile(id),
    defaultWidth: 1280,
    defaultHeight: 800,
  })

  const mode = tone()
  const win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    show: false,
    autoHideMenuBar: true,
    title: nativeT("desktop.menu.app"),
    icon: iconPath(),
    backgroundColor: backgroundColor ?? defaultBackgroundColor(),
    ...(process.platform === "darwin"
      ? {
          titleBarStyle: "hidden" as const,
          trafficLightPosition: { x: 14, y: 14 },
        }
      : {}),
    ...(process.platform === "win32"
      ? {
          frame: false,
          titleBarStyle: "hidden" as const,
          titleBarOverlay: overlay({ mode }),
        }
      : {}),
    webPreferences: {
      preload: join(out, "preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  registerRendererPermissions(win.webContents.session, win.webContents, isRendererUrl)
  wireWindowRecovery(win, id)
  wireNavigationPolicy(win)

  state.manage(win)
  registerWindow(win, id)
  registerAppDockWindow(win)
  wireFullscreen(win)

  const show = () => {
    if (win.isDestroyed()) return
    win.removeListener("ready-to-show", show)
    win.webContents.removeListener("did-finish-load", show)
    if (!win.isVisible()) win.show()
  }
  win.once("ready-to-show", show)
  // Wayland can withhold the first frame while the window is hidden. Show the loaded splash in that case.
  if (process.platform === "linux") win.webContents.once("did-finish-load", show)

  loadWindow(win, splash ? "index.html?splash" : "index.html")
  wireZoom(win)
  return win
}

// The live seat overlay: a transparent, non-activating panel (macOS) that floats over a call without taking focus.
// It shares the renderer protocol and the default Session with the main windows but none of their theme, zoom,
// restore or unload handling.
export function createLiveOverlayWindow(bounds: Rectangle) {
  const win = new BrowserWindow({
    ...bounds,
    show: false,
    ...(process.platform === "darwin" ? { type: "panel" } : {}),
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: nativeT("desktop.menu.app"),
    webPreferences: {
      preload: join(out, "preload/live.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  })
  registerRendererPermissions(win.webContents.session, win.webContents, isRendererUrl)
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
  win.webContents.on("will-navigate", (event, url) => {
    if (!isRendererUrl(url)) event.preventDefault()
  })
  loadWindow(win, "live/index.html")
  return win
}

export function openExternalURL(value: string) {
  const url = resolveExternalURL(value)
  if (!url) {
    writeLog("window", "blocked external target", { url: value }, "warn")
    return
  }
  void shell.openExternal(url)
}

export function openLocalFileURL(value: string) {
  const path = resolveLocalFilePath(value)
  if (!path) {
    writeLog("window", "blocked local file target", { url: value }, "warn")
    return
  }
  // Opening runs an executable or script, so those are only revealed (see isLaunchableTarget).
  void isLaunchableTarget(path).then((launchable) => {
    if (launchable) return shell.showItemInFolder(path)
    return shell.openPath(path).then((error) => {
      if (error) writeLog("window", "failed to open local file", { path, error }, "error")
    })
  })
}

function wireNavigationPolicy(win: BrowserWindow) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isRendererUrl(url)) openExternalURL(url)
    return { action: "deny" }
  })
  // Renderer reloads (window.location.reload) navigate to the app's own URL
  // and must stay in-window; everything else leaves through the OS.
  win.webContents.on("will-navigate", (event, url) => {
    if (isRendererUrl(url)) return
    event.preventDefault()
    openExternalURL(url)
  })
  // before-quit stops the sidecars before it calls app.quit again, so a page beforeunload that cancels the unload would leave the app open with a dead server.
  // Unsaved work is not lost by this: the page saved it, or kept it locally, when flushWindow asked before the close
  // or the quit, and it keeps what is still pending as it unloads.
  win.webContents.on("will-prevent-unload", (event) => event.preventDefault())
  // A close waits, at most UNLOAD_TIMEOUT, for the page to save what it still holds; the close after that always goes
  // through.
  win.on("close", (event) => {
    if (flusher.flushed(win)) return
    event.preventDefault()
    void flushWindow(win).then(() => {
      if (!win.isDestroyed()) win.close()
    })
  })
  // Windows gives the app little time at shutdown or logoff, so the windows close without asking the page.
  win.on("session-end", () => flusher.skip(win))
}

/** Asks the window's page to save what it still holds, and waits for its answer for at most UNLOAD_TIMEOUT. */
export function flushWindow(win: BrowserWindow) {
  return flusher.flush(win)
}

/** Every app window saves before the sidecars stop: on quit, relaunch and update install. */
export function flushWindows() {
  return Promise.all(BrowserWindow.getAllWindows().filter((win) => windowIDs.has(win)).map(flushWindow)).then(
    () => undefined,
  )
}

/** The page's answer to flushWindow, through the `before-unload-done` IPC message. */
export function settleUnload(id: unknown) {
  flusher.settle(id)
}

function registerWindow(win: BrowserWindow, id: string) {
  windowIDs.set(win, id)
  registry.register(id, win)

  win.on("focus", () => registry.focused(id))
  // Windows never emits before-quit on OS shutdown/logoff, but each window
  // gets session-end before it closes; flag the quit so ids stay persisted.
  win.on("session-end", () => registry.setQuitting())
  win.on("closed", () => registry.closed(id))
}

function windowStateFile(id: string) {
  return `window-state-${id.replace(/[^a-zA-Z0-9._-]/g, "-")}.json`
}

// Mirrors windowStorage() in packages/app/src/utils/persist.ts, which names
// the per-window renderer store this window persists its tabs into.
function windowDataFile(id: string) {
  return `orchestra.window.${id.replace(/[^a-zA-Z0-9._-]/g, "-")}.dat`
}

export function registerRendererProtocol() {
  if (protocol.isProtocolHandled(rendererProtocol)) return

  protocol.handle(rendererProtocol, async (request) => {
    const url = new URL(request.url)
    if (url.host !== rendererHost) {
      writeLog("protocol", "rejected host", { url: request.url }, "warn")
      return new Response("Not found", { status: 404 })
    }

    const file = resolve(rendererRoot, `.${decodeURIComponent(url.pathname)}`)
    const rel = relative(rendererRoot, file)
    if (rel.startsWith("..") || isAbsolute(rel)) {
      writeLog("protocol", "rejected path", { url: request.url, file }, "warn")
      return new Response("Not found", { status: 404 })
    }

    try {
      const range = request.headers.get("range")
      const response = await net.fetch(pathToFileURL(file).toString(), {
        headers: range ? { range } : undefined,
      })
      if (response.status >= 400) {
        writeLog(
          "protocol",
          "fetch failed",
          {
            url: request.url,
            file,
            status: response.status,
            statusText: response.statusText,
          },
          "error",
        )
      }
      return addDocumentHeaders(response, file)
    } catch (error) {
      writeLog("protocol", "fetch error", { url: request.url, file, error }, "error")
      return new Response("Not found", { status: 404 })
    }
  })

  // The servers answer CORS for oc://renderer and the dev origin themselves (packages/server/src/cors.ts), so no
  // request is rewritten. Only dev server documents need their headers added here, and only in dev.
  const filter = rendererDevFilter(rendererDevUrl(app.isPackaged, process.env.ELECTRON_RENDERER_URL))
  if (!filter) return
  session.defaultSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    if (!isRendererUrl(details.url, true)) return callback({})
    callback({ responseHeaders: withRendererDocumentHeaders(details.responseHeaders ?? {}, false) })
  })
}

function loadWindow(win: BrowserWindow, html: string) {
  const devUrl = rendererDevUrl(app.isPackaged, process.env.ELECTRON_RENDERER_URL)
  if (devUrl) {
    const url = new URL(html, devUrl)
    void win.loadURL(url.toString())
    return
  }

  void win.loadURL(`${rendererProtocol}://${rendererHost}/${html}`)
}

function wireWindowRecovery(win: BrowserWindow, name: string) {
  let showing = false
  const sampler = createUnresponsiveSampler(win, name)

  type RecoveryAction = "relaunch" | "export-logs" | "keep-waiting" | "quit"
  const handle = async (action: RecoveryAction | undefined, wait: boolean) => {
    if (action === "export-logs") {
      const sampling = sampler.stopAndFlush()
      await exportDebugLogs().catch((error) => writeLog("main", "failed to export debug logs", { error }, "error"))
      if (wait && sampling) sampler.start()
      return true
    }
    if (action === "relaunch") {
      sampler.stopAndFlush()
      relaunchHandler()
      return false
    }
    if (action === "quit") {
      sampler.stopAndFlush()
      app.quit()
    }
    return false
  }

  const show = async (message: string, detail: string, wait: boolean) => {
    if (showing || win.isDestroyed()) return
    showing = true
    try {
      while (!win.isDestroyed()) {
        const actions: { id: RecoveryAction; label: string }[] = wait
          ? [
              { id: "relaunch", label: nativeT("desktop.recovery.action.relaunch") },
              { id: "export-logs", label: nativeT("desktop.recovery.action.exportLogs") },
              { id: "keep-waiting", label: nativeT("desktop.recovery.action.keepWaiting") },
            ]
          : [
              { id: "relaunch", label: nativeT("desktop.recovery.action.relaunch") },
              { id: "export-logs", label: nativeT("desktop.recovery.action.exportLogs") },
              { id: "quit", label: nativeT("desktop.recovery.action.quit") },
            ]
        // Without a title, Windows and Linux title the box with the process name.
        const result = await dialog.showMessageBox(win, {
          type: "warning",
          title: nativeT("desktop.menu.app"),
          buttons: actions.map((action) => action.label),
          defaultId: 0,
          cancelId: 2,
          message,
          detail,
        })
        if (await handle(actions[result.response]?.id, wait)) continue
        return
      }
    } finally {
      showing = false
    }
  }

  const failed = (
    event: string,
    errorCode: number,
    errorDescription: string,
    validatedURL: string,
    isMainFrame: boolean,
  ) => {
    writeLog(
      "window",
      "renderer load failed",
      {
        window: name,
        event,
        errorCode,
        errorDescription,
        validatedURL,
        currentURL: safeWindowURL(win),
        isMainFrame,
      },
      "error",
    )

    if (!isMainFrame || errorCode === -3) return
    void show(
      nativeT("desktop.recovery.loadFailed"),
      nativeT("desktop.recovery.loadFailed.detail", {
        window: name,
        url: validatedURL,
        code: errorCode,
        description: errorDescription,
      }),
      false,
    )
  }

  win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    failed("did-fail-load", errorCode, errorDescription, validatedURL, isMainFrame)
  })
  win.webContents.on("did-fail-provisional-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    failed("did-fail-provisional-load", errorCode, errorDescription, validatedURL, isMainFrame)
  })
  win.webContents.on("render-process-gone", (_event, details) => {
    sampler.stopAndFlush()
    writeLog("window", "renderer process gone", { window: name, currentURL: safeWindowURL(win), details }, "error")
    void show(
      nativeT("desktop.recovery.terminated"),
      nativeT("desktop.recovery.terminated.detail", {
        window: name,
        reason: details.reason,
        code: details.exitCode ?? nativeT("desktop.recovery.unknown"),
      }),
      false,
    )
  })
  win.on("unresponsive", () => {
    writeLog("window", "renderer unresponsive", { window: name, currentURL: safeWindowURL(win) }, "error")
    sampler.start()
    void show(nativeT("desktop.recovery.unresponsive"), nativeT("desktop.recovery.unresponsive.detail"), true)
  })
  win.on("responsive", () => {
    writeLog("window", "renderer responsive", { window: name, currentURL: safeWindowURL(win) }, "error")
    sampler.stopAndFlush()
  })
  win.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    if (message.toLowerCase().includes("terminal") || sourceId.toLowerCase().includes("terminal")) {
      writeLog("pty", "console", { window: name, level, message, line, sourceId })
    }
  })
  win.webContents.on("preload-error", (_event, preloadPath, error) => {
    writeLog("preload", "preload error", { window: name, preloadPath, error }, "error")
  })
}

function addDocumentHeaders(response: Response, file: string) {
  if (!file.toLowerCase().endsWith(".html")) return response
  const headers = new Headers(response.headers)
  Object.entries(rendererDocumentHeaders(true)).forEach(([name, value]) => headers.set(name, value))
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function isRendererUrl(value?: string, html = false) {
  if (!value || !URL.canParse(value)) return false
  if (html && !new URL(value).pathname.endsWith(".html")) return false
  return isRendererOrigin(value, rendererDevUrl(app.isPackaged, process.env.ELECTRON_RENDERER_URL))
}

function wireZoom(win: BrowserWindow) {
  // Keep Chromium’s initial zoom. Changing it before first paint can leave Electron 42 windows hidden.
  pinchZoomEnabled.set(win, getPinchZoomEnabled())
  win.webContents.on("zoom-changed", (event, zoomDirection) => {
    event.preventDefault()
    if (pinchZoomEnabled.get(win)) {
      win.webContents.setZoomFactor(clampZoom(win.webContents.getZoomFactor() + (zoomDirection === "in" ? 0.2 : -0.2)))
      updateZoom(win)
      return
    }
    if (win.webContents.getZoomFactor() !== 1) win.webContents.setZoomFactor(1)
    updateZoom(win)
  })
}

function wireFullscreen(win: BrowserWindow) {
  const send = (fullscreen: boolean) => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return
    if (process.platform === "darwin" && !fullscreen) updateTitlebar(win)
    win.webContents.send("window-fullscreen-changed", fullscreen)
  }

  win.on("enter-full-screen", () => send(true))
  win.on("leave-full-screen", () => send(false))
}

function clampZoom(value: number) {
  return Math.min(Math.max(value, minZoomLevel), maxZoomLevel)
}

function updateZoom(win: BrowserWindow) {
  updateTitlebar(win)
  win.webContents.send("zoom-factor-changed", win.webContents.getZoomFactor())
}

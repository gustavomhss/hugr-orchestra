import { randomUUID } from "node:crypto"
import { mkdirSync, rmSync } from "node:fs"
import http from "node:http"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { app, dialog, protocol } from "electron"
import { CHANNEL } from "./build-channel"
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
const jsCallStackFeature = "DocumentPolicyIncludeJSCallStacksInCrashReports"

export function registerDesktopScheme() {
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
}

export function setDesktopIdentity() {
  // on macOS apps run in `/` which can cause issues with ripgrep
  try {
    process.chdir(homedir())
  } catch {}

  process.env.ORCHESTRA_DISABLE_EMBEDDED_WEB_UI = "true"

  const appId = app.isPackaged ? APP_IDS[CHANNEL] : "ai.hugr.orchestra.dev"
  // Packaged smoke tests deliberately redirect state to a temp directory and an in-memory DB.
  const onboardingTestRoot = ((): string | undefined => {
    if (process.env.ORCHESTRA_TEST_ONBOARDING !== "1") return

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
  return onboardingTestRoot
}

export function configureDesktopChromium() {
  app.commandLine.appendSwitch("proxy-bypass-list", "<-loopback>")
  const features = app.commandLine.getSwitchValue("enable-features")
  // The live seat's system audio is display-media loopback; on macOS Chromium serves it only through the Core Audio
  // tap feature, and without it the loopback track ends as soon as it starts.
  const ownFeatures = `${jsCallStackFeature},MacCatapLoopbackAudioForScreenShare`
  app.commandLine.appendSwitch("enable-features", features ? `${ownFeatures},${features}` : ownFeatures)
  if (!app.isPackaged && !app.commandLine.hasSwitch("remote-debugging-port"))
    app.commandLine.appendSwitch("remote-debugging-port", "9222")
}

export function useEnvProxy(logger: { warn(message: string, error: unknown): void }) {
  try {
    // Electron 41.2 runs Node 24.14.1; latest @types/node@24 is 24.12.2.
    const runtime = http as typeof http & { setGlobalProxyFromEnv(): void }
    runtime.setGlobalProxyFromEnv()
  } catch (error) {
    logger.warn("failed to load proxy environment", error)
  }
}

export function ensureLoopbackNoProxy() {
  const loopback = ["127.0.0.1", "localhost", "::1"]
  const upsert = (key: string) => {
    const items = (process.env[key] ?? "")
      .split(",")
      .map((value: string) => value.trim())
      .filter((value: string) => Boolean(value))

    for (const host of loopback) {
      if (items.some((value: string) => value.toLowerCase() === host)) continue
      items.push(host)
    }

    process.env[key] = items.join(",")
  }

  upsert("NO_PROXY")
  upsert("no_proxy")
}

export async function showDesktopStartupFailure(reason: string) {
  const failure = await import("./startup-failure")
    .then(({ startupFailureDialog }) => startupFailureDialog(reason, join(app.getPath("userData"), "logs")))
    .catch(() => ({ title: app.getName(), message: reason.split("\n")[0] ?? "" }))
  dialog.showErrorBox(failure.title, failure.message)
  app.exit(1)
}

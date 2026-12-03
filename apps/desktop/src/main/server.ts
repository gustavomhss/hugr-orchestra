import { access } from "node:fs/promises"
import { dirname, join, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { app } from "electron"
import { MAC_SIGNED } from "./constants"
import { getLogger } from "./logging"
import { getUserShell, loadShellEnvAsync } from "./shell-env"
import { getStore } from "./store"
import { DEFAULT_SERVER_URL_KEY } from "./store-keys"
import { createSidecarEnvironment, desktopEnv, filterShellEnv, sidecarEnvironment } from "./sidecar-env"

export function getDefaultServerUrl(): string | null {
  const value = getStore().get(DEFAULT_SERVER_URL_KEY)
  return typeof value === "string" ? value : null
}

export function setDefaultServerUrl(url: string | null) {
  if (url) {
    getStore().set(DEFAULT_SERVER_URL_KEY, url)
    return
  }

  getStore().delete(DEFAULT_SERVER_URL_KEY)
}

export function applyDesktopEnv(userDataPath: string) {
  Object.assign(process.env, desktopEnv(userDataPath))
}

let loginShellEnv: Record<string, string> | null = null

function acceptShellEnv(shellEnv: Record<string, string> | null) {
  const kept = filterShellEnv(shellEnv)
  if (!kept) return null
  loginShellEnv = kept
  if (kept.PATH) process.env.PATH = kept.PATH
  return kept
}

// The login shell probe blocks the main thread when it is synchronous. Start it before the window,
// and await it only on the path that spawns the server.
export function loadDesktopShellEnv(userDataPath: string) {
  const shell = process.platform === "win32" ? null : getUserShell()
  const pending = shell ? loadShellEnvAsync(shell, getLogger()) : Promise.resolve(null)
  return pending.then((shellEnv) => {
    const kept = acceptShellEnv(shellEnv)
    Object.assign(process.env, desktopEnv(userDataPath))
    return kept
  })
}

/** The per-launch environment of the desktop-owned `orchestra serve`. */
export async function sidecarLaunchEnv(userDataPath: string, shellReady?: Promise<unknown>) {
  const outDir = dirname(fileURLToPath(import.meta.url))
  const claudeExecutable = join(
    app.isPackaged ? process.resourcesPath : resolve(outDir, "../../resources"),
    "claude-code",
    process.platform === "win32" ? "claude.exe" : "claude",
  )
  // The path is fixed by the package. Check it while the login shell is running,
  // then assemble the environment only after the shell has been accepted.
  const [shell, resource] = await Promise.allSettled([shellReady, access(claudeExecutable)])
  if (shell.status === "rejected") throw shell.reason
  if (resource.status === "rejected") throw resource.reason
  // A build wipes its own output (ORC-006): an app launched from there loses these resources while it runs.
  if (app.isPackaged && process.resourcesPath.split(sep).join("/").includes("/apps/desktop/dist"))
    getLogger().warn("running from a build output that the next build deletes; install the app elsewhere", {
      resources: process.resourcesPath,
    })
  return sidecarEnvironment({ env: process.env, shell: loginShellEnv, userDataPath,
    resourcesPath: process.resourcesPath, outDir, packaged: app.isPackaged, signed: MAC_SIGNED, claudeExecutable })
}

export function createSidecarEnv(): Record<string, string> {
  return createSidecarEnvironment(process.env, loginShellEnv)
}

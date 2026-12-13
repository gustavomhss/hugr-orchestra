import { existsSync } from "node:fs"
import { access } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { app } from "electron"
import { credentialKeyEnv } from "./credential-key-env"
import { MAC_SIGNED } from "./constants"
import { getLogger } from "./logging"
import { ripgrepEnv } from "./ripgrep-env"
import { getUserShell, loadShellEnvAsync } from "./shell-env"
import { getStore } from "./store"
import { DEFAULT_SERVER_URL_KEY } from "./store-keys"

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

function desktopEnv(userDataPath: string) {
  return {
    ORCHESTRA_EXPERIMENTAL_ICON_DISCOVERY: "true",
    ORCHESTRA_EXPERIMENTAL_FILEWATCHER: "true",
    ORCHESTRA_CLIENT: "desktop",
    XDG_STATE_HOME: process.env.XDG_STATE_HOME ?? userDataPath,
  }
}

export function applyDesktopEnv(userDataPath: string) {
  Object.assign(process.env, desktopEnv(userDataPath))
}

// Injectors must not ride the login shell into Electron or the sidecar. PATH still does:
// the owned server needs the user's toolchain. Secrets stay on the sidecar only.
const SHELL_ENV_BLOCKED = new Set([
  "NODE_OPTIONS",
  "NODE_REPL_EXTERNAL_MODULE",
  "LD_PRELOAD",
  "LD_LIBRARY_PATH",
  "DYLD_INSERT_LIBRARIES",
  "DYLD_LIBRARY_PATH",
  "DYLD_FRAMEWORK_PATH",
])

let loginShellEnv: Record<string, string> | null = null

function acceptShellEnv(shellEnv: Record<string, string> | null) {
  if (!shellEnv) return null
  const kept: Record<string, string> = {}
  for (const [key, value] of Object.entries(shellEnv)) {
    if (SHELL_ENV_BLOCKED.has(key)) continue
    kept[key] = value
  }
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
  const env = createSidecarEnv()
  return {
    ...env,
    // Explicit operator configuration wins. The managed registry is discovered without shell setup;
    // missing registry means no configured corpus, never implicit activation.
    ORCHESTRA_ATLAS_GENESIS_CONFIG: env.ORCHESTRA_ATLAS_GENESIS_CONFIG ?? join(userDataPath, "atlas-genesis", "registry.json"),
    // The SDK gets an explicit real-file path; its bundled module cannot resolve optional native packages.
    ORCHESTRA_CLAUDE_CODE_EXECUTABLE: claudeExecutable,
    ...ripgrepEnv(app.isPackaged, process.resourcesPath),
    ORCHESTRA_CLAUDE_CODE_RESOURCES: dirname(claudeExecutable),
    ORCHESTRA_LINUX_ROOT: join(userDataPath, "app-dock-linux"),
    // Maestro's playbooks ship outside the app archive, where every tool can read them. Dev runs read the
    // repository copy, since the bundled server cannot locate it from its own path.
    ORCHESTRA_PLAYBOOKS_DIR: app.isPackaged
      ? join(process.resourcesPath, "playbooks")
      : resolve(outDir, "../../../../modules/maestro/coordination/playbooks"),
    ...credentialKeyEnv({
      platform: process.platform,
      signed: MAC_SIGNED,
      dataHome: process.env.XDG_DATA_HOME,
      home: homedir(),
      exists: existsSync,
    }),
  }
}

export function createSidecarEnv(): Record<string, string> {
  const env = Object.fromEntries(
    Object.entries(process.env).flatMap(([key, value]) => (value === undefined ? [] : [[key, value]])),
  )
  if (loginShellEnv) Object.assign(env, loginShellEnv)
  delete env.DEBUG
  for (const key of SHELL_ENV_BLOCKED) delete env[key]
  if (process.platform === "linux") delete env.LD_PRELOAD
  return env
}

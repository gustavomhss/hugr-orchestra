import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { credentialKeyEnv } from "./credential-key-env"
import { ripgrepEnv } from "./ripgrep-env"

const SHELL_ENV_BLOCKED = new Set([
  "NODE_OPTIONS", "NODE_REPL_EXTERNAL_MODULE", "LD_PRELOAD", "LD_LIBRARY_PATH",
  "DYLD_INSERT_LIBRARIES", "DYLD_LIBRARY_PATH", "DYLD_FRAMEWORK_PATH",
])

export function filterShellEnv(shellEnv: Record<string, string> | null) {
  if (!shellEnv) return null
  const kept: Record<string, string> = {}
  for (const [key, value] of Object.entries(shellEnv)) {
    if (SHELL_ENV_BLOCKED.has(key)) continue
    kept[key] = value
  }
  return kept
}

export function desktopEnv(userDataPath: string, env: NodeJS.ProcessEnv = process.env) {
  return {
    ORCHESTRA_EXPERIMENTAL_ICON_DISCOVERY: "true",
    ORCHESTRA_EXPERIMENTAL_FILEWATCHER: "true",
    ORCHESTRA_CLIENT: "desktop",
    XDG_STATE_HOME: env.XDG_STATE_HOME ?? userDataPath,
  }
}

export function createSidecarEnvironment(env: NodeJS.ProcessEnv, shell: Record<string, string> | null) {
  const result = Object.fromEntries(Object.entries(env).flatMap(([key, value]) => value === undefined ? [] : [[key, value]]))
  if (shell) Object.assign(result, shell)
  delete result.DEBUG
  for (const key of SHELL_ENV_BLOCKED) delete result[key]
  if (process.platform === "linux") delete result.LD_PRELOAD
  return result
}

export function sidecarEnvironment(input: {
  env: NodeJS.ProcessEnv
  shell: Record<string, string> | null
  userDataPath: string
  resourcesPath: string
  outDir: string
  packaged: boolean
  signed: boolean
  claudeExecutable: string
}) {
  return {
    ...createSidecarEnvironment(input.env, input.shell),
    ORCHESTRA_CLAUDE_CODE_EXECUTABLE: input.claudeExecutable,
    ...ripgrepEnv(input.packaged, input.resourcesPath),
    ORCHESTRA_CLAUDE_CODE_RESOURCES: dirname(input.claudeExecutable),
    ORCHESTRA_LINUX_ROOT: join(input.userDataPath, "app-dock-linux"),
    ORCHESTRA_PLAYBOOKS_DIR: input.packaged
      ? join(input.resourcesPath, "playbooks")
      : resolve(input.outDir, "../../../../modules/maestro/coordination/playbooks"),
    ...credentialKeyEnv({
      platform: process.platform,
      signed: input.signed,
      dataHome: input.env.XDG_DATA_HOME,
      home: homedir(),
      exists: existsSync,
    }),
  }
}

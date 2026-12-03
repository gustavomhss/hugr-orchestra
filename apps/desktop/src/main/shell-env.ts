import { spawn } from "node:child_process"
import { userInfo } from "node:os"
import { basename } from "node:path"

const TIMEOUT = 5_000

type Probe = { type: "Loaded"; value: Record<string, string> } | { type: "Timeout" } | { type: "Unavailable" }
type ShellEnvLogger = {
  log: (message: string) => void
}

export function resolveUserShell(envShell: string | undefined, loginShell: string | null | undefined) {
  const resolvedLoginShell = loginShell && loginShell !== "unknown" ? loginShell : undefined
  return envShell || resolvedLoginShell || "/bin/sh"
}

export function getUserShell() {
  if (process.env.SHELL) return process.env.SHELL
  try {
    return resolveUserShell(undefined, userInfo().shell)
  } catch {
    return "/bin/sh"
  }
}

export function parseShellEnv(out: Buffer) {
  const env: Record<string, string> = {}
  for (const line of out.toString("utf8").split("\0")) {
    if (!line) continue
    const ix = line.indexOf("=")
    if (ix <= 0) continue
    env[line.slice(0, ix)] = line.slice(ix + 1)
  }
  return env
}

export function isNushell(shell: string) {
  const name = basename(shell).toLowerCase()
  const raw = shell.toLowerCase()
  return name === "nu" || name === "nu.exe" || raw.endsWith("\\nu.exe")
}

function probeAsync(shell: string, mode: "-il" | "-l"): Promise<Probe> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (probe: Probe) => {
      if (settled) return
      settled = true
      resolve(probe)
    }
    const child = spawn(shell, [mode, "-c", "env -0"], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true })
    const chunks: Buffer[] = []
    const timer = setTimeout(() => {
      child.kill()
      finish({ type: "Timeout" })
    }, TIMEOUT)
    child.stdout?.on("data", (chunk: Buffer) => {
      chunks.push(chunk)
    })
    child.on("error", () => {
      clearTimeout(timer)
      finish({ type: "Unavailable" })
    })
    child.on("close", (status) => {
      clearTimeout(timer)
      if (status !== 0) {
        finish({ type: "Unavailable" })
        return
      }
      const env = parseShellEnv(Buffer.concat(chunks))
      finish(Object.keys(env).length === 0 ? { type: "Unavailable" } : { type: "Loaded", value: env })
    })
  })
}

// The worker-owned probe must join its subprocess on timeout or cancellation before it can be released.
function probeJoined(shell: string, mode: "-il" | "-l", signal: AbortSignal): Promise<Probe> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = spawn(shell, [mode, "-c", "env -0"], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true })
    const chunks: Buffer[] = []
    const state: { settled: boolean; stopping?: "timeout" | "abort"; escalation?: ReturnType<typeof setTimeout>; deadline?: ReturnType<typeof setTimeout> } = { settled: false }
    const cleanup = () => {
      clearTimeout(timer)
      clearTimeout(state.escalation)
      clearTimeout(state.deadline)
      signal.removeEventListener("abort", abort)
    }
    const finish = (probe: Probe) => {
      if (state.settled) return
      state.settled = true
      cleanup()
      if (signal.aborted) return reject(signal.reason)
      resolve(probe)
    }
    const kill = (name: NodeJS.Signals) => { try { child.kill(name) } catch {} }
    const stop = (reason: "timeout" | "abort") => {
      if (state.settled || state.stopping) return
      state.stopping = reason
      kill("SIGTERM")
      state.escalation = setTimeout(() => {
        kill("SIGKILL")
        state.deadline = setTimeout(() => {
          if (state.settled) return
          state.settled = true
          cleanup()
          reject(new Error("shell-probe-termination-unknown"))
        }, 5_000)
      }, 1_000)
    }
    const abort = () => stop("abort")
    const timer = setTimeout(() => stop("timeout"), TIMEOUT)
    child.stdout?.on("data", (chunk: Buffer) => chunks.push(chunk))
    child.on("error", () => {
      if (child.pid === undefined) return finish({ type: "Unavailable" })
      stop("abort")
    })
    child.on("close", (status) => {
      if (state.stopping === "timeout") return finish({ type: "Timeout" })
      if (state.stopping === "abort" || status !== 0) return finish({ type: "Unavailable" })
      const env = parseShellEnv(Buffer.concat(chunks))
      finish(Object.keys(env).length === 0 ? { type: "Unavailable" } : { type: "Loaded", value: env })
    })
    signal.addEventListener("abort", abort, { once: true })
    if (signal.aborted) abort()
  })
}

export async function loadShellEnvAsync(shell: string, logger: ShellEnvLogger, signal?: AbortSignal) {
  signal?.throwIfAborted()
  if (isNushell(shell)) {
    logger.log(`[server] Skipping shell env probe for nushell: ${shell}`)
    return null
  }
  const interactive = await (signal ? probeJoined(shell, "-il", signal) : probeAsync(shell, "-il"))
  if (interactive.type === "Loaded") {
    logger.log(`[server] Loaded shell environment with -il (${Object.keys(interactive.value).length} vars)`)
    return interactive.value
  }
  if (interactive.type === "Timeout") {
    logger.log(`[server] Interactive shell env probe timed out: ${shell}`)
    return null
  }
  const login = await (signal ? probeJoined(shell, "-l", signal) : probeAsync(shell, "-l"))
  if (login.type === "Loaded") {
    logger.log(`[server] Loaded shell environment with -l (${Object.keys(login.value).length} vars)`)
    return login.value
  }
  logger.log(`[server] Falling back to app environment: ${shell}`)
  return null
}

export function mergeShellEnv(shell: Record<string, string> | null, env: Record<string, string>) {
  return {
    ...shell,
    ...env,
  }
}

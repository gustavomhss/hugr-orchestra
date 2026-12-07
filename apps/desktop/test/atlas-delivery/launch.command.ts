import { spawn } from "node:child_process"

/** Bounded native observation; the child receives no build credentials or startup injectors. */
export function systemEnvironment() {
  const keys = ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "TMPDIR", "TMP", "TEMP"]
  const env = Object.fromEntries(keys.flatMap((key) => process.env[key] === undefined ? [] : [[key, process.env[key]!]]))
  // Windows resolves environment names without case. Publish one PATH spelling.
  if (process.platform === "win32") {
    env.PATH = process.env.PATH ?? process.env.Path ?? ""
    delete env.Path
  }
  return { ...env, LANG: "C", LC_ALL: "C", TZ: "UTC" }
}

export async function command(executable: string, args: string[], options: {
  env?: NodeJS.ProcessEnv; cwd?: string; timeout?: number; input?: string; maxBytes?: number
} = {}) {
  const child = spawn(executable, args, { env: options.env ?? systemEnvironment(), cwd: options.cwd,
    windowsHide: true, stdio: ["pipe", "pipe", "pipe"] })
  const output = { stdout: [] as Buffer[], stderr: [] as Buffer[], bytes: 0, error: undefined as Error | undefined,
    timedOut: false, overflow: false }
  const timer = setTimeout(() => { output.timedOut = true; child.kill("SIGKILL") }, options.timeout ?? 10_000)
  child.on("error", (error) => { output.error = error })
  for (const name of ["stdout", "stderr"] as const) child[name].on("data", (chunk: Buffer) => {
    output.bytes += chunk.length
    if (output.bytes > (options.maxBytes ?? 8_000_000)) { output.overflow = true; child.kill("SIGKILL"); return }
    output[name].push(chunk)
  })
  child.stdin.on("error", () => undefined)
  child.stdin.end(options.input)
  const result = await new Promise<{ code: number | null; signal: string | null }>((resolve) =>
    child.once("close", (code, signal) => resolve({ code, signal }))).finally(() => clearTimeout(timer))
  if (output.error || output.timedOut || output.overflow || result.code !== 0 || result.signal)
    throw new Error(`NATIVE_OBSERVER_FAILED: ${executable}; exit=${result.code}; signal=${result.signal}; timeout=${output.timedOut}; overflow=${output.overflow}; ${output.error?.message ?? Buffer.concat(output.stderr).toString("utf8").slice(-2_000)}`)
  return { ...result, pid: child.pid, stdout: Buffer.concat(output.stdout).toString("utf8"), stderr: Buffer.concat(output.stderr).toString("utf8") }
}

import { spawn, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { stripVTControlCharacters } from "node:util"

const root = fileURLToPath(new URL("../../../../", import.meta.url))

// The ordinary Playwright web server remains feature-off; only this test owns the
// isolated native Board web server and real HTTP journal fixture.
export async function nativeBoardReadHost() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "native-board-read-e2e-"))
  const children: ChildProcess[] = []
  // Never propagate API credentials, proxy variables, NODE_OPTIONS or arbitrary
  // VITE_* settings from the caller. Both children use private state.
  const childEnv: NodeJS.ProcessEnv = {
    HOME: directory,
    USERPROFILE: directory,
    APPDATA: path.join(directory, "appdata"),
    LOCALAPPDATA: path.join(directory, "localappdata"),
    XDG_DATA_HOME: path.join(directory, "data"),
    XDG_STATE_HOME: path.join(directory, "state"),
    XDG_CACHE_HOME: path.join(directory, "cache"),
    XDG_CONFIG_HOME: path.join(directory, "config"),
    TMPDIR: directory, TMP: directory, TEMP: directory,
    LANG: "C",
  }
  for (const name of ["PATH", "Path", "SystemRoot", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "SystemDrive"])
    if (process.env[name] !== undefined) childEnv[name] = process.env[name]
  const stop = async () => {
    const failures: unknown[] = []
    for (const child of children.splice(0).reverse()) {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue
      try {
        await new Promise<void>((resolve, reject) => {
          const exited = () => finish()
          const finish = (error?: Error) => {
            clearTimeout(force)
            clearTimeout(deadline)
            child.removeListener("exit", exited)
            error ? reject(error) : resolve()
          }
          const force = setTimeout(() => child.kill("SIGKILL"), 5000)
          const deadline = setTimeout(() => finish(Error("Native Board fixture child did not exit")), 10000)
          child.once("exit", exited)
          child.kill("SIGTERM")
        })
      } catch (error) {
        failures.push(error)
      }
    }
    if (failures.length) throw new AggregateError(failures, "Native Board fixture cleanup incomplete")
    await rm(directory, { recursive: true, force: true })
  }
  const launch = (command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) => {
    const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] })
    children.push(child)
    let output = "", failure: Error | undefined
    const collect = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-16000) }
    child.stdout?.on("data", collect)
    child.stderr?.on("data", collect)
    child.on("error", (error) => { failure = error })
    return {
      async port(marker: string) {
        const until = Date.now() + 90000
        while (Date.now() < until) {
          if (failure || child.exitCode !== null || child.signalCode !== null)
            throw Error(`Native Board fixture exited: ${failure?.message ?? child.exitCode ?? child.signalCode}\n${output}`)
          const match = stripVTControlCharacters(output).match(new RegExp(`${marker} (\\d+)\\r?\\n`))
          if (match) {
            const port = Number(match[1])
            if (Number.isSafeInteger(port) && port > 0 && port <= 65535) return port
            throw Error(`Invalid native Board fixture port: ${match[1]}`)
          }
          await new Promise((resolve) => setTimeout(resolve, 200))
        }
        throw Error(`Native Board fixture readiness timed out:\n${output}`)
      },
    }
  }
  try {
    const keyFile = path.join(directory, "credential.key")
    await writeFile(keyFile, randomBytes(32).toString("base64"), { mode: 0o600, flag: "wx" })
    const bridge = launch("bun", ["--no-env-file", "test/board-native-ui-bridge.ts"], path.join(root, "packages/server"), {
      ...childEnv,
      BOARD_NATIVE_UI_FIXTURE: "1",
      BOARD_NATIVE_UI_PORT: "0",
      ORCHESTRA_CREDENTIAL_KEY_FILE: keyFile,
      ORCHESTRA_INHERIT_CREDENTIALS: "0",
      ORCHESTRA_DISABLE_MODELS_FETCH: "true",
    })
    const boardPort = await bridge.port("NATIVE_BOARD_UI_READY")
    const web = launch("node", ["--input-type=module", "-e", `
      import { createServer } from "vite";
      const server = await createServer({
        cacheDir: process.env.BOARD_NATIVE_VITE_CACHE,
        envDir: false,
        server: { host: "127.0.0.1", port: 0, strictPort: true },
      });
      await server.listen();
      const address = server.httpServer.address();
      if (!address || typeof address === "string") throw Error("Missing native Board web address");
      console.log("NATIVE_BOARD_WEB_READY", address.port);
      process.once("SIGTERM", async () => { await server.close(); process.exit(0); });
    `], path.join(root, "apps/web"), {
      ...childEnv,
      BOARD_NATIVE_VITE_CACHE: path.join(directory, "vite-cache"),
      VITE_ORCHESTRA_NATIVE_BOARD: "1",
      VITE_ORCHESTRA_NATIVE_BOARD_SCOPE: "0",
      VITE_ORCHESTRA_SERVER_HOST: "127.0.0.1",
      VITE_ORCHESTRA_SERVER_PORT: "4096",
      NODE_ENV: "development",
    })
    const webPort = await web.port("NATIVE_BOARD_WEB_READY")
    return { baseURL: `http://127.0.0.1:${webPort}`, boardPort, stop }
  } catch (error) {
    await stop()
    throw error
  }
}

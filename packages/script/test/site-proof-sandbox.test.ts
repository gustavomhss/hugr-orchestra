import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

test.skipIf(process.platform !== "linux")("site sandbox probe executes its real credential-free confined CLI", async () => {
  expect(process.env.HUGR_FABRIC_ADDON).toBeTruthy()
  expect(process.env.HUGR_FABRIC_SUPERVISOR).toBeTruthy()
  const root = path.resolve(import.meta.dirname, "../../..")
  const directory = await mkdtemp(path.join(tmpdir(), "site-sandbox-probe-"))
  try {
    const project = path.join(directory, "fixture with spaces")
    const env = {
      ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/TOKEN|SECRET|PASSWORD|API_KEY|CREDENTIAL/i.test(name))),
      ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: "1",
      ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD: "true",
      ORCHESTRA_TEST_HOME: path.join(directory, "home"),
      ORCHESTRA_CONFIG_DIR: path.join(directory, "config"),
      XDG_DATA_HOME: path.join(directory, "data"),
      XDG_CONFIG_HOME: path.join(directory, "config"),
      XDG_CACHE_HOME: path.join(directory, "cache"),
      XDG_STATE_HOME: path.join(directory, "state"),
      XDG_RUNTIME_DIR: path.join(directory, "runtime"),
      TMPDIR: path.join(directory, "tmp"),
    }
    await Promise.all([project, env.ORCHESTRA_TEST_HOME, env.XDG_DATA_HOME, env.XDG_CONFIG_HOME,
      env.XDG_CACHE_HOME, env.XDG_STATE_HOME, env.XDG_RUNTIME_DIR, env.TMPDIR]
      .map((entry) => mkdir(entry, { recursive: true, mode: 0o700 })))
    const child = Bun.spawn([process.execPath, "--no-env-file", "--config=/dev/null",
      path.join(root, "script/site-proof-sandbox.ts"), project], {
      cwd: root, env, stdin: "ignore", stdout: "pipe", stderr: "pipe",
    })
    let timedOut = false
    const deadline = setTimeout(() => { timedOut = true; child.kill("SIGKILL") }, 240_000)
    try {
      const [output, error, exit] = await Promise.all([
        new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
      ])
      expect({ exit, timedOut }, `${output}\n${error}`).toEqual({ exit: 0, timedOut: false })
      const record = JSON.parse(output.trim().split("\n").at(-1)!)
      expect(record).toEqual({ status: "ready", runtime: expect.any(String), probe: "/usr/bin/true",
        providerCalls: 0, exitCode: 0, signal: null })
      expect(record.runtime.startsWith(env.XDG_CACHE_HOME + path.sep)).toBe(true)
      expect(await Bun.file(path.join(record.runtime, ".complete")).exists()).toBe(true)
    } finally {
      clearTimeout(deadline)
      if (child.exitCode === null) child.kill("SIGKILL")
      await child.exited
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 300_000)

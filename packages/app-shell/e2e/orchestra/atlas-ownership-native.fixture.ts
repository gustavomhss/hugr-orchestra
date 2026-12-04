import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page, TestInfo } from "@playwright/test"
import type { AtlasOwnershipNativeReady } from "./atlas-ownership-native.runtime"

/** A test-only launcher. No Core runtime enters Playwright's Node transform; every browser API request is real. */
export async function startOwnershipNative(testInfo: TestInfo) {
  assert.equal(process.env.CI, "true")
  assert.ok(process.env.GITHUB_WORKSPACE)
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), "atlas-ownership-native-")))
  mkdirSync(join(temporary, "tmp"), { recursive: true })
  const receiptPath = testInfo.outputPath("atlas-ownership-native-host.json")
  const logPath = testInfo.outputPath("atlas-ownership-native-host.log")
  const lifecyclePath = testInfo.outputPath("atlas-ownership-native-lifecycle.json")
  writeFileSync(logPath, "")
  const child = spawn(process.versions.bun ? process.execPath : "bun", [
    fileURLToPath(new URL("./atlas-ownership-native.runtime.ts", import.meta.url)),
    process.env.GITHUB_WORKSPACE, temporary, receiptPath,
  ], {
    cwd: temporary, stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, BUN_BE_BUN: "1", TMPDIR: join(temporary, "tmp"),
      ORCHESTRA_TEST_HOME: temporary, ORCHESTRA_DB: join(temporary, "orchestra.sqlite"),
      XDG_DATA_HOME: join(temporary, "data"), XDG_CONFIG_HOME: join(temporary, "config"),
      XDG_CACHE_HOME: join(temporary, "cache"), XDG_STATE_HOME: join(temporary, "state"),
      ORCHESTRA_CONFIG_DIR: join(temporary, "config"), ORCHESTRA_INHERIT_CREDENTIALS: "0",
      ORCHESTRA_DISABLE_MODELS_FETCH: "1", ORCHESTRA_DISABLE_PROJECT_CONFIG: "1",
      ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: "1", ATLAS_ACTOR: "atlas-ci@example.invalid",
      ATLAS_RATIFY_TOKEN: undefined, ORCHESTRA_SERVER_PASSWORD: undefined, ORCHESTRA_SERVER_USERNAME: undefined },
  })
  const ready = Promise.withResolvers<AtlasOwnershipNativeReady>()
  const exited = Promise.withResolvers<{ code: number | null; signal: string | null }>()
  const deadline = AbortSignal.timeout(540_000)
  const lifecycle: Record<string, unknown> = { schemaVersion: 1, deadlineExpired: false, temporaryRemoved: false }
  const expire = () => {
    lifecycle.deadlineExpired = true
    ready.reject(new Error("Native Ownership host exceeded its bounded lifetime"))
    child.kill("SIGKILL")
    // A descendant can retain pipes even after the direct child exited. Cut those handles on a failed deadline.
    child.stdin.destroy()
    child.stdout.destroy()
    child.stderr.destroy()
  }
  deadline.addEventListener("abort", expire, { once: true })
  let buffer = ""
  child.stdout.on("data", (chunk: Buffer) => {
    appendFileSync(logPath, chunk)
    buffer += chunk.toString("utf8")
    for (;;) {
      const end = buffer.indexOf("\n")
      if (end < 0) break
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 1)
      if (!line.startsWith("ATLAS_OWNERSHIP_NATIVE_READY ")) continue
      try { ready.resolve(JSON.parse(line.slice("ATLAS_OWNERSHIP_NATIVE_READY ".length)) as AtlasOwnershipNativeReady) }
      catch (error) { ready.reject(error) }
    }
  })
  child.stderr.on("data", (chunk: Buffer) => appendFileSync(logPath, chunk))
  child.once("error", (error) => { appendFileSync(logPath, `${error.stack ?? error.message}\n`); ready.reject(error) })
  child.once("exit", (_code, signal) => {
    // A signalled descendant may retain stdio. This already fails qualification and must not hang cleanup.
    if (signal) { child.stdin.destroy(); child.stdout.destroy(); child.stderr.destroy() }
  })
  child.once("close", (code, signal) => {
    deadline.removeEventListener("abort", expire)
    exited.resolve({ code, signal })
    ready.reject(new Error(`Native Ownership host exited before readiness (${code ?? signal}); see ${logPath}`))
  })
  const readReceipt = () => JSON.parse(readFileSync(receiptPath, "utf8")) as Record<string, unknown>
  const close = async () => {
    child.stdin.end()
    const result = await exited.promise
    try {
      await testInfo.attach("atlas-ownership-native-host-log", { path: logPath, contentType: "text/plain" })
      if (existsSync(receiptPath)) await testInfo.attach("atlas-ownership-native-host", { path: receiptPath, contentType: "application/json" })
      assert.equal(result.code, 0, JSON.stringify(result))
      assert.equal(lifecycle.deadlineExpired, false)
      const receipt = readReceipt()
      assert.equal(receipt.state, "completed")
      return receipt
    } finally {
      rmSync(temporary, { recursive: true, force: true })
      lifecycle.temporaryRemoved = !existsSync(temporary)
      lifecycle.exit = result
      writeFileSync(lifecyclePath, JSON.stringify(lifecycle, null, 2) + "\n")
      await testInfo.attach("atlas-ownership-native-lifecycle", { path: lifecyclePath, contentType: "application/json" })
    }
  }
  try { return { ready: await ready.promise, close, readReceipt } }
  catch (error) {
    try { await close() }
    catch (cleanup) { throw new AggregateError([error, cleanup], "Native Ownership setup failed") }
    throw error
  }
}

export async function prepareOwnershipPage(page: Page, native: AtlasOwnershipNativeReady) {
  // Includes the server-scoped layout key used by the real shell. No API route is intercepted or fulfilled.
  await page.addInitScript(({ directory, origin }) => {
    localStorage.setItem("orchestra.settings.dat:defaultServerUrl", origin)
    localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
    localStorage.setItem("orchestra-theme-id", "oc-2")
    localStorage.setItem("orchestra-color-scheme", "light")
    localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "br" }))
    localStorage.setItem("orchestra.global.dat:server", JSON.stringify({ list: [origin],
      projects: { [origin]: [{ worktree: directory, expanded: true }] }, lastProject: { [origin]: directory } }))
    const layout = JSON.stringify({ home: { selection: { server: origin, directory } } })
    localStorage.setItem("orchestra.global.dat:layout", layout)
    localStorage.setItem(`orchestra.global.dat:${origin}\u0000layout`, layout)
  }, native)
}

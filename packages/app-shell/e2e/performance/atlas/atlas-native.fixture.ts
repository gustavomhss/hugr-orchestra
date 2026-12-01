import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page, TestInfo } from "@playwright/test"
import type { AtlasNativeReady } from "./atlas-native.runtime"

/** Boots the real HttpApi in Bun; the browser does not intercept or fulfill any API request. */
export async function startAtlasNative(testInfo: TestInfo) {
  assert.ok(process.env.CI === "true" && process.env.GITHUB_WORKSPACE, "Actions checkout required")
  const temporary = mkdtempSync(join(tmpdir(), "atlas-performance-"))
  const receiptPath = testInfo.outputPath("atlas-native-receipt.json")
  const logPath = testInfo.outputPath("atlas-native.log")
  mkdirSync(join(temporary, "tmp"), { recursive: true })
  writeFileSync(logPath, "")
  const child = spawn(
    process.versions.bun ? process.execPath : "bun",
    [fileURLToPath(new URL("./atlas-native.runtime.ts", import.meta.url)), process.env.GITHUB_WORKSPACE, receiptPath],
    {
      cwd: process.env.GITHUB_WORKSPACE,
      stdio: ["pipe", "pipe", "pipe"],
      // A bounded child lifetime is a failure deadline, never a readiness delay.
      timeout: 1_500_000,
      env: {
        ...process.env,
        BUN_BE_BUN: "1",
        TMPDIR: join(temporary, "tmp"),
        ORCHESTRA_TEST_HOME: temporary,
        ORCHESTRA_DB: join(temporary, "orchestra.sqlite"),
        XDG_DATA_HOME: join(temporary, "data"),
        XDG_CONFIG_HOME: join(temporary, "config"),
        XDG_CACHE_HOME: join(temporary, "cache"),
        XDG_STATE_HOME: join(temporary, "state"),
        ORCHESTRA_CONFIG_DIR: join(temporary, "config"),
        ORCHESTRA_INHERIT_CREDENTIALS: "0",
        ORCHESTRA_DISABLE_MODELS_FETCH: "1",
        ORCHESTRA_DISABLE_PROJECT_CONFIG: "1",
        ORCHESTRA_EXPERIMENTAL_DISABLE_FILEWATCHER: "1",
        ORCHESTRA_SERVER_PASSWORD: undefined,
      },
    },
  )
  const ready = Promise.withResolvers<AtlasNativeReady>()
  const exited = Promise.withResolvers<{ code: number | null; signal: string | null }>()
  let buffer = ""
  child.stdout.on("data", (chunk: Buffer) => {
    appendFileSync(logPath, chunk)
    buffer += chunk.toString("utf8")
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      // Forward only fixture-authored structured milestones, never subprocess output or environment values.
      if (line.startsWith("ATLAS_PERFORMANCE_NATIVE_PROGRESS ")) process.stdout.write(`${line}\n`)
      if (line.startsWith("ATLAS_PERFORMANCE_NATIVE_READY ")) {
        try {
          ready.resolve(JSON.parse(line.slice("ATLAS_PERFORMANCE_NATIVE_READY ".length)))
        } catch (error) {
          ready.reject(error)
        }
      }
    }
  })
  child.stderr.on("data", (chunk: Buffer) => appendFileSync(logPath, chunk))
  child.once("error", (error) => {
    appendFileSync(logPath, `${error.stack ?? error.message}\n`)
    ready.reject(error)
  })
  child.once("close", (code, signal) => {
    exited.resolve({ code, signal })
    ready.reject(new Error(`Native fixture exited before readiness (${code ?? signal}); see ${logPath}`))
  })
  const close = async () => {
    child.stdin.end()
    const result = await exited.promise
    try {
      await testInfo.attach("atlas-native-log", { path: logPath, contentType: "text/plain" })
      const native = JSON.parse(readFileSync(receiptPath, "utf8")) as Record<string, unknown>
      await testInfo.attach("atlas-native-receipt", { path: receiptPath, contentType: "application/json" })
      assert.equal(result.code, 0, JSON.stringify({ result, native }))
      assert.equal(native.state, "completed")
      return native
    } finally {
      rmSync(temporary, { recursive: true, force: true })
    }
  }
  try {
    return { ready: await ready.promise, close, receiptPath }
  } catch (error) {
    // Preserve the blocked receipt/log even if native setup never reached the HTTP listener.
    try {
      await close()
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], "Native benchmark setup failed")
    }
    throw error
  }
}

export async function prepareAtlasPage(page: Page, native: AtlasNativeReady) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" })
  await page.addInitScript(({ directory, origin }) => {
    localStorage.setItem("orchestra.settings.dat:defaultServerUrl", origin)
    localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
    localStorage.setItem("orchestra-theme-id", "oc-2")
    localStorage.setItem("orchestra-color-scheme", "light")
    localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "br" }))
    localStorage.setItem(
      "orchestra.global.dat:server",
      JSON.stringify({
        list: [origin],
        projects: { [origin]: [{ worktree: directory, expanded: true }] },
        lastProject: { [origin]: directory },
      }),
    )
    localStorage.setItem(
      "orchestra.global.dat:layout",
      JSON.stringify({ home: { selection: { server: origin, directory } } }),
    )
  }, native)
}

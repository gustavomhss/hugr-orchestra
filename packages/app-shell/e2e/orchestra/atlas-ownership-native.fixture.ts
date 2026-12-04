import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page, TestInfo } from "@playwright/test"
import type { AtlasOwnershipNativeReady } from "./atlas-ownership-native.runtime"

/** A test-only launcher. No Core runtime enters Playwright's Node transform; every browser API request is real. */
export async function startOwnershipNative(testInfo: TestInfo, corpusName = "corpus") {
  assert.equal(process.env.CI, "true")
  assert.ok(process.env.GITHUB_WORKSPACE)
  assert.match(corpusName, /^[a-z][a-z-]*$/)
  const name = corpusName === "corpus" ? "" : `-${corpusName}`
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), "atlas-ownership-native-")))
  mkdirSync(join(temporary, "tmp"), { recursive: true })
  let active: Awaited<ReturnType<typeof launchOwnershipNative>> | undefined
  const processes: { phase: string; processId: number }[] = []
  const close = async () => {
    try { return active ? await active.stop() : undefined }
    finally {
      rmSync(temporary, { recursive: true, force: true })
      const path = testInfo.outputPath(`atlas-ownership-native-lifecycle${name}.json`)
      writeFileSync(path, JSON.stringify({ schemaVersion: 1, processes,
        temporaryRemoved: !existsSync(temporary) }, null, 2) + "\n")
      await testInfo.attach(`atlas-ownership-native-lifecycle${name}`, { path, contentType: "application/json" })
    }
  }
  try {
    active = await launchOwnershipNative(testInfo, temporary, corpusName, "initial")
    processes.push({ phase: "initial", processId: active.ready.processId })
    return {
      get ready() { return active!.ready },
      readReceipt() { return active!.readReceipt() },
      async restart() {
        assert.equal(processes.length, 1, "This journey permits one explicit host restart")
        const prior = active!
        const before = await prior.stop()
        // Preserve the same isolated home, SQLite database and journal. The replacement does not seed new data.
        active = await launchOwnershipNative(testInfo, temporary, corpusName, "restart", prior.receiptPath)
        processes.push({ phase: "restart", processId: active.ready.processId })
        assert.notEqual(active.ready.processId, prior.ready.processId)
        assert.equal(active.ready.origin, prior.ready.origin)
        assert.equal(active.ready.directory, prior.ready.directory)
        assert.equal(active.ready.projectId, prior.ready.projectId)
        assert.equal(active.ready.accessContextId, prior.ready.accessContextId)
        assert.equal(active.ready.corpusRevision, prior.ready.corpusRevision)
        return { before, previousReady: prior.ready, ready: active.ready }
      },
      close,
    }
  } catch (error) {
    try { await close() }
    catch (cleanup) { throw new AggregateError([error, cleanup], "Native Ownership setup failed") }
    throw error
  }
}

async function launchOwnershipNative(testInfo: TestInfo, temporary: string, corpusName: string, phase: "initial" | "restart", previousReceiptPath?: string) {
  const name = corpusName === "corpus" ? "" : `-${corpusName}`
  const suffix = `${name}${phase === "initial" ? "" : "-restart"}`
  const receiptPath = testInfo.outputPath(`atlas-ownership-native-host${suffix}.json`)
  const logPath = testInfo.outputPath(`atlas-ownership-native-host${suffix}.log`)
  const lifecyclePath = testInfo.outputPath(`atlas-ownership-native-process-${phase}${name}.json`)
  writeFileSync(logPath, "")
  const child = spawn(process.versions.bun ? process.execPath : "bun", [
    fileURLToPath(new URL("./atlas-ownership-native.runtime.ts", import.meta.url)),
    process.env.GITHUB_WORKSPACE!, temporary, receiptPath, previousReceiptPath ?? "", corpusName,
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
  const lifecycle: Record<string, unknown> = { schemaVersion: 1, phase, processId: child.pid, deadlineExpired: false }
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
  const stopped: { result?: Promise<Record<string, unknown>> } = {}
  const stop = () => {
    if (stopped.result) return stopped.result
    stopped.result = (async () => {
      child.stdin.end()
      const result = await exited.promise
      try {
        await testInfo.attach(`atlas-ownership-native-host-log${suffix}`, { path: logPath, contentType: "text/plain" })
        if (existsSync(receiptPath)) await testInfo.attach(`atlas-ownership-native-host${suffix}`, { path: receiptPath, contentType: "application/json" })
        assert.equal(result.code, 0, JSON.stringify(result))
        assert.equal(lifecycle.deadlineExpired, false)
        const receipt = readReceipt()
        assert.equal(receipt.state, "completed")
        return receipt
      } finally {
        lifecycle.exit = result
        writeFileSync(lifecyclePath, JSON.stringify(lifecycle, null, 2) + "\n")
        await testInfo.attach(`atlas-ownership-native-process-${phase}${name}`, { path: lifecyclePath, contentType: "application/json" })
      }
    })()
    return stopped.result
  }
  try { return { ready: await ready.promise, stop, readReceipt, receiptPath } }
  catch (error) {
    try { await stop() }
    catch (cleanup) { throw new AggregateError([error, cleanup], "Native Ownership setup failed") }
    throw error
  }
}

export async function prepareOwnershipPage(page: Page, native: AtlasOwnershipNativeReady, others: readonly AtlasOwnershipNativeReady[] = []) {
  // Includes the server-scoped layout key used by the real shell. No API route is intercepted or fulfilled.
  await page.addInitScript(({ directory, origin, servers }) => {
    localStorage.setItem("orchestra.settings.dat:defaultServerUrl", origin)
    localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
    localStorage.setItem("orchestra-theme-id", "oc-2")
    localStorage.setItem("orchestra-color-scheme", "light")
    localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "br" }))
    localStorage.setItem("orchestra.global.dat:server", JSON.stringify({ list: servers.map((server) => server.origin),
      projects: Object.fromEntries(servers.map((server) => [server.origin, [{ worktree: server.directory, expanded: true }]])),
      lastProject: Object.fromEntries(servers.map((server) => [server.origin, server.directory])) }))
    const layout = JSON.stringify({ home: { selection: { server: origin, directory } } })
    localStorage.setItem("orchestra.global.dat:layout", layout)
    localStorage.setItem(`orchestra.global.dat:${origin}\u0000layout`, layout)
  }, { ...native, servers: [native, ...others].map((server) => ({ origin: server.origin, directory: server.directory })) })
}

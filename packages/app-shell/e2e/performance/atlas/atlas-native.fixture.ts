import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page, TestInfo } from "@playwright/test"
import type { AtlasNativeReady } from "./atlas-native.runtime"

const technicalPhases = ["preparation-start", "preparation-complete", "indexing-start", "indexing-complete",
  "index-package-resolution-start", "index-package-resolution-complete", "index-process-start", "index-process-complete",
  "store-audit-start", "store-audit-complete", "http-start", "http-ready", "snapshot-start", "snapshot-complete",
  "corpus-audit-start", "corpus-audit-complete", "ready", "blocked", "cleanup-start", "cleanup-complete",
  "diagnostic-unavailable", "diagnostic-index-host", "diagnostic-index-cgroup", "diagnostic-index-cgroup-events",
  "diagnostic-index-end", "fixture-process-error", "fixture-process-exit", "fixture-stdio-close", "fixture-deadline"] as const
const technicalMetrics = ["rssBytes", "heapUsedBytes", "availableMemoryBytes", "operationElapsedMs",
  "hostAvailableBytes", "hostOomKill", "unavailableCount", "observedProcesses", "observedCgroups",
  "cgroupIndex", "currentBytes", "maxBytes", "observations", "code"] as const
const technicalCounters = ["low", "high", "max", "oom", "oom_kill", "oom_group_kill"] as const
const technicalScopes = ["local-cgroup-only", "unknown-mount-event-scope", "local-by-memory_localevents-mount",
  "hierarchical-including-descendants"] as const

/** Strict public projection: no native paths, keys, command arguments, ledger records or error text. */
export type AtlasNativeTechnicalObservation = {
  phase: typeof technicalPhases[number]
  at: string
  elapsedMs: number | null
  kind: "milestone" | "resource"
  point?: "start" | "interval" | "complete"
  scope?: typeof technicalScopes[number]
  outcome?: "success" | "failure"
  signal?: "SIGKILL" | "SIGTERM" | "SIGINT" | "SIGABRT" | "SIGSEGV" | "SIGBUS" | "other" | null
  unlimited?: boolean
  metrics: Partial<Record<typeof technicalMetrics[number], number | null>>
  counters?: Partial<Record<typeof technicalCounters[number], number | null>>
}

/** Boots the real HttpApi in Bun; the browser does not intercept or fulfill any API request. */
export async function startAtlasNative(testInfo: TestInfo, options: {
  diagnostics?: boolean
  ownProfile?: boolean
  onTechnicalObservation?: (observation: AtlasNativeTechnicalObservation) => void
} = {}) {
  assert.ok(process.env.CI === "true" && process.env.GITHUB_WORKSPACE, "Actions checkout required")
  const temporary = mkdtempSync(join(tmpdir(), "atlas-performance-"))
  const receiptPath = testInfo.outputPath("atlas-native-receipt.json")
  const logPath = testInfo.outputPath("atlas-native.log")
  const exitPath = testInfo.outputPath("atlas-native-process-exit.json")
  const deadlinePath = testInfo.outputPath("atlas-native-deadline.json")
  mkdirSync(join(temporary, "tmp"), { recursive: true })
  writeFileSync(logPath, "")
  const started = performance.now()
  const deadline = AbortSignal.timeout(1_500_000)
  const child = spawn(
    process.versions.bun ? process.execPath : "bun",
    [fileURLToPath(new URL("./atlas-native.runtime.ts", import.meta.url)), process.env.GITHUB_WORKSPACE, receiptPath,
      ...(options.diagnostics ? ["--diagnostics"] : []), ...(options.ownProfile ? ["--own-profile"] : [])],
    {
      cwd: process.env.GITHUB_WORKSPACE,
      stdio: ["pipe", "pipe", "pipe"],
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
  let lastProgressLine: string | null = null
  let deadlineExpired = false
  let lifecycleFailure: unknown
  const observe = (input: string | Record<string, unknown>) => {
    if (!options.onTechnicalObservation) return
    try {
      const value: unknown = typeof input === "string" ? JSON.parse(input) : input
      assert.ok(value && typeof value === "object" && !Array.isArray(value))
      const raw = value as Record<string, unknown>
      const phase = technicalPhases.find((candidate) => candidate === raw.phase)
      if (!phase) return // Full diagnostic observations remain in the existing private native log.
      const numeric = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null
      const metrics = Object.fromEntries(technicalMetrics.filter((key) => key in raw).map((key) => [key, numeric(raw[key])]))
      const counters = raw.counters && typeof raw.counters === "object" && !Array.isArray(raw.counters)
        ? raw.counters as Record<string, unknown> : undefined
      const signals = ["SIGKILL", "SIGTERM", "SIGINT", "SIGABRT", "SIGSEGV", "SIGBUS"] as const
      options.onTechnicalObservation({ phase, at: new Date().toISOString(), elapsedMs: numeric(raw.elapsedMs),
        kind: ["diagnostic-index-host", "diagnostic-index-cgroup", "diagnostic-index-cgroup-events"].includes(phase) ? "resource" : "milestone",
        point: raw.point === "start" || raw.point === "interval" || raw.point === "complete" ? raw.point : undefined,
        scope: technicalScopes.find((candidate) => candidate === raw.scope),
        outcome: raw.outcome === "success" || raw.outcome === "Success" ? "success"
          : raw.outcome === "failure" || raw.outcome === "Failure" ? "failure" : undefined,
        signal: raw.signal === null ? null : raw.signal === undefined ? undefined : signals.find((signal) => signal === raw.signal) ?? "other",
        unlimited: phase === "diagnostic-index-cgroup" ? raw.maxBytes === "max" : undefined, metrics,
        counters: counters ? Object.fromEntries(technicalCounters.map((key) => [key, numeric(counters[key])])) : undefined })
    } catch (error) {
      // Observer failures never interrupt native work or escape its stream callbacks; cleanup retains them.
      lifecycleFailure = lifecycleFailure === undefined ? error
        : new AggregateError([lifecycleFailure, error], "Native technical observation failed")
    }
  }
  const expire = () => {
    deadlineExpired = true
    observe({ phase: "fixture-deadline", elapsedMs: performance.now() - started })
    const receipt = {
      schemaVersion: 1,
      kind: "atlas-native-deadline",
      revision: process.env.GITHUB_SHA ?? null,
      repeatEachIndex: testInfo.repeatEachIndex,
      at: new Date().toISOString(),
      elapsedMs: performance.now() - started,
      deadlineMs: 1_500_000,
      lastProgressLine,
      code: child.exitCode,
      signal: child.signalCode,
      stdioCutoff: true,
      qualification: "NOT_CERTIFIED",
    }
    try {
      writeFileSync(deadlinePath, JSON.stringify(receipt, null, 2) + "\n")
      process.stdout.write(`ATLAS_PERFORMANCE_NATIVE_DEADLINE ${JSON.stringify(receipt)}\n`)
    } catch (error) {
      lifecycleFailure = lifecycleFailure === undefined
        ? error
        : new AggregateError([lifecycleFailure, error], "Native lifecycle recording failed")
    } finally {
      // The runtime handles SIGTERM; the existing 25-minute failure deadline covers exit AND pipe closure.
      // This is a failure bound, not a readiness delay. Normal cleanup still uses stdin EOF.
      try {
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL")
      } catch (error) {
        lifecycleFailure = lifecycleFailure === undefined
          ? error
          : new AggregateError([lifecycleFailure, error], "Native lifecycle termination failed")
      } finally {
        child.stdin.destroy()
        child.stdout.destroy()
        child.stderr.destroy()
        ready.reject(new Error("Native fixture exceeded its existing 25-minute lifetime; see deadline receipt"))
      }
    }
  }
  deadline.addEventListener("abort", expire, { once: true })
  child.stdout.on("data", (chunk: Buffer) => {
    appendFileSync(logPath, chunk)
    buffer += chunk.toString("utf8")
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      // Forward only fixture-authored structured milestones, never subprocess output or environment values.
      if (line.startsWith("ATLAS_PERFORMANCE_NATIVE_PROGRESS ")) {
        lastProgressLine = line
        process.stdout.write(`${line}\n`)
        observe(line.slice("ATLAS_PERFORMANCE_NATIVE_PROGRESS ".length))
      }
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
    observe({ phase: "fixture-process-error", elapsedMs: performance.now() - started })
    appendFileSync(logPath, `${error.stack ?? error.message}\n`)
    ready.reject(error)
  })
  child.once("exit", (code, signal) => {
    observe({ phase: "fixture-process-exit", elapsedMs: performance.now() - started, code, signal })
    const receipt = {
      schemaVersion: 1,
      kind: "atlas-native-process-exit",
      revision: process.env.GITHUB_SHA ?? null,
      repeatEachIndex: testInfo.repeatEachIndex,
      at: new Date().toISOString(),
      elapsedMs: performance.now() - started,
      deadlineMs: 1_500_000,
      deadlineSignal: "SIGKILL",
      code,
      signal,
      lastProgressLine,
      stdioCutoff: signal !== null,
      qualification: "NOT_CERTIFIED",
      limitation: "A process exit is not native cleanup or store-preservation evidence; hard worker loss may prevent this record.",
    }
    try {
      writeFileSync(exitPath, JSON.stringify(receipt, null, 2) + "\n")
      process.stdout.write(`ATLAS_PERFORMANCE_NATIVE_EXIT ${JSON.stringify(receipt)}\n`)
    } catch (error) {
      lifecycleFailure = lifecycleFailure === undefined
        ? error
        : new AggregateError([lifecycleFailure, error], "Native lifecycle recording failed")
    } finally {
      if (signal !== null) {
        // A descendant can retain inherited pipe handles after the direct child exits.
        // Signaled runs already fail; record the cutoff instead of waiting indefinitely for those pipes.
        child.stdin.destroy()
        child.stdout.destroy()
        child.stderr.destroy()
      }
    }
  })
  child.once("close", (code, signal) => {
    observe({ phase: "fixture-stdio-close", elapsedMs: performance.now() - started, code, signal })
    deadline.removeEventListener("abort", expire)
    exited.resolve({ code, signal })
    ready.reject(new Error(`Native fixture exited before readiness (${code ?? signal}); see ${logPath}`))
  })
  const close = async () => {
    child.stdin.end()
    const result = await exited.promise
    try {
      await testInfo.attach("atlas-native-log", { path: logPath, contentType: "text/plain" })
      const ownProfilePath = join(testInfo.outputDir, "atlas-own-profile.json")
      if (existsSync(ownProfilePath))
        await testInfo.attach("atlas-own-profile", { path: ownProfilePath, contentType: "application/json" })
      if (existsSync(exitPath))
        await testInfo.attach("atlas-native-process-exit", { path: exitPath, contentType: "application/json" })
      if (existsSync(deadlinePath))
        await testInfo.attach("atlas-native-deadline", { path: deadlinePath, contentType: "application/json" })
      if (lifecycleFailure !== undefined) throw lifecycleFailure
      const native = JSON.parse(readFileSync(receiptPath, "utf8")) as Record<string, unknown>
      await testInfo.attach("atlas-native-receipt", { path: receiptPath, contentType: "application/json" })
      assert.equal(result.code, 0, JSON.stringify({ result, native }))
      assert.equal(deadlineExpired, false, "Native process or stdio closure exceeded the fixed lifetime")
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

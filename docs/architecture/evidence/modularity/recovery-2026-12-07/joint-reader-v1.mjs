import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const here = fs.realpathSync(path.dirname(process.argv[1]))
const runtime = JSON.parse(fs.readFileSync(path.join(here, "runtime.json"), "utf8"))
const context = JSON.parse(fs.readFileSync(path.join(here, "reader-context.json"), "utf8"))
const CONFIG = runtime.reader.config
const REPOSITORY = CONFIG.repository
const root = fs.realpathSync(process.env.GITHUB_WORKSPACE)
const evidence = fs.realpathSync(path.join(here, "private", "reader"))
const progressFile = path.join(here, "reader-progress.json")
const resultFile = path.join(here, "reader-result.json")
const usageFile = path.join(here, "usage.json")
const began = process.hrtime.bigint()
const elapsed = () => Number(process.hrtime.bigint() - began) / 1e9
const hash = bytes => createHash("sha256").update(bytes).digest("hex")
const blob = bytes => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex")
const flags = { testsRerun: false, rawLogsRetained: false, privateValuesAndDigestsRetained: false,
  originalFailureChanged: false, productQualificationDeclared: false }
const report = { format: 1, phase: "CANONICAL_READER_DIAGNOSTIC", status: "NOT_REACHED",
  canonical: CONFIG.canonical, requests: [], firstFailure: null, ...flags }
let current = null
let stepName = "REPORT_FINALIZATION"
let active = null

function write(file, value) {
  const bytes = Buffer.from(JSON.stringify(value) + "\n")
  assert(bytes.length <= 65536)
  const temporary = file + ".next"
  const fd = fs.openSync(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600)
  try { fs.writeFileSync(fd, bytes) } finally { fs.closeSync(fd) }
  fs.renameSync(temporary, file)
}
function snapshot() {
  write(progressFile, { format: 1, request: current?.request ?? null, substep: stepName,
    elapsedSeconds: elapsed(), active, report })
}
function usageRead() {
  const value = JSON.parse(fs.readFileSync(usageFile, "utf8"))
  assert(Number.isSafeInteger(value.calls) && value.calls >= 0 && value.calls <= 128)
  assert(Number.isSafeInteger(value.bytes) && value.bytes >= 0 && value.bytes <= 16777216)
  assert(value.inflight === null)
  return value
}
function kind(error) {
  const code = error?.code
  if (["ETIMEDOUT", "ENOBUFS", "ENOENT", "EACCES", "EPIPE"].includes(code)) return code
  if (code === "ERR_ASSERTION") return "ASSERTION"
  if (error instanceof SyntaxError) return "JSON_PARSE"
  if (error instanceof TypeError) return "TYPE_ERROR"
  return "OTHER"
}
function signalKind(value) {
  return value === null || value === undefined ? null :
    ["SIGTERM", "SIGKILL"].includes(value) ? value : "OTHER"
}
function fail(error, row) {
  const item = { request: current?.request ?? null, substep: stepName,
    status: error?.diagnosticStatus ?? "ASSERTION_REJECTED", errorKind: kind(error),
    exitCode: row?.exitCode ?? null, signal: row?.signal ?? null }
  report.firstFailure ??= item
  if (current) {
    current.firstFailure ??= item
    current.status = item.status
  }
  report.status = item.status
  return item
}
function step(name, operation) {
  assert(runtime.reader.substeps.includes(name))
  stepName = name
  const before = elapsed()
  if (current) current.steps.push({ substep: name, status: "NOT_REACHED", durationMs: 0 })
  snapshot()
  try {
    assert(elapsed() < context.maximumWorkSeconds)
    const value = operation()
    assert(elapsed() < context.maximumWorkSeconds)
    const row = current?.steps.at(-1)
    if (row) { row.status = "PASS"; row.durationMs = Math.min(600000, Math.floor((elapsed() - before) * 1000)) }
    snapshot()
    return value
  } catch (error) {
    const item = fail(error, current?.lastCommand)
    const row = current?.steps.at(-1)
    if (row) {
      row.status = item.status
      row.durationMs = Math.min(600000, Math.floor((elapsed() - before) * 1000))
      row.errorKind = item.errorKind
    }
    snapshot()
    throw error
  }
}
function command(args, env, metadata = false) {
  const remaining = context.maximumWorkSeconds - elapsed()
  assert(remaining > 2)
  let usage = metadata ? usageRead() : null
  const cap = metadata ? Math.min(4194304, 16777216 - usage.bytes) : 64 * 1024 * 1024
  assert(cap > 0)
  if (usage) {
    assert(usage.calls < 128)
    usage.calls++
    usage.inflight = { kind: "READER_METADATA", maximum: cap }
    write(usageFile, usage)
  }
  active = { substep: stepName, startElapsedSeconds: elapsed(),
    maximumSeconds: Math.min(90, remaining), metadata, maximumBytes: cap }
  snapshot()
  const before = elapsed()
  let result
  try {
    result = spawnSync("gh", args, { env, encoding: "utf8",
      timeout: Math.max(1, Math.floor(Math.min(90000, remaining * 1000))), maxBuffer: cap })
  } catch (error) {
    error.diagnosticStatus = "COMMAND_FAILED"
    throw error
  } finally {
    active = null
  }
  const stdoutBytes = Buffer.byteLength(result.stdout ?? "")
  const stderrBytes = Buffer.byteLength(result.stderr ?? "")
  const row = { exitCode: Number.isSafeInteger(result.status) ? result.status : null,
    signal: signalKind(result.signal), stdoutBytes, stderrBytes,
    durationMs: Math.min(600000, Math.floor((elapsed() - before) * 1000)) }
  if (current) {
    current.lastCommand = row
    current.commands.push({ substep: stepName, ...row })
  }
  if (usage) {
    usage.bytes += stdoutBytes
    usage.inflight = null
    write(usageFile, usage)
    assert(usage.bytes <= 16777216 && stdoutBytes <= cap)
  }
  snapshot()
  if (result.error || result.status !== 0) {
    const error = result.error ?? new Error()
    error.diagnosticStatus = result.error?.code === "ETIMEDOUT" ? "DEADLINE_EXCEEDED" : "COMMAND_FAILED"
    fail(error, row)
    throw error
  }
  assert(stdoutBytes <= cap && stderrBytes <= cap)
  return result.stdout
}
function api(route) {
  const allowed = new Set()
  for (const selection of CONFIG.requests) {
    const input = CONFIG.runs.find(item => item.request === selection.id)
    allowed.add("actions/runs/" + input.runId + "/attempts/" + input.attempt)
    allowed.add("actions/runs/" + input.runId + "/attempts/" + input.attempt + "/jobs?per_page=100")
    allowed.add("git/commits/" + selection.product)
    allowed.add("git/commits/" + selection.qualification)
    allowed.add("compare/" + selection.product + "..." + selection.qualification)
    for (const file of [".ci-run.json", selection.wrapper.path, CONFIG.workflow.path,
      CONFIG.canonical.path, selection.directory + "/bunfig.toml"])
      allowed.add("contents/" + file + "?ref=" + selection.qualification)
  }
  assert(allowed.has(route))
  return JSON.parse(command(["api", "repos/" + REPOSITORY + "/" + route], undefined, true))
}
function validateSource(result, expected) {
  assert.equal(result.type, "file")
  assert.equal(result.sha, expected.blob)
  assert.equal(result.encoding, "base64")
  const content = Buffer.from(result.content.replace(/\s/g, ""), "base64")
  assert.equal(content.length, expected.bytes)
  assert.equal(hash(content), expected.sha256)
  assert.equal(blob(content), expected.blob)
  return content
}
function cleanupCache(directory) {
  stepName = "PRIVATE_CACHE_CLEANUP"
  const before = elapsed()
  const row = { substep: stepName, status: "NOT_REACHED", durationMs: 0 }
  current.steps.push(row)
  snapshot()
  try {
    if (directory) {
      assert(path.dirname(directory) === evidence)
      const item = fs.lstatSync(directory)
      assert(item.isDirectory() && !item.isSymbolicLink() && (item.mode & 0o777) === 0o700)
      fs.rmSync(directory, { recursive: true, force: false, maxRetries: 0 })
      current.privateCache.removed = !fs.existsSync(directory)
      assert(current.privateCache.removed)
    }
    assert(elapsed() < context.maximumWorkSeconds)
    row.status = "PASS"
  } catch (error) {
    error.diagnosticStatus = "CLEANUP_FAILED"
    fail(error)
    row.status = "CLEANUP_FAILED"
    row.errorKind = kind(error)
    throw error
  } finally {
    row.durationMs = Math.min(600000, Math.floor((elapsed() - before) * 1000))
    snapshot()
  }
}
async function run() {
  assert(process.platform === "linux" && process.arch === "x64" && process.env.CI === "true")
  assert(typeof Bun !== "undefined" && Bun.version === "1.3.14")
  const runnerTemp = fs.realpathSync(process.env.RUNNER_TEMP)
  const relative = path.relative(runnerTemp, evidence)
  assert(relative && !path.isAbsolute(relative) && relative.split(path.sep)[0] !== "..")
  assert(fs.lstatSync(evidence).isDirectory() && !fs.lstatSync(evidence).isSymbolicLink())
  const runs = CONFIG.runs
  assert.equal(runs.length, CONFIG.requests.length)
  assert.deepEqual(runs.map(item => item.request).sort(), CONFIG.requests.map(item => item.id).sort())
  assert(runs.every(item => Number.isSafeInteger(item.runId) && item.runId > 0 &&
    Number.isSafeInteger(item.jobId) && item.jobId > 0 && Number.isSafeInteger(item.attempt) &&
    item.attempt > 0 && ["success", "failure"].includes(item.conclusion)))
  assert.equal(new Set(runs.map(item => item.runId)).size, runs.length)
  const canonicalFile = path.join(root, CONFIG.canonical.path)
  assert.equal(fs.realpathSync(canonicalFile), canonicalFile)
  assert(fs.lstatSync(canonicalFile).isFile() && !(fs.statSync(canonicalFile).mode & 0o111))
  const source = fs.readFileSync(canonicalFile)
  assert.equal(blob(source), CONFIG.canonical.blob)
  assert.equal(hash(source), CONFIG.canonical.sha256)
  const { controlVerdict, preloadsControl, reportLines, requireTestJobs } = await import(pathToFileURL(canonicalFile).href)
  report.requests = CONFIG.requests.map(selection => {
    const input = runs.find(item => item.request === selection.id)
    return { request: selection.id, runId: input.runId, attempt: input.attempt, jobId: input.jobId,
      product: selection.product, productTree: selection.productTree,
      qualification: selection.qualification, qualificationTree: selection.tree,
      originalConclusion: input.conclusion, status: "NOT_REACHED", firstFailure: null,
      steps: [], commands: [], lastCommand: null,
      applicable: null, verdict: "NOT_REACHED", privateCache: { created: false, removed: false },
      concordance: { source: false, currentConfig: false, historicalConfig: false } }
  })
  snapshot()
  for (const selection of CONFIG.requests) {
    current = report.requests.find(item => item.request === selection.id)
    const input = runs.find(item => item.request === selection.id)
    let cache = null
    let first = null
    try {
      const run = step("RUN_API", () => api("actions/runs/" + input.runId + "/attempts/" + input.attempt))
      step("RUN_ASSERTIONS", () => {
        assert.equal(run.repository?.full_name, REPOSITORY)
        assert.equal(run.head_repository?.full_name, REPOSITORY)
        assert.equal(run.id, input.runId)
        assert.equal(run.run_attempt, input.attempt)
        assert.equal(run.path, CONFIG.workflow.path)
        assert.equal(run.event, "push")
        assert.equal(run.head_branch, selection.branch)
        assert.equal(run.head_sha, selection.qualification)
        assert.equal(run.status, "completed")
        assert.equal(run.conclusion, input.conclusion)
      })
      const product = step("PRODUCT_COMMIT_API", () => api("git/commits/" + selection.product))
      step("ANCESTRY_AND_TREE_ASSERTIONS", () => assert.equal(product.tree.sha, selection.productTree))
      const commit = step("QUALIFICATION_COMMIT_API", () => api("git/commits/" + selection.qualification))
      step("ANCESTRY_AND_TREE_ASSERTIONS", () => {
        assert.equal(commit.tree.sha, selection.tree)
        assert.deepEqual(commit.parents.map(item => item.sha), [selection.product])
      })
      const comparison = step("EXACT_DELTA_API", () => api("compare/" + selection.product + "..." + selection.qualification))
      step("EXACT_DELTA_ASSERTIONS", () => {
        assert.equal(comparison.ahead_by, 1)
        assert.equal(comparison.total_commits, 1)
        assert.deepEqual(comparison.files.map(item => item.filename).sort(), [".ci-run.json", selection.wrapper.path].sort())
        assert(comparison.files.every(item => item.status === "added"))
      })
      const requestEntry = step("REQUEST_SOURCE_API", () => api("contents/.ci-run.json?ref=" + selection.qualification))
      const requestBytes = step("REQUEST_BYTES_ASSERTIONS", () => validateSource(requestEntry, selection.requestArtifact))
      const wrapperEntry = step("WRAPPER_SOURCE_API", () => api("contents/" + selection.wrapper.path + "?ref=" + selection.qualification))
      step("WRAPPER_BYTES_ASSERTIONS", () => validateSource(wrapperEntry, selection.wrapper))
      step("REQUEST_BYTES_ASSERTIONS", () => {
        assert.equal(requestBytes.toString("utf8"), JSON.stringify(selection.request))
        assert.deepEqual(selection.request.env, {})
      })
      step("CANONICAL_WORKFLOW_API", () => assert.equal(
        api("contents/" + CONFIG.workflow.path + "?ref=" + selection.qualification).sha, CONFIG.workflow.blob))
      step("CANONICAL_RULES_API", () => assert.equal(
        api("contents/" + CONFIG.canonical.path + "?ref=" + selection.qualification).sha, CONFIG.canonical.blob))
      current.concordance.source = true
      const page = step("JOB_ATTEMPT_API", () => api(
        "actions/runs/" + input.runId + "/attempts/" + input.attempt + "/jobs?per_page=100"))
      const jobs = step("CANONICAL_JOB_SELECTION", () => {
        assert.equal(page.total_count, page.jobs.length)
        return requireTestJobs("linux", page.jobs)
      })
      const job = step("EXACT_JOB_ASSERTIONS", () => {
        assert.equal(jobs.length, 1)
        const item = jobs[0]
        assert.equal(item.id, input.jobId)
        assert.equal(item.run_id, input.runId)
        assert.equal(item.status, "completed")
        assert.equal(item.conclusion, input.conclusion)
        const testSteps = item.steps.filter(value => value.name === "Run tests")
        assert.equal(testSteps.length, 1)
        assert.equal(testSteps[0].conclusion, input.conclusion)
        return item
      })
      cache = step("PRIVATE_CACHE_CREATE", () => {
        const directory = fs.mkdtempSync(path.join(evidence, "cache-"))
        current.privateCache.created = true
        fs.chmodSync(directory, 0o700)
        assert.equal(fs.statSync(directory).mode & 0o777, 0o700)
        assert(path.relative(path.join(here, "public"), directory).split(path.sep)[0] === "..")
        return directory
      })
      // The exact job-only command and attempt are retained; no alternate command is tried.
      let log
      try {
        log = step("JOB_LOG_COMMAND", () => command(
          ["run", "view", "--repo", REPOSITORY, "--job", String(job.id), "--attempt", String(input.attempt), "--log"],
          { ...process.env, XDG_CACHE_HOME: cache }))
      } catch (error) {
        first ??= error
        throw error
      } finally {
        try { cleanupCache(cache); cache = null } catch (error) { first ??= error }
      }
      if (first) throw first
      const lines = step("CANONICAL_REPORT_LINES", () => reportLines(job, log))
      step("NONEMPTY_REPORT_ASSERTION", () => assert(lines.length > 0))
      const configFile = path.join(root, selection.directory, "bunfig.toml")
      step("CURRENT_CONFIG_REALPATH", () => assert.equal(fs.realpathSync(configFile), configFile))
      const configBytes = step("CURRENT_CONFIG_READ", () => fs.readFileSync(configFile))
      step("CURRENT_CONFIG_BLOB_ASSERTION", () => assert.equal(blob(configBytes), selection.bunfigBlob))
      current.concordance.currentConfig = true
      const historicalConfig = step("HISTORICAL_CONFIG_API", () => api(
        "contents/" + selection.directory + "/bunfig.toml?ref=" + selection.qualification))
      step("HISTORICAL_CONFIG_ASSERTION", () => assert.equal(historicalConfig.sha, selection.bunfigBlob))
      current.concordance.historicalConfig = true
      const config = step("CONFIG_PARSE", () => Bun.TOML.parse(configBytes.toString("utf8")))
      const applicable = step("CANONICAL_PRELOAD_APPLICABILITY", () => preloadsControl(config))
      current.applicable = applicable
      step("EXPECTED_APPLICABILITY_ASSERTION", () => assert.equal(applicable, selection.expectsOmni))
      const verdict = step("CANONICAL_VERDICT", () => applicable ? controlVerdict(job, log) : undefined)
      step("CANONICAL_ACCEPTANCE_ASSERTION", () => {
        const normalized = verdict?.match(/^omni positive control: (pass|not applicable) \(/)?.[1]
        if (applicable) assert(normalized)
        current.verdict = applicable ? normalized : "not applicable"
      })
      current.status = "PASS"
    } catch (error) {
      first ??= error
      if (!current.firstFailure) fail(first, current.lastCommand)
      if (current.applicable === true && current.verdict === "NOT_REACHED" &&
          ["CANONICAL_VERDICT", "CANONICAL_ACCEPTANCE_ASSERTION"].includes(current.firstFailure.substep))
        current.verdict = "REJECTED"
    } finally {
      if (cache) {
        try { cleanupCache(cache) } catch (error) { first ??= error }
      }
      snapshot()
    }
    if (first || current.firstFailure) break
  }
  stepName = "REPORT_FINALIZATION"
  assert(elapsed() < context.maximumWorkSeconds)
  report.status = report.firstFailure ? report.firstFailure.status :
    report.requests.every(item => item.status === "PASS") ? "PASS" : "ASSERTION_REJECTED"
  write(resultFile, report)
  snapshot()
  return report.status === "PASS"
}
try {
  const passed = await run()
  process.exitCode = passed ? 0 : 1
} catch (error) {
  fail(error, current?.lastCommand)
  try { write(resultFile, report); snapshot() } catch {}
  process.exitCode = 1
}

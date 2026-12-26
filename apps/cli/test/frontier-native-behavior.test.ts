import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

type Trace = { kind: "native" | "summary"; bytes: number; action: string; facts: number; original: boolean; checkpoint: boolean }
type Receipt = { mode: string; capability: boolean; registered: number; readCount: number; summaryCount: number;
  beforeCompact: number; afterCompact: number; canonicalOutcome: string; decision: string; decisionSource: string;
  compactionEnded: number; traces: Trace[] }
const fixture = fileURLToPath(new URL("./fixture/frontier-native-behavior.ts", import.meta.url))
async function arm(mode: "off" | "facts" | "disabled"): Promise<Receipt> {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "frontier-product-behavior-")))
  const home = path.join(root, "home")
  await fs.mkdir(home)
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: home, USERPROFILE: home,
    XDG_DATA_HOME: path.join(home, "data"), XDG_CACHE_HOME: path.join(home, "cache"),
    XDG_CONFIG_HOME: path.join(home, "config"), XDG_STATE_HOME: path.join(home, "state"),
    TMPDIR: root, TMP: root, TEMP: root, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(home, ".gitconfig"),
    ORCHESTRA_DB: ":memory:", ORCHESTRA_TEST_HOME: home, ORCHESTRA_INHERIT_CREDENTIALS: "0",
    ORCHESTRA_DISABLE_MODELS_FETCH: "true", ORCHESTRA_DISABLE_AUTOUPDATE: "true",
    ORCHESTRA_RIVET_DECISION_CONTEXT: mode === "off" ? "off" : "facts",
  }
  try {
    const child = Bun.spawn([process.execPath, fixture, mode, root], { cwd: root, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
    const stop = setTimeout(() => child.kill(), 60_000)
    try {
      const [stdout, stderr, exit] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
      if (exit !== 0) throw new Error(`native fixture ${mode} failed (${exit}): ${stderr.slice(-8000)}\n${stdout.slice(-4000)}`)
      const lines = stdout.split("\n").filter((line) => line.startsWith("FRONTIER_NATIVE_RECEIPT "))
      expect(lines.length).toBe(1)
      return JSON.parse(lines[0].slice("FRONTIER_NATIVE_RECEIPT ".length)) as Receipt
    } finally { clearTimeout(stop) }
  } finally { await fs.rm(root, { recursive: true, force: true }) }
}

// This behavioral subprocess lane is qualified specifically on Linux CI.
test.skipIf(process.platform !== "linux")("native product composition compares actual CCP checkpoint and canonical Maestro fact with owner recall", async () => {
  const off = await arm("off")
  const facts = await arm("facts")
  const disabled = await arm("disabled")
  const metrics = (report: Receipt) => ({
    ...report,
    nativeRequests: report.traces.filter((trace) => trace.kind === "native").length,
    totalRequests: report.traces.length,
    normalizedBytes: report.traces.reduce((total, trace) => total + trace.bytes, 0),
    beforeActions: report.traces.slice(0, report.beforeCompact).map((trace) => trace.action),
    recallDiscoveries: report.traces.filter((trace) => trace.action === "discover:context_recall").length,
    recallSearches: report.traces.filter((trace) => trace.action === "recall-search").length,
    recallLookups: report.traces.filter((trace) => trace.action === "recall-lookup").length,
  })
  const baseline = metrics(off)
  const treatment = metrics(facts)
  // Report measurements before any assertions so a failed qualification still
  // preserves the full observations. A discover call is navigation; it is not
  // an actual recall acquisition. Neither kind is excluded from request/byte totals.
  console.log("frontier-native-behavior", JSON.stringify([baseline, treatment, metrics(disabled)]))
  console.log("frontier-native-comparison", JSON.stringify({
    samePreCompactActions: JSON.stringify(baseline.beforeActions) === JSON.stringify(treatment.beforeActions),
    nativeRequestsSaved: baseline.nativeRequests - treatment.nativeRequests,
    totalRequestsSaved: baseline.totalRequests - treatment.totalRequests,
    normalizedBytesSaved: baseline.normalizedBytes - treatment.normalizedBytes,
    recallDiscoveriesSaved: baseline.recallDiscoveries - treatment.recallDiscoveries,
    recallSearchesSaved: baseline.recallSearches - treatment.recallSearches,
    recallLookupsSaved: baseline.recallLookups - treatment.recallLookups,
  }))
  for (const report of [off, facts, disabled]) {
    // Expected outcome fixed independently from the scripted decision: actual
    // canonical admission reducer receives a clear, work-kind assessment.
    expect(report.canonicalOutcome).toBe("READY_TO_DRAFT")
    expect(report.decision).toBe("READY_TO_DRAFT")
    expect(report.readCount).toBe(2)
    expect(report.registered).toBeGreaterThan(8)
    expect(report.traces.every((trace) => trace.bytes > 0)).toBe(true)
    expect(report.traces.filter((trace) => trace.action === "record-admission")).toHaveLength(1)
    expect(report.traces.filter((trace) => trace.action === "compact")).toHaveLength(1)
    expect(report.traces.filter((trace) => trace.original).every((trace) => trace.facts === 0)).toBe(true)
  }
  for (const enabled of [off, facts]) {
    expect(enabled.capability).toBe(true)
    expect(enabled.summaryCount).toBe(1)
    expect(enabled.compactionEnded).toBe(1)
    expect(enabled.traces.filter((trace) => trace.kind === "summary")).toHaveLength(1)
    expect(enabled.traces.some((trace) => trace.checkpoint && !trace.original)).toBe(true)
  }
  expect(off.decisionSource).toBe("recalled")
  expect(off.traces.every((trace) => trace.facts === 0)).toBe(true)
  expect(off.traces.filter((trace) => trace.action === "recall-search")).toHaveLength(1)
  expect(off.traces.filter((trace) => trace.action === "recall-lookup")).toHaveLength(1)
  expect(facts.decisionSource).toBe("fact")
  expect(facts.traces.some((trace) => trace.checkpoint && trace.facts === 1 && !trace.original)).toBe(true)
  expect(treatment.beforeActions).toEqual(baseline.beforeActions)
  // The fact can first appear after an authentic navigator or recall step.
  // Do not manufacture a speedup by forbidding or excluding those observed
  // actions. A neutral or negative measured saving remains visible above.
  expect(treatment.recallSearches).toBeLessThanOrEqual(baseline.recallSearches)
  expect(treatment.recallLookups).toBeLessThanOrEqual(baseline.recallLookups)
  expect(disabled.capability).toBe(false)
  expect(disabled.decisionSource).toBe("original")
  expect(disabled.summaryCount).toBe(0)
  expect(disabled.compactionEnded).toBe(0)
  expect(disabled.traces.every((trace) => !trace.checkpoint && trace.facts === 0)).toBe(true)
  // This measures one scripted normalized-wire experiment, not model quality
  // or billed tokens. The actual three-arm comparison is reported above.
}, 190_000)

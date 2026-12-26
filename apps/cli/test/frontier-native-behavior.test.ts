import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

type State = "ORIENT" | "CLARIFY" | "READY_TO_DRAFT"
type Trace = { kind: "native" | "producer"; bytes: number; wireSHA256: string; action: string; facts: number;
  original: boolean; originalCalls: number; originalResultParts: number; checkpoint: boolean;
  ownerOccurrences: number; ownerIDOccurrences: number; ownerExact: boolean;
  memoryState?: State; checkpointID?: string; renderSHA256?: string; factState?: State;
  originalCallID?: string; originalMessageID?: string }
type Receipt = { mode: string; capability: boolean; registered: number; readCount: number; producerCount: number;
  decisionContext: { effectiveFlag: string; canonicalRecordRegistration: boolean; recordPermission: string; recallPermission: string; routeLimits: unknown };
  beforeCompact: number; afterCompact: number; canonicalOutcome: State; decision: State; decisionSource: string;
  compactionStarted: number; compactionEnded: number; legacyEnded: number; compactionFailed: number;
  typed?: { eventID: string; cutSeq: number; recordSeq: number; renderSHA256: string; exactState: State }; traces: Trace[] }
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
// The restored typed comparison is separate from the older V2 read/recall
// controls. No deliberately impoverished memory to manufacture a Facts gain.
test.skipIf(process.platform !== "linux")("native Maestro: paired restored working memory with optional canonical Facts, same task outcome", async () => {
  const off = await arm("off")
  const facts = await arm("facts")
  const disabled = await arm("disabled")
  const metrics = (report: Receipt) => ({
    ...report,
    nativeRequests: report.traces.filter((trace) => trace.kind === "native").length,
    totalRequests: report.traces.length,
    normalizedBytes: report.traces.reduce((total, trace) => total + trace.bytes, 0),
    beforeActions: report.traces.slice(0, report.beforeCompact).map((trace) => trace.action),
    actualFactPackets: report.traces.reduce((total, trace) => total + trace.facts, 0),
    typedValueFactOverlap: report.traces.filter((trace) => trace.checkpoint && trace.memoryState !== undefined && trace.factState !== undefined).length,
    rawOriginalFactOverlap: report.traces.filter((trace) => (trace.originalCalls > 0 || trace.originalResultParts > 0) && trace.facts > 0).length,
    recallActions: report.traces.filter((trace) => trace.action === "discover:context_recall" || trace.action.startsWith("recall-")).length,
  })
  const baseline = metrics(off)
  const treatment = metrics(facts)
  // Preserve actual ordered observations even on a failed assertion. Signed
  // differences can be zero or negative; the identical task is already served
  // by the exact working-memory value. Facts are independently observed, not
  // asserted to save calls. These are normalized serialized bytes, not tokens.
  console.log("frontier-native-behavior", JSON.stringify([baseline, treatment, metrics(disabled)]))
  console.log("frontier-native-comparison", JSON.stringify({
    samePreCompactActions: JSON.stringify(baseline.beforeActions) === JSON.stringify(treatment.beforeActions),
    sameTaskOutcome: baseline.decision === treatment.decision && baseline.canonicalOutcome === treatment.canonicalOutcome,
    nativeRequestsSaved: baseline.nativeRequests - treatment.nativeRequests,
    totalRequestsSaved: baseline.totalRequests - treatment.totalRequests,
    normalizedBytesSaved: baseline.normalizedBytes - treatment.normalizedBytes,
    recallActionsSaved: baseline.recallActions - treatment.recallActions,
    actualCanonicalFactPackets: treatment.actualFactPackets,
    typedValueFactOverlap: treatment.typedValueFactOverlap,
    rawOriginalFactOverlap: treatment.rawOriginalFactOverlap,
  }))
  for (const report of [off, facts, disabled]) {
    // Expected outcome fixed independently from the scripted producer: actual
    // canonical admission reducer receives a clear, work-kind assessment.
    expect(report.canonicalOutcome).toBe("READY_TO_DRAFT")
    expect(report.decision).toBe("READY_TO_DRAFT")
    expect(report.readCount).toBe(2)
    expect(report.registered).toBeGreaterThan(8)
    expect(report.traces.every((trace) => trace.bytes > 0 && /^[0-9a-f]{64}$/.test(trace.wireSHA256) && trace.action.length > 0)).toBe(true)
    expect(report.traces.filter((trace) => trace.action === "record-admission")).toHaveLength(1)
    expect(report.traces.filter((trace) => trace.action === "read:a")).toHaveLength(1)
    expect(report.traces.filter((trace) => trace.action === "read:b")).toHaveLength(1)
    expect(report.traces.filter((trace) => trace.action === "compact")).toHaveLength(1)
    expect(report.traces.every((trace) => trace.originalCalls === trace.originalResultParts &&
      trace.originalCalls === (trace.original ? 1 : 0) &&
      (trace.original ? !!trace.originalCallID && !!trace.originalMessageID : !trace.originalCallID && !trace.originalMessageID))).toBe(true)
    expect(report.traces.filter((trace) => trace.originalCalls > 0 || trace.originalResultParts > 0).every((trace) => trace.facts === 0)).toBe(true)
    expect(report.traces.every((trace) => trace.facts === 0 || trace.facts === 1 && trace.factState === report.canonicalOutcome)).toBe(true)
    expect(report.legacyEnded).toBe(0)
    expect(report.compactionFailed).toBe(0)
  }
  for (const enabled of [baseline, treatment]) {
    expect(enabled.capability).toBe(true)
    expect(enabled.producerCount).toBe(1)
    expect(enabled.compactionStarted).toBe(1)
    expect(enabled.compactionEnded).toBe(1)
    expect(enabled.traces.filter((trace) => trace.kind === "producer").map((trace) => trace.action)).toEqual(["typed-producer"])
    expect(enabled.decisionSource).toBe("memory")
    expect(enabled.recallActions).toBe(0) // honest zero-extra-recall for adequate exact memory in BOTH arms
    expect(enabled.typed).toBeDefined()
    const typed = enabled.typed!
    expect(typed.exactState).toBe(enabled.canonicalOutcome)
    expect(typed.cutSeq).toBeGreaterThanOrEqual(typed.recordSeq)
    const restored = enabled.traces.filter((trace) => trace.checkpoint)
    expect(restored.length).toBeGreaterThan(0)
    expect(restored.every((trace) => trace.kind === "native" && trace.checkpointID === typed.eventID &&
      trace.renderSHA256 === typed.renderSHA256 && trace.memoryState === typed.exactState && !trace.original &&
      trace.originalCalls === 0 && trace.originalResultParts === 0 && trace.ownerExact && trace.ownerOccurrences === 1 && trace.ownerIDOccurrences === 1)).toBe(true)
    expect(restored.filter((trace) => trace.action === "decision:memory")).toHaveLength(1)
    expect(enabled.rawOriginalFactOverlap).toBe(0)
  }
  expect(baseline.decisionContext.effectiveFlag).toBe("off")
  expect(treatment.decisionContext.effectiveFlag).toBe("facts")
  expect(disabled.decisionContext.effectiveFlag).toBe("facts")
  for (const enabled of [baseline, treatment]) {
    expect(enabled.decisionContext.canonicalRecordRegistration).toBe(true)
    expect(enabled.decisionContext.recordPermission).toBe("allow")
    expect(enabled.decisionContext.recallPermission).toBe("allow")
  }
  expect(baseline.actualFactPackets).toBe(0)
  // ON must actually exercise the native treatment, not just its configured
  // flag. If this fails, the already printed actual receipt and policy/route
  // observations support diagnosing eligibility, suppression or capacity.
  // Overlap with the adequate advisory value is an observed cost, not savings.
  expect(treatment.traces.filter((trace) => trace.checkpoint && trace.action === "decision:memory" &&
    trace.facts === 1 && trace.factState === "READY_TO_DRAFT" && trace.originalCalls === 0 && trace.originalResultParts === 0)).toHaveLength(1)
  expect(treatment.typedValueFactOverlap).toBeGreaterThanOrEqual(1)
  expect(treatment.beforeActions).toEqual(baseline.beforeActions)
  expect(treatment.decision).toBe(baseline.decision)
  // A genuine canonical Fact may repeat the exact state stored as advisory
  // memory: report this distinction rather than equating advisory text with
  // authoritative native evidence or forcing a benefit/suppression assertion.
  expect(disabled.capability).toBe(false)
  expect(disabled.decisionSource).toBe("original")
  expect(disabled.producerCount).toBe(0)
  expect(disabled.compactionStarted).toBe(0)
  expect(disabled.compactionEnded).toBe(0)
  expect(disabled.typed).toBeUndefined()
  expect(disabled.traces.every((trace) => !trace.checkpoint && trace.facts === 0)).toBe(true)
  expect(disabled.traces.filter((trace) => trace.action === "decision:original" && trace.original && trace.originalCalls === 1 && trace.originalResultParts === 1)).toHaveLength(1)
}, 190_000)

import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

type Receipt = { mode: string; nativeReads: number; nativeCalls: number; masks: number; localPage: boolean; committedRefs: number;
  physicalRequests: number; physicalBytes: number; traceActions: string[]; checkpoint: boolean; marked: boolean; previewStored: boolean;
  durableAdmission: boolean; hostExact: boolean; tamperedHeadRefused: boolean; deliveredWires: number; visibilityChecks: number;
  budgetSmallRefused: boolean; budgetUnknownRefused: boolean; budgetSwitchRefused: boolean; budgetRetryPinned: boolean; previewPromptBytes: number; originBudgetBytes: number }
const fixture = fileURLToPath(new URL("./fixture/rivet-atlas-native-behavior.ts", import.meta.url))
async function arm(mode: "private" | "public" | "unknown" | "off"): Promise<Receipt> {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "rivet-atlas-native-")))
  const home = path.join(root, "home")
  await fs.mkdir(home)
  const env = {
    PATH: process.env.PATH ?? "", HOME: home, USERPROFILE: home,
    XDG_DATA_HOME: path.join(home, "data"), XDG_CACHE_HOME: path.join(home, "cache"),
    XDG_CONFIG_HOME: path.join(home, "config"), XDG_STATE_HOME: path.join(home, "state"),
    TMPDIR: root, TMP: root, TEMP: root, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(home, ".gitconfig"),
    ORCHESTRA_DB: ":memory:", ORCHESTRA_TEST_HOME: home, ORCHESTRA_INHERIT_CREDENTIALS: "0",
    ORCHESTRA_DISABLE_MODELS_FETCH: "true", ORCHESTRA_DISABLE_AUTOUPDATE: "true",
    ORCHESTRA_DISABLE_AUTOCOMPACT: "1", ORCHESTRA_RIVET_DECISION_CONTEXT: "off",
  }
  try {
    const child = Bun.spawn([process.execPath, fixture, mode, root], { cwd: root, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
    const stop = setTimeout(() => child.kill(), 105_000)
    try {
      const [stdout, stderr, exit] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
      if (exit !== 0) throw new Error("native Rivet/Atlas fixture " + mode + " failed (" + exit + "): " + stderr.slice(-8000) + "\n" + stdout.slice(-2000))
      const lines = stdout.split("\n").filter((line) => line.startsWith("RIVET_ATLAS_NATIVE_RECEIPT "))
      expect(lines).toHaveLength(1)
      return JSON.parse(lines[0]!.slice("RIVET_ATLAS_NATIVE_RECEIPT ".length)) as Receipt
    } finally { clearTimeout(stop) }
  } finally { await fs.rm(root, { recursive: true, force: true }) }
}

test.skipIf(process.platform !== "linux")("actual backend native pressure, canonical checkpoint, private Board landing and explicit host origin; negative export gates", async () => {
  const results: Receipt[] = []
  for (const mode of ["private", "public", "unknown", "off"] as const) {
    const report = await arm(mode)
    console.log("rivet-atlas-native-behavior", JSON.stringify(report))
    results.push(report)
    expect(report.mode).toBe(mode)
    expect(report.nativeReads).toBeGreaterThan(1)
    expect(report.nativeCalls).toBeGreaterThan(report.nativeReads)
    expect(report.masks).toBeGreaterThan(0)
    expect(report.localPage).toBe(true)
    expect(report.physicalRequests).toBeGreaterThan(report.nativeCalls)
    expect(report.physicalBytes).toBeGreaterThan(0)
    expect(report.visibilityChecks).toBeGreaterThan(0)
  }
  const [privateArm, ...negative] = results
  expect(privateArm?.committedRefs).toBe(privateArm?.masks)
  expect(privateArm).toMatchObject({ checkpoint: true, marked: true, previewStored: true, durableAdmission: true, hostExact: true, tamperedHeadRefused: true, deliveredWires: 1 })
  expect(privateArm).toMatchObject({ budgetSmallRefused: true, budgetUnknownRefused: true, budgetSwitchRefused: true, budgetRetryPinned: true, implicitVariantRefused: true })
  expect(privateArm!.previewPromptBytes).toBeGreaterThan(18_000)
  expect(privateArm!.previewPromptBytes).toBeLessThanOrEqual(privateArm!.originBudgetBytes)
  expect(privateArm?.visibilityChecks).toBeGreaterThanOrEqual(2)
  expect(privateArm?.traceActions).toContain("atlas_memory_emit")
  expect(privateArm?.traceActions.at(-1)).toBe("resumed-wire")
  for (const report of negative) expect(report).toMatchObject({ committedRefs: 0, checkpoint: false, marked: false, hostExact: false, tamperedHeadRefused: false, deliveredWires: 0 })
}, 450_000)

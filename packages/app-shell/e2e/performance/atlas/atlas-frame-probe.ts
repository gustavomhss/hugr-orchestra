import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import type { Locator, Page, TestInfo } from "@playwright/test"
import { expect } from "../benchmark"
import { captureUsefulBitmap } from "./atlas-measurement"
import type { AtlasSample } from "./atlas-measurement"
import { installAtlasFrameObserver } from "./atlas-frame-observer"
import type { AtlasClockProbe, AtlasFrameBrowserEvidence } from "./atlas-frame-observer"

export const atlasFrameClockPolicy = {
  id: "CHROMIUM-147-LINUX-STABLE-WALL-v1",
  browser: "147.0.7727.15",
  dateQuantizationMs: 1,
  performanceEpochQuantizationMs: 1,
  inputEpochQuantizationMs: 1,
  cdpRepresentationMs: 0.01,
  betweenProbeDriftAllowanceMs: 1,
  maxProbeWidthMs: 8,
  maxOffsetEnvelopeMs: 10,
  assumption: "The browser/renderer share the host wall clock; between retained probes its offset stays inside the observed envelope plus the declared drift allowance. Finite probes cannot exclude an unobserved clock step and reversal.",
} as const

interface ScreencastFrame {
  data: string
  sessionId: number
  metadata: {
    timestamp?: number
    offsetTop: number
    pageScaleFactor: number
    deviceWidth: number
    deviceHeight: number
    scrollOffsetX: number
    scrollOffsetY: number
  }
}

export interface AtlasCapturedFrame {
  captureId: string
  ordinal: number
  sessionId: number
  metadata: ScreencastFrame["metadata"]
  receivedPhase: "baseline" | "action" | "stopping"
  path: string
  bytes: number
  sha256: string
  pngHeader?: { width: number; height: number }
  acknowledgement: "pending" | "sent" | "failed" | "ACK_NOT_REQUIRED_AFTER_STOP"
  persistence: "pending" | "written" | "failed"
  error?: string
}

export interface AtlasFrameReceipt {
  schemaVersion: 1
  protocol: "AT2-SUPPLEMENTAL-CAPTURE-AVAILABILITY-v1"
  id: string
  operation: AtlasSample["operation"]
  index: number
  expected: AtlasSample["expected"]
  repeatEachIndex: number
  state: "collecting" | "collected" | "failed"
  qualification: "NOT_CERTIFIED"
  pixelReview: "PENDING"
  receiptPath: string
  browserVersion?: string
  browserProtocol?: Record<string, unknown>
  browser?: AtlasFrameBrowserEvidence
  baselineOrdinals: number[]
  stopCutoffOrdinal?: number
  frames: AtlasCapturedFrame[]
  normal: AtlasSample
  errors: string[]
  cleanup: { observerStopped: boolean; screencastStopped: boolean; sessionDetached: boolean; handlersJoined: boolean }
  timing?: ReturnType<typeof qualifyAtlasFrameTiming>
}

export function createAtlasFrameReceipt(sample: AtlasSample, testInfo: TestInfo): AtlasFrameReceipt {
  return {
    schemaVersion: 1,
    protocol: "AT2-SUPPLEMENTAL-CAPTURE-AVAILABILITY-v1",
    id: randomUUID(),
    operation: sample.operation,
    index: sample.index,
    expected: sample.expected,
    repeatEachIndex: testInfo.repeatEachIndex,
    state: "collecting",
    qualification: "NOT_CERTIFIED",
    pixelReview: "PENDING",
    receiptPath: testInfo.outputPath(`frame-${sample.operation}-${String(sample.index).padStart(3, "0")}.json`),
    baselineOrdinals: [],
    frames: [],
    normal: sample,
    errors: [],
    cleanup: { observerStopped: false, screencastStopped: false, sessionDetached: false, handlersJoined: false },
  }
}

/** Wraps the unchanged receipt helper; this collector never decides that a PNG is useful. */
export async function captureAtlasFrames(
  page: Page,
  testInfo: TestInfo,
  receipt: AtlasFrameReceipt,
  trigger: { click: Locator } | { navigationUrl: string },
  action: () => Promise<void>,
) {
  const cdp = await page.context().newCDPSession(page)
  const pending = new Set<Promise<void>>()
  const lifecycle = { phase: "baseline" as AtlasCapturedFrame["receivedPhase"] }
  const fail = (error: unknown) => receipt.errors.push(error instanceof Error ? error.message : String(error))
  const track = (promise: Promise<void>) => {
    pending.add(promise)
    void promise.finally(() => pending.delete(promise))
  }
  const join = async () => {
    while (pending.size) await Promise.all([...pending])
  }
  const onFrame = (event: ScreencastFrame) => {
    const bytes = Buffer.from(event.data, "base64")
    const frame: AtlasCapturedFrame = {
      captureId: receipt.id,
      ordinal: receipt.frames.length,
      sessionId: event.sessionId,
      metadata: event.metadata,
      receivedPhase: lifecycle.phase,
      path: testInfo.outputPath(`frame-${receipt.operation}-${String(receipt.index).padStart(3, "0")}`, `${String(receipt.frames.length).padStart(5, "0")}.png`),
      bytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      acknowledgement: "pending",
      persistence: "pending",
    }
    receipt.frames.push(frame)
    // Chromium147 ACKs control active-consumer backpressure. After confirmed stop,
    // retain late encoder output without sending a command into session teardown.
    if (receipt.stopCutoffOrdinal !== undefined) frame.acknowledgement = "ACK_NOT_REQUIRED_AFTER_STOP"
    if (receipt.stopCutoffOrdinal === undefined) track(cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).then(
      () => { frame.acknowledgement = "sent" },
      (error: unknown) => { frame.acknowledgement = "failed"; fail(error) },
    ))
    track(writeFile(frame.path, bytes).then(
      () => { frame.persistence = "written" },
      (error: unknown) => { frame.persistence = "failed"; fail(error) },
    ))
    if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      bytes.readUInt32BE(8) === 13 && bytes.toString("ascii", 12, 16) === "IHDR") {
      frame.pngHeader = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
      return
    }
    frame.error = "Missing PNG signature/IHDR; independent complete PNG decoding is required even for valid headers"
    fail(frame.error)
  }
  cdp.on("Page.screencastFrame", onFrame)
  try {
    assert.equal(process.platform, "linux", "This clock/source qualification is pinned to the Linux Actions profile")
    assert.equal(process.env.ORCHESTRA_PERFORMANCE_TRACE_DIR, undefined, "Do not combine this workload with a second capture/trace")
    const version = await cdp.send("Browser.getVersion")
    receipt.browserProtocol = version
    receipt.browserVersion = version.product.split("/").at(-1)
    assert.equal(receipt.browserVersion, atlasFrameClockPolicy.browser)
    await mkdir(testInfo.outputPath(`frame-${receipt.operation}-${String(receipt.index).padStart(3, "0")}`), { recursive: true })
    const config = {
      id: receipt.id,
      operation: receipt.operation,
      expected: receipt.expected,
      url: "navigationUrl" in trigger ? trigger.navigationUrl : page.url(),
    }
    if ("navigationUrl" in trigger) {
      assert.equal(receipt.operation, "indexedFirstUsefulMap")
      assert.equal(page.url(), "about:blank", "First-map samples need the unchanged harness's fresh context/page")
      assert.equal(page.context().pages().length, 1)
      await page.addInitScript(installAtlasFrameObserver, config)
    } else {
      assert.notEqual(receipt.operation, "indexedFirstUsefulMap")
      await page.evaluate(installAtlasFrameObserver, config)
      await trigger.click.evaluate((element) => {
        if (!window.__atlasFrameProbe) throw new Error("Missing in-document frame observer")
        window.__atlasFrameProbe.arm(element)
      })
    }
    await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 })
    // Event-based evidence readiness, not a delay or a DOM-to-paint inference.
    await expect.poll(() => receipt.frames.some((frame) => frame.pngHeader?.width === 1440 && frame.pngHeader.height === 900)).toBe(true)
    // Join the baseline work already received; the live stream may legitimately continue.
    await Promise.all([...pending])
    receipt.baselineOrdinals = receipt.frames.map((frame) => frame.ordinal)
    if ("click" in trigger) await page.evaluate(() => window.__atlasFrameProbe?.clock("before-action"))
    lifecycle.phase = "action"
    await action()
    await captureUsefulBitmap(page, cdp, testInfo, receipt.normal)
    await page.evaluate(() => {
      if (!window.__atlasFrameProbe) throw new Error("The expected document did not install its frame observer")
      window.__atlasFrameProbe.clock("after-receipt")
    })
    assert.equal(receipt.normal.state, "observed")
  } catch (error) {
    fail(error)
    receipt.normal.state = "failed"
    receipt.normal.error = error instanceof Error ? error.message : String(error)
  } finally {
    lifecycle.phase = "stopping"
    try {
      receipt.browser = await page.evaluate(() => {
        const probe = window.__atlasFrameProbe
        if (!probe) throw new Error("No frame observer survived in the final document")
        const data = probe.stop()
        delete window.__atlasFrameProbe
        return data
      })
      receipt.cleanup.observerStopped = receipt.browser.stopped
    } catch (error) { fail(error) }
    try {
      await cdp.send("Page.stopScreencast")
      receipt.stopCutoffOrdinal = receipt.frames.length
      receipt.cleanup.screencastStopped = true
    } catch (error) { fail(error) }
    try { await join() } catch (error) { fail(error) }
    // Keep the listener through detach: an already-running PNG encoder can notify after stop.
    try {
      await cdp.detach()
      receipt.cleanup.sessionDetached = true
    } catch (error) { fail(error) }
    cdp.off("Page.screencastFrame", onFrame)
    try {
      await join()
      receipt.cleanup.handlersJoined = true
    } catch (error) { fail(error) }
    receipt.timing = qualifyAtlasFrameTiming(receipt)
    for (const error of receipt.timing.errors) if (!receipt.errors.includes(error)) receipt.errors.push(error)
    if (!receipt.timing.candidates.length) receipt.errors.push("No timing-eligible PNG; useful pixels remain independently unreviewed")
    receipt.state = receipt.errors.length ? "failed" : "collected"
    await mkdir(dirname(receipt.receiptPath), { recursive: true })
    await writeFile(receipt.receiptPath, JSON.stringify(receipt, null, 2) + "\n")
  }
  if (receipt.errors.length) throw new AggregateError(receipt.errors.map((message) => new Error(message)), "Atlas frame collection failed; raw evidence retained")
}

export function qualifyAtlasClock(probes: readonly AtlasClockProbe[], timeOrigin: number, navigation: boolean) {
  const policy = atlasFrameClockPolicy
  const errors: string[] = []
  const required = navigation ? ["installed", "semantic-ready", "after-receipt", "stop"] : ["installed", "armed", "before-action", "input", "semantic-ready", "after-receipt", "stop"]
  for (const label of required) if (!probes.some((probe) => probe.label === label)) errors.push(`Missing clock probe: ${label}`)
  const intervals = probes.map((probe, index) => {
    const lower = probe.wall - (probe.timeOrigin + probe.after) - policy.dateQuantizationMs - policy.performanceEpochQuantizationMs
    const upper = probe.wall - (probe.timeOrigin + probe.before) + policy.dateQuantizationMs + policy.performanceEpochQuantizationMs
    if (![probe.timeOrigin, probe.before, probe.wall, probe.after, lower, upper].every(Number.isFinite)) errors.push(`Nonfinite clock: ${index}`)
    if (!Number.isInteger(probe.wall)) errors.push(`Unexpected Date.now precision: ${index}`)
    if (probe.timeOrigin !== timeOrigin) errors.push(`Changed timeOrigin: ${index}`)
    if (probe.before < 0 || probe.after < probe.before) errors.push(`Reversed/negative bracket: ${index}`)
    if (index && probe.before < probes[index - 1]!.after) errors.push(`Nonmonotonic probes: ${index}`)
    if (upper - lower > policy.maxProbeWidthMs) errors.push(`Wide clock bracket: ${index}`)
    return { label: probe.label, lower, upper }
  })
  const lower = Math.min(...intervals.map((interval) => interval.lower)) - policy.betweenProbeDriftAllowanceMs
  const upper = Math.max(...intervals.map((interval) => interval.upper)) + policy.betweenProbeDriftAllowanceMs
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) errors.push("Missing finite clock envelope")
  if (upper - lower > policy.maxOffsetEnvelopeMs) errors.push("Clock offset envelope exceeded")
  if (Math.max(...intervals.map((interval) => interval.lower)) > Math.min(...intervals.map((interval) => interval.upper)))
    errors.push("Observed wall-clock discontinuity: offset intervals do not intersect")
  return {
    policy,
    status: errors.length ? "REJECTED" as const : "OBSERVED_CONSISTENT_UNDER_STATED_ASSUMPTION" as const,
    errors,
    intervals,
    offsetLowerMs: Number.isFinite(lower) ? lower : null,
    offsetUpperMs: Number.isFinite(upper) ? upper : null,
    qualification: "NOT_CERTIFIED" as const,
  }
}

export function qualifyAtlasFrameTiming(receipt: AtlasFrameReceipt) {
  const browser = receipt.browser
  const navigation = receipt.operation === "indexedFirstUsefulMap"
  const clock = qualifyAtlasClock(browser?.clocks ?? [], browser?.timeOrigin ?? NaN, navigation)
  const errors = [...receipt.errors, ...(browser?.errors ?? []), ...clock.errors]
  if (!browser || browser.config.id !== receipt.id || browser.documentId !== `${receipt.id}:${browser.timeOrigin}`)
    errors.push("Missing or foreign document/sample binding")
  if (browser && (JSON.stringify(browser.config.expected) !== JSON.stringify(receipt.expected) || browser.config.operation !== receipt.operation || browser.config.url !== browser.initialUrl || browser.url !== receipt.normal.after?.url))
    errors.push("Observer expected identity or URL changed")
  if (!browser?.firstReady?.view.valid) errors.push("No in-browser exact semantic readiness")
  if (browser?.firstReady && browser.transitions.some((transition) => !transition.valid && transition.at >= browser.firstReady!.at))
    errors.push("The useful semantic state was invalidated before collection ended")
  if (!Object.values(receipt.cleanup).every(Boolean)) errors.push("Incomplete capture cleanup")
  if (receipt.normal.state !== "observed" || !receipt.normal.bitmap) errors.push("Original bitmap receipt did not complete")
  if (receipt.normal.timeOrigin !== browser?.timeOrigin) errors.push("Original receipt belongs to a different document")
  if (!receipt.baselineOrdinals.length) errors.push("No retained pre-action baseline")
  if (!receipt.frames.length) errors.push("No screencast PNGs received")
  if (receipt.frames.some((frame, index) => frame.captureId !== receipt.id || frame.ordinal !== index)) errors.push("Foreign capture or inconsistent frame ordinal")
  if (new Set(receipt.frames.map((frame) => frame.sessionId)).size > 1) errors.push("Mixed screencast consumers")
  if (receipt.stopCutoffOrdinal === undefined || !Number.isInteger(receipt.stopCutoffOrdinal) || receipt.stopCutoffOrdinal < 0 || receipt.stopCutoffOrdinal > receipt.frames.length)
    errors.push("Missing or invalid confirmed-stop cutoff")
  for (const frame of receipt.frames) {
    const late = receipt.stopCutoffOrdinal !== undefined && frame.ordinal >= receipt.stopCutoffOrdinal
    if (late ? frame.acknowledgement !== "ACK_NOT_REQUIRED_AFTER_STOP" || frame.receivedPhase !== "stopping" : frame.acknowledgement !== "sent")
      errors.push(`Invalid ACK lifecycle: frame ${frame.ordinal}`)
    if (frame.persistence !== "written") errors.push(`PNG not retained: frame ${frame.ordinal}`)
  }
  if (!navigation && (!browser?.input?.isTrusted || browser.input.timeOrigin !== browser.timeOrigin ||
    browser.input.eventTimeStamp < 0 || browser.input.eventTimeStamp > browser.input.handlerObservedAt ||
    browser.input.eventTimeStamp !== receipt.normal.input?.eventTimeStamp)) errors.push("Missing/mismatched trusted input")
  if (!navigation && browser && (receipt.operation === "localSelection" ? browser.initial.selection === receipt.expected.selection : browser.initial.scope === receipt.expected.scope))
    errors.push("Baseline does not differ from the requested state")
  const start = navigation ? 0 : browser?.input?.eventTimeStamp ?? NaN
  const end = browser?.clocks.find((probe) => probe.label === "after-receipt")?.after ?? NaN
  const candidates = receipt.frames.flatMap((frame) => {
    if (errors.length || !browser || clock.offsetLowerMs === null || clock.offsetUpperMs === null) return []
    if (receipt.stopCutoffOrdinal === undefined || frame.ordinal >= receipt.stopCutoffOrdinal) return []
    if (receipt.baselineOrdinals.includes(frame.ordinal)) return []
    if (frame.persistence !== "written" || frame.acknowledgement !== "sent" || frame.error) return []
    if (frame.pngHeader?.width !== 1440 || frame.pngHeader.height !== 900) return []
    if (frame.metadata.deviceWidth !== 1440 || frame.metadata.deviceHeight !== 900 || frame.metadata.pageScaleFactor !== 1 ||
      frame.metadata.offsetTop !== 0 || frame.metadata.scrollOffsetX !== 0 || frame.metadata.scrollOffsetY !== 0 ||
      typeof frame.metadata.timestamp !== "number" || !Number.isFinite(frame.metadata.timestamp)) return []
    const wall = frame.metadata.timestamp * 1000
    const lower = wall - atlasFrameClockPolicy.cdpRepresentationMs - clock.offsetUpperMs - browser.timeOrigin
    const upper = wall + atlasFrameClockPolicy.cdpRepresentationMs - clock.offsetLowerMs - browser.timeOrigin
    if (lower < start || lower < (browser.firstReady?.at ?? Infinity) + atlasFrameClockPolicy.performanceEpochQuantizationMs || lower > end + atlasFrameClockPolicy.performanceEpochQuantizationMs) return []
    return [{ ordinal: frame.ordinal, sha256: frame.sha256, captureAvailabilityLowerMs: lower, captureAvailabilityUpperMs: upper,
      elapsedUpperBoundMs: upper - start + atlasFrameClockPolicy.inputEpochQuantizationMs, pixelReview: "PENDING" as const }]
  })
  return { clock, errors, start, candidates, firstUsefulFrame: null, qualification: "NOT_CERTIFIED" as const,
    interpretation: "Timing-eligible captured PNGs only. Independent complete decode and baseline/useful-state review are required. Bounds concern real captured pixels being available in Chromium, not hardware presentation, frame swap or INP." }
}

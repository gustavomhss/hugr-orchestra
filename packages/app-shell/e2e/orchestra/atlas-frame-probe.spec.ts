import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { armClick, nodeCard } from "../performance/atlas/atlas-measurement"
import type { AtlasSample } from "../performance/atlas/atlas-measurement"
import { atlasFrameClockPolicy, captureAtlasFrames, createAtlasFrameReceipt, qualifyAtlasClock, qualifyAtlasFrameTiming } from "../performance/atlas/atlas-frame-probe"
import type { AtlasClockProbe } from "../performance/atlas/atlas-frame-observer"
import type { AtlasFrameReceipt } from "../performance/atlas/atlas-frame-probe"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"

test.use({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "no-preference" },
  video: "off",
  trace: "off",
})

test("Atlas full-frame probe retains decoded pixels, trusted input and isolated capture lifetimes @production-channel", async ({ page, baseURL }, testInfo) => {
  if (!process.env.CI) throw new Error("Run this instrumentation qualification only through GitHub Actions")
  testInfo.setTimeout(120_000)
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const fixture = await setupSyntheticAtlas(page, "light")
  const errors: string[] = []
  const receipts: AtlasFrameReceipt[] = []
  const decoded: { id: string; ordinal: number; sha256: string; width: number; height: number; rgbaSha256: string }[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const href = new URL(atlasHref("explore", "", { experience: "2", scope: SYNTHETIC.scope, target: SYNTHETIC.scope }), baseURL).href
  try {
    const first: AtlasSample = {
      operation: "indexedFirstUsefulMap", index: 0, state: "measuring",
      expected: { manifestId: SYNTHETIC.manifest, scope: SYNTHETIC.scope, card: SYNTHETIC.anchor, selection: null },
    }
    const navigation = createAtlasFrameReceipt(first, testInfo)
    receipts.push(navigation)
    await captureAtlasFrames(page, testInfo, navigation, { navigationUrl: href }, async () => {
      await page.goto(href, { waitUntil: "commit" })
    })
    // A/B/A exercises the concrete repeated-identity stale-frame hazard.
    for (const [index, selection] of [SYNTHETIC.anchor, SYNTHETIC.component, SYNTHETIC.anchor].entries()) {
      const sample: AtlasSample = {
        operation: "localSelection", index, state: "measuring",
        expected: { manifestId: SYNTHETIC.manifest, scope: SYNTHETIC.scope, card: selection, selection },
      }
      const action = nodeCard(page, selection).locator(".atv-node-select")
      await armClick(action)
      const receipt = createAtlasFrameReceipt(sample, testInfo)
      receipts.push(receipt)
      await captureAtlasFrames(page, testInfo, receipt, { click: action }, () => action.click())
      expect(await page.evaluate(() => window.__atlasFrameProbe === undefined)).toBe(true)
      expect(receipt.browser?.input?.isTrusted).toBe(true)
      expect(receipt.browser?.input?.eventTimeStamp).toBe(sample.input?.eventTimeStamp)
      expect(receipt.browser?.firstReady?.at).toBeLessThanOrEqual(sample.after!.now)
      expect(receipt.browser?.initial.selection).not.toBe(selection)
    }
    for (const receipt of receipts) {
      expect(receipt.state).toBe("collected")
      expect(receipt.qualification).toBe("NOT_CERTIFIED")
      expect(receipt.timing?.firstUsefulFrame).toBeNull()
      expect(receipt.timing?.clock.status).toBe("OBSERVED_CONSISTENT_UNDER_STATED_ASSUMPTION")
      expect(receipt.cleanup).toEqual({ observerStopped: true, screencastStopped: true, sessionDetached: true, handlersJoined: true })
      expect(receipt.baselineOrdinals.length).toBeGreaterThan(0)
      expect(receipt.stopCutoffOrdinal).toBeGreaterThan(0)
      expect(receipt.stopCutoffOrdinal).toBeLessThanOrEqual(receipt.frames.length)
      expect(receipt.timing!.candidates.length).toBeGreaterThan(0)
      for (const frame of receipt.frames) {
        expect(frame.captureId).toBe(receipt.id)
        expect(frame.persistence).toBe("written")
        expect(frame.acknowledgement).toBe(frame.ordinal < receipt.stopCutoffOrdinal! ? "sent" : "ACK_NOT_REQUIRED_AFTER_STOP")
        if (frame.ordinal >= receipt.stopCutoffOrdinal!) {
          expect(frame.receivedPhase).toBe("stopping")
          expect(receipt.timing!.candidates.some((candidate) => candidate.ordinal === frame.ordinal)).toBe(false)
        }
        const decodedFrame = await page.evaluate(async (base64) => {
          const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
          try {
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
            const context = canvas.getContext("2d")
            if (!context) throw new Error("Missing PNG decode context")
            context.drawImage(bitmap, 0, 0)
            const rgba = context.getImageData(0, 0, bitmap.width, bitmap.height).data
            const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", rgba))
            return { width: bitmap.width, height: bitmap.height, rgbaSha256: [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("") }
          } finally { bitmap.close() }
        }, (await readFile(frame.path)).toString("base64"))
        expect(decodedFrame.width).toBe(1440)
        expect(decodedFrame.height).toBe(900)
        decoded.push({ id: receipt.id, ordinal: frame.ordinal, sha256: frame.sha256, ...decodedFrame })
      }
      const baseline = decoded.filter((frame) => frame.id === receipt.id && receipt.baselineOrdinals.includes(frame.ordinal))
      const candidates = decoded.filter((frame) => frame.id === receipt.id && receipt.timing!.candidates.some((candidate) => candidate.ordinal === frame.ordinal))
      expect(candidates.some((frame) => baseline.every((before) => before.rgbaSha256 !== frame.rgbaSha256))).toBe(true)
    }
    const current = receipts[3]!
    const missingCutoff = structuredClone(current)
    delete missingCutoff.stopCutoffOrdinal
    expect(qualifyAtlasFrameTiming(missingCutoff).candidates).toEqual([])
    expect(qualifyAtlasFrameTiming(missingCutoff).errors).toContain("Missing or invalid confirmed-stop cutoff")
    const prematureSkip = structuredClone(current)
    prematureSkip.frames[0]!.acknowledgement = "ACK_NOT_REQUIRED_AFTER_STOP"
    expect(qualifyAtlasFrameTiming(prematureSkip).candidates).toEqual([])
    expect(qualifyAtlasFrameTiming(prematureSkip).errors).toContain("Invalid ACK lifecycle: frame 0")
    const afterStop = structuredClone(current)
    afterStop.stopCutoffOrdinal = current.timing!.candidates[0]!.ordinal
    for (const frame of afterStop.frames) {
      if (frame.ordinal < afterStop.stopCutoffOrdinal) continue
      frame.acknowledgement = "ACK_NOT_REQUIRED_AFTER_STOP"
      frame.receivedPhase = "stopping"
    }
    expect(qualifyAtlasFrameTiming(afterStop).candidates).toEqual([])
    const queued = structuredClone(current)
    queued.browser!.input!.eventTimeStamp -= 20
    queued.normal.input!.eventTimeStamp -= 20
    const queuedTiming = qualifyAtlasFrameTiming(queued)
    expect(queuedTiming.candidates.length).toBe(current.timing!.candidates.length)
    expect(queuedTiming.candidates[0]!.elapsedUpperBoundMs - current.timing!.candidates[0]!.elapsedUpperBoundMs).toBeCloseTo(20)
    const missing = structuredClone(current)
    missing.frames = []
    expect(qualifyAtlasFrameTiming(missing).candidates).toEqual([])
    expect(qualifyAtlasFrameTiming(missing).errors).toContain("No screencast PNGs received")
    const stale = structuredClone(current)
    stale.frames = structuredClone(receipts[1]!.frames)
    expect(qualifyAtlasFrameTiming(stale).candidates).toEqual([])
    expect(qualifyAtlasFrameTiming(stale).errors).toContain("Foreign capture or inconsistent frame ordinal")
    const wrongIdentity = structuredClone(current)
    wrongIdentity.expected.manifestId = "foreign-manifest"
    expect(qualifyAtlasFrameTiming(wrongIdentity).candidates).toEqual([])
    const undersized = structuredClone(current)
    for (const frame of undersized.frames) frame.pngHeader = { width: 500, height: 312 }
    expect(qualifyAtlasFrameTiming(undersized).candidates).toEqual([])
    const brokenTimestamp = structuredClone(current)
    for (const frame of brokenTimestamp.frames) delete frame.metadata.timestamp
    expect(qualifyAtlasFrameTiming(brokenTimestamp).candidates).toEqual([])
    expect(fixture.unexpected).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await testInfo.attach("atlas-full-frame-qualification.json", {
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({ qualification: "INSTRUMENTATION_ONLY_NOT_PERFORMANCE", pixelReview: "PENDING", provenance: fixture.provenance, receipts, decoded, errors, unexpected: fixture.unexpected }, null, 2)),
    })
    try { await page.close() } finally { await fixture.dispose() }
  }
})

test("Atlas frame clock rejects incomplete, discontinuous and foreign clocks and retains uncertainty @production-channel", () => {
  const origin = 1_700_000_000_000
  const labels = ["installed", "armed", "before-action", "input", "semantic-ready", "after-receipt", "stop"]
  const probes: AtlasClockProbe[] = labels.map((label, index) => ({ label, timeOrigin: origin, before: index * 10, wall: origin + index * 10, after: index * 10 + 1 }))
  const clock = qualifyAtlasClock(probes, origin, false)
  expect(clock.status).toBe("OBSERVED_CONSISTENT_UNDER_STATED_ASSUMPTION")
  expect(clock.qualification).toBe("NOT_CERTIFIED")
  expect(clock.offsetLowerMs).toBe(-4)
  expect(clock.offsetUpperMs).toBe(3)
  expect(atlasFrameClockPolicy.assumption).toContain("unobserved clock step and reversal")
  const jumped = structuredClone(probes)
  jumped[4]!.wall += 50
  expect(qualifyAtlasClock(jumped, origin, false).status).toBe("REJECTED")
  const reversed = structuredClone(probes)
  reversed[3]!.after = reversed[3]!.before - 1
  expect(qualifyAtlasClock(reversed, origin, false).status).toBe("REJECTED")
  const foreign = structuredClone(probes)
  foreign[3]!.timeOrigin++
  expect(qualifyAtlasClock(foreign, origin, false).status).toBe("REJECTED")
  const nonfinite = structuredClone(probes)
  nonfinite[2]!.wall = NaN
  expect(qualifyAtlasClock(nonfinite, origin, false).status).toBe("REJECTED")
  expect(qualifyAtlasClock(probes.filter((probe) => probe.label !== "input"), origin, false).status).toBe("REJECTED")
})

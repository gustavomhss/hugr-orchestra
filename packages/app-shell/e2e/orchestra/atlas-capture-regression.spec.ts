import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { armClick, captureUsefulBitmap, nodeCard } from "../performance/atlas/atlas-measurement"
import type { AtlasCaptureVariant, AtlasExpectedView, AtlasSample } from "../performance/atlas/atlas-measurement"

const variants = ["current", "fast-png", "fast-png-input"] as const satisfies readonly AtlasCaptureVariant[]

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })

// This static scene tests the measurement helper and PNG codec only. Its timings are never benchmark evidence.
async function scene(page: Page, selected = true): Promise<AtlasExpectedView> {
  const expected = {
    manifestId: "helper-fixture-manifest",
    scope: "fixture/atlas",
    card: "fixture/atlas/example.ts",
    selection: selected ? "fixture/atlas/example.ts" : null,
  }
  await page.setContent(`<!doctype html><html><head><style>
    body { margin: 0; background: white; color: #182b43; font: 18px Arial, sans-serif; }
    #color-oracle { position: fixed; left: 16px; top: 16px; width: 48px; height: 48px; background: rgb(220,40,40); }
    .atw-workspace { padding: 80px; }
    article { box-sizing: border-box; width: 320px; height: 120px; padding: 20px; background: #e8f3ff; border: 2px solid #356c9b; }
    button { padding: 12px; font: inherit; }
    [data-atlas-v2="inspector"] { position: fixed; left: 760px; top: 160px; width: 320px; height: 300px; background: #f5f8fc; }
  </style></head><body><div id="color-oracle"></div>
    <main class="atw-workspace" data-atlas-experience="2" data-manifest-id="${expected.manifestId}">
      <section data-atlas-v2="explorer"><h1 title="${expected.scope}">Atlas helper fixture</h1>
        <div data-presentation="map"><div class="atv-lane-inside">
          <article data-node-id="${expected.card}"><button class="atv-node-select" aria-pressed="${selected}">example.ts</button></article>
        </div></div>
        ${selected ? `<aside data-atlas-v2="inspector" data-selected-id="${expected.card}"><h2>example.ts</h2><p>${expected.card}</p></aside>` : ""}
      </section>
    </main>
  </body></html>`)
  return expected
}

test("lossless capture variants retain actual pixels, input clocks and semantic checks @production-channel", async ({ page }, testInfo) => {
  const expected = await scene(page)
  const action = nodeCard(page, expected.card).locator(".atv-node-select")
  await armClick(action)
  await action.click()
  const cdp = await page.context().newCDPSession(page)
  const images: { variant: AtlasCaptureVariant; base64: string }[] = []
  try {
    for (const [index, variant] of variants.entries()) {
      const sample: AtlasSample = { operation: "localSelection", index, expected, state: "measuring" }
      // Exercise the unchanged default caller as well as both explicit diagnostic variants.
      if (variant === "current") await captureUsefulBitmap(page, cdp, testInfo, sample)
      else await captureUsefulBitmap(page, cdp, testInfo, sample, variant)
      assert.equal(sample.state, "observed")
      assert.ok(sample.bitmap && sample.input && sample.before && sample.after)
      assert.equal(sample.input.isTrusted, true)
      assert.equal(sample.timeOrigin, sample.input.timeOrigin)
      assert.equal(sample.before.timeOrigin, sample.after.timeOrigin)
      assert.equal(sample.domReadyObservationMs, sample.before.now - sample.input.eventTimeStamp)
      assert.equal(sample.usefulBitmapReceiptMs, sample.after.now - sample.input.eventTimeStamp)
      assert.deepEqual(sample.before.input, variant === "fast-png-input" ? sample.input : undefined)
      const bytes = readFileSync(sample.bitmap.path)
      assert.equal(bytes.readUInt32BE(16), 1440)
      assert.equal(bytes.readUInt32BE(20), 900)
      images.push({ variant, base64: bytes.toString("base64") })
      await testInfo.attach(`helper-${variant}`, { path: sample.bitmap.path, contentType: "image/png" })
    }
  } finally {
    await cdp.detach()
  }
  for (const candidate of images.slice(1)) {
    const pixels = await page.evaluate(async ({ standard, candidate }) => {
      const decode = async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const context = canvas.getContext("2d")
        if (!context) throw new Error("Chromium PNG pixel decoder is unavailable")
        context.drawImage(bitmap, 0, 0)
        bitmap.close()
        return context.getImageData(0, 0, canvas.width, canvas.height)
      }
      const [left, right] = await Promise.all([decode(standard), decode(candidate)])
      const color = (24 * left.width + 24) * 4
      return {
        width: right.width,
        height: right.height,
        equal: left.width === right.width && left.height === right.height && left.data.every((value, index) => value === right.data[index]),
        colorOracle: [...right.data.slice(color, color + 4)],
      }
    }, { standard: images[0]!.base64, candidate: candidate.base64 })
    expect(pixels, candidate.variant).toEqual({ width: 1440, height: 900, equal: true, colorOracle: [220, 40, 40, 255] })
  }
})

const invalidViews = [
  { name: "manifest", selector: ".atw-workspace", attribute: "data-manifest-id", value: "wrong", matcher: "toHaveAttribute" },
  { name: "scope", selector: "h1", attribute: "title", value: "wrong", matcher: "toHaveAttribute" },
  { name: "selection", selector: '[data-atlas-v2="inspector"]', attribute: "data-selected-id", value: "wrong", matcher: "toHaveAttribute" },
  { name: "pressed selection", selector: ".atv-node-select", attribute: "aria-pressed", value: "false", matcher: "toHaveAttribute" },
  { name: "visible map", selector: '[data-presentation="map"]', attribute: "style", value: "visibility:hidden", matcher: "toBeVisible" },
  // Retain the only card in flow so its map stays visible while just 40 of 320 pixels remain in the viewport.
  { name: "card viewport ratio", selector: "article", attribute: "style", value: "position:relative;left:1320px", matcher: "toBeInViewport" },
  { name: "inspector viewport ratio", selector: '[data-atlas-v2="inspector"]', attribute: "style", value: "left:1400px", matcher: "toBeInViewport" },
] as const

// Readiness runs before the variant branch; repeat these guards once, not once per PNG option.
for (const invalid of invalidViews) {
  test(`capture rejects wrong ${invalid.name} @production-channel`, async ({ page }, testInfo) => {
    const expected = await scene(page)
    await page.locator(invalid.selector).evaluate((element, change) => element.setAttribute(change.attribute, change.value), invalid)
    const sample: AtlasSample = { operation: "indexedFirstUsefulMap", index: 0, expected, state: "measuring" }
    const cdp = await page.context().newCDPSession(page)
    try {
      await assert.rejects(captureUsefulBitmap(page, cdp, testInfo, sample, "fast-png-input"), new RegExp(invalid.matcher))
      assert.equal(sample.before, undefined)
      assert.equal(sample.bitmap, undefined)
      assert.equal(sample.state, "measuring")
    } finally {
      await cdp.detach()
    }
  })
}

test("capture rejects an unexpected inspector without a selected id @production-channel", async ({ page }, testInfo) => {
  const expected = await scene(page, false)
  await page.locator('[data-atlas-v2="explorer"]').evaluate((element) => {
    const inspector = document.createElement("aside")
    inspector.setAttribute("data-atlas-v2", "inspector")
    element.append(inspector)
  })
  const sample: AtlasSample = { operation: "indexedFirstUsefulMap", index: 0, expected, state: "measuring" }
  const cdp = await page.context().newCDPSession(page)
  try {
    await assert.rejects(captureUsefulBitmap(page, cdp, testInfo, sample, "fast-png-input"), /toHaveCount/)
    assert.equal(sample.bitmap, undefined)
  } finally {
    await cdp.detach()
  }
})

test("capture rejects a different viewport before capture @production-channel", async ({ page }, testInfo) => {
  const expected = await scene(page)
  await page.setViewportSize({ width: 1439, height: 900 })
  const sample: AtlasSample = { operation: "indexedFirstUsefulMap", index: 0, expected, state: "measuring" }
  const cdp = await page.context().newCDPSession(page)
  try {
    await assert.rejects(captureUsefulBitmap(page, cdp, testInfo, sample, "fast-png-input"), { code: "ERR_ASSERTION" })
    assert.deepEqual(sample.before?.viewport, { width: 1439, height: 900 })
    assert.equal(sample.bitmap, undefined)
  } finally {
    await cdp.detach()
  }
})

test("capture rejects a different pixel ratio before capture @production-channel", async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  try {
    const page = await context.newPage()
    const expected = await scene(page)
    const sample: AtlasSample = { operation: "indexedFirstUsefulMap", index: 0, expected, state: "measuring" }
    const cdp = await context.newCDPSession(page)
    try {
      await assert.rejects(captureUsefulBitmap(page, cdp, testInfo, sample, "fast-png-input"), { code: "ERR_ASSERTION" })
      assert.equal(sample.before?.devicePixelRatio, 2)
      assert.equal(sample.bitmap, undefined)
    } finally {
      await cdp.detach()
    }
  } finally {
    await context.close()
  }
})

// current and fast-png share the separate input read; only fast-png-input adds a distinct stamp path.
for (const variant of ["current", "fast-png-input"] as const) {
  for (const invalid of ["missing", "untrusted", "different-origin"] as const) {
    test(`${variant} rejects ${invalid} input stamps @production-channel`, async ({ page }, testInfo) => {
      const expected = await scene(page)
      const action = nodeCard(page, expected.card).locator(".atv-node-select")
      if (invalid !== "missing") await armClick(action)
      if (invalid === "untrusted") await action.dispatchEvent("click")
      else await action.click()
      if (invalid === "different-origin") {
        // Deliberate fault injection into an actual captured input; no synthetic performance sample is reported.
        await page.evaluate(() => {
          if (!window.__atlasPerformanceInput) throw new Error("Input fixture did not observe the click")
          window.__atlasPerformanceInput.timeOrigin += 1
        })
      }
      const sample: AtlasSample = { operation: "localSelection", index: 0, expected, state: "measuring" }
      const cdp = await page.context().newCDPSession(page)
      try {
        await assert.rejects(captureUsefulBitmap(page, cdp, testInfo, sample, variant), { code: "ERR_ASSERTION" })
        assert.ok(sample.before)
        assert.equal(sample.input, undefined)
        assert.equal(sample.bitmap, undefined)
        assert.equal(sample.state, "measuring")
      } finally {
        await cdp.detach()
      }
    })
  }
}

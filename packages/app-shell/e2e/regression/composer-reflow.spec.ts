import { expect, test } from "@playwright/test"
import { longModel, setupInteraction } from "./interaction-polish.fixture"

test.use({ serviceWorkers: "block" })
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
})

const scenarios = [
  { width: 320, height: 800, locale: "en", zoom: 1 },
  { width: 390, height: 800, locale: "br", zoom: 1 },
  { width: 480, height: 800, locale: "ar", zoom: 1 },
  // The CSS viewport corresponding to 400% browser zoom on a 1440×1000 window. Native zoom remains
  // a separate platform check; unlike the CSS magnification stress below, this activates mobile breakpoints.
  { width: 360, height: 250, locale: "br", zoom: 1 },
  { width: 1440, height: 1000, locale: "en", zoom: 2 },
  { width: 1440, height: 1000, locale: "br", zoom: 4 },
]
for (const scenario of scenarios) {
  test(`composer reflows at ${scenario.width}px in ${scenario.locale} with CSS zoom ${scenario.zoom}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(scenario)
    const { composer, input } = await setupInteraction(page, { locale: scenario.locale, busy: true })
    await expect(composer.getByRole("button", { name: new RegExp(longModel) })).toBeVisible()
    await expect(composer.locator('[data-action="prompt-stop-run"]')).toBeVisible()
    // CSS zoom is a deterministic magnification stress; native browser/OS zoom remains a separate platform check.
    await page.locator("html").evaluate((element, zoom) => {
      element.style.zoom = String(zoom)
    }, scenario.zoom)
    await input.fill("Keep every control reachable")
    const toolbar = composer.locator('[data-slot="prompt-input-v2-toolbar"]')
    const controls = toolbar.locator('button:visible:not([disabled]):not([tabindex="-1"])')
    await expect.poll(() => controls.count()).toBeGreaterThanOrEqual(6)
    const handles = await controls.elementHandles()
    await input.focus()
    for (const handle of handles) {
      await page.keyboard.press("Tab")
      expect(await handle.evaluate((element) => element === document.activeElement)).toBe(true)
    }
    for (const handle of handles.slice(0, -1).reverse()) {
      await page.keyboard.press("Shift+Tab")
      expect(await handle.evaluate((element) => element === document.activeElement)).toBe(true)
    }
    const geometry = await composer.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      const controls = [...element.querySelectorAll<HTMLElement>('[data-slot="prompt-input-v2-toolbar"] button')]
        .filter((button) => button.getClientRects().length && getComputedStyle(button).visibility !== "hidden")
        .map((button) => ({
          name: button.getAttribute("aria-label") ?? button.textContent,
          box: button.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number },
        }))
      return {
        box: rect.toJSON() as { x: number; y: number; width: number; height: number },
        controls,
        pageWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }
    })
    expect(geometry.controls.length).toBeGreaterThanOrEqual(6)
    expect(geometry.box.x).toBeGreaterThanOrEqual(-1)
    expect(geometry.box.x + geometry.box.width).toBeLessThanOrEqual(scenario.width + 1)
    for (const { name, box } of geometry.controls) {
      expect(box.x, `${name} left edge`).toBeGreaterThanOrEqual(geometry.box.x - 1)
      expect(box.x + box.width, `${name} right edge`).toBeLessThanOrEqual(geometry.box.x + geometry.box.width + 1)
      expect(box.y + box.height, `${name} bottom edge`).toBeLessThanOrEqual(geometry.box.y + geometry.box.height + 1)
    }
    for (let a = 0; a < geometry.controls.length; a++) {
      for (let b = a + 1; b < geometry.controls.length; b++) {
        const first = geometry.controls[a]!.box
        const second = geometry.controls[b]!.box
        const overlapX = Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x)
        const overlapY = Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y)
        expect(Math.min(overlapX, overlapY), `controls ${a} and ${b} overlap`).toBeLessThanOrEqual(1)
      }
    }
    await page.screenshot({
      path: testInfo.outputPath(`composer-${scenario.width}-${scenario.locale}-${scenario.zoom}.png`),
      animations: "disabled",
    })
  })
}

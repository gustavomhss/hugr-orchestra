import assert from "node:assert/strict"
import { join } from "node:path"
import { expect, type Page } from "../atlas-delivery/playwright"

export async function appearance(page: Page, evidence: string) {
  // Observe the parser-blocking script before the renderer can repair a missed preload.
  await page.addInitScript(() => {
    if (window !== window.top || location.protocol !== "oc:" || location.hostname !== "renderer") return
    sessionStorage.removeItem("observed-preload")
    sessionStorage.removeItem("blocked-script")
    document.addEventListener("securitypolicyviolation", (event) => {
      if (event.effectiveDirective.startsWith("script-src")) {
        sessionStorage.setItem("blocked-script", event.effectiveDirective)
      }
    })
    document.addEventListener("load", (event) => {
      const script = event.target
      if (!(script instanceof HTMLScriptElement) || script.id !== "oc-theme-preload-script") return
      const root = document.documentElement
      sessionStorage.setItem("observed-preload", JSON.stringify({
        src: script.src,
        ready: document.readyState,
        theme: root.dataset.theme,
        scheme: root.dataset.colorScheme,
        style: root.style.colorScheme,
        background: getComputedStyle(root).backgroundColor,
        meta: document.querySelector("meta[name=theme-color]")?.getAttribute("content"),
      }))
    }, true)
  })
  const samples = []
  for (const mode of ["light", "dark"]) {
    await page.evaluate((mode) => {
      localStorage.setItem("orchestra-palette", mode)
      localStorage.setItem("orchestra-color-scheme", mode)
    }, mode)
    await page.reload()
    await expect(page.locator('[data-component="orchestra-sidebar"]')).toBeVisible()
    const reading = await page.evaluate(() => ({
      blocked: sessionStorage.getItem("blocked-script"),
      preload: sessionStorage.getItem("observed-preload"),
    }))
    assert.equal(reading.blocked, null)
    assert.ok(reading.preload, "The installed renderer did not load its external theme script")
    const observed = JSON.parse(reading.preload) as Record<string, string>
    assert.equal(observed.src, "oc://renderer/oc-theme-preload.js")
    assert.equal(observed.ready, "loading")
    assert.equal(observed.theme, "oc-2")
    assert.equal(observed.scheme, mode)
    assert.equal(observed.style, mode)
    assert.match(observed.background, /^rgb\(\d+, \d+, \d+\)$/)
    assert.equal(observed.meta, observed.background)
    await page.screenshot({ path: join(evidence, "preload-" + mode + ".png"), animations: "disabled" })
    samples.push({ ...observed, background: observed.background, blockedScript: reading.blocked })
  }
  assert.notEqual(samples[0]!.background, samples[1]!.background)
  return samples
}

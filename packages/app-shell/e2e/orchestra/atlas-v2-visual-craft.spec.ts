import { expect, test } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

for (const variant of [
  { width: 1440, height: 900, theme: "light" as const },
  { width: 390, height: 900, theme: "dark" as const },
]) {
  test(`Atlas fact attention and keyboard search affordances at ${variant.width} ${variant.theme} @production-channel`, async ({ page }, info) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(info.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, info, fixture, variant)
    let completed = false
    try {
      await h.go("facts", { target: SYNTHETIC.anchor })
      const facts = h.surface("knowledge-library")
      const search = facts.getByRole("searchbox", {
        name: "Pesquisar afirmações, arquivos ou referências no código", exact: true,
      })
      const attention = facts.locator(`[data-fact-key="${SYNTHETIC.staleNoDiff}"] .atk-state[data-state="drifted"]`)
      const ordinary = facts.locator(`[data-fact-key="${SYNTHETIC.fact}"] .atk-state`).first()
      await expect(attention).toBeVisible()
      await expect(ordinary).toBeVisible()
      expect(await attention.innerText()).not.toBe("")
      expect(await ordinary.innerText()).not.toBe("")
      const background = await ordinary.evaluate((element) => getComputedStyle(element).backgroundColor)
      await expect.poll(() => attention.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(background)
      await search.focus()
      await expect(search).toBeFocused()
      await expect(search.locator("..")).toHaveCSS("outline-style", "solid")
      await expect(search.locator("..")).toHaveCSS("outline-width", "2px")
      await h.capture("fact-attention-and-search", facts)
      h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.anchor })
      h.healthy(["fact-attention-and-search"])
      completed = true
    } finally {
      await h.finish(completed)
      await page.close()
      await fixture.dispose()
    }
  })
}

test("Atlas scope evidence has an unclipped keyboard disclosure in the real map header @production-channel", async ({ page }, info) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(info.config.metadata.bundle).toBe("production")
  const variant = { width: 1440, height: 900, theme: "light" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, info, fixture, variant)
  let completed = false
  try {
    await h.go("explore", { surface: "map" })
    const opener = h.workspace.locator(".atw-map-scope-info > summary")
    const coverage = h.workspace.locator(".atw-map-scope-popover > .atv-read-context")
    const summary = coverage.locator(":scope > summary")
    await opener.focus()
    await page.keyboard.press("Enter")
    await expect(coverage).toBeVisible()
    await page.keyboard.press("Tab")
    await expect(summary).toBeFocused()
    await expect(summary).toHaveCSS("outline-style", "solid")
    await expect(summary).toHaveCSS("outline-width", "2px")
    await expect(summary).toHaveCSS("outline-offset", "-3px")
    await expect(coverage).toHaveCSS("border-top-style", "solid")
    await page.keyboard.press("Space")
    await expect(coverage).toHaveJSProperty("open", true)
    await expect(coverage.locator(".atv-read-body")).toBeVisible()
    await h.capture("scope-evidence-focus", coverage, { preserveViewport: true })
    await page.keyboard.press("Space")
    await expect(coverage).toHaveJSProperty("open", false)
    await expect(summary).toBeFocused()
    h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
    h.healthy(["scope-evidence-focus"])
    completed = true
  } finally {
    await h.finish(completed)
    await page.close()
    await fixture.dispose()
  }
})

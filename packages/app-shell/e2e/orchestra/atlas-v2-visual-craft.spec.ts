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
      await expect(search.locator("..")).toHaveCSS("outline-offset", "2px")
      const mark = facts.locator(`[data-fact-key="${SYNTHETIC.fact}"] .atk-fact-mark`)
      await expect(mark).not.toHaveCSS("box-shadow", "none")
      await search.fill("no-synthetic-fact-has-this-identifier")
      await expect(facts.locator("[data-fact-key]")).toHaveCount(0)
      const clear = facts.locator(".atk-toolbar > .mx-btn")
      await expect(clear).toHaveCount(1)
      await expect(clear).toBeVisible()
      await clear.click()
      await expect(search).toHaveValue("")
      await expect(search).toBeFocused()
      await expect(attention).toBeVisible()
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


test("Atlas keeps selection depth attached to memory and screen identities @production-channel", async ({ page }, info) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(info.config.metadata.bundle).toBe("production")
  const variant = { width: 1440, height: 900, theme: "dark" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, info, fixture, variant)
  let completed = false
  try {
    await h.go("memory", {}, "backend")
    const memory = h.surface("memory-workspace")
    const backend = memory.locator('[data-memory-seat="backend"]')
    const other = memory.locator('[data-memory-seat="jimmy"]')
    await expect(backend).toHaveAttribute("aria-pressed", "true")
    await expect(backend).not.toHaveCSS("box-shadow", "none")
    await expect(other).toHaveCSS("box-shadow", "none")
    await other.hover()
    const otherBounds = await other.boundingBox()
    expect(otherBounds).not.toBeNull()
    // Resolve the token through the browser: palettes may supply hex while
    // computed background-color is serialized as rgb()/rgba().
    const pressedColor = await other.evaluate((element) => {
      const probe = document.createElement("span")
      probe.style.cssText = "display:none;background-color:var(--orchestra-overlay-pressed)"
      element.append(probe)
      try {
        return getComputedStyle(probe).backgroundColor
      } finally {
        probe.remove()
      }
    })
    expect(pressedColor).not.toBe("rgba(0, 0, 0, 0)")
    await page.mouse.down()
    try {
      await expect(other).toHaveCSS("background-color", pressedColor)
      await expect(backend).toHaveAttribute("aria-pressed", "true")
      await expect(backend).not.toHaveCSS("box-shadow", "none")
      expect(await other.boundingBox()).toEqual(otherBounds)
    } finally {
      await page.mouse.up()
    }
    await expect(other).toHaveAttribute("aria-pressed", "true")
    await expect(other).not.toHaveCSS("box-shadow", "none")
    await expect(backend).toHaveCSS("box-shadow", "none")
    await backend.click()
    await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toBeVisible()
    await h.capture("memory-selection-depth", memory)
    await h.go("explore", { surface: "screens" })
    const screens = h.surface("screen-workspace")
    const atlas = screens.getByRole("navigation", { name: "Por tela", exact: true }).getByRole("button", { name: /Atlas/ })
    await atlas.click()
    await expect(atlas).toHaveAttribute("aria-current", "page")
    await expect(atlas).not.toHaveCSS("box-shadow", "none")
    await expect(screens.locator(".ats-component code")).toHaveText(SYNTHETIC.component)
    h.identities({ screen: "orchestra:chapter:atlas" })
    await h.capture("screen-selection-depth", screens)
    await page.setViewportSize({ width: 390, height: 900 })
    await expect(atlas).toHaveAttribute("aria-current", "page")
    const directory = screens.locator(".ats-browser nav")
    await expect.poll(() => directory.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const cards = Array.from(element.querySelectorAll(":scope > button"))
      return cards.length > 0 && cards.every((card) => {
        const box = card.getBoundingClientRect()
        return box.width > 0 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1 &&
          card.scrollWidth <= card.clientWidth + 1
      })
    })).toBe(true)
    await atlas.focus()
    await expect(atlas).toBeFocused()
    await expect(screens.locator(".ats-component code")).toHaveText(SYNTHETIC.component)
    await page.setViewportSize({ width: variant.width, height: variant.height })
    h.healthy(["memory-selection-depth", "screen-selection-depth"])
    completed = true
  } finally {
    await h.finish(completed)
    await page.close()
    await fixture.dispose()
  }
})


test("Atlas query and revision comparison retain primary reading surfaces and selection identity @production-channel", async ({ page }, info) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(info.config.metadata.bundle).toBe("production")
  const variant = { width: 1440, height: 900, theme: "light" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, info, fixture, variant)
  let completed = false
  try {
    await h.go("queries")
    const query = h.surface("queries-workspace")
    await expect(query.locator(".atv-query-composer")).not.toHaveCSS("box-shadow", "none")
    await query.getByRole("button", { name: "Executar leitura", exact: true }).click()
    const answer = query.locator(".atv-answer")
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.scope)
    await expect(answer.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`)).toBeVisible()
    await expect(answer).not.toHaveCSS("box-shadow", "none")
    await h.capture("query-reading-depth", answer)
    await h.go("explore", { surface: "changes", impact: SYNTHETIC.anchor })
    const impact = h.surface("impact-workspace")
    await impact.getByLabel("Base", { exact: true }).fill(SYNTHETIC.base)
    await impact.getByLabel("Destino", { exact: true }).fill(SYNTHETIC.head)
    await impact.getByLabel("Origem da mudança", { exact: true }).fill(SYNTHETIC.scope)
    await impact.getByRole("button", { name: "Comparar revisões", exact: true }).click()
    const objects = impact.getByRole("list", { name: "Objetos incluídos na comparação", exact: true })
    await expect(objects.getByRole("listitem")).toHaveCount(6)
    const consumer = objects.getByRole("button").filter({ has: page.locator("code").filter({ hasText: SYNTHETIC.consumer }) })
    await consumer.click()
    await expect(consumer).toHaveAttribute("aria-current", "true")
    await expect(consumer).not.toHaveCSS("box-shadow", "none")
    const detail = impact.getByRole("complementary", { name: "Motivo e evidência da inclusão", exact: true })
    await expect(detail.locator(".ati-witness-revision")).toHaveText(SYNTHETIC.base.slice(0, 12))
    await expect(detail.locator(".ati-path")).toContainText(SYNTHETIC.consumer)
    await expect(detail.locator(".ati-path")).toContainText(SYNTHETIC.anchor)
    await expect(objects.locator(".ati-row:not([aria-current=true])").first()).toHaveCSS("box-shadow", "none")
    h.identities({ comparison: "synthetic-impact-result", base: SYNTHETIC.base, head: SYNTHETIC.head, target: SYNTHETIC.scope })
    await h.capture("impact-reading-depth", impact)
    h.healthy(["query-reading-depth", "impact-reading-depth"])
    completed = true
  } finally {
    await h.finish(completed)
    await page.close()
    await fixture.dispose()
  }
})

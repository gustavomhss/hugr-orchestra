import { expect, test } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ viewport: { width: 390, height: 900 }, locale: "pt-BR", colorScheme: "dark",
  contextOptions: { reducedMotion: "reduce" } })

test("Atlas 2 section code preserves the analysed object and refuses a filename-only binding @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "dark")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 900, theme: "dark" })
  let completed = false
  try {
    await h.go("ownership", { own: SYNTHETIC.anchor, object: SYNTHETIC.consumer })
    const ownership = h.surface("ownership-document")
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
    await expect(ownership.getByRole("combobox", { name: "Escopo", exact: true })).toHaveValue(SYNTHETIC.anchor)
    const firstClaim = ownership.locator(`[data-document-rule="${SYNTHETIC.fact}"] .atv-rule-claim`)
    await expect(firstClaim).toHaveText(syntheticSnapshot.facts[0].claim)
    await expect(ownership.locator(".atv-document-lead")).toHaveCount(0)
    await h.firstReading("ownership-compact-document", firstClaim)
    await testInfo.attach("ownership-first-rule-reading", {
      body: JSON.stringify({
        ruleId: SYNTHETIC.fact,
        claim: await firstClaim.innerText(),
        bounds: await firstClaim.boundingBox(),
        scrollTop: await page.locator(".atlas-main.atw-main").evaluate((element) => element.scrollTop),
        image: "atlas-v2-synthetic-ownership-compact-document-initial-390-dark.png",
        adjustedByCapture: false,
      }, null, 2),
      contentType: "application/json",
    })
    await expect(firstClaim).toBeInViewport({ ratio: 1 })
    const origin = ownership.locator(".atv-document-origin")
    await expect(origin).not.toHaveAttribute("open", "")
    await origin.locator(":scope > summary").focus()
    await origin.locator(":scope > summary").press("Enter")
    await expect(origin).toHaveAttribute("open", "")
    await expect(origin.locator("[data-document-unit]")).toHaveText(SYNTHETIC.anchor)
    await expect(origin.locator("[data-document-unit]")).toBeVisible()
    await expect(origin.getByRole("button", { name: "Abrir fonte: synthetic-ui-briefing", exact: true })).toBeVisible()
    await origin.locator(":scope > summary").press("Enter")
    await expect(origin).not.toHaveAttribute("open", "")
    const scope = ownership.locator(".atv-ownership-scope-details")
    await expect(scope).not.toHaveAttribute("open", "")
    await scope.locator("summary").focus()
    await scope.locator("summary").press("Enter")
    await expect(scope).toHaveAttribute("open", "")
    await expect(scope.locator(".atv-ownership-path")).toBeVisible()
    await expect(scope.locator(".atv-ownership-path")).toHaveText(SYNTHETIC.anchor)
    await scope.locator("summary").press("Enter")
    await expect(scope).not.toHaveAttribute("open", "")
    await h.capture("ownership-compact-document", ownership)

    const inspect = ownership.getByRole("button", { name: "Código desta tela do Atlas", exact: true })
    await inspect.focus()
    await inspect.press("Enter")
    await expect(page).toHaveURL((url) => url.pathname === "/orchestra/atlas/explore" &&
      url.searchParams.get("surface") === "screens" && url.searchParams.get("screen") === "orchestra:chapter:atlas" &&
      url.searchParams.get("screenSection") === "ownership" && url.searchParams.get("object") === SYNTHETIC.consumer &&
      url.searchParams.get("own") === SYNTHETIC.anchor && !url.searchParams.has("screenMap"))
    const section = h.surface("screen-section")
    await expect(section.getByRole("heading", { name: "Código desta seção", exact: true })).toBeFocused()
    await expect(section).toHaveAttribute("data-section-state", "unavailable")
    await expect(section.locator("[data-section-renderer]")).toHaveCount(0)
    await expect(section.locator('[data-section-gap="binding-missing"]')).toContainText("AtlasWorkspace")
    await expect(section.getByRole("heading", { name: "Vínculo da seção não estabelecido", exact: true })).toBeVisible()
    expect(fixture.files).toContain(SYNTHETIC.component)
    expect(fixture.files).not.toContain(`${SYNTHETIC.scope}/v2/ownership-document.tsx`)
    const screens = h.surface("screen-workspace")
    await expect(screens.locator(".ats-counts-note")).toContainText("Zero lacunas de leitura não significa")
    await h.capture("section-code-unavailable", section)

    await page.goBack()
    await expect(page).toHaveURL((url) => url.pathname === "/orchestra/atlas/ownership" &&
      url.searchParams.get("own") === SYNTHETIC.anchor && url.searchParams.get("object") === SYNTHETIC.consumer)
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
    expect(fixture.requests.filter((request) => request.method !== "GET")).toEqual([])
    h.journeys.push("section-code-keeps-analysed-object", "section-binding-needs-source-evidence")
    h.healthy(["ownership-compact-document", "section-code-unavailable"])
    completed = true
  } finally {
    try { await h.finish(completed) } finally { await page.close(); await fixture.dispose() }
  }
})

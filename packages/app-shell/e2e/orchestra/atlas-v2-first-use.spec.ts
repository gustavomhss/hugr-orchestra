import { expect, test } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

for (const variant of [
  { width: 1440, height: 900, theme: "light" as const },
  { width: 390, height: 900, theme: "dark" as const },
]) {
  test(`Atlas first use explains entry, selection and confidence at ${variant.width} @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, testInfo, fixture, variant)
    let completed = false
    try {
      await h.go("explore", { surface: "knowledge", corpus: "genesis" })
      const library = page.locator('[data-atlas-reading="library"]')
      await expect(library.getByRole("status")).toContainText("Nenhum corpus aprovado")
      await library.getByRole("link", { name: "Descobrir por onde começar", exact: true }).click()
      const home = h.surface("home-workspace")
      const search = home.getByRole("textbox", { name: "Buscar código", exact: true })
      await expect(search).toBeEditable()
      await expect(home.locator(".athome-search-hint")).toHaveText("Busca texto em nomes de código, caminhos e finalidades registradas.")
      await h.capture("first-use-entry", home)
      await search.fill("atlas-route")
      await home.getByRole("button", { name: "Buscar código", exact: true }).click()
      h.identities({ mapFilter: "atlas-route", scope: "." })
      await expect(h.surface("explorer").locator(`[data-node-id="${SYNTHETIC.anchor}"]`)).toBeVisible()

      // A new question must not restore a saved/executed investigation carried by the entry URL.
      await h.go("overview", { saved: "previous-saved-investigation", execution: "previous-execution" })
      await home.getByRole("button", { name: "Fazer uma pergunta", exact: true }).click()
      const question = h.surface("queries-workspace").locator(".atq-assistant textarea")
      await expect(question).toBeFocused()
      await question.fill("Como encontro a implementação de uma tela?")
      h.identities({ saved: null, execution: null, assistant: "1" })
      await h.capture("first-use-question", h.surface("queries-workspace"))
      await page.goBack()
      await home.getByRole("button", { name: "Encontrar a implementação de uma tela", exact: true }).click()
      await expect(h.surface("screen-workspace")).toBeVisible()

      await h.go("explore", { surface: "map" })
      const explorer = h.surface("explorer")
      const selected = explorer.locator(`[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
      await selected.click()
      const inspector = h.surface("inspector")
      const target = inspector.locator(".atv-selection-target")
      await expect(target).toHaveAttribute("data-is-target", "false")
      await expect(target).toContainText("Inspecionar este objeto mantém o alvo atual do contexto.")
      h.identities({ object: SYNTHETIC.anchor, target: SYNTHETIC.scope })
      await target.getByRole("button", { name: "Usar como alvo do contexto", exact: true }).focus()
      await page.keyboard.press("Enter")
      await expect(target).toHaveAttribute("data-is-target", "true")
      await expect(inspector.getByRole("heading", { level: 2, name: "atlas-route.ts", exact: true })).toBeFocused()
      h.identities({ object: SYNTHETIC.anchor, target: SYNTHETIC.anchor, scope: SYNTHETIC.scope })
      await h.capture("first-use-target", inspector)

      await inspector.getByRole("button", { name: /^Fatos e candidatos/ }).click()
      await expect(inspector).toContainText("Os cards contam fatos não retirados.")
      const factRow = inspector.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`)
      await expect(factRow).toContainText("Atualização da fonte")
      await expect(factRow).toContainText("Em dia")
      await expect(factRow).toContainText("Sem prova registrada")
      await factRow.click()
      const detail = h.workspace.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
      const confidence = detail.locator(".atv-fact-confidence")
      await expect(confidence).toContainText("T1")
      await expect(confidence).toContainText("ADVISORY")
      await expect(confidence).toContainText("Em dia")
      await expect(confidence).toContainText("Sem prova registrada")
      await expect(detail.locator(".atv-fact-confidence-note")).toContainText("Fontes em dia não significam prova registrada.")
      await h.capture("first-use-confidence", detail)
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.healthy(["first-use-entry", "first-use-question", "first-use-target", "first-use-confidence"])
      completed = true
    } finally {
      try {
        await h.finish(completed)
      } finally {
        await page.close()
        await fixture.dispose()
      }
    }
  })
}

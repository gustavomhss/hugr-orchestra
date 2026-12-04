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
      const overview = page.locator('[data-atlas-v2="navigation"]').getByRole("link", { name: "Visão geral", exact: true })
      await expect(overview).toBeVisible()
      await expect(overview).toHaveAttribute("aria-current", "page")
      await expect(h.workspace.locator(".atw-prepare")).toContainText("Prévia para uma nova sessão")
      if (variant.width === 390) {
        const targetName = h.workspace.locator(".atw-context-labels > strong")
        await expect(targetName).toHaveText("atlas")
        await expect(targetName).toBeVisible()
        expect(await targetName.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      }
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
      const screens = h.surface("screen-workspace")
      await screens.getByRole("navigation", { name: "Por tela", exact: true }).getByRole("button", { name: /Atlas/ }).click()
      await expect(screens.locator(".ats-component code")).toHaveText(SYNTHETIC.component)
      await h.capture("first-use-screen", screens)
      await overview.click()
      await expect(home).toBeVisible()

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
      if (variant.width === 390) {
        const targetName = h.workspace.locator(".atw-context-labels > strong")
        await expect(targetName).toHaveText("atlas-route.ts")
        await expect(targetName).toBeVisible()
        expect(await targetName.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
        const compact = h.workspace.locator(".atw-context-compact")
        await compact.locator("summary").click()
        await expect(compact.locator("dd code").filter({ hasText: new RegExp(`^${SYNTHETIC.anchor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })).toBeVisible()
        await compact.locator("summary").press("Escape")
        await expect(compact).toHaveJSProperty("open", false)
      }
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
      await expect(confidence).toContainText("Afirmação descritiva")
      await expect(confidence).toContainText("Em dia")
      await expect(confidence).toContainText("Sem prova registrada")
      await expect(detail.locator(".atv-fact-confidence-note")).toContainText("Fontes em dia não significam prova registrada.")
      await h.capture("first-use-confidence", detail)
      await h.go("fact", { factRead: SYNTHETIC.manifest }, "synthetic-candidate")
      const candidate = h.workspace.locator('[data-fact-detail="synthetic-candidate"]')
      await expect(candidate.getByText("Candidato", { exact: true })).toBeVisible()
      await expect(candidate.locator(".atv-fact-confidence")).toContainText("T2")
      await expect(candidate.locator(".atv-fact-confidence")).toContainText("Sem prova registrada")
      await h.capture("first-use-candidate", candidate)
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.healthy(["first-use-entry", "first-use-question", "first-use-screen", "first-use-target", "first-use-confidence", "first-use-candidate"])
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

import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { Schema } from "effect"
import { AtlasReview } from "@orchestra/schema/atlas-review"
import { SYNTHETIC, syntheticReview } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

// Independent entry to the three modal families after Producers in modal-finish.
// The original strict Producers focus-return regression remains unchanged.
test.use({ deviceScaleFactor: 1, locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

const surfaces = ["modal-continuation-delegate", "modal-continuation-proposal-review", "modal-continuation-proposal-save"] as const
const review = Schema.decodeUnknownSync(AtlasReview)({
  ...syntheticReview,
  interview: {
    deferred: 0,
    batch: [
      {
        id: "synthetic-modal-owner-question", kind: "owner", subject: SYNTHETIC.anchor,
        ask: "Quem revisa alterações no contrato de navegação?", rank: 2, site: SYNTHETIC.anchor,
        options: null, nodeKey: SYNTHETIC.fact, draft: null,
      },
      {
        id: "synthetic-modal-intent-question", kind: "intent", subject: SYNTHETIC.component,
        ask: "Qual comportamento deve permanecer estável ao voltar para a leitura?", rank: 1, site: SYNTHETIC.component,
        options: null, nodeKey: null, draft: null,
      },
    ],
  },
})

for (const width of [1440, 390]) {
  for (const theme of ["light", "dark"] as const) {
    test(`Atlas remaining modal forms preserve identity and focus at ${width}px ${theme} @production-channel`, async ({ page }, testInfo) => {
      test.setTimeout(120_000)
      if (!process.env.CI) throw new Error("Run Atlas modal captures through GitHub Actions test-ci, not locally")
      expect(testInfo.config.metadata.bundle).toBe("production")
      const variant = { width, height: 900, theme }
      await page.setViewportSize({ width, height: variant.height })
      await page.emulateMedia({ colorScheme: theme })
      const fixture = await setupSyntheticAtlas(page, theme)
      const reviewDigest = createHash("sha256").update(JSON.stringify(review)).digest("hex")
      const response = JSON.stringify({
        location: {
          directory: SYNTHETIC.directory,
          project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory },
        },
        data: review,
      })
      await page.route((url) => url.pathname === "/api/atlas/review", async (route) => {
        if (route.request().method() !== "GET") return route.fallback()
        fixture.requests.push({
          method: "GET", path: "/api/atlas/review", body: null,
          responseDigest: createHash("sha256").update(response).digest("hex"),
        })
        await route.fulfill({ contentType: "application/json", body: response, headers: { "access-control-allow-origin": "*" } })
      })
      const h = createCaptureHarness(page, testInfo, fixture, variant)
      let completed = false
      try {
        await h.go("genesis", { operationTab: "discovery" })
        const discovery = h.surface("discovery-workspace")
        await expect(discovery.locator("[data-question-id]")).toHaveCount(2)
        await discovery.getByRole("checkbox", { name: "Selecionar tudo", exact: true }).check()
        const delegateOpener = discovery.getByRole("button", { name: "Delegar…", exact: true })
        const delegate = await openDialog(page, delegateOpener, "Delegar 2 perguntas")
        await expect(delegate.getByRole("combobox", { name: "Modelo", exact: true })).toHaveValue("0")
        await expect(delegate.locator(".at-gen-iv-picked")).toContainText(SYNTHETIC.anchor)
        await expect(delegate.locator(".at-gen-iv-picked")).toContainText(SYNTHETIC.component)
        await expect(delegate.getByRole("button", { name: "Rascunhar respostas", exact: true })).toBeEnabled()
        await h.capture("modal-continuation-delegate", delegate, { preserveViewport: true })
        await page.keyboard.press("Escape")
        await expect(delegate).toHaveCount(0)
        await expect(delegateOpener).toBeFocused()

        await h.go("explore", {
          surface: "proposals", proposal: SYNTHETIC.proposal, element: "navigation", dataContext: "compare",
        })
        const proposals = h.surface("proposal-workspace")
        const mapping = proposals.locator(".atp-mapping")
        await expect(mapping).toHaveAttribute("data-state", "suggested")
        const reviewOpener = mapping.getByRole("button", { name: "Revisar correspondência", exact: true })
        const mappingReview = await openDialog(page, reviewOpener, "Revisar a evidência de implementação")
        await expect(mappingReview.locator(".atp-review-source")).toContainText(SYNTHETIC.anchor)
        await expect(mappingReview.locator(".atp-review-source")).toContainText(SYNTHETIC.manifest)
        await mappingReview.getByLabel("Revisado por", { exact: true }).fill("synthetic-ui-reviewer")
        await mappingReview.getByLabel("O que na fonte satisfaz estes critérios?", { exact: true }).fill(
          "Captura sintética da interface para revisar o formulário; não certifica a implementação.",
        )
        await mappingReview.getByRole("checkbox", { name: "Escopo, objeto e alvo permanecem independentes.", exact: true }).check()
        await expect(mappingReview.getByRole("button", { name: "Aceitar correspondência", exact: true })).toBeEnabled()
        await h.capture("modal-continuation-proposal-review", mappingReview, { preserveViewport: true })
        await discardDialog(page, mappingReview, reviewOpener)
        await expect(mapping).toHaveAttribute("data-state", "suggested")

        const saveOpener = proposals.getByRole("button", { name: "Salvar proposta", exact: true })
        const save = await openDialog(page, saveOpener, "Salvar proposta")
        await save.getByLabel("Título", { exact: true }).fill("Revisão visual dos modais · cenário sintético")
        await expect(save.getByRole("button", { name: "Salvar proposta", exact: true })).toBeEnabled()
        await h.capture("modal-continuation-proposal-save", save, { preserveViewport: true })
        await discardDialog(page, save, saveOpener)
        h.identities({ scope: SYNTHETIC.scope, proposal: SYNTHETIC.proposal, element: "navigation", dataContext: "compare" })
        expect(fixture.requests.filter((request) => request.method !== "GET")).toEqual([])
        h.journeys.push("independent-delegate-and-proposal-modal-captures-without-submission")
        h.healthy(surfaces)
        completed = true
      } finally {
        await testInfo.attach("Atlas modal continuation inputs", {
          contentType: "application/json",
          body: JSON.stringify({
            variant, completed, reviewDigest, review,
            provenance: "Synthetic transport with native Atlas components; no model, authority or proposal submission.",
            capturesPreserveActualViewport: true,
          }, null, 2),
        })
        try { await h.finish(completed) } finally {
          try { await page.close() } finally { await fixture.dispose() }
        }
      }
    })
  }
}

async function openDialog(page: Page, opener: Locator, title: string) {
  await expect(opener).toBeEnabled()
  await opener.focus()
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: title, exact: true })
  await expect(dialog).toHaveJSProperty("open", true)
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  return dialog
}

async function discardDialog(page: Page, dialog: Locator, opener: Locator) {
  await page.keyboard.press("Escape")
  await expect(dialog.getByRole("heading", { name: "Descartar suas alterações?", exact: true })).toBeFocused()
  await dialog.getByRole("button", { name: "Descartar rascunho", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
}

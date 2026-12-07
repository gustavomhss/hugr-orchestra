import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { Schema } from "effect"
import { AtlasReview } from "@orchestra/schema/atlas-review"
import { SYNTHETIC, syntheticHealth, syntheticReview, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

const surfaces = [
  "modal-fact-add",
  "modal-fact-footer",
  "modal-discard-guard",
  "modal-fact-edit",
  "modal-propose-authority",
  "modal-authority-review",
  "modal-mine",
  "modal-producers",
  "modal-delegate",
  "modal-proposal-review",
  "modal-proposal-save",
] as const

// These are declared synthetic questions, not observations from a project or model run.
const review = Schema.decodeUnknownSync(AtlasReview)({
  ...syntheticReview,
  interview: {
    deferred: 0,
    batch: [
      {
        id: "synthetic-modal-owner-question",
        kind: "owner",
        subject: SYNTHETIC.anchor,
        ask: "Quem revisa alterações no contrato de navegação?",
        rank: 2,
        site: SYNTHETIC.anchor,
        options: null,
        nodeKey: SYNTHETIC.fact,
        draft: null,
      },
      {
        id: "synthetic-modal-intent-question",
        kind: "intent",
        subject: SYNTHETIC.component,
        ask: "Qual comportamento deve permanecer estável ao voltar para a leitura?",
        rank: 1,
        site: SYNTHETIC.component,
        options: null,
        nodeKey: null,
        draft: null,
      },
    ],
  },
})

for (const width of [1440, 390]) {
  for (const theme of ["light", "dark"] as const) {
    test(`Atlas modal forms retain identity, drafts and focus at ${width}px ${theme} @production-channel`, async ({ page }, testInfo) => {
      test.setTimeout(240_000)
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
        await route.fulfill({
          contentType: "application/json", body: response, headers: { "access-control-allow-origin": "*" },
        })
      })
      const h = createCaptureHarness(page, testInfo, fixture, variant)
      let completed = false
      try {
        await h.go("facts")
        const facts = h.surface("knowledge-library")
        const add = facts.getByRole("button", { name: "Adicionar fato", exact: true })
        const create = await openDialog(page, add, "Adicionar um fato")
        await expect(create.getByRole("combobox", { name: "Sobre", exact: true })).toHaveValue(SYNTHETIC.anchor)
        await expect(create.getByRole("combobox", { name: "Tipo", exact: true })).toHaveValue("contract")
        await expect(create.getByLabel("Escrevendo como", { exact: true })).toHaveValue(syntheticHealth.actor)
        await expect(create.getByLabel("Escrevendo como", { exact: true })).toBeDisabled()
        await expect(create.locator(".at-checks-strip .at-check")).toHaveCount(4)
        await h.capture("modal-fact-add", create, { preserveViewport: true })

        const draft = "Rascunho sintético para revisar a apresentação do formulário, sem gravar um fato."
        const sentence = create.getByRole("textbox", { name: "Frase", exact: true })
        await sentence.fill(draft)
        const cancel = create.getByRole("button", { name: "Cancelar", exact: true })
        // Reach the long form's footer through real keyboard traversal. Capture its
        // actual scroll position; the instrument never repairs the dialog layout.
        await tabTo(page, create, cancel)
        await h.capture("modal-fact-footer", create, { preserveViewport: true })
        await page.keyboard.press("Enter")
        await expect(create.getByRole("heading", { name: "Descartar suas alterações?", exact: true })).toBeFocused()
        await expect(sentence).toHaveValue(draft)
        await h.capture("modal-discard-guard", create, { preserveViewport: true })
        await create.getByRole("button", { name: "Continuar editando", exact: true }).click()
        await expect(cancel).toBeFocused()
        await expect(sentence).toHaveValue(draft)
        await discardDialog(page, create, add)

        await h.go("fact", {}, SYNTHETIC.fact)
        const detail = h.workspace.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
        const edit = detail.getByRole("button", { name: "Editar", exact: true })
        const editor = await openDialog(page, edit, "Editar")
        await expect(editor.getByRole("textbox", { name: "Frase", exact: true })).toHaveValue(
          syntheticSnapshot.facts.find((fact) => fact.key === SYNTHETIC.fact)!.claim,
        )
        await expect(editor.getByLabel("Escrevendo como", { exact: true })).toHaveValue(syntheticHealth.actor)
        await h.capture("modal-fact-edit", editor, { preserveViewport: true })
        await closeWithEscape(page, editor, edit)

        const propose = detail.getByRole("button", { name: "Propor autoridade", exact: true })
        const proposal = await openDialog(page, propose, "Propor autoridade")
        await expect(proposal.getByRole("button", { name: "Enviar proposta", exact: true })).toBeDisabled()
        await proposal.getByRole("textbox", { name: "Motivo desta decisão", exact: true }).fill(
          "Revisar o escopo antes de propor uma alteração de autoridade. Cenário sintético de interface.",
        )
        await expect(proposal.getByRole("button", { name: "Enviar proposta", exact: true })).toBeEnabled()
        await h.capture("modal-propose-authority", proposal, { preserveViewport: true })
        await discardDialog(page, proposal, propose)

        await h.go("review", { tab: "ratify" })
        const queue = h.surface("review-workspace")
        const decisionOpener = queue.locator('[data-proposal-id="synthetic-ratification"]')
          .getByRole("button", { name: "Revisar decisão", exact: true })
        const decision = await openDialog(page, decisionOpener, "Revisar a autoridade proposta")
        await expect(decision.locator(".atk-dialog-context")).toContainText("synthetic-reviewer")
        await expect(decision.locator(".atk-dialog-context")).toContainText("T1")
        await expect(decision.getByLabel("Escrevendo como", { exact: true })).toHaveValue(syntheticHealth.actor)
        await h.capture("modal-authority-review", decision, { preserveViewport: true })
        await closeWithEscape(page, decision, decisionOpener)

        const mineOpener = queue.getByRole("button", { name: "Buscar novos fatos…", exact: true })
        const mine = await openDialog(page, mineOpener, "Minerar fatos candidatos")
        await expect(mine.getByRole("combobox", { name: "Modelo", exact: true })).toHaveValue("0")
        await expect(mine.getByRole("spinbutton", { name: "Sites", exact: true })).toHaveValue("20")
        await expect(mine.getByRole("button", { name: "Minerar", exact: true })).toBeEnabled()
        await h.capture("modal-mine", mine, { preserveViewport: true })
        await closeWithEscape(page, mine, mineOpener)

        await h.go("genesis", { operationTab: "discovery" })
        const discovery = h.surface("discovery-workspace")
        const producersOpener = discovery.getByRole("button", { name: "Mais métodos de descoberta", exact: true })
        const producers = await openDialog(page, producersOpener, "Mais formas de achar fatos")
        await expect(producers.locator(".at-linkrow.static")).toHaveCount(3)
        await h.capture("modal-producers", producers, { preserveViewport: true })
        await producers.getByRole("button", { name: "Concluído", exact: true }).click()
        await expect(producers).toHaveCount(0)
        await expect(producersOpener).toBeFocused()

        await expect(discovery.locator("[data-question-id]")).toHaveCount(2)
        await discovery.getByRole("checkbox", { name: "Selecionar tudo", exact: true }).check()
        const delegateOpener = discovery.getByRole("button", { name: "Delegar…", exact: true })
        const delegate = await openDialog(page, delegateOpener, "Delegar 2 perguntas")
        await expect(delegate.getByRole("combobox", { name: "Modelo", exact: true })).toHaveValue("0")
        await expect(delegate.locator(".at-gen-iv-picked")).toContainText(SYNTHETIC.anchor)
        await expect(delegate.locator(".at-gen-iv-picked")).toContainText(SYNTHETIC.component)
        await expect(delegate.getByRole("button", { name: "Rascunhar respostas", exact: true })).toBeEnabled()
        await h.capture("modal-delegate", delegate, { preserveViewport: true })
        await closeWithEscape(page, delegate, delegateOpener)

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
        await h.capture("modal-proposal-review", mappingReview, { preserveViewport: true })
        await discardDialog(page, mappingReview, reviewOpener)
        await expect(mapping).toHaveAttribute("data-state", "suggested")

        const saveOpener = proposals.getByRole("button", { name: "Salvar proposta", exact: true })
        const save = await openDialog(page, saveOpener, "Salvar proposta")
        await save.getByLabel("Título", { exact: true }).fill("Revisão visual dos modais · cenário sintético")
        await expect(save.getByRole("button", { name: "Salvar proposta", exact: true })).toBeEnabled()
        await h.capture("modal-proposal-save", save, { preserveViewport: true })
        await discardDialog(page, save, saveOpener)

        expect(fixture.requests.filter((request) => request.method !== "GET")).toEqual([])
        h.journeys.push("native-modal-forms-draft-preservation-keyboard-footer-escape-and-focus-return-without-submission")
        h.healthy(surfaces)
        completed = true
      } finally {
        await testInfo.attach("Atlas modal scenario inputs", {
          contentType: "application/json",
          body: JSON.stringify({
            variant, completed, reviewDigest, review,
            provenance: "Synthetic transport with native Atlas components; no fact, authority, model or proposal submission.",
            capturesPreserveActualViewport: true,
          }, null, 2),
        })
        try {
          await h.finish(completed)
        } finally {
          await page.close()
          await fixture.dispose()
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

async function closeWithEscape(page: Page, dialog: Locator, opener: Locator) {
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
}

async function discardDialog(page: Page, dialog: Locator, opener: Locator) {
  await page.keyboard.press("Escape")
  await expect(dialog.getByRole("heading", { name: "Descartar suas alterações?", exact: true })).toBeFocused()
  await dialog.getByRole("button", { name: "Descartar rascunho", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
}

async function tabTo(page: Page, dialog: Locator, target: Locator) {
  for (let tabs = 0; tabs < 40; tabs++) {
    if (await target.evaluate((element) => document.activeElement === element)) {
      await expect(target).toBeFocused()
      await expect(target).toBeInViewport()
      return
    }
    await page.keyboard.press("Tab")
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  }
  throw new Error("Keyboard traversal did not reach the modal footer within 40 Tab presses")
}

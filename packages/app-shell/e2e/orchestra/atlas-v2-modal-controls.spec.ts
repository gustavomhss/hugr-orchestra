import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { SYNTHETIC, syntheticHealth, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

for (const variant of [
  { width: 1440, height: 600, theme: "light" as const },
  { width: 390, height: 600, theme: "dark" as const },
  { width: 720, height: 360, theme: "light" as const },
]) {
  test(`Atlas modal close preserves drafts and pending work at ${variant.width}px @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas modal regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: variant.width, height: variant.height })
    await page.emulateMedia({ colorScheme: variant.theme })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, testInfo, fixture, variant)
    const operation = { release: undefined as (() => void) | undefined }
    let completed = false
    try {
      await h.go("facts")
      const add = h.surface("knowledge-library").getByRole("button", { name: "Adicionar fato", exact: true })
      await expect(add).toBeEnabled()
      await add.focus()
      await page.keyboard.press("Enter")
      const dialog = page.getByRole("dialog", { name: "Adicionar um fato", exact: true })
      const sentence = dialog.getByRole("textbox", { name: "Frase", exact: true })
      const close = dialog.getByRole("button", { name: "Fechar", exact: true })
      await expect(sentence).toBeFocused()
      await expect(dialog.getByLabel("Escrevendo como", { exact: true })).toHaveValue(syntheticHealth.actor)
      await h.capture("modal-short-form", dialog, { preserveViewport: true })
      await tabTo(page, dialog, close, "Shift+Tab")
      await page.keyboard.press("Enter")
      await expect(dialog).toHaveCount(0)
      await expect(add).toBeFocused()

      await page.keyboard.press("Enter")
      await expect(sentence).toBeFocused()
      const draft = "Rascunho sintético preservado ao revisar o fechamento de um formulário longo."
      await sentence.fill(draft)
      const cancel = dialog.getByRole("button", { name: "Cancelar", exact: true })
      await tabTo(page, dialog, cancel)
      await page.keyboard.press("Enter")
      const guard = dialog.getByRole("heading", { name: "Descartar suas alterações?", exact: true })
      await focusedAndUncovered(guard)
      await expect(sentence).toHaveValue(draft)
      await h.capture("modal-short-discard", dialog, { preserveViewport: true })
      await tabTo(page, dialog, dialog.getByRole("button", { name: "Continuar editando", exact: true }))
      await page.keyboard.press("Enter")
      await focusedAndUncovered(cancel)
      await expect(sentence).toHaveValue(draft)

      // The header close must enter the same discard path as Cancel and Escape.
      await tabTo(page, dialog, close, "Shift+Tab")
      await page.keyboard.press("Enter")
      await focusedAndUncovered(guard)
      await expect(sentence).toHaveValue(draft)
      await tabTo(page, dialog, dialog.getByRole("button", { name: "Descartar rascunho", exact: true }))
      await page.keyboard.press("Enter")
      await expect(dialog).toHaveCount(0)
      await expect(add).toBeFocused()
      expect(fixture.requests.filter((request) => request.method !== "GET")).toEqual([])

      await h.go("explore", {
        surface: "proposals", proposal: SYNTHETIC.proposal, element: "navigation", dataContext: "compare",
      })
      const proposals = h.surface("proposal-workspace")
      const saveOpener = proposals.getByRole("button", { name: "Salvar proposta", exact: true })
      await expect(saveOpener).toBeEnabled()
      const documentTitle = await proposals.locator(".atn-flow-header h1").innerText()
      await saveOpener.focus()
      await page.keyboard.press("Enter")
      const save = page.getByRole("dialog", { name: "Salvar proposta", exact: true })
      const title = "Modal ocupado · proposta sintética"
      await save.getByLabel("Título", { exact: true }).fill(title)
      const held = fixture.holdNext("POST", "/api/atlas/workspace/artifacts")
      operation.release = held.release
      const confirm = save.getByRole("button", { name: "Salvar proposta", exact: true })
      await expect(confirm).toBeEnabled()
      await confirm.click()
      expect((await held.requested).body).toMatchObject({ kind: "proposal", title })
      const saving = save.getByRole("button", { name: "Salvando…", exact: true })
      await expect(saving).toBeDisabled()
      await save.getByRole("button", { name: "Fechar", exact: true }).click()
      const waiting = save.getByRole("status")
      await expect(waiting).toHaveText(
        "Esta operação ainda está em andamento. O resultado aparecerá aqui antes de fechar o diálogo.",
      )
      await expect(save).toHaveJSProperty("open", true)
      await page.keyboard.press("Escape")
      await expect(save).toHaveJSProperty("open", true)
      await expect(waiting).toBeVisible()
      expect(fixture.requests.filter((request) => request.method === "POST")).toHaveLength(1)
      for (const action of [save.getByRole("button", { name: "Cancelar", exact: true }), saving]) {
        await expect(action).toBeInViewport({ ratio: 1 })
        await expect.poll(() => action.evaluate((element) => {
          const frame = element.closest("dialog")?.getBoundingClientRect()
          if (!frame) return false
          const bounds = element.getBoundingClientRect()
          return bounds.top >= frame.top && bounds.bottom <= frame.bottom &&
            bounds.left >= frame.left && bounds.right <= frame.right
        })).toBe(true)
      }
      await h.capture("modal-short-busy", save, { preserveViewport: true })
      held.release()
      await expect(save).toHaveCount(0)
      const saved = fixture.entries.filter((entry) => entry.kind === "proposal" && entry.title === title)
      expect(saved).toHaveLength(1)
      await expect(page).toHaveURL((url) => url.searchParams.get("proposal") === saved[0].artifactId)
      await expect(proposals.locator(".atn-flow-header h1")).toHaveText(documentTitle)
      await expect(proposals.locator(".atp-mapping")).toHaveAttribute("data-state", "suggested")
      await expect(proposals.locator(".atp-unsaved")).toHaveCount(0)
      await expect(saveOpener).toBeEnabled()
      h.identities({ proposal: saved[0].artifactId, scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
      expect(fixture.requests.filter((request) => request.method !== "GET").map((request) => request.path)).toEqual([
        "/api/atlas/workspace/artifacts",
      ])
      h.journeys.push("header-close-dirty-guard-reveal-footer-focus-return-and-busy-protection")
      h.healthy(["modal-short-form", "modal-short-discard", "modal-short-busy"])
      completed = true
    } finally {
      operation.release?.()
      try {
        await h.finish(completed)
      } finally {
        await page.close()
        await fixture.dispose()
      }
    }
  })
}

test("Atlas long authority claim leaves the form and closing actions reachable @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas modal regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const variant = { width: 1440, height: 600, theme: "light" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  await page.emulateMedia({ colorScheme: variant.theme })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const claim = Array.from({ length: 24 }, (_, index) =>
    `Contexto sintético ${index + 1}: a afirmação completa continua disponível enquanto a pessoa revisa a autoridade proposta, o motivo e os limites desta decisão.`,
  ).join(" ")
  const snapshot = {
    ...syntheticSnapshot,
    facts: syntheticSnapshot.facts.map((fact) => fact.key === SYNTHETIC.fact ? { ...fact, claim } : fact),
  }
  fixture.setSnapshot(snapshot)
  const h = createCaptureHarness(page, testInfo, fixture, variant)
  let completed = false
  try {
    await h.go("review", { tab: "ratify" })
    const reviewUrl = page.url()
    const opener = h.surface("review-workspace").locator('[data-proposal-id="synthetic-ratification"]')
      .getByRole("button", { name: "Revisar decisão", exact: true })
    await expect(opener).toBeEnabled()
    await opener.focus()
    await page.keyboard.press("Enter")
    const dialog = page.getByRole("dialog", { name: "Revisar a autoridade proposta", exact: true })
    await expect(dialog).toHaveJSProperty("open", true)
    await expect(dialog.locator("#atlas-dialog-description")).toHaveText(claim)
    await expect(dialog.getByLabel("Escrevendo como", { exact: true })).toHaveValue(syntheticHealth.actor)
    const reason = dialog.getByRole("textbox", { name: "Motivo desta decisão", exact: true })
    await tabTo(page, dialog, reason)
    const draft = "Rascunho de decisão preservado depois de revisar uma afirmação longa."
    await reason.fill(draft)
    const cancel = dialog.getByRole("button", { name: "Cancelar", exact: true })
    await tabTo(page, dialog, cancel)
    await h.capture("modal-long-claim", dialog, { preserveViewport: true })
    await page.keyboard.press("Enter")
    await focusedAndUncovered(dialog.getByRole("heading", { name: "Descartar suas alterações?", exact: true }))
    await expect(dialog.locator("#atlas-dialog-description")).toHaveText(claim)
    await expect(reason).toHaveValue(draft)
    await tabTo(page, dialog, dialog.getByRole("button", { name: "Descartar rascunho", exact: true }))
    await page.keyboard.press("Enter")
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
    await expect(page).toHaveURL(reviewUrl)
    expect(fixture.requests.filter((request) => request.method !== "GET")).toEqual([])
    h.journeys.push("full-long-claim-native-keyboard-form-footer-discard-and-focus-return")
    h.healthy(["modal-long-claim"])
    completed = true
  } finally {
    await testInfo.attach("Atlas long-claim input", {
      contentType: "application/json",
      body: JSON.stringify({
        variant, claim, snapshotDigest: createHash("sha256").update(JSON.stringify(snapshot)).digest("hex"),
        provenance: "Synthetic long claim for layout and interaction only; no authority decision is submitted.",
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

async function tabTo(page: Page, dialog: Locator, target: Locator, direction = "Tab") {
  for (let tabs = 0; tabs < 40; tabs++) {
    if (await target.evaluate((element) => document.activeElement === element)) {
      await focusedAndUncovered(target)
      await expect.poll(() => target.evaluate((element) => {
        const style = getComputedStyle(element)
        return element.matches(":focus-visible") && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0
      })).toBe(true)
      return
    }
    await page.keyboard.press(direction)
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  }
  throw new Error(`Keyboard traversal did not reach the dialog action within 40 ${direction} presses`)
}

async function focusedAndUncovered(target: Locator) {
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport({ ratio: 1 })
  await expect.poll(() => target.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2)
    return !!hit && element.contains(hit)
  })).toBe(true)
}

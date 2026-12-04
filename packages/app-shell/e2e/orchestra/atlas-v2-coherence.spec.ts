import { expect, test } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

for (const scenario of ["current", "unavailable-read", "missing-key"] as const) {
  test(`Atlas 2 fact link keeps its reading identity: ${scenario} @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    const fixture = await setupSyntheticAtlas(page, "light")
    const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
    const key = scenario === "missing-key" ? "synthetic-missing-fact" : SYNTHETIC.fact
    const read = scenario === "unavailable-read" ? "synthetic-prior-read" : SYNTHETIC.manifest
    let completed = false
    try {
      await h.go("fact", { factRead: read }, key)
      const factPage = h.surface("fact-page")
      const detail = factPage.locator(`[data-fact-detail="${key}"]`)
      await expect(factPage.getByRole("heading", { name: "Fatos", level: 1, exact: true })).toBeVisible()
      await expect(page.locator('[data-atlas-destination="facts"]')).toHaveAttribute("aria-current", "page")
      await expect(h.surface("explorer")).toHaveCount(0)
      h.identities({ factRead: read, scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
      if (scenario === "current") {
        await expect(detail).toBeVisible()
        await expect(detail.getByRole("heading", { level: 2 })).toContainText("A navegação preserva")
        await expect(detail.locator(".atw-source-data code").filter({ hasText: read })).toHaveText(read)
        await detail.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true }).click()
        await expect(h.workspace.locator(".atw-inspector code[data-source-path]")).toHaveText(SYNTHETIC.anchor)
        h.identities({ source: key, sourceRead: read, sourceKind: "knowledge", sourceRevision: SYNTHETIC.head })
        await h.closePanel()
        h.identities({ factRead: read })
      }
      if (scenario !== "current") {
        await expect(factPage.locator("[data-fact-detail]")).toHaveCount(0)
        await expect(factPage.getByRole("status")).toContainText(
          scenario === "unavailable-read" ? "Esta leitura registrada não está mais disponível" : "Nenhum fato",
        )
        await expect(factPage.locator(".atw-source-data code").filter({ hasText: key })).toHaveText(key)
        await expect(factPage.locator(".atw-source-data code").filter({ hasText: read })).toHaveText(read)
        await expect(factPage.getByRole("button", { name: /^Abrir fonte:/ })).toHaveCount(0)
      }
      await h.capture(`fact-link-${scenario}`, factPage)
      if (scenario !== "current") {
        await factPage.getByRole("button", { name: "Fatos", exact: true }).click()
        await expect(h.surface("knowledge-library").locator(`[data-fact-key="${SYNTHETIC.fact}"]`)).toBeVisible()
        h.identities({ factRead: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
      }
      h.healthy([`fact-link-${scenario}`])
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

test("Atlas 2 refreshes the delivery log and host receipts together @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const releases: (() => void)[] = []
  let completed = false
  try {
    await h.go("activity")
    const activity = h.surface("activity-workspace")
    const refresh = activity.getByRole("button", { name: "Atualizar leitura", exact: true })
    await expect(refresh).toBeEnabled()
    await expect(activity.getByText(SYNTHETIC.delivery, { exact: true })).toBeVisible()
    await expect(activity.locator('[data-operation-id="synthetic-recorded-operation"]')).toBeVisible()
    const updated = "Entrega atualizada pela nova leitura sintética do diário."
    fixture.setSnapshot({
      ...syntheticSnapshot,
      gen: syntheticSnapshot.gen + 1,
      memory: {
        ...syntheticSnapshot.memory,
        orch: syntheticSnapshot.memory.orch.map((record) => ({
          ...record,
          entry: { prId: "48", shipped: updated },
        })),
      },
    })
    const snapshot = fixture.holdNext("GET", "/api/atlas/snapshot")
    const receipts = fixture.holdNext("GET", "/api/atlas/workspace/activity")
    releases.push(snapshot.release, receipts.release)
    await refresh.click()
    await Promise.all([snapshot.requested, receipts.requested])
    await expect(activity).toHaveAttribute("aria-busy", "true")
    await expect(refresh).toBeDisabled()
    await expect(activity.getByText(SYNTHETIC.delivery, { exact: true })).toBeVisible()
    await expect(activity.locator('[data-operation-id="synthetic-recorded-operation"]')).toBeVisible()
    const receivedReceipts = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/atlas/workspace/activity",
    )
    receipts.release()
    await receivedReceipts
    await expect(activity.getByText("Carregando comprovantes de operações…", { exact: true })).toHaveCount(0)
    await expect(activity.getByText("Atualizando o diário de entregas do projeto…", { exact: true })).toBeVisible()
    await expect(refresh).toBeDisabled()
    await expect(activity).toHaveAttribute("aria-busy", "true")
    await expect(activity.getByText(SYNTHETIC.delivery, { exact: true })).toBeVisible()
    snapshot.release()
    await expect(refresh).toBeEnabled()
    await expect(activity).toHaveAttribute("aria-busy", "false")
    await expect(activity.getByText("Atualizando o diário de entregas do projeto…", { exact: true })).toHaveCount(0)
    await expect(activity.getByText(updated, { exact: true })).toBeVisible()
    await expect(activity.getByText(SYNTHETIC.delivery, { exact: true })).toHaveCount(0)
    await expect(activity.locator('[data-operation-id="synthetic-recorded-operation"]')).toBeVisible()
    await h.capture("activity-refreshed-delivery", activity)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    h.healthy(["activity-refreshed-delivery"])
    completed = true
  } finally {
    for (const release of releases) release()
    try {
      await h.finish(completed)
    } finally {
      await page.close()
      await fixture.dispose()
    }
  }
})

import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasWorkspaceArtifact } from "@orchestra/schema/atlas-workspace"
import { SYNTHETIC, syntheticManifest, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { syntheticArtifacts, syntheticQuery } from "./atlas-v2-synthetic.workspace"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

for (const scenario of ["retained", "unavailable"] as const) {
  test(`Atlas 2 related facts retain their originating read: ${scenario} @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    const fixture = await setupSyntheticAtlas(page, "light")
    const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
    const previousRead = "synthetic-relation-previous-read"
    const relatedKey = "synthetic-fact-purpose"
    const original = syntheticSnapshot.facts.find((fact) => fact.key === SYNTHETIC.fact)!
    const related = syntheticSnapshot.facts.find((fact) => fact.key === relatedKey)!
    const originClaim = "O fato preservado aponta para outra evidência da mesma leitura."
    const oldClaim = "O fato relacionado pertence à leitura preservada."
    const currentClaim = "O fato relacionado pertence à projeção atual."
    const result = syntheticQuery({
      executionId: "synthetic-relation-execution",
      expectedManifestId: SYNTHETIC.manifest,
      operation: { mode: "facts", scope: SYNTHETIC.scope, text: "", maxDepth: null, verification: null },
    })
    if (result.state !== "ok") throw new Error("The relation fixture requires a completed query")
    const saved = "synthetic-relation-investigation"
    fixture.artifacts.set(saved, Schema.decodeUnknownSync(AtlasWorkspaceArtifact)({
      ...syntheticArtifacts[0],
      artifactId: saved,
      kind: "investigation",
      manifestRefs: [previousRead],
      sourceRefs: [],
      payload: {
        schemaVersion: 2,
        question: "Relações da leitura preservada",
        previous: null,
        result: {
          ...result,
          manifest: { ...syntheticManifest, manifestId: previousRead },
          identity: { ...result.identity, manifestId: previousRead },
          sourceRefs: [previousRead, SYNTHETIC.fact, ...(scenario === "retained" ? [relatedKey] : [])],
          facts: [
            { ...original, claim: originClaim, derivedAt: SYNTHETIC.base, sameAs: [relatedKey] },
            ...(scenario === "retained" ? [{ ...related, claim: oldClaim, derivedAt: SYNTHETIC.base }] : []),
          ],
          coverage: {
            ...result.coverage,
            presentation: { returned: scenario === "retained" ? 2 : 1, aggregated: 0, omitted: 0, paginated: false },
          },
        },
      },
    }))
    fixture.setSnapshot({
      ...syntheticSnapshot,
      facts: syntheticSnapshot.facts.map((fact) => fact.key === relatedKey ? { ...fact, claim: currentClaim } : fact),
    })
    let completed = false
    try {
      await h.go("queries", { saved })
      const query = h.surface("queries-workspace")
      const panel = h.workspace.locator(".atw-inspector")
      await query.locator(`[data-fact-key="${SYNTHETIC.fact}"]`).click()
      await expect(panel.getByRole("heading", { level: 2, name: originClaim, exact: true })).toBeVisible()
      h.identities({ fact: SYNTHETIC.fact, factRead: previousRead })
      await panel.getByRole("button", { name: relatedKey, exact: true }).click()
      await expect.poll(() => new URL(page.url()).searchParams.get("factRead")).toBe(previousRead)
      h.identities({ fact: relatedKey, scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
      await expect(panel.locator(".atw-panel-head strong")).toHaveText("Fatos")
      await expect(panel.getByRole("heading", { level: 2, name: currentClaim, exact: true })).toHaveCount(0)
      if (scenario === "retained") {
        await expect(panel.getByRole("heading", { level: 2, name: oldClaim, exact: true })).toBeVisible()
        const identity = panel.locator("details[data-fact-identity]")
        await identity.locator("summary").focus()
        await page.keyboard.press("Enter")
        await expect(identity).toHaveJSProperty("open", true)
        await expect(identity.locator("code").filter({ hasText: previousRead })).toHaveText(previousRead)
        await expect(identity.locator("code").filter({ hasText: previousRead })).toBeVisible()
      }
      if (scenario === "unavailable") {
        await expect(panel.getByRole("status")).toContainText("Esta leitura registrada não está mais disponível")
        await expect(panel.locator("[data-fact-detail]")).toHaveCount(0)
        await expect(panel.locator(".atw-source-data code").filter({ hasText: relatedKey })).toHaveText(relatedKey)
        await expect(panel.locator(".atw-source-data code").filter({ hasText: previousRead })).toHaveText(previousRead)
        await expect(panel.getByRole("button", { name: /^Abrir fonte:/ })).toHaveCount(0)
      }
      await h.capture(`fact-relation-${scenario}`, panel)
      await page.goBack()
      await expect(panel.getByRole("heading", { level: 2, name: originClaim, exact: true })).toBeVisible()
      h.identities({ fact: SYNTHETIC.fact, factRead: previousRead })
      await page.goForward()
      await expect.poll(() => new URL(page.url()).searchParams.get("fact")).toBe(relatedKey)
      h.identities({ factRead: previousRead })
      if (scenario === "retained") {
        await expect(panel.getByRole("heading", { level: 2, name: oldClaim, exact: true })).toBeVisible()
        await panel.getByRole("button", { name: `Abrir fonte: ${related.file}`, exact: true }).click()
        const sourceIdentity = panel.locator("details[data-source-identity]")
        await sourceIdentity.locator("summary").focus()
        await page.keyboard.press("Enter")
        await expect(panel.locator("code[data-source-path]")).toHaveText(related.file)
        await expect(panel.locator("code[data-source-path]")).toBeVisible()
        await expect(sourceIdentity.locator("code").filter({ hasText: previousRead })).toHaveText(previousRead)
        h.identities({ source: relatedKey, sourceRead: previousRead, sourceRevision: SYNTHETIC.base, sourceKind: "knowledge" })
      }
      if (scenario === "unavailable") await expect(panel.getByRole("status")).toContainText("Esta leitura registrada")
      expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toEqual([])
      expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      h.healthy([`fact-relation-${scenario}`])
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

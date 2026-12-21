import { expect, test } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { nodeCard, readyView } from "../performance/atlas/atlas-measurement"
import type { AtlasExpectedView } from "../performance/atlas/atlas-measurement"
import { observeAtlasEventTiming } from "../performance/atlas/atlas-event-timing"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import type { SyntheticAtlas } from "./atlas-v2-synthetic.fixture"

test.describe.configure({ retries: 0 })

test.use({
  viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "pt-BR", colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

// This is a four-action instrument qualification on the real production renderer with synthetic data.
// The workflow may succeed with INCONCLUSIVE observations. It never grants a product performance budget.
test("Atlas supplemental Event Timing binds trusted actions without screenshot clocks @production-channel", async ({
  page, baseURL,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run through GitHub Actions test-ci, never locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(testInfo.retry).toBe(0)
  expect(baseURL).toBeTruthy()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  let fixture: SyntheticAtlas | undefined
  let actionsCompleted = false
  let probesCreated = 0
  const failures: { stage: string; cause: unknown }[] = []
  const cleanup: { resource: string; status: "complete" | "failed" }[] = []
  const dispose = async (resource: string, run: () => Promise<unknown>) => {
    try {
      await run()
      cleanup.push({ resource, status: "complete" })
    } catch (cause) {
      cleanup.push({ resource, status: "failed" })
      failures.push({ stage: `cleanup:${resource}`, cause })
    }
  }
  const scope = `${SYNTHETIC.scope}/v2`
  const samples: { action: string; screenshot: string; timing: Awaited<ReturnType<Awaited<ReturnType<typeof observeAtlasEventTiming>>["finish"]>> }[] = []
  const initial: AtlasExpectedView = {
    manifestId: SYNTHETIC.manifest, scope: SYNTHETIC.scope, card: SYNTHETIC.anchor, selection: null,
  }
  const actions = [
    {
      id: "select-route", locator: () => nodeCard(page, SYNTHETIC.anchor).locator(".atv-node-select"),
      expected: { ...initial, selection: SYNTHETIC.anchor },
    },
    {
      id: "select-component", locator: () => nodeCard(page, SYNTHETIC.component).locator(".atv-node-select"),
      expected: { ...initial, card: SYNTHETIC.component, selection: SYNTHETIC.component },
    },
    {
      id: "enter-scope", locator: () => nodeCard(page, scope).locator(".atv-node-drill"),
      expected: { ...initial, scope, card: `${scope}/workspace.tsx` },
    },
    {
      id: "return-scope", locator: () => page.locator('[data-atlas-v2="explorer"] .atv-breadcrumb')
        .getByRole("button", { name: "atlas", exact: true }),
      expected: initial,
    },
  ]
  try {
    fixture = await setupSyntheticAtlas(page, "light")
    await page.goto(new URL(atlasHref("explore", "", { scope: SYNTHETIC.scope }), baseURL).href)
    await readyView(page, initial)
    for (const action of actions) {
      const locator = action.locator()
      await locator.scrollIntoViewIfNeeded()
      const probe = await observeAtlasEventTiming(locator, action.expected)
      probesCreated++
      try {
        await locator.click()
        await readyView(page, action.expected)
        // Evidence is captured after the action; neither assertions nor screenshot receipt enter entry.duration.
        const screenshot = testInfo.outputPath(`${action.id}.png`)
        await page.screenshot({ path: screenshot })
        const timing = await probe.finish()
        samples.push({ action: action.id, screenshot, timing })
        await testInfo.attach(`${action.id}.png`, { path: screenshot, contentType: "image/png" })
        expect(timing.clicks).toBe(1)
        expect(timing.captured?.isTrusted).toBe(true)
        expect(timing.captured?.actionContainsTarget).toBe(true)
        expect(timing.final.ready).toBe(true)
      } catch (cause) {
        // Retain the action error before cleanup runs, so a later disposal failure cannot replace it.
        failures.push({ stage: `action:${action.id}`, cause })
      } finally {
        await dispose(`probe:${action.id}`, probe.dispose)
      }
      if (failures.length) break
    }
    if (!failures.length) {
      expect(samples).toHaveLength(4)
      expect(fixture.unexpected).toEqual([])
      expect(errors).toEqual([])
      actionsCompleted = true
    }
  } catch (cause) {
    failures.push({ stage: "execution", cause })
  } finally {
    await dispose("page", () => page.close())
    if (fixture) await dispose("fixture", fixture.dispose)
  }
  const cleanupComplete = !!fixture && cleanup.length === probesCreated + 2
    && cleanup.every((record) => record.status === "complete")
  const completed = actionsCompleted && cleanupComplete && failures.length === 0
    && errors.length === 0 && fixture?.unexpected.length === 0
  const result = {
    schemaVersion: 1,
    completed, actionsCompleted,
    qualification: completed && samples.length === 4
      && samples.every((sample) => sample.timing.state === "EVENT_AND_SYNCHRONOUS_SEMANTICS_BOUND")
      ? "FOUR_SYNTHETIC_ACTION_BINDINGS_OBSERVED" : "INCONCLUSIVE",
    performanceQualification: "NOT_CERTIFIED", budgetVerdict: "NOT_EVALUATED",
    provenance: fixture?.provenance ?? null, bundle: testInfo.config.metadata.bundle,
    cleanup: { complete: cleanupComplete, probesCreated, fixtureCreated: !!fixture, records: cleanup },
    failures: failures.map((failure) => ({
      stage: failure.stage,
      error: failure.cause instanceof Error
        ? { name: failure.cause.name, message: failure.cause.message, stack: failure.cause.stack }
        : { name: "ThrownValue", message: String(failure.cause) },
    })),
    samples, pageErrors: errors, unexpected: fixture?.unexpected ?? null,
    limitations: [
      "Synthetic data and four actions do not represent native repository performance.",
      "Event Timing observes the next render update, not physical presentation or asynchronous completion.",
      "Missing entries are inconclusive, never zero-duration samples; the observer threshold is 16 ms.",
      "Durations are rounded to 8 ms; intervals retain the 4 ms rounding margin.",
      "DOM, CSS and geometry inspection during dispatch adds instrumentation cost; this is not an uninstrumented latency claim.",
      "First-map navigation and the frozen v1 performance protocol are unchanged and not qualified here.",
    ],
  }
  try {
    // The receipt is finalized only after every available resource has had its cleanup attempted.
    await testInfo.attach("atlas-event-timing-qualification.json", {
      contentType: "application/json", body: Buffer.from(JSON.stringify(result, null, 2)),
    })
    testInfo.annotations.push({ type: "instrument-qualification", description: result.qualification })
    console.log(`ATLAS_EVENT_TIMING_QUALIFICATION ${result.qualification}; product budgets NOT_EVALUATED`)
  } catch (cause) {
    failures.push({ stage: "receipt", cause })
  }
  if (failures.length) throw failures[0]!.cause
})

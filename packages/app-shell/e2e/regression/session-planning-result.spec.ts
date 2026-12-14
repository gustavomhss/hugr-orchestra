import { expect, test, type Page } from "@playwright/test"
import { assistantMessage, setupTimeline, toolPart, userMessage } from "../performance/timeline-stability/fixture"

const wind = {
  scope: "declared-graph", coverage: "partial",
  scenarios: [{
    id: "contract", direct: ["api"], transitive: [{ id: "checkout", via: "api", depth: 1 }],
    unaffected: [], unknown: ["billing"],
  }],
}
const revision = {
  scope: "declared-revisions", baseline: "before", candidate: "after", coverage: "complete",
  direct: [{ id: "api", reasons: ["removed"] }, { id: "checkout", reasons: ["dependency_removed"] }],
  transitive: [{ id: "summary", seed: "checkout", via: "checkout", depth: 1, side: "baseline" }],
  preserved: [], unknown: [], next: "review-impact",
  witnessTrees: {
    baseline: { seeds: ["api", "checkout"], steps: [{ id: "summary", via: "checkout", depth: 1 }] },
    candidate: { seeds: [], steps: [] },
  },
}
const proof = {
  scope: "declaration-only", target: "relay", coverage: "complete",
  sha256: "a".repeat(64), identity: "stale",
  rows: [{ id: "contract", instruction: "quoted", oracle: "advisory", step: "build", control: "review" }],
}

// Wire fixtures exercise presentation, not whether a live planner produced the declaration.
function result(value: unknown) {
  return JSON.stringify({ content: [
    { type: "text", text: JSON.stringify(value) },
    { type: "text", text: "Declared projections only." },
  ] })
}

async function show(page: Page, name: string, output: string, tool = "maestro_arsenal_execute") {
  const part = toolPart("prt_planning", tool, "completed", { name, arguments: {} }, { output })
  await setupTimeline(page, {
    locale: "en", reducedMotion: true, messages: [userMessage(), assistantMessage([part])],
  })
  return page.locator('[data-component="planning-result"]')
}

test("partial scenario separates unknown tasks and keeps the exact raw result", async ({ page }, info) => {
  const output = result(wind)
  const card = await show(page, "plan-wind-tunnel", output)
  await expect(card).toHaveCount(1)
  await expect(card.getByText("Scenario contract · 1 / 1", { exact: true })).toBeVisible()
  await expect(card.getByText("Partial projection · Direct: 1 · Downstream: 1 · Unknown: 1")).toBeVisible()
  await expect(card.getByText("api → checkout", { exact: true })).toBeVisible()
  const disclosure = card.getByRole("button", { name: /Raw result/ })
  await expect(disclosure).toHaveAttribute("aria-expanded", "false")
  await info.attach("partial scenario", { body: await card.screenshot(), contentType: "image/png" })
  await disclosure.press("Enter")
  await expect(disclosure).toHaveAttribute("aria-expanded", "true")
  await expect(card.locator("pre")).toHaveText(output)
})

test("revision witness stays on the reported side", async ({ page }) => {
  const card = await show(page, "plan-revision-diff", result(revision))
  await expect(card.getByText("before · checkout → summary", { exact: true })).toBeVisible()
})

test("stale digest supersedes an apparent criterion match", async ({ page }) => {
  const card = await show(page, "plan-proof-map", result(proof))
  await expect(card.getByText("Stale artifact · Refresh before comparing")).toBeVisible()
  await expect(card).toContainText("No execution evidence")
  await expect(card).not.toContainText("Criterion contract")
})

test("matched digest still distinguishes advisory checks from execution", async ({ page }) => {
  const card = await show(page, "plan-proof-map", result({ ...proof, identity: "matched" }))
  await expect(card.getByText("Criterion contract · Instruction: quoted · Check: advisory")).toBeVisible()
  await expect(card).toContainText("No execution evidence")
})

for (const sample of [
  { label: "budget", output: "WIND_TUNNEL_RESULT_OVER_BUDGET" },
  { label: "outer error", output: result(wind).replace("{", '{"isError":true,') },
  { label: "wrong scope", output: result(proof) },
  { label: "ambiguous coverage", output: result({ ...wind, coverage: "complete" }) },
  { label: "missing predecessor", output: result(wind).replace("api", "other") },
  { label: "oversized", output: result(wind) + " ".repeat(65536) },
  { label: "unrelated tool", output: result(wind), tool: "other_execute" },
]) {
  test("keeps generic fallback: " + sample.label, async ({ page }) => {
    const card = await show(page, "plan-wind-tunnel", sample.output, sample.tool)
    await expect(page.locator('[data-slot="basic-tool-tool-subtitle"]')).toHaveText("plan-wind-tunnel")
    await expect(card).toHaveCount(0)
  })
}

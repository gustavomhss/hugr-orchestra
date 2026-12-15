import { createHash } from "node:crypto"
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

async function show(page: Page, name: string, output: string, tool = "maestro_arsenal_execute", args = {}) {
  const part = toolPart("prt_planning", tool, "completed", { name, arguments: args }, { output })
  await setupTimeline(page, {
    locale: "en", reducedMotion: true, messages: [userMessage(), assistantMessage([part])],
  })
  return page.locator('[data-component="planning-result"]')
}

test("partial scenario separates unknown tasks and keeps the exact raw result", async ({ page }, info) => {
  const output = result(wind)
  const card = await show(page, "plan-wind-tunnel", output)
  await expect(card).toHaveCount(1)
  await expect(card.getByText("Scenario contract", { exact: true })).toBeVisible()
  await expect(card.getByText("Partial projection · Direct: 1 · Downstream: 1 · Unknown: 1")).toBeVisible()
  await expect(card.getByText("api → checkout", { exact: true })).toBeVisible()
  const disclosure = card.getByRole("button", { name: /Raw result/ })
  await expect(disclosure).toHaveAttribute("aria-expanded", "false")
  await info.attach("partial scenario", { body: await card.screenshot(), contentType: "image/png" })
  await disclosure.press("Enter")
  await expect(disclosure).toHaveAttribute("aria-expanded", "true")
  await expect(card.locator("pre")).toHaveText(output)
})

test("keyboard selection switches projected impact without changing the raw comparison", async ({ page }, info) => {
  const graph = {
    coverage: "partial",
    nodes: [{ id: "api", depends_on: [] }, { id: "billing", depends_on: [] }, { id: "checkout", depends_on: ["api"] }],
  }
  const scenarios = [{ id: "contract", seeds: ["api"] }, { id: "invoice", seeds: ["billing"] }]
  const output = result({ ...wind, scenarios: [...wind.scenarios, {
    id: "invoice", direct: ["billing"], transitive: [], unaffected: [], unknown: ["api", "checkout"],
  }] })
  const card = await show(page, "plan-wind-tunnel", output, "maestro_arsenal_execute", { graph, scenarios })
  const choice = card.getByRole("combobox", { name: "Compare scenarios" })
  await expect(choice).toHaveValue("Scenario contract")
  await expect(card.getByText("api → checkout", { exact: true })).toBeVisible()
  await choice.press("End")
  await expect(choice).toHaveValue("Scenario invoice")
  await expect(card.getByText("Partial projection · Direct: 1 · Downstream: 0 · Unknown: 2")).toBeVisible()
  await expect(card.getByText("billing", { exact: true })).toBeVisible()
  await expect(card.getByText("api → checkout", { exact: true })).toHaveCount(0)
  await info.attach("selected scenario", { body: await card.screenshot(), contentType: "image/png" })
  await card.getByRole("button", { name: /Raw result/ }).press("Enter")
  await expect(card.locator("pre")).toHaveText(output)
})

for (const oracle of ["scope-drift", "invalid-scope", "scope-unpinned"]) {
  test("prioritizes " + oracle + " over a scoped quote", async ({ page }) => {
    const rows = [
      { id: "a", instruction: "quoted", oracle: "blocking-scoped-judge-quoted", step: "build", control: "first" },
      { id: "b", instruction: "quoted", oracle, step: "build", control: "second" },
    ]
    const card = await show(page, "plan-proof-map", result({ ...proof, identity: "matched", rows }))
    await expect(card.getByText("Criterion b · Instruction: quoted · Check: " + oracle)).toBeVisible()
    await expect(card).toContainText("No execution evidence")
  })
}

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

for (const identity of ["stale", "unknown"] as const) {
  test("shows only the context discrepancy for a " + identity + " proof", async ({ page }) => {
    const card = await show(page, "plan-proof-map", result({
      ...proof, identity, rows: [{ ...proof.rows[0], oracle: "context-drift" }],
    }))
    await expect(card).toContainText(identity === "stale" ? "Stale artifact" : "No reference digest")
    await expect(card).toContainText("Criterion contract · Declared judge files differ from the supplied list")
    await expect(card).toContainText("No execution evidence")
    await expect(card).not.toContainText("Supplied digest matches")
  })
}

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

const taskPrompt = [
  "report: Summarize the café",
  "Goal: Summarize the café",
  "Excluded: Code changes",
  "Expected starting commit: " + "a".repeat(40),
  "Use the project root. Stop on baseline drift, missing inputs or unavailable checks. Proposed scopes and checks grant no permissions.",
  'Read: ["menu.md"]',
  "Write: []",
  "Source menu: User brief",
  "[menu] Describe menu",
  "Proposed check for menu (independent judgment):",
  "Include daily specials",
  "Produce draft: A summary",
  "On failure: Ask the owner",
  "Return changed paths, output and evidence by criterion. Separate observed results from checks not run.",
].join("\n")

const taskProposal = {
  scope: "proposal-only", target: "task", artifact: taskPrompt,
  sha256: createHash("sha256").update(taskPrompt).digest("hex"), identity: "unknown",
  links: [{ item: "menu", instruction: "[menu] Describe menu" }],
  rows: [{ id: "menu", instruction: "quoted", oracle: "quoted" }],
}

test("Task handoff previews byte counts without displaying the proposed prompt", async ({ page }) => {
  const output = result(taskProposal)
  const card = await show(page, "plan-handoff", output)
  await expect(card.getByText("Proposed Task handoff", { exact: true })).toBeVisible()
  await expect(card).toContainText("Unpinned · Source unverified")
  await expect(card).toContainText("Steps: 1 · Criteria: 1 · " + Buffer.byteLength(taskPrompt) + " bytes")
  await expect(card).toContainText(taskProposal.sha256.slice(0, 12))
  await expect(card).not.toContainText("Include daily specials")
  await card.getByRole("button", { name: /Raw result/ }).press("Enter")
  await expect(card.locator("pre")).toHaveText(output)
})

test("Relay handoff matches sorted rows to step-ordered links without previewing future controls", async ({ page }) => {
  const links = ["draft", "audit"].map((item) => ({
    item, instruction: "[" + item + "] Check menu", step: item, control: item, assert: "Check menu",
  }))
  const paths = ["fixtures/legacy-menu.csv", "fixtures/expected-menu.csv"]
  const judged = { item: "review", instruction: "[review] Compare menu values", step: "audit", control: "review",
    assert: "Compare menu values", paths, bindContext: true }
  const artifact = JSON.stringify({
    brief: "Summarize the menu",
    work_packages: links.map((entry) => ({
      id: entry.step, title: entry.item, kind: "execute",
      instructions: entry.step === judged.step ? entry.instruction + "\n" + judged.instruction : entry.instruction,
      checklist: [{ id: entry.item, assert: entry.assert, cmd: "node verify.mjs" },
        ...(entry.step === judged.step ? [{ id: judged.item, assert: judged.assert, judge: "Compare exact values.",
          blocking: true, paths, context: paths }] : [])],
    })),
  })
  const digest = createHash("sha256").update(artifact).digest("hex")
  const output = result({
    scope: "proposal-only", target: "relay", artifact, identity: "matched", sha256: digest, links: [...links, judged],
    rows: [...links, judged].reverse().map((entry) => ({
      id: entry.item, step: entry.step, control: entry.control, instruction: "quoted",
      oracle: entry === judged ? "blocking-scoped-judge-quoted" : "command-quoted",
    })),
  })
  const card = await show(page, "plan-handoff", output)
  await expect(card.getByText("Proposed Relay handoff", { exact: true })).toBeVisible()
  await expect(card).toContainText("Reported digest match · Source unverified")
  await expect(card).toContainText("Steps: 2 · Criteria: 3")
  await expect(card).not.toContainText("node verify.mjs")
  await expect(card).not.toContainText(paths[0])
})

for (const [label, output] of [
  ["truncated", result(taskProposal).slice(0, -1)],
  ["unlinked", result({ ...taskProposal, links: [] })],
  ["stale", result({ ...taskProposal, identity: "stale" })],
  ["unexpected field", result({ ...taskProposal, adopted: true })],
  ["invalid target", result({ ...taskProposal, target: "relay" })],
] as const) {
  test("does not summarize an invalid handoff: " + label, async ({ page }) => {
    const card = await show(page, "plan-handoff", output)
    await expect(page.locator('[data-slot="basic-tool-tool-subtitle"]')).toHaveText("plan-handoff")
    await expect(card).toHaveCount(0)
  })
}

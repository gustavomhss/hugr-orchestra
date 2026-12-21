import { freemem, totalmem } from "node:os"
import { expect, test, type Request } from "@playwright/test"
import {
  assistantID,
  assistantMessage,
  loadedPartID,
  reasoningPart,
  setupTimeline,
  status,
  textPart,
  toolPart,
  userMessage,
} from "../performance/timeline-stability/fixture"

// A Windows navigation can fail before the first timeline assertion. Preserve the failed attempt, even if a retry passes.
if (process.platform === "win32") {
  test.use({ trace: { mode: "retain-on-failure-and-retries", sources: false } })

  test.beforeEach(({ page }, info) => {
    const pending = new Set<Request>()
    const start = performance.now()
    page.on("request", (request) => pending.add(request))
    page.on("requestfinished", (request) => pending.delete(request))
    page.on("requestfailed", (request) => {
      pending.delete(request)
      if (!request.isNavigationRequest()) return
      info.attachments.push({
        name: "navigation-failure.json",
        contentType: "application/json",
        body: Buffer.from(JSON.stringify({
          attempt: info.retry + 1,
          elapsedMs: Math.round(performance.now() - start),
          error: request.failure()?.errorText,
          pendingRequests: pending.size,
          freeMemoryBytes: freemem(),
          totalMemoryBytes: totalmem(),
        })),
      })
    })
  })
}

const profiles = [
  { name: "summaries off no reasoning", summaries: false, reasoning: "", other: false, thinking: true, body: false },
  {
    name: "summaries off reasoning heading",
    summaries: false,
    reasoning: "## Inspecting stability",
    other: false,
    thinking: true,
    body: false,
  },
  {
    name: "summaries off with visible tool",
    summaries: false,
    reasoning: "## Inspecting stability",
    other: true,
    thinking: true,
    body: false,
  },
  { name: "summaries on no content", summaries: true, reasoning: "", other: false, thinking: true, body: false },
  {
    name: "summaries on blank reasoning",
    summaries: true,
    reasoning: "   ",
    other: false,
    thinking: true,
    body: false,
  },
  {
    name: "summaries on visible reasoning",
    summaries: true,
    reasoning: "## Inspecting stability",
    other: false,
    thinking: false,
    body: true,
  },
  {
    name: "summaries on visible tool no reasoning",
    summaries: true,
    reasoning: "",
    other: true,
    thinking: false,
    body: false,
  },
] as const

for (const profile of profiles) {
  test(`projects busy reasoning profile ${profile.name}`, async ({ page }) => {
    const parts = [
      ...(profile.reasoning
        ? [reasoningPart(`prt_reasoning_matrix_${profiles.indexOf(profile)}`, profile.reasoning)]
        : []),
      ...(profile.other
        ? [toolPart(`prt_reasoning_tool_${profiles.indexOf(profile)}`, "skill", "running", { name: "inspect" })]
        : []),
    ]
    const timeline = await setupTimeline(page, {
      messages: [userMessage(), assistantMessage(parts, { completed: false })],
      settings: { showReasoningSummaries: profile.summaries },
    })
    await timeline.send(status("busy"), 150)

    await expect(page.locator('[data-timeline-row="Thinking"]')).toHaveCount(profile.thinking ? 1 : 0)
    await expect(page.locator(`[data-timeline-part-id="${loadedPartID(assistantID, "reasoning")}"]`)).toHaveCount(
      profile.body ? 1 : 0,
    )
    if (!profile.summaries && profile.reasoning.trim()) {
      await expect(page.getByText("Inspecting stability", { exact: true })).toBeVisible()
    }
  })
}

test("does not infer reasoning visibility from provider identity", async ({ page }) => {
  const timeline = await setupTimeline(page, {
    messages: [
      userMessage(),
      assistantMessage([textPart("prt_provider_text", "No reasoning payload")], { completed: false }),
    ],
    settings: { showReasoningSummaries: true },
  })
  await timeline.send(status("busy"), 150)

  await expect(page.locator('[data-timeline-row="Thinking"]')).toHaveCount(0)
  await expect(page.locator('[data-timeline-part-id*="reasoning"]')).toHaveCount(0)
  await expect(page.locator(`[data-timeline-part-id="${loadedPartID(assistantID, "text")}"]`)).toBeVisible()
})

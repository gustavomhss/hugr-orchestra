import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test } from "@playwright/test"
import { expectSessionTitle } from "../utils/waits"
import { expandAdvanced } from "./compact-navigation.fixture"
import {
  build,
  config,
  created,
  directory,
  governedMessages,
  maestro,
  sessionID,
  setupGovernance,
  title,
} from "./governance.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: governance tabs support arrows, Home and End without changing work`, async ({ page }) => {
    const requests = await setupGovernance(page, {
      agents: [build, maestro],
      config,
      messages: governedMessages(),
      locale,
    })
    await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
    await expectSessionTitle(page, title)
    await expandAdvanced(page)
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
      .click()
    const dialog = page.getByRole("dialog", { name: "Maestro governance", exact: true })
    const tabs = dialog.getByRole("tablist", { name: "Governance views", exact: true })
    const overview = tabs.getByRole("tab", { name: "Overview", exact: true })
    await expect(overview).toHaveAttribute("aria-selected", "true")
    await overview.focus()
    const before = requests.length
    await page.keyboard.press("ArrowRight")
    const adjacent = tabs.getByRole("tab", {
      name: locale === "ar" ? "Approval history" : "Plan & context",
      exact: true,
    })
    await expect(adjacent).toBeFocused()
    await expect(adjacent).toHaveAttribute("aria-selected", "true")
    await page.keyboard.press("End")
    const history = tabs.getByRole("tab", { name: "Approval history", exact: true })
    await expect(history).toBeFocused()
    await expect(history).toHaveAttribute("aria-selected", "true")
    await expect(dialog.getByRole("tabpanel", { name: "Approval history", exact: true })).toBeVisible()
    await expect(dialog.getByRole("tabpanel", { name: "Overview", exact: true })).toHaveCount(0)
    await page.keyboard.press("Home")
    await expect(overview).toBeFocused()
    await expect(overview).toHaveAttribute("aria-selected", "true")
    await expect(dialog.locator(".orchestra-governance-summary")).toHaveAttribute("data-state", "awaiting")
    expect(
      requests
        .slice(before)
        .filter(
          (request) =>
            !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
            !(request.method === "POST" && new URL(request.url).pathname === "/api/model/execution"),
        ),
    ).toEqual([])
  })
}

test("review findings are readable before provenance is expanded and retain the confirmed receipt", async ({
  page,
}) => {
  await setupGovernance(page, {
    agents: [build, maestro],
    config,
    messages: [],
    currentMessages: [
      { id: "msg_user_review", type: "user", time: { created }, text: "Review the proposed change" },
      {
        id: "msg_review_result",
        type: "assistant",
        agent: "maestro",
        model: { id: "claude-opus-4-6", providerID: "opencode" },
        time: { created: created + 1_000 },
        content: [
          {
            id: "call_review_result",
            type: "tool",
            name: "maestro_request_review",
            time: { created: created + 2_000, completed: created + 3_000 },
            state: {
              status: "completed",
              input: { reviewReceiptID: "evt_untrusted_input", verdict: "APPROVE" },
              structured: {
                reviewReceiptID: "evt_confirmed_review",
                childSessionID: "ses_review_child",
                findings: [
                  {
                    id: "F1",
                    path: "src/jobs/drain.ts",
                    line: 41,
                    endLine: 48,
                    message: "Two wakes can start the same drain.",
                    severity: "P1",
                    confidence: "high",
                    lens: "concurrency",
                    class: "concurrency.atomicity",
                    node: "lucy-lens-correctness-concurrency",
                    rule: "lost update",
                    trigger: "two wakes see idle",
                    rungs: ["quote", "probe:interleave"],
                    evidence: {
                      kind: "probe",
                      option: "probe:interleave",
                      command: "drain probe",
                      result: "two starts",
                    },
                    cause: { path: "src/jobs/drain.ts", line: 40 },
                    status: "open",
                    suggestedTest: "Two wakes must start one drain.",
                  },
                  {
                    path: "src/jobs/status.ts",
                    line: 9,
                    message: "A failed read must preserve the last known status.",
                  },
                ],
              },
              content: [{ type: "text", text: "FIX_FIRST: evt_confirmed_review" }],
            },
          },
        ],
      },
    ],
  })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  await expandAdvanced(page)
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Maestro", exact: true })
    .click()
  const dialog = page.getByRole("dialog", { name: "Maestro governance", exact: true })
  await dialog.getByRole("tab", { name: "Reviews", exact: true }).click()
  const record = dialog.locator('[data-kind="lucy"]')
  await expect(record).toHaveAttribute("data-state", "recorded")
  const findings = record.locator(".orchestra-governance-finding")
  await expect(findings).toHaveCount(2)
  const priority = findings.filter({ hasText: "Two wakes can start the same drain." })
  await expect(priority).toBeVisible()
  await expect(priority).toHaveAttribute("data-severity", "P1")
  await expect(priority).toContainText("src/jobs/drain.ts:41–48")
  await expect(priority).toContainText("Two wakes must start one drain.")
  await expect(record.getByText("A failed read must preserve the last known status.", { exact: true })).toBeVisible()
  await expect(record.getByText("evt_confirmed_review", { exact: true })).toBeHidden()
  await expect(record).not.toContainText("evt_untrusted_input")
  await page.screenshot({ path: test.info().outputPath("governance-review-findings.png") })
  await record.getByText("Record details", { exact: true }).click()
  await expect(record.getByText("evt_confirmed_review", { exact: true })).toBeVisible()
  await expect(record.getByText("FIX_FIRST", { exact: true })).toBeVisible()
  await expect(record.getByText("ses_review_child", { exact: true })).toBeVisible()
})

test("Brazilian Portuguese names the views and retains technical identifiers", async ({ page }) => {
  await setupGovernance(page, { agents: [build, maestro], config, messages: governedMessages(), locale: "br" })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
  const sidebar = page.locator('[data-component="orchestra-sidebar"]')
  const more = sidebar.getByRole("button", { name: "Mais", exact: true })
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click()
  await sidebar.getByRole("button", { name: "Maestro", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Governança do Maestro", exact: true })
  await expect(dialog.getByRole("tab", { name: "Visão geral", exact: true })).toHaveAttribute("aria-selected", "true")
  await dialog.getByRole("tab", { name: "Plano e contexto", exact: true }).click()
  const catalog = dialog.locator('[data-kind="catalog"]')
  await catalog.getByText("Detalhes do registro", { exact: true }).click()
  await expect(catalog.getByText("cat-7", { exact: true })).toBeVisible()
  await expect(catalog.getByText("snap-1001", { exact: true })).toBeVisible()
  await dialog.getByRole("tab", { name: "Revisões", exact: true }).click()
  await expect(dialog.locator('[data-kind="validation"]')).toHaveAttribute("data-state", "recorded")
})

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: narrow governance keeps the selected view and close action in bounds`, async ({ page }) => {
    await setupGovernance(page, { agents: [build, maestro], config, messages: governedMessages(), scheme })
    await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
    await expectSessionTitle(page, title)
    await expandAdvanced(page)
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
      .click()
    await page.setViewportSize({ width: 560, height: 720 })
    const dialog = page.getByRole("dialog", { name: "Maestro governance", exact: true })
    await expect(dialog.locator(".orchestra-governance-summary")).toBeVisible()
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await expect
      .poll(() => dialog.evaluate((element) => element.getBoundingClientRect().height <= innerHeight * 0.8 + 1))
      .toBe(true)
    await page.screenshot({ path: test.info().outputPath(`governance-${scheme}-narrow.png`) })
    const history = dialog.getByRole("tab", { name: "Approval history", exact: true })
    await history.click()
    await expect(history).toHaveAttribute("aria-selected", "true")
    await expect(history).toBeInViewport()
    await expect(dialog.locator('[data-kind="presentation"]')).toBeVisible()
    await expect(dialog.getByRole("heading", { name: "Maestro governance", exact: true })).toBeInViewport()
    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
  })
}

test("the session-free Maestro entry fits a short viewport and opens the agent directory", async ({ page }) => {
  const requests = await setupGovernance(page, { agents: [build, maestro], config, messages: [], selected: true })
  await page.goto("/")
  await expandAdvanced(page)
  const entry = page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Maestro", exact: true })
  await entry.click()
  await page.setViewportSize({ width: 560, height: 480 })
  const dialog = page.getByRole("dialog", { name: "Maestro governance", exact: true })
  await expect(dialog).toContainText("Open a session in Chat to see its Maestro governance.")
  await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  const agents = dialog.getByRole("button", { name: "Explore your agents", exact: true })
  const body = dialog.locator(".maestro-entry-body")
  await body.hover()
  await page.mouse.wheel(0, 1000)
  await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await expect(agents).toBeInViewport()
  await expect(dialog.getByRole("button", { name: "Open Chat", exact: true })).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath("maestro-entry-short.png") })
  const before = requests.length
  await agents.click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/orchestra\/agents$/)
  await expect(page.getByRole("list", { name: "Configured agents", exact: true })).toBeVisible()
  expect(
    requests
      .slice(before)
      .filter((request) => new URL(request.url).pathname.startsWith("/api/session") && request.method !== "GET"),
  ).toEqual([])
})

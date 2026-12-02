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
  workMessages,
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
    const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
    const tabs = dialog.getByRole("tablist", { name: "Maestro views", exact: true })
    const overview = tabs.getByRole("tab", { name: "Work", exact: true })
    await expect(overview).toHaveAttribute("aria-selected", "true")
    await overview.focus()
    const before = requests.length
    await page.keyboard.press("ArrowRight")
    const adjacent = tabs.getByRole("tab", {
      name: locale === "ar" ? "Decision history" : "Plans & context",
      exact: true,
    })
    await expect(adjacent).toBeFocused()
    await expect(adjacent).toHaveAttribute("aria-selected", "true")
    await page.keyboard.press("End")
    const history = tabs.getByRole("tab", { name: "Decision history", exact: true })
    await expect(history).toBeFocused()
    await expect(history).toHaveAttribute("aria-selected", "true")
    await expect(dialog.getByRole("tabpanel", { name: "Decision history", exact: true })).toBeVisible()
    await expect(dialog.getByRole("tabpanel", { name: "Work", exact: true })).toHaveCount(0)
    await page.keyboard.press("Home")
    await expect(overview).toBeFocused()
    await expect(overview).toHaveAttribute("aria-selected", "true")
    await expect(dialog.getByText(title, { exact: true })).toBeVisible()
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
  const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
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
  const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
  await expect(dialog.getByRole("tab", { name: "Trabalho", exact: true })).toHaveAttribute("aria-selected", "true")
  await dialog.getByRole("tab", { name: "Planos e contexto", exact: true }).click()
  await dialog
    .getByRole("navigation", { name: "Eventos registrados", exact: true })
    .getByRole("button", { name: /^Verificação do catálogo Atlas/ })
    .click()
  const catalog = dialog.locator('[data-kind="catalog"]')
  await catalog.getByText("Detalhes do registro", { exact: true }).click()
  await expect(catalog.getByText("cat-7", { exact: true })).toBeVisible()
  await expect(catalog.getByText("snap-1001", { exact: true })).toBeVisible()
  await dialog.getByRole("tab", { name: "Revisões", exact: true }).click()
  await dialog
    .getByRole("navigation", { name: "Eventos registrados", exact: true })
    .getByRole("button", { name: /^Registro de validação/ })
    .click()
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
    const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
    await dialog.getByRole("tab", { name: "Plans & context", exact: true }).click()
    await expect(dialog.getByRole("combobox", { name: "Recorded events", exact: true })).toBeVisible()
    await expect(dialog.locator(".maestro-plan-goal")).toHaveText("Keep approval tied to the reviewed change")
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await expect
      .poll(() => dialog.evaluate((element) => element.getBoundingClientRect().height <= innerHeight * 0.8 + 1))
      .toBe(true)
    await page.screenshot({ path: test.info().outputPath(`governance-${scheme}-narrow.png`) })
    const history = dialog.getByRole("tab", { name: "Decision history", exact: true })
    await history.click()
    await expect(history).toHaveAttribute("aria-selected", "true")
    await expect(history).toBeInViewport()
    await expect(dialog.locator('[data-kind="presentation"]')).toBeVisible()
    await expect(dialog.getByRole("heading", { name: "Maestro", exact: true })).toBeInViewport()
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
  const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
  await expect(dialog).toContainText("Open a conversation to inspect its work, plans and recorded decisions.")
  await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  const agents = dialog.getByRole("button", { name: "Configure agents", exact: true })
  await expect(agents).toBeInViewport()
  await expect(dialog.getByRole("button", { name: "Choose conversation", exact: true })).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath("maestro-entry-short.png") })
  const before = requests.length
  await agents.click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/orchestra\/agents$/)
  await expect(page.getByRole("heading", { name: "Agents", level: 1, exact: true })).toBeVisible()
  expect(
    requests
      .slice(before)
      .filter((request) => new URL(request.url).pathname.startsWith("/api/session") && request.method !== "GET"),
  ).toEqual([])
})

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: Maestro begins with canonical work and keeps background handoffs honest`, async ({ page }) => {
    await setupGovernance(page, {
      scheme,
      agents: [build, maestro, { ...build, name: "backend", mode: "subagent" }],
      config,
      messages: workMessages(),
      sessionStatus: { ses_work_running: { type: "busy" } },
    })
    await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
    await expectSessionTitle(page, title)
    await expandAdvanced(page)
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
      .click()
    const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
    const list = dialog.getByRole("navigation", { name: "Work in this conversation", exact: true })
    await expect(dialog.getByRole("tab", { name: "Work", exact: true })).toHaveAttribute("aria-selected", "true")
    await expect(dialog.locator(".maestro-work-record")).toHaveAttribute("data-state", "running")
    await expect(dialog.getByRole("heading", { name: "Review approval binding", exact: true })).toBeVisible()
    await expect(dialog.getByText(title, { exact: true })).toBeInViewport()
    await page.screenshot({ path: test.info().outputPath(`maestro-work-${scheme}.png`) })
    await list.getByRole("button", { name: /^Check permission boundaries/ }).click()
    await expect(dialog.locator(".maestro-work-record")).toHaveAttribute("data-state", "unknown")
    await expect(dialog.locator(".maestro-work-record")).not.toContainText("Completed")
    await expect(dialog.locator(".maestro-work-output")).toHaveText("Task started in the agent conversation.")
    await list.getByRole("button", { name: /^Map the decision sources/ }).click()
    await expect(dialog.locator(".maestro-work-record")).toHaveAttribute("data-state", "completed")
    await expect(dialog.locator(".maestro-work-output")).toContainText(
      "The decision is recorded against the exact plan revision.",
    )
    await expect(dialog.getByText("ses_work_done", { exact: true })).toBeHidden()
    await page.screenshot({ path: test.info().outputPath(`maestro-work-response-${scheme}.png`) })
    await page.setViewportSize({ width: 390, height: 560 })
    const selector = dialog.getByRole("combobox", { name: "Work in this conversation", exact: true })
    await expect(selector).toBeInViewport()
    await expect(dialog.getByRole("heading", { name: "Map the decision sources", exact: true })).toBeInViewport()
    await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeInViewport()
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await expect
      .poll(() => dialog.evaluate((element) => element.getBoundingClientRect().height <= innerHeight - 20))
      .toBe(true)
    await selector.selectOption({ label: "Check permission boundaries" })
    await expect(dialog.locator(".maestro-work-record")).toHaveAttribute("data-state", "unknown")
    await page.screenshot({ path: test.info().outputPath(`maestro-work-compact-${scheme}.png`) })
  })
}

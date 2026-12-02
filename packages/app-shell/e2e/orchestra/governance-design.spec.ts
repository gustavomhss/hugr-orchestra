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
  server,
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
                schema: "maestro-review-result-v1",
                verdict: "FIX_FIRST",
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
  const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
  await expect(dialog).toBeVisible()
  await page.setViewportSize({ width: 560, height: 480 })
  await expect(dialog).toContainText("Open a conversation to inspect its work, plans and recorded decisions.")
  await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  const agents = dialog.getByRole("button", { name: "Configure agents", exact: true })
  await expect(agents).toBeInViewport()
  await expect(dialog.getByRole("button", { name: "Choose conversation", exact: true })).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath("maestro-entry-short.png") })
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await page.getByRole("button", { name: "Navigation", exact: true }).click()
  await expandAdvanced(page)
  await entry.click()
  await expect(page.getByRole("dialog", { name: "Navigation", exact: true })).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await expect(agents).toBeInViewport()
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
    const selected = list.getByRole("button", { name: /^Map the decision sources/ })
    await selected.click()
    await expect(selected).toHaveAttribute("aria-pressed", "true")
    await expect(list.locator('[aria-pressed="true"]')).toHaveCount(1)
    await expect(selected).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    await expect(dialog.locator(".maestro-work-record")).toHaveAttribute("data-state", "completed")
    await expect(dialog.locator(".maestro-work-output")).toContainText(
      "The decision is recorded against the exact plan revision.",
    )
    await expect(
      dialog.locator(".maestro-work-output").getByRole("heading", { name: "Decision sources", exact: true }),
    ).toBeVisible()
    await expect(dialog.locator(".maestro-work-output").getByRole("listitem")).toHaveCount(2)
    await expect(dialog.locator(".maestro-work-output pre")).toContainText("const revision = decision.planRevisionID")
    await expect(dialog.getByText("ses_work_done", { exact: true })).toBeHidden()
    await page.screenshot({ path: test.info().outputPath(`maestro-work-response-${scheme}.png`) })
    await page.setViewportSize({ width: 390, height: 560 })
    const selector = dialog.getByRole("combobox", { name: "Work in this conversation", exact: true })
    await expect(selector).toBeInViewport()
    for (const name of ["Work", "Plans & context", "Reviews", "Decision history"]) {
      const tab = dialog.getByRole("tab", { name, exact: true })
      await expect(tab).toBeInViewport({ ratio: 1 })
      await expect.poll(() => tab.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    }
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

for (const origin of ["home", "draft"] as const) {
  test(`${origin}: Maestro chooses an existing conversation without sending or losing a draft`, async ({ page }) => {
    const requests = await setupGovernance(page, { agents: [build, maestro], config, messages: [], selected: true })
    const draftID = "draft_maestro_entry"
    if (origin === "home") {
      await page.addInitScript(
        ({ server, sessionID }) => {
          localStorage.setItem(
            "orchestra.window.browser.dat:tabs",
            JSON.stringify([{ type: "session", server, sessionId: sessionID }]),
          )
        },
        { server, sessionID },
      )
    }
    if (origin === "draft") {
      await page.addInitScript(
        ({ draftID, server, directory }) => {
          localStorage.setItem(
            "orchestra.window.browser.dat:tabs",
            JSON.stringify([{ type: "draft", draftID, server, directory }]),
          )
        },
        { draftID, server, directory },
      )
    }
    await page.goto(origin === "draft" ? `/new-session?draftId=${draftID}` : "/")
    const editor = page.locator('[data-component="prompt-input"][contenteditable="true"]')
    if (origin === "draft") await editor.fill("Keep this unsent ordinary draft")
    await expandAdvanced(page)
    const entry = page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
    await entry.click()
    const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
    const before = requests.length
    if (origin === "home") {
      await dialog.getByRole("button", { name: "Start a conversation", exact: true }).click()
      await expect(page).toHaveURL(/\/new-session\?draftId=/)
      await expect(editor).toBeEditable()
      await expect(editor).toHaveText("")
      await page
        .locator('[data-component="orchestra-sidebar"]')
        .getByRole("button", { name: "Home", exact: true })
        .click()
      await entry.click()
    }
    if (origin === "draft") {
      await expect(dialog).toContainText("This draft has no recorded work yet.")
      await dialog.getByRole("button", { name: "Return to draft", exact: true }).click()
      await expect(dialog).toHaveCount(0)
      await expect(editor).toBeFocused()
      await expect(editor).toHaveText("Keep this unsent ordinary draft")
      await entry.click()
    }
    await dialog.getByRole("button", { name: "Choose conversation", exact: true }).click()
    const search = page.getByPlaceholder("Search conversations…", { exact: true })
    await expect(search).toBeFocused()
    if (origin === "home") {
      await page.evaluate(() => {
        window.history.pushState(null, "", "/orchestra/agents")
        window.dispatchEvent(new PopStateEvent("popstate"))
      })
      await expect(page).toHaveURL(/\/orchestra\/agents$/)
      await expect(search).toHaveCount(0)
      await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(0)
      await page
        .locator('[data-component="orchestra-sidebar"]')
        .getByRole("button", { name: "Home", exact: true })
        .click()
      await entry.click()
      await dialog.getByRole("button", { name: "Choose conversation", exact: true }).click()
      await expect(search).toBeFocused()
    }
    const option = page.getByRole("option", { name: new RegExp(title) })
    await expect(option).toBeVisible()
    await expect(page.getByRole("option")).toHaveCount(1)
    await search.fill("Governed approval")
    await expect(option).toBeVisible()
    await option.click()
    await expectSessionTitle(page, title)
    await expect(page).toHaveURL(new RegExp(`/server/${base64Encode(server)}/session/${sessionID}$`))
    await entry.click()
    await expect(dialog.getByText(title, { exact: true })).toBeVisible()
    await dialog.getByText("Session details", { exact: true }).click()
    await expect(dialog.locator(".orchestra-governance-facts")).toContainText(directory)
    await page.keyboard.press("Escape")
    if (origin === "draft") {
      await page.locator(`[data-tab-key="draft:${draftID}"]`).click()
      await expect(editor).toHaveText("Keep this unsent ordinary draft")
      await expect(page).toHaveURL(new RegExp(`/new-session\\?draftId=${draftID}$`))
    }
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

test("Maestro uses the same task states as Tasks and retains a trusted source jump", async ({ page }) => {
  await setupGovernance(page, {
    agents: [build, maestro, { ...build, name: "backend", mode: "subagent" }],
    config,
    messages: workMessages(),
    sessionStatus: { ses_work_running: { type: "busy" } },
  })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  await page.getByRole("button", { name: "Toggle review", exact: true }).click()
  const tasksTab = page.locator('[data-slot="session-side-panel-tab-bar"] [role="tab"][data-value="tasks"]')
  await tasksTab.click()
  const tasks = page.locator('[data-component="tasks-panel"]')
  const expected = [
    { title: "Review approval binding", state: "running" },
    { title: "Map the decision sources", state: "completed" },
    { title: "Check permission boundaries", state: "unknown" },
  ]
  for (const item of expected) {
    await expect(
      tasks.locator('[data-slot="task-row"]').filter({ has: page.getByText(item.title, { exact: true }) }),
    ).toHaveAttribute("data-state", item.state)
  }
  await expandAdvanced(page)
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Maestro", exact: true })
    .click()
  const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
  for (const item of expected) {
    await dialog
      .getByRole("navigation", { name: "Work in this conversation", exact: true })
      .getByRole("button", { name: new RegExp(`^${item.title}`) })
      .click()
    await expect(dialog.locator(".maestro-work-record")).toHaveAttribute("data-state", item.state)
  }
  await dialog.getByRole("button", { name: "Show in chat", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/session/${sessionID}#message-msg_user_1$`))
})

test("Maestro retains the reader and navigation in the CSS viewport of 200 percent desktop zoom", async ({ page }) => {
  await setupGovernance(page, { agents: [build, maestro], config, messages: governedMessages() })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  await expandAdvanced(page)
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Maestro", exact: true })
    .click()
  // 1440 × 900 at 200% browser zoom has a 720 × 450 CSS-pixel viewport.
  await page.setViewportSize({ width: 720, height: 450 })
  const dialog = page.getByRole("dialog", { name: "Maestro", exact: true })
  await dialog.getByRole("tab", { name: "Plans & context", exact: true }).click()
  await expect(dialog.getByText(title, { exact: true })).toBeInViewport()
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeInViewport()
  await expect(dialog.locator(".maestro-plan-goal")).toBeInViewport()
  await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await expect
    .poll(() => dialog.evaluate((element) => element.getBoundingClientRect().height <= innerHeight - 20))
    .toBe(true)
  const details = dialog.locator('[data-kind="plan"] summary').filter({ hasText: "Record details" })
  await details.scrollIntoViewIfNeeded()
  await details.click()
  await expect(dialog.locator('[data-kind="plan"]').getByText("evt_maestro_plan_1", { exact: true })).toBeVisible()
  await expect(dialog.getByText(title, { exact: true })).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath("maestro-zoom-reflow.png") })
})

for (const [kind, output] of [
  [
    "report",
    "## Independent report\n\n- The current revision still needs a structured review receipt.\n- Source messages remain available.",
  ],
  ["error", "LUCY_ERROR: Review worker unavailable."],
] as const) {
  test(`text-only ${kind} remains readable without inventing a review receipt or verdict`, async ({ page }) => {
    await setupGovernance(page, {
      agents: [build, maestro],
      config,
      messages: [],
      currentMessages: [
        { id: "msg_report_user", type: "user", time: { created }, text: "Inspect the change" },
        {
          id: "msg_report_result",
          type: "assistant",
          agent: "maestro",
          model: { id: "claude-opus-4-6", providerID: "opencode" },
          time: { created: created + 1_000 },
          content: [
            {
              id: "call_report",
              type: "tool",
              name: "maestro_request_review",
              time: { created: created + 2_000, completed: created + 3_000 },
              state: {
                status: "completed",
                input: { reviewReceiptID: "evt_unconfirmed", verdict: "APPROVE" },
                structured: { schema: "maestro-review-text-v1" },
                content: [{ type: "text", text: output }],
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
    await expect(record).toHaveAttribute("data-state", "unavailable")
    await expect(record.getByText("No review receipt", { exact: true })).toBeVisible()
    await expect(record).toContainText("It does not include a structured review receipt or a confirmed verdict.")
    await expect(record.locator(".orchestra-governance-verdict")).toHaveCount(0)
    if (kind === "report") {
      await expect(record.getByRole("heading", { name: "Independent report", exact: true })).toBeVisible()
      await expect(record.locator(".maestro-review-output").getByRole("listitem")).toHaveCount(2)
    } else await expect(record.locator(".maestro-review-output")).toHaveText(output)
    await expect(record).not.toContainText("evt_unconfirmed")
    await page.screenshot({ path: test.info().outputPath(`maestro-review-text-${kind}.png`) })
    await record.getByText("Record details", { exact: true }).click()
    await record.getByText("Retained server output", { exact: true }).click()
    await expect(record.locator(".orchestra-governance-output pre")).toHaveText(output)
  })
}

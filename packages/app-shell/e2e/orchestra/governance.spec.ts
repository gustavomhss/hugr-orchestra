import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Locator } from "@playwright/test"
import { createPersistentEventStream } from "../performance/timeline/persistent-event-stream"
import { expectSessionTitle } from "../utils/waits"
import {
  build,
  config,
  created,
  directory,
  governedMessages,
  maestro,
  projectID,
  server,
  sessionID,
  setupGovernance,
  title,
} from "./governance.fixture"
import { expectStartAligned, expectTrailing, glyphs } from "./bidi"
import { expandAdvanced } from "./compact-navigation.fixture"

test.use({
  viewport: { width: 1400, height: 900 },
  serviceWorkers: "block",
  trace: { mode: "retain-on-first-failure", screenshots: false, sources: false },
})
test.setTimeout(120_000)

async function openView(dialog: Locator, name: string) {
  const tab = dialog.getByRole("tab", { name, exact: true })
  await tab.click()
  await expect(tab).toHaveAttribute("aria-selected", "true")
  await expect(dialog.getByRole("tabpanel", { name, exact: true })).toBeVisible()
}

async function openRecord(dialog: Locator, title: string) {
  const entry = dialog
    .getByRole("navigation", { name: "Recorded events", exact: true })
    .getByRole("button", { name: new RegExp(`^${title}`) })
  await entry.click()
  await expect(entry).toHaveAttribute("aria-pressed", "true")
}

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: shows the session's real Maestro records read-only and returns to Chat`, async ({ page }) => {
    const requests = await setupGovernance(page, {
      scheme,
      agents: [build, maestro],
      config,
      messages: governedMessages(),
    })
    const documents: string[] = []
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url())
    })
    await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
    await expectSessionTitle(page, title)
    await expect(page.getByRole("dialog")).toHaveCount(0)

    await expandAdvanced(page)
    const entry = page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
    const before = requests.length
    await entry.click()
    const dialog = page.getByRole("region", { name: "Maestro", exact: true })
    await expect(dialog).toBeVisible()

    await expect(dialog.getByRole("tab", { name: "Work", exact: true })).toHaveAttribute("aria-selected", "true")
    await expect(dialog.getByText(title, { exact: true })).toBeInViewport()
    await expect(dialog.locator(".orchestra-governance-summary")).toHaveCount(0)
    await expect(dialog).not.toContainText("No approval recorded")
    await dialog.getByRole("button", { name: "Session details", exact: true }).click()
    const identity = dialog.locator(".orchestra-governance-facts").filter({ hasText: sessionID })
    await expect(identity).toContainText(sessionID)
    await expect(identity).toContainText(projectID)
    await expect(dialog.getByText("Offered by this server", { exact: true })).toBeVisible()
    await expect(dialog.locator('[data-slot="reader-unavailable"]')).toContainText(
      "Historical decisions do not confirm current authorization",
    )
    await expect(dialog.locator('[data-slot="maestro-unavailable"]')).toHaveCount(0)
    await dialog.getByRole("button", { name: "Session details", exact: true }).click()

    // Model prose claims approval; the selected server record confirms only a historical presentation.
    await openView(dialog, "Decision history")
    const presentation = dialog.locator('[data-kind="presentation"]')
    await expect(presentation).toHaveAttribute("data-state", "recorded")
    await expect(dialog).toContainText("This history does not confirm the current approval status.")
    await expect(dialog.getByRole("button", { name: /approve|decline|grant|authorize/i })).toHaveCount(0)
    await presentation.getByText("Record details", { exact: true }).click()
    await expect(presentation).toContainText("apr_1")
    await expect(dialog).not.toContainText("apr_model_claim")

    await openView(dialog, "Plans & context")
    const plan = dialog.locator('[data-kind="plan"]')
    await expect(plan.getByText("Keep approval tied to the reviewed change", { exact: true })).toBeVisible()
    await expect(plan).toContainText("An older reply cannot authorize a different plan.")
    await expect(plan.getByText("evt_maestro_plan_1", { exact: true })).toBeHidden()
    await page.screenshot({ path: test.info().outputPath(`governance-${scheme}.png`) })
    await openRecord(dialog, "Atlas catalog check")
    const catalog = dialog.locator('[data-kind="catalog"]')
    await catalog.getByText("Record details", { exact: true }).click()
    await catalog.getByText("Retained server output", { exact: true }).click()
    await expect(catalog.locator("pre")).toBeVisible()
    await expect(catalog.locator("pre")).toContainText('"unit":"own:approval"')
    await expect(catalog.locator("pre")).toContainText('"tokenEstimate":120')
    await openRecord(dialog, "Context record")
    const context = dialog.locator('[data-kind="context"]')
    await expect(context).toHaveAttribute("data-state", "failed")
    await expect(context).toContainText("Failed")
    await expect(context).toContainText("context-dirty: src/approval.ts")
    await expect(context).not.toContainText("On hold")
    await expect
      .poll(() =>
        dialog
          .getByRole("tabpanel", { name: "Plans & context", exact: true })
          .getByRole("region", { name: "Context record", exact: true })
          .evaluate((element) => element.scrollTop),
      )
      .toBe(0)
    await page.screenshot({ path: test.info().outputPath(`governance-${scheme}-context.png`) })

    await openView(dialog, "Reviews")
    const review = dialog.locator('[data-kind="lucy"]')
    await review.getByText("Record details", { exact: true }).click()
    await expect(review).toContainText("APPROVE")
    await openRecord(dialog, "Validation record")
    const validation = dialog.locator('[data-kind="validation"]')
    await validation.getByText("Record details", { exact: true }).click()
    await expect(validation).toContainText("VALID")
    await expect(validation).toContainText("evt_maestro_validation_1")
    await expect(dialog.getByText(title, { exact: true })).toBeInViewport()
    await expect(dialog.getByRole("heading", { name: title, exact: true })).toBeInViewport()
    await expect(validation).toBeInViewport()
    await page.screenshot({ path: test.info().outputPath(`governance-${scheme}-reviews.png`) })

    await dialog.getByRole("button", { name: "Back to chat", exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('[contenteditable="true"][data-component="prompt-input"]')).toBeFocused()
    await expect(page).toHaveURL(new RegExp(`/session/${sessionID}$`))
    // Model eligibility is a read-only query despite its POST transport; prompts/actions remain forbidden.
    expect(
      requests
        .slice(before)
        .filter(
          (request) =>
            request.method !== "GET" &&
            !(request.method === "POST" && new URL(request.url).pathname === "/api/model/execution"),
        ),
    ).toEqual([])
    // Positive control: the request observer sees the bootstrap reads.
    expect(requests.some((request) => new URL(request.url).pathname === "/api/agent")).toBe(true)
    // A dev-server dependency reload remounts the page mid-test; the records above must come from one load.
    expect(documents).toHaveLength(1)
  })
}

test("Show in chat moves to the record's turn through the existing message hash", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await setupGovernance(page, {
    agents: [build, maestro],
    config,
    messages: [],
    currentMessages: [
      { id: "msg_user_1", type: "user", time: { created }, text: "Review this plan" },
      {
        id: "msg_maestro_1",
        type: "assistant",
        agent: "maestro",
        model: { id: "claude-opus-4-6", providerID: "opencode" },
        time: { created: created + 1_000 },
        content: [
          {
            id: "call_validation",
            type: "tool",
            name: "maestro_record_validation",
            time: { created: created + 2_000, completed: created + 3_000 },
            state: {
              status: "completed",
              input: { validationRecordID: "evt_proposed", outcome: "INVALID" },
              structured: { validationRecordID: "evt_current_validation", outcome: "VALID" },
              content: [{ type: "text", text: "VALID: evt_current_validation" }],
            },
          },
          {
            id: "call_presentation",
            type: "tool",
            name: "maestro_present_approval",
            time: { created: created + 4_000 },
            state: {
              status: "completed",
              input: {},
              structured: { presentationID: "apr_current" },
              content: [{ type: "text", text: "Retained presentation" }],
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
  const dialog = page.getByRole("region", { name: "Maestro", exact: true })
  await openView(dialog, "Reviews")
  await dialog.locator('[data-kind="validation"]').getByText("Record details", { exact: true }).click()
  await expect(dialog.locator('[data-kind="validation"]')).toContainText("evt_current_validation")
  await expect(dialog.locator('[data-kind="validation"]')).toHaveAttribute("data-state", "recorded")
  await expect(dialog).not.toContainText("evt_proposed")
  await openView(dialog, "Decision history")
  await expect(dialog.locator('[data-kind="presentation"]')).toContainText("Time not reported")
  await openView(dialog, "Reviews")
  await dialog.getByRole("button", { name: "Show in chat Validation record", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/session/${sessionID}#message-msg_user_1$`))
  expect(errors).toEqual([])
})

test("a server without Maestro is unavailable, and a pending question is not an approval", async ({ page }) => {
  await setupGovernance(page, {
    agents: [build],
    messages: [],
    questions: [
      {
        id: "question_governance",
        sessionID,
        questions: [{ header: "Scope", question: "Approve the plan?", options: [{ label: "Yes", description: "" }] }],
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
  const dialog = page.getByRole("region", { name: "Maestro", exact: true })
  await dialog.getByRole("button", { name: "Session details", exact: true }).click()
  await expect(dialog.locator('[data-slot="maestro-unavailable"]')).toContainText(
    "Maestro is not available on this server",
  )
  await expect(dialog.locator(".orchestra-governance-summary")).toHaveCount(0)
  await expect(dialog.getByRole("tab", { name: "Work", exact: true })).toHaveAttribute("aria-selected", "true")
  await expect(dialog).toContainText("Answering it does not approve a plan.")
  await dialog.getByRole("button", { name: "Go to Chat", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-component="dock-prompt"][data-kind="question"]')).toBeVisible()
})

for (const locale of ["en", "ar"] as const) {
  test(`${locale}: RTL preserves mixed IDs, scroll bounds, keyboard focus and ordinary draft`, async ({ page }) => {
    await page.setViewportSize({ width: 850, height: 768 })
    await setupGovernance(page, {
      agents: [build, maestro],
      config,
      messages: governedMessages(),
      locale,
      title: "مراجعة approval / خطة-42",
    })
    await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
    await expectSessionTitle(page, "مراجعة approval / خطة-42")
    if (locale === "en") await page.locator("html").evaluate((element) => element.setAttribute("dir", "rtl"))
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
    await expect(page.locator("html")).toHaveAttribute("lang", locale)
    const composer = page.locator('[contenteditable="true"][data-component="prompt-input"]')
    await composer.fill("Keep my ordinary edit draft")
    await page.locator('[data-slot="titlebar-v2"]').getByRole("button", { name: "Expand sidebar", exact: true }).click()
    await expandAdvanced(page)
    const entry = page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
    await entry.focus()
    await page.keyboard.press("Enter")
    const dialog = page.getByRole("region", { name: "Maestro", exact: true })
    await expect(dialog).toBeVisible()
    await dialog.getByRole("button", { name: "Session details", exact: true }).click()
    await expect(dialog.getByText(sessionID, { exact: true })).toHaveCSS("direction", "ltr")
    await expect(dialog.getByText("مراجعة approval / خطة-42", { exact: true })).toHaveCSS("unicode-bidi", "isolate")
    // Untranslated context keeps its punctuation while the workspace keeps RTL alignment.
    const description = dialog.locator('[data-slot="maestro-context"]')
    expectTrailing(await glyphs(description), (await description.textContent())!)
    await expectStartAligned(description, "rtl")
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expect
      .poll(() => dialog.evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight + 1))
      .toBe(true)
    await page.keyboard.press("Tab")
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true)
    await page.screenshot({ path: test.info().outputPath(`governance-rtl-${locale}.png`) })
    await dialog.getByRole("button", { name: "Back to chat", exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(composer).toBeFocused()
    await expect(composer).toHaveText("Keep my ordinary edit draft")
  })
}

test("without an open session Maestro lists real conversations in the application shell", async ({ page }) => {
  await setupGovernance(page, { agents: [build, maestro], config, messages: [] })
  await page.goto("/")
  await expandAdvanced(page)
  const entry = page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Maestro", exact: true })
  await entry.click()
  const dialog = page.getByRole("region", { name: "Maestro", exact: true })
  await expect(dialog).toContainText("Open a conversation to inspect its work, plans and recorded decisions.")
  await expect(dialog.getByRole("searchbox", { name: "Search conversations…", exact: true })).toBeVisible()
  await expect(dialog.getByRole("button", { name: new RegExp(title) })).toBeVisible()
  await expect(page).toHaveURL(/\/orchestra\/maestro$/)
  await expect(entry).toHaveAttribute("aria-current", "page")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Home", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/$/)
})

test("route disposal closes governance when the session leaves for Home", async ({ page }) => {
  await setupGovernance(page, { agents: [build, maestro], config, messages: governedMessages() })
  const documents: string[] = []
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url())
  })
  // An EOF from the short mock makes the SDK repeatedly bootstrap the session while the route is mounting.
  const events = await createPersistentEventStream()
  try {
    await page.route(`${server}/api/event*`, (route) => {
      const url = new URL(route.request().url())
      if (url.pathname !== "/api/event") return route.fallback()
      return route.continue({ url: `${events.origin}${url.pathname}${url.search}` })
    })
    await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
    await expectSessionTitle(page, title)
    await expandAdvanced(page)
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
      .click()
    const dialog = page.getByRole("region", { name: "Maestro", exact: true })
    await openView(dialog, "Decision history")
    await dialog.locator('[data-kind="presentation"]').getByText("Record details", { exact: true }).click()
    await expect(dialog.locator('[data-kind="presentation"]')).toContainText("apr_1")

    // The application navigation remains available from the workspace.
    await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Home", exact: true }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(0)
    await expect(
      page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Home", exact: true }),
    ).toHaveAttribute("aria-current", "page")
    expect(documents).toHaveLength(1)
    await expandAdvanced(page)
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
      .click()
    await expect(dialog).toContainText("Open a conversation to inspect its work, plans and recorded decisions.")
    events.assertSingleConnection()
  } finally {
    try {
      await page.close()
    } finally {
      await events.close()
    }
  }
})

test("cross-server remount closes old governance even when the session ID is reused", async ({ page }) => {
  const other = new URL(server)
  other.hostname = other.hostname === "localhost" ? "127.0.0.1" : "localhost"
  const second = other.origin
  const requests = await setupGovernance(page, {
    agents: [build, maestro],
    config,
    messages: governedMessages(),
    otherServer: second,
  })
  const documents: string[] = []
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url())
  })
  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  await expandAdvanced(page)
  const entry = page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Maestro", exact: true })
  await entry.click()
  const dialog = page.getByRole("region", { name: "Maestro", exact: true })
  await openView(dialog, "Decision history")
  await dialog.locator('[data-kind="presentation"]').getByText("Record details", { exact: true }).click()
  await expect(dialog.locator('[data-kind="presentation"]')).toContainText("apr_1")
  const previous = await dialog.getAttribute("id")
  expect(previous).toBeTruthy()
  const destination = `/server/${base64Encode(second)}/session/${sessionID}`
  await page.evaluate((href) => {
    window.history.pushState(null, "", href)
    window.dispatchEvent(new PopStateEvent("popstate"))
  }, destination)
  await expect(page).toHaveURL(new RegExp(`${destination}$`))
  await expect(dialog).toHaveCount(0)
  await expectSessionTitle(page, title)
  await expect
    .poll(() =>
      requests.some(
        (request) =>
          new URL(request.url).origin === second && new URL(request.url).pathname === `/api/session/${sessionID}`,
      ),
    )
    .toBe(true)
  expect(documents).toHaveLength(1)
  await entry.click()
  await openView(dialog, "Decision history")
  await dialog.locator('[data-kind="presentation"]').getByText("Record details", { exact: true }).click()
  await expect(dialog.locator('[data-kind="presentation"]')).toContainText("apr_1")
  await expect(dialog).not.toHaveAttribute("id", previous!)
  await dialog.getByRole("button", { name: "Back to chat", exact: true }).click()
  await expect(dialog).toHaveCount(0)
})

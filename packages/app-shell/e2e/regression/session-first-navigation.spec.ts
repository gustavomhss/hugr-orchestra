import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Page } from "@playwright/test"
import { createPersistentEventStream } from "../performance/timeline/persistent-event-stream"
import { mockOrchestraServer, type MockServerConfig } from "../utils/mock-server"
import { expectSessionTitle } from "../utils/waits"

const directory = "C:/Orchestra/FirstNavigation"
const projectID = "proj_first_navigation"
const sourceID = "ses_navigation_source"
const targetID = "ses_navigation_target"
const childID = "ses_navigation_child"
const sourceTitle = "Source conversation"
const targetTitle = "Destination conversation"
const childTitle = "Inspect destination ownership"
const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
const editorSelector = '[data-component="prompt-input"][contenteditable="true"]'
const sourceDraft = "Keep this draft in the source conversation"
const editedDraft = `${sourceDraft}; edited while the destination history is pending`
const created = 1_700_000_000_000
const model = { providerID: "opencode", modelID: "claude-opus-4-6" }

test.use({ viewport: { width: 1440, height: 900 } })

for (const destination of [
  { id: targetID, title: targetTitle, entry: "session tab" },
  { id: childID, title: childTitle, entry: "child task" },
]) {
  test(`keeps the source owner visible while the ${destination.entry} history is pending`, async ({ page }) => {
    const requested = Promise.withResolvers<void>()
    const history = Promise.withResolvers<void>()
    const events = await setup(page, {
      beforeMessagesResponse: async ({ sessionID }) => {
        if (sessionID !== destination.id) return
        requested.resolve()
        await history.promise
      },
    })

    try {
      await openSource(page)
      await requested.promise
      await page.locator(editorSelector).fill(sourceDraft)
      const link =
        destination.id === childID
          ? page.locator(`a[href="${href(childID)}"]`, { has: page.locator('[data-component="task-tool-card"]') })
          : tab(page, targetID)
      await link.click()

      // The URL and interactive content must still belong to the same source owner.
      await expect(page).toHaveURL(href(sourceID))
      await expectSessionTitle(page, sourceTitle)
      await expect(message(page, sourceID)).toBeVisible()
      await expect(page.locator(editorSelector)).toHaveText(sourceDraft)
      await expect(message(page, destination.id)).toHaveCount(0)
      await expect(page.locator('[data-session-layout="loading"]')).toHaveCount(0)

      // Typing outside the editor must focus the visible source, not a prepared destination ref.
      await tab(page, destination.id).focus()
      await page.keyboard.press("x")
      await expect(page.locator(editorSelector)).toBeFocused()
      await page.locator(editorSelector).fill(editedDraft)
      await expect(page.locator(editorSelector)).toHaveText(editedDraft)
      await expect(page).toHaveURL(href(sourceID))
      await expect(message(page, sourceID)).toBeVisible()

      history.resolve()
      await expect(page).toHaveURL(href(destination.id))
      await expectSessionTitle(page, destination.title)
      await expect(message(page, destination.id)).toBeVisible()
      await expect(message(page, sourceID)).toHaveCount(0)
      await expect(page.getByRole("heading", { name: sourceTitle, exact: true })).toHaveCount(0)
      await expect(page.locator("#orchestra-titlebar-right").getByRole("button", { name: "Toggle review" })).toHaveCount(1)
      await expect(page.getByText(editedDraft, { exact: true })).toHaveCount(0)
      if (destination.id === targetID) {
        await expect(page.locator(editorSelector)).toBeEditable()
        await expect(page.locator(editorSelector)).toHaveText("")
      }

      // This mobile surface depends on deferred rendering being released for the committed owner.
      await page.setViewportSize({ width: 600, height: 900 })
      await page.getByRole("tab", { name: "Changes", exact: true }).click()
      const review = page.locator('[data-component="session-review"]')
      await expect(review).toBeVisible()
      await expect(review.getByText("No uncommitted changes yet", { exact: true })).toBeVisible()
      await page.getByRole("tab", { name: "Session", exact: true }).click()
      await page.setViewportSize({ width: 1440, height: 900 })

      await tab(page, sourceID).click()
      await expectSessionTitle(page, sourceTitle)
      await expect(message(page, sourceID)).toBeVisible()
      await expect(message(page, destination.id)).toHaveCount(0)
      await expect(page.locator(editorSelector)).toHaveText(editedDraft)
    } finally {
      history.resolve()
      await close(page, events)
    }
  })
}

test("replaces a pending destination with its scoped failure and recovers on Retry", async ({ page }) => {
  const requested = Promise.withResolvers<void>()
  const history = Promise.withResolvers<void>()
  const failure = { active: true }
  const events = await setup(page)
  await page.route(
    (url) => url.origin === server && url.pathname === `/api/session/${targetID}/message`,
    async (route) => {
      requested.resolve()
      await history.promise
      if (!failure.active) return route.fallback()
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ error: "Destination history unavailable" }),
      })
    },
  )

  try {
    await openSource(page)
    await requested.promise
    await tab(page, targetID).click()
    await expect(page).toHaveURL(href(sourceID))
    await expect(message(page, sourceID)).toBeVisible()

    history.resolve()
    await expect(page).toHaveURL(href(targetID))
    const error = page.getByRole("alert").filter({ hasText: "This session could not be loaded" })
    await expect(error).toBeVisible()
    await expect(message(page, sourceID)).toHaveCount(0)
    await expect(page.locator(editorSelector)).toHaveCount(0)

    failure.active = false
    await error.getByRole("button", { name: "Retry", exact: true }).click()
    await expectSessionTitle(page, targetTitle)
    await expect(message(page, targetID)).toBeVisible()
    await expect(message(page, sourceID)).toHaveCount(0)
    await expect(error).toHaveCount(0)
    await expect(page.locator(editorSelector)).toBeEditable()
  } finally {
    history.resolve()
    await close(page, events)
  }
})

test("a later navigation owns the page while an abandoned history read finishes", async ({ page }) => {
  const requested = Promise.withResolvers<void>()
  const history = Promise.withResolvers<void>()
  const events = await setup(page, {
    beforeMessagesResponse: async ({ sessionID }) => {
      if (sessionID !== targetID) return
      requested.resolve()
      await history.promise
    },
  })

  try {
    await openSource(page)
    await requested.promise
    await tab(page, targetID).click()
    await expect(page).toHaveURL(href(sourceID))
    await tab(page, childID).click()
    await expect(page).toHaveURL(href(childID))
    await expectSessionTitle(page, childTitle)
    await expect(message(page, childID)).toBeVisible()

    // The inactive tab's executed model changes only after its assistant history reaches the store.
    const logo = tab(page, targetID).locator('[data-slot="orchestra-model-logo"]')
    await expect(logo).toHaveAttribute("data-source", "neutral")
    history.resolve()
    await expect(logo).toHaveAttribute("data-logo", "anthropic")
    await expect(logo).toHaveAccessibleName(/Claude Opus 4\.6/)
    await expect(page).toHaveURL(href(childID))
    await expectSessionTitle(page, childTitle)
    await expect(message(page, childID)).toBeVisible()
    await expect(message(page, targetID)).toHaveCount(0)
    await expect(page.getByRole("alert")).toHaveCount(0)

    // After proving the late response kept C active, deliberately revisit B's completed history.
    await tab(page, targetID).click()
    await expectSessionTitle(page, targetTitle)
    await expect(message(page, targetID)).toBeVisible()
    await expect(message(page, childID)).toHaveCount(0)
  } finally {
    history.resolve()
    await close(page, events)
  }
})

async function openSource(page: Page) {
  await page.goto(href(sourceID))
  await expectSessionTitle(page, sourceTitle)
  await expect(message(page, sourceID)).toBeVisible()
  await expect(page.locator(editorSelector)).toBeEditable()
  // Resolve metadata independently of the held history so these cases exercise the conversation boundary.
  await expect(tab(page, targetID)).toHaveAccessibleName(new RegExp(targetTitle))
  await expect(tab(page, childID)).toHaveAccessibleName(new RegExp(childTitle))
}

async function setup(page: Page, input: Pick<MockServerConfig, "beforeMessagesResponse"> = {}) {
  await page.addInitScript(
    ({ directory, server, sessionIDs }) => {
      localStorage.setItem("orchestra.settings.dat:defaultServerUrl", server)
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "en" }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          projects: { local: [{ worktree: directory, expanded: true }] },
          lastProject: { local: directory },
        }),
      )
      localStorage.setItem(
        "orchestra.window.browser.dat:tabs",
        JSON.stringify(sessionIDs.map((sessionId) => ({ type: "session", server, sessionId }))),
      )
    },
    { directory, server, sessionIDs: [sourceID, targetID, childID] },
  )
  await mockOrchestraServer(page, {
    directory,
    project: {
      id: projectID,
      worktree: directory,
      vcs: "git",
      name: "first-navigation",
      time: { created, updated: created },
      sandboxes: [],
    },
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: { [model.modelID]: { id: model.modelID, name: "Claude Opus 4.6", limit: { context: 200_000 } } },
        },
      ],
      connected: ["opencode"],
      default: model,
    },
    sessions: [
      { id: sourceID, title: sourceTitle },
      { id: targetID, title: targetTitle },
      { id: childID, title: childTitle, parentID: sourceID },
    ].map((session) => ({
      ...session,
      slug: session.id,
      projectID,
      directory,
      version: "dev",
      time: { created, updated: created },
    })),
    pageMessages: (sessionID) => ({ items: messages(sessionID) }),
    ...input,
  })
  const events = await createPersistentEventStream()
  await page.route(
    (url) => url.origin === server && ["/api/event", "/global/event", "/event"].includes(url.pathname),
    (route) => {
      const requested = new URL(route.request().url())
      return route.continue({ url: `${events.origin}${requested.pathname}${requested.search}` })
    },
  )
  return events
}

function messages(sessionID: string) {
  const userID = `msg_${sessionID}_user`
  const user = {
    info: { id: userID, sessionID, role: "user", time: { created }, agent: "build", model },
    parts: [
      {
        id: `prt_${sessionID}_user`,
        sessionID,
        messageID: userID,
        type: "text",
        text: `Request owned by ${sessionID}`,
      },
    ],
  }
  const assistantID = `msg_${sessionID}_assistant`
  return [
    user,
    {
      info: {
        id: assistantID,
        sessionID,
        role: "assistant",
        parentID: userID,
        time: { created: created + 1_000, completed: created + 2_000 },
        modelID: model.modelID,
        providerID: model.providerID,
        mode: "build",
        agent: "build",
        path: { cwd: directory, root: directory },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        finish: "stop",
      },
      parts:
        sessionID === sourceID
          ? [
              {
                id: `prt_${sessionID}_task`,
                sessionID,
                messageID: assistantID,
                type: "tool",
                callID: "call_navigation_child",
                tool: "task",
                state: {
                  status: "completed",
                  input: { description: childTitle, subagent_type: "explore" },
                  output: "Child task finished",
                  title: childTitle,
                  metadata: { sessionId: childID },
                  time: { start: created + 1_000, end: created + 2_000 },
                },
              },
            ]
          : [
              {
                id: `prt_${sessionID}_assistant`,
                sessionID,
                messageID: assistantID,
                type: "text",
                text: `Response owned by ${sessionID}`,
              },
            ],
    },
  ]
}

function href(id: string) {
  return `/server/${base64Encode(server)}/session/${id}`
}

function tab(page: Page, id: string) {
  return page.locator(`a[data-titlebar-tab-link][href="${href(id)}"]`)
}

function message(page: Page, id: string) {
  return page.locator(`[data-timeline-row="UserMessage"][data-message-id="msg_${id}_user"]`)
}

async function close(page: Page, events: Awaited<ReturnType<typeof createPersistentEventStream>>) {
  try {
    await page.close()
  } finally {
    await events.close()
  }
  events.assertSingleConnection()
}

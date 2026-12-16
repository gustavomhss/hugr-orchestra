import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Page } from "@playwright/test"
import { mockOrchestraServer, type MockServerConfig } from "../utils/mock-server"
import { installSseTransport } from "../utils/sse-transport"
import { expectSessionTitle } from "../utils/waits"
import { expandAdvanced } from "./compact-navigation.fixture"
import { created, directory, governedMessages, projectID, server, sessionID, title } from "./governance.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })

const otherID = "ses_maestro_other"
const otherTitle = "Another conversation's work"
const href = (id: string) => `/server/${base64Encode(server)}/session/${id}`
const editorSelector = '[data-component="prompt-input"][contenteditable="true"]'
const scrollerSelector = '[data-session-layout="timeline-region"] .scroll-view__viewport[data-scrollable]'

function turn(index: number) {
  const userID = `msg_${String(index * 2).padStart(5, "0")}_user`
  const assistantID = `msg_${String(index * 2 + 1).padStart(5, "0")}_assistant`
  const time = created - (100 - index) * 10_000
  return [
    {
      info: {
        id: userID,
        sessionID,
        role: "user",
        time: { created: time },
        agent: "maestro",
        model: { providerID: "opencode", modelID: "claude-opus-4-6" },
      },
      parts: [
        {
          id: `prt_${userID}`,
          sessionID,
          messageID: userID,
          type: "text",
          text: `Request ${index}: preserve this conversation.`,
        },
      ],
    },
    {
      info: {
        id: assistantID,
        sessionID,
        role: "assistant",
        parentID: userID,
        time: { created: time + 1_000, completed: time + 2_000 },
        modelID: "claude-opus-4-6",
        providerID: "opencode",
        mode: "maestro",
        agent: "maestro",
        path: { cwd: directory, root: directory },
        cost: 0,
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      },
      parts: [
        {
          id: `prt_${assistantID}`,
          sessionID,
          messageID: assistantID,
          type: "text",
          text: `Recorded response ${index}. The original request and its context remain in this conversation.`,
        },
      ],
    },
  ]
}

async function setup(
  page: Page,
  input: Pick<MockServerConfig, "pageMessages" | "beforeMessagesResponse" | "onMessages">,
) {
  await page.addInitScript(
    ({ server, directory }) => {
      localStorage.setItem("orchestra.settings.dat:defaultServerUrl", server)
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", "dark")
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "en" }))
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server, directory } } }),
      )
    },
    { server, directory },
  )
  await mockOrchestraServer(page, {
    directory,
    eventRetry: 60_000,
    project: {
      id: projectID,
      worktree: directory,
      vcs: "git",
      name: "governance",
      time: { created, updated: created },
      sandboxes: [],
    },
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: {
            "claude-opus-4-6": { id: "claude-opus-4-6", name: "Claude Opus 4.6", limit: { context: 200_000 } },
          },
        },
      ],
      connected: ["opencode"],
      default: { providerID: "opencode", modelID: "claude-opus-4-6" },
    },
    sessions: [
      { id: sessionID, title },
      { id: otherID, title: otherTitle },
    ].map((session) => ({
      ...session,
      slug: session.id,
      projectID,
      directory,
      version: "dev",
      time: { created, updated: created },
    })),
    ...input,
  })
}

async function openMaestro(page: Page) {
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Maestro", exact: true })
    .click()
  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  await expect(workspace.getByRole("tab", { name: "Work", exact: true })).toHaveAttribute("aria-selected", "true")
  return workspace
}

test("Maestro preserves the chat DOM, draft caret, reading position and unrelated query parameters", async ({
  page,
}) => {
  const messages = Array.from({ length: 24 }, (_, index) => turn(index + 1)).flat()
  await setup(page, { pageMessages: () => ({ items: messages }) })
  await page.goto(`${href(sessionID)}?keep=retained`)
  await expectSessionTitle(page, title)
  const editor = page.locator(editorSelector)
  const scroller = page.locator(scrollerSelector)
  await expect(editor).toBeEditable()
  const draft = "keep this draft and its caret"
  await editor.fill(draft)
  await editor.press("ArrowLeft")
  await editor.press("ArrowLeft")
  const cursor = draft.length - 2
  await expect
    .poll(() =>
      editor.evaluate((element) => {
        const selection = window.getSelection()
        if (!selection?.rangeCount || !element.contains(selection.anchorNode)) return -1
        const range = selection.getRangeAt(0).cloneRange()
        range.selectNodeContents(element)
        range.setEnd(selection.anchorNode!, selection.anchorOffset)
        return range.toString().length
      }),
    )
    .toBe(cursor)
  await expect
    .poll(() => scroller.evaluate((element) => element.scrollHeight - element.clientHeight))
    .toBeGreaterThan(1_500)
  await scroller.hover()
  // A partial wheel movement can already clear the distance threshold while the timeline is still moving.
  const gesture = await scroller.evaluateHandle((element) => {
    const initial = element.scrollTop
    const state = { finished: false }
    const finish = () => {
      if (element.scrollTop >= initial || element.scrollHeight - element.clientHeight - element.scrollTop <= 400) return
      element.removeEventListener("scrollend", finish)
      state.finished = true
    }
    element.addEventListener("wheel", () => element.addEventListener("scrollend", finish), {
      once: true,
      passive: true,
    })
    return state
  })
  await page.mouse.wheel(0, -700)
  await expect.poll(() => gesture.evaluate((state) => state.finished)).toBe(true)
  await gesture.dispose()
  await expandAdvanced(page)
  const editorNode = await editor.elementHandle()
  const scrollerNode = await scroller.elementHandle()
  const reading = (element: Element) => {
    const viewport = element.getBoundingClientRect()
    const message = Array.from(element.querySelectorAll<HTMLElement>('[data-timeline-row="UserMessage"]')).find((row) => {
      const rect = row.getBoundingClientRect()
      return rect.top >= viewport.top && rect.bottom <= viewport.bottom
    })
    if (!message?.dataset.messageId) return
    return {
      height: element.clientHeight,
      scrollTop: element.scrollTop,
      fromBottom: element.scrollHeight - element.clientHeight - element.scrollTop,
      message: message.dataset.messageId,
      offset: message.getBoundingClientRect().top - viewport.top,
    }
  }
  // The virtualizer can measure newly mounted rows and adjust scrollTop after the first scrollend.
  let previous: ReturnType<typeof reading>
  await expect
    .poll(async () => {
      const current = await scroller.evaluate(reading)
      const stable =
        !!current &&
        current.fromBottom > 400 &&
        current.fromBottom === previous?.fromBottom &&
        current.height === previous.height &&
        current.scrollTop === previous.scrollTop &&
        current.message === previous.message &&
        current.offset === previous.offset
      previous = current
      return stable
    })
    .toBe(true)
  const position = await scroller.evaluate(reading)
  if (!position) throw new Error("No complete user message before opening Maestro")
  expect(position).toEqual(previous)

  const workspace = await openMaestro(page)
  await expect(workspace.getByRole("heading", { name: title, exact: true })).toBeVisible()
  const chat = page.locator('[data-session-layout="panel-row"]')
  await expect(chat).toHaveAttribute("inert", "")
  await expect(chat).toHaveAttribute("aria-hidden", "true")
  await expect(editor).toBeHidden()
  expect(await scroller.evaluate((element) => element.clientHeight)).toBe(position.height)
  await workspace.getByRole("tab", { name: "Work", exact: true }).focus()
  await page.keyboard.press("q")
  await expect(workspace.getByRole("tab", { name: "Work", exact: true })).toBeFocused()
  await expect(editor).toHaveText(draft)

  await workspace.getByRole("button", { name: "Back to chat", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/${sessionID}\\?keep=retained$`))
  await expect(editor).toBeFocused()
  await expect(editor).toHaveText(draft)
  expect(await editor.evaluate((element, original) => element === original, editorNode)).toBe(true)
  expect(await scroller.evaluate((element, original) => element === original, scrollerNode)).toBe(true)
  const restored = await scroller.evaluate(reading)
  if (!restored) throw new Error("No complete user message after returning to chat")
  expect(Math.abs(restored.scrollTop - position.scrollTop)).toBeLessThan(2)
  expect(restored.message).toBe(position.message)
  expect(Math.abs(restored.offset - position.offset)).toBeLessThan(2)
  await page.keyboard.insertText("!")
  await expect(editor).toHaveText(`${draft.slice(0, cursor)}!${draft.slice(cursor)}`)
})

test("an obscured chat does not fill history or seek an older hash; explicit history loading remains available", async ({
  page,
}) => {
  const olderRequests: string[] = []
  const transport = await installSseTransport(page, { server, retry: 20 })
  await setup(page, {
    pageMessages: (_, _limit, before) => (before ? { items: turn(1) } : { items: turn(2), cursor: "older" }),
    onMessages: (request) => {
      if (request.before && request.phase === "start") olderRequests.push(request.before)
    },
  })
  await page.goto(`${href(sessionID)}?view=maestro#message-msg_00002_user`)
  await transport.waitForConnection()
  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  await expect(workspace.getByRole("heading", { name: title, exact: true })).toBeVisible()
  await expect(workspace.getByRole("button", { name: "Load earlier messages", exact: true })).toBeEnabled()
  await transport.send({
    directory,
    payload: {
      type: "question.v2.asked",
      properties: {
        id: "question_maestro_hidden",
        sessionID,
        questions: [
          {
            header: "Continue",
            question: "Continue the recorded work?",
            options: [{ label: "Continue", description: "Continue this session" }],
          },
        ],
      },
    },
  })
  await expect(workspace.locator('[data-tone="warning"]')).toBeVisible()
  expect(olderRequests).toEqual([])
  const response = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/session/${sessionID}/message` &&
      new URL(response.url()).searchParams.has("cursor"),
  )
  await workspace.getByRole("button", { name: "Load earlier messages", exact: true }).click()
  await response
  await expect(workspace.getByRole("button", { name: "Load earlier messages", exact: true })).toHaveCount(0)
  expect(olderRequests).toEqual(["older"])
  await expect(page.locator('[data-session-layout="panel-row"]')).toHaveAttribute("inert", "")
  await expect(page).toHaveURL(new RegExp(`/${sessionID}\\?view=maestro#message-msg_00002_user$`))
})

test("a pending history response cannot retake a different conversation; Source uses the visible owner", async ({
  page,
}) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const otherMessages = governedMessages().map((message) => ({
    ...message,
    info: { ...message.info, sessionID: otherID },
    parts: message.parts.map((part) => ({ ...part, sessionID: otherID })),
  }))
  await setup(page, {
    pageMessages: (id, _limit, before) =>
      id === otherID ? { items: otherMessages } : before ? { items: turn(1) } : { items: turn(2), cursor: "older" },
    beforeMessagesResponse: ({ sessionID: id, before }) => (id === sessionID && before ? held : Promise.resolve()),
  })
  // Visit B first so its ordinary session tab is a real navigation target from A.
  await page.goto(href(otherID))
  await expectSessionTitle(page, otherTitle)
  await page.goto(`${href(sessionID)}?view=maestro`)
  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  await expect(workspace.getByRole("heading", { name: title, exact: true })).toBeVisible()
  const loading = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === `/api/session/${sessionID}/message` &&
      new URL(request.url()).searchParams.has("cursor"),
  )
  await workspace.getByRole("button", { name: "Load earlier messages", exact: true }).click()
  await loading
  await page.locator(`a[data-titlebar-tab-link][href="${href(otherID)}"]`).click()
  await expectSessionTitle(page, otherTitle)
  await expandAdvanced(page)
  const current = await openMaestro(page)
  await expect(current.getByRole("heading", { name: otherTitle, exact: true })).toBeVisible()
  const response = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/session/${sessionID}/message` &&
      new URL(response.url()).searchParams.has("cursor"),
  )
  release()
  await (await response).finished()
  await current.getByRole("tab", { name: "Plans & context", exact: true }).click()
  const plan = current.locator('[data-kind="plan"]')
  await expect(plan.getByText("Keep approval tied to the reviewed change", { exact: true })).toBeVisible()
  await plan
    .getByRole("button", { name: "Show in chat Keep approval tied to the reviewed change", exact: true })
    .click()
  await expect(page).toHaveURL(new RegExp(`/${otherID}#message-msg_user_1$`))
  await expectSessionTitle(page, otherTitle)
  await expect(page.locator("#message-msg_user_1")).toBeInViewport()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement
        return active?.id === "message-msg_user_1" || active?.matches("[data-scrollable]")
      }),
    )
    .toBe(true)
})

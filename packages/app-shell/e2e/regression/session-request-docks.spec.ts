import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Page } from "@playwright/test"
import { mockOrchestraServer } from "../utils/mock-server"
import { installSseTransport } from "../utils/sse-transport"
import { expectSessionTitle } from "../utils/waits"

const directory = "C:/Orchestra/RequestDocks"
const projectID = "proj_request_docks"
const sessionID = "ses_request_docks"
const title = "Request dock regression"

test("custom:false removes custom answers from rendering and keyboard navigation", async ({ page }) => {
  await mockServer(page, {
    questions: [
      {
        id: "question-restricted",
        sessionID,
        questions: [
          {
            header: "Restricted",
            question: "Choose a listed answer",
            custom: false,
            options: [
              { label: "First", description: "" },
              { label: "Last", description: "" },
            ],
          },
          {
            header: "Open",
            question: "Add your own answer",
            options: [{ label: "Listed", description: "" }],
          },
        ],
      },
    ],
  })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  const dock = page.locator('[data-component="session-question-dock"]')
  await expect(dock.getByRole("radio")).toHaveCount(2)
  await dock.getByRole("radio", { name: "First", exact: true }).focus()
  await page.keyboard.press("End")
  await expect(dock.getByRole("radio", { name: "Last", exact: true })).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(dock.getByRole("radio", { name: "Last", exact: true })).toBeFocused()
  await page.keyboard.press("Space")
  await expect(dock.getByRole("radio", { name: "Last", exact: true })).toBeChecked()
  await dock.getByRole("button", { name: "Next", exact: true }).click()
  await expect(dock.getByText("Add your own answer", { exact: true })).toBeVisible()
  await expect(dock.getByRole("radio")).toHaveCount(2)
  await dock.locator('[data-custom="true"]').click()
  await dock.locator("textarea").fill("Custom answer")
  const reply = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === `/api/session/${sessionID}/question/question-restricted/reply`,
  )
  await dock.getByRole("button", { name: "Submit", exact: true }).click()
  expect((await reply).postDataJSON()).toEqual({ answers: [["Last"], ["Custom answer"]] })
})

test("shows a pending question dock", async ({ page }) => {
  await mockServer(page, {
    questions: [
      {
        id: "question-request",
        sessionID,
        questions: [
          {
            header: "Implementation",
            question: "Which implementation should be used?",
            options: [
              { label: "Minimal", description: "Use the smallest correct change" },
              { label: "Extended", description: "Include additional behavior" },
            ],
          },
        ],
      },
    ],
  })

  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)

  const question = page.locator('[data-component="dock-prompt"][data-kind="question"]')
  await expect(question).toHaveCount(1)
  await expect(question).toBeVisible()
  await expect(question.getByText("Which implementation should be used?")).toBeVisible()
  await expect(question.getByRole("radio", { name: /Minimal/ })).toBeVisible()
  await expect(question.getByRole("radio", { name: /Extended/ })).toBeVisible()
  await expect(page.locator('[data-component="session-composer"]')).toHaveCount(0)

  const rejectRequests: string[] = []
  page.on("request", (request) => {
    if (request.method() !== "POST") return
    if (new URL(request.url()).pathname === `/api/session/${sessionID}/question/question-request/reject`)
      rejectRequests.push(request.url())
  })

  const minimize = question.getByRole("button", { name: "Minimize question", exact: true })
  await expect(minimize).toHaveCount(1)
  await minimize.click()
  await expect(question).toBeVisible()
  await expect(question.getByText("Which implementation should be used?")).toBeVisible()
  await expect(question.getByText("Select one answer")).toBeHidden()
  await expect(question.getByRole("radio", { name: /Minimal/ })).toBeHidden()
  await expect(question.getByRole("radio", { name: /Extended/ })).toBeHidden()
  await expect(question.getByRole("button", { name: "Dismiss" })).toBeVisible()
  await expect(question.getByRole("button", { name: "Submit" })).toBeVisible()
  await expect(page.locator('[data-component="question-minimized-dock"]')).toHaveCount(0)
  expect(rejectRequests).toEqual([])

  const restore = question.getByRole("button", { name: "Restore question", exact: true })
  await expect(restore).toHaveCount(1)
  await restore.click()
  await expect(question).toBeVisible()
  await expect(question.getByText("Which implementation should be used?")).toBeVisible()
  await expect(question.getByRole("radio", { name: /Minimal/ })).toBeVisible()
  expect(rejectRequests).toEqual([])

  await question.getByRole("radio", { name: /Minimal/ }).click()
  const reply = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === `/api/session/${sessionID}/question/question-request/reply`,
  )
  await question.getByRole("button", { name: "Submit" }).click()
  expect((await reply).postDataJSON()).toEqual({ answers: [["Minimal"]] })
})

test("shows a pending permission dock", async ({ page }) => {
  await mockServer(page, {
    permissions: [
      {
        id: "permission-request",
        sessionID,
        permission: "bash",
        patterns: ["git status", "git diff"],
        metadata: {},
        always: [],
      },
    ],
  })

  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)

  const permission = page.locator('[data-component="dock-prompt"][data-kind="permission"]')
  await expect(permission).toBeVisible()
  await expect(permission.getByText("git status")).toBeVisible()
  await expect(permission.getByText("git diff")).toBeVisible()
  await expect(permission.locator('[data-slot="permission-footer-actions"] button')).toHaveCount(2)
  // "Allow in project" is offered only when the request carries a scope to remember; this one has none.
  await expect(permission.getByRole("button", { name: "Deny" })).toBeVisible()
  await expect(page.locator('[data-component="session-composer"]')).toHaveCount(0)

  // Canonical model execution is a metadata read despite using POST; every other write remains observable.
  const reply = page.waitForRequest((request) =>
    request.method() === "POST" && new URL(request.url()).pathname !== "/api/model/execution")
  await permission.getByRole("button", { name: "Allow once" }).click()
  const request = await reply
  expect(new URL(request.url()).pathname).toBe(`/api/session/${sessionID}/permission/permission-request/reply`)
  expect(request.postDataJSON()).toEqual({ reply: "once" })
})

test("restores the draft caret before typing after a request dock closes", async ({ page }) => {
  const transport = await installSseTransport(page, {
    server: `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`,
    retry: 20,
  })
  await mockServer(page, { questions: [] })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await transport.waitForConnection()
  await expectSessionTitle(page, title)

  const editor = page.locator('[data-component="prompt-input"][contenteditable="true"]')
  const draft = "keep the caret at the end"
  await editor.fill(draft)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  for (let index = 0; index < 4; index++) await page.keyboard.press("ArrowLeft")
  const cursor = draft.length - 4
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
  await transport.send({
    directory,
    payload: {
      type: "question.v2.asked",
      properties: {
        id: "question-caret",
        sessionID,
        questions: [
          {
            header: "Continue",
            question: "Continue?",
            options: [{ label: "Yes", description: "Continue the session" }],
          },
        ],
        tool: { messageID: "message-caret", callID: "call-caret" },
      },
    },
  })
  const question = page.locator('[data-component="dock-prompt"][data-kind="question"]')
  await expect(question).toBeVisible()
  await expect(editor).toHaveCount(0)

  await transport.send({
    directory,
    payload: { type: "question.v2.rejected", properties: { sessionID, requestID: "question-caret" } },
  })
  await expect(question).toHaveCount(0)
  await expect(editor).toBeVisible()
  await page.keyboard.press("x")

  await expect(editor).toHaveText(`${draft.slice(0, cursor)}x${draft.slice(cursor)}`)
})

test("long question options stay inside a compact dock", async ({ page }, info) => {
  await page.setViewportSize({ width: 760, height: 780 })
  await mockServer(page, {
    questions: [{
      id: "question-compact",
      sessionID,
      questions: [{
        header: "Scope",
        question: "Select the exact scope",
        custom: false,
        options: [
          { label: "LongScope".repeat(16), description: "Describe the full scope without clipping or displacing controls." },
          { label: "Short scope", description: "Keep the other option reachable." },
        ],
      }],
    }],
  })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  const dock = page.locator('[data-component="dock-prompt"][data-kind="question"]')
  const option = dock.getByRole("radio", { name: /^LongScope/ })
  await expect(option).toBeVisible()
  const overflow = await option.evaluate((element) => ({
    option: element.scrollWidth - element.clientWidth,
    panel: element.closest('[data-component="dock-prompt"]')!.scrollWidth - element.closest('[data-component="dock-prompt"]')!.clientWidth,
  }))
  expect(overflow.option).toBeLessThanOrEqual(1)
  expect(overflow.panel).toBeLessThanOrEqual(1)
  await option.focus()
  await page.keyboard.press("Space")
  await expect(option).toBeChecked()
  await expect(dock.getByRole("button", { name: "Submit" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("question-compact.png"), animations: "disabled" })
})

async function mockServer(
  page: Page,
  requests: {
    permissions?: unknown[] | (() => unknown[])
    questions?: unknown[] | (() => unknown[])
  },
) {
  await mockOrchestraServer(page, {
    directory,
    project: {
      id: projectID,
      worktree: directory,
      vcs: "git",
      name: "request-docks",
      time: { created: 1700000000000, updated: 1700000000000 },
      sandboxes: [],
    },
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: {
            "claude-opus-4-6": {
              id: "claude-opus-4-6",
              name: "Claude Opus 4.6",
              limit: { context: 200_000 },
            },
          },
        },
      ],
      connected: ["opencode"],
      default: { providerID: "opencode", modelID: "claude-opus-4-6" },
    },
    sessions: [
      {
        id: sessionID,
        slug: "request-docks",
        projectID,
        directory,
        title,
        version: "dev",
        time: { created: 1700000000000, updated: 1700000000000 },
      },
    ],
    pageMessages: () => ({ items: [] }),
    permissions: requests.permissions,
    questions: requests.questions,
  })
  await page.addInitScript(() => {
    localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
  })
}

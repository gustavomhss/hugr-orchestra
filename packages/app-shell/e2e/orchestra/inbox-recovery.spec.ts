import { expect, test, type Page } from "@playwright/test"
import { setupInboxRecovery, replyItem } from "./inbox-recovery.fixture"
import { boardFixture, json } from "./visual-finish.fixture"

test.use({ viewport: { width: 1440, height: 960 }, serviceWorkers: "block" })

test("audit: saved Inbox drafts survive chapter navigation and reload without sending", async ({ page }) => {
  const state = await setupInboxRecovery(page)
  await page.goto("/orchestra/inbox")
  await page.getByRole("button", { name: "Reply", exact: true }).click()
  const draft = "A saved reply with accents: ação.\nSecond line stays intact."
  await page.getByRole("textbox", { name: "Your reply", exact: true }).fill(draft)
  await page.getByRole("button", { name: "Save draft", exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: "Draft saved on this Orchestra server" })).toBeVisible()
  await expect(page.getByRole("combobox", { name: "Attention filter" })).toHaveValue("drafts")
  await expect(page.locator(".inbox-row")).toContainText("Draft")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Project Board", exact: true }).click()
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Inbox", exact: true }).click()
  await expect(page.getByRole("combobox", { name: "Attention filter" })).toHaveValue("drafts")
  await page.getByRole("button", { name: "Continue draft", exact: true }).click()
  await expect(page.getByRole("textbox", { name: "Your reply", exact: true })).toHaveValue(draft)
  await page.reload()
  await page.getByRole("combobox", { name: "Attention filter" }).selectOption("drafts")
  await page.getByRole("button", { name: "Continue draft", exact: true }).click()
  await expect(page.getByRole("textbox", { name: "Your reply", exact: true })).toHaveValue(draft)
  expect(state.writes).toEqual([{ path: "/api/inbox/draft", body: { id: replyItem.id, text: draft } }])
  await page.screenshot({ path: test.info().outputPath("restored-draft.png"), animations: "disabled" })
})

test("audit: refresh updates clean drafts, preserves local edits and marks only acknowledged saves clean", async ({ page }) => {
  const state = await setupInboxRecovery(page, [{ ...replyItem, draft: "Saved first version" }])
  await page.goto("/orchestra/inbox")
  await page.getByRole("button", { name: "Continue draft", exact: true }).click()
  const reply = page.getByRole("textbox", { name: "Your reply", exact: true })
  const refresh = page.getByRole("button", { name: "Refresh inbox", exact: true })
  await expect(reply).toHaveValue("Saved first version")
  state.items = [{ ...replyItem, draft: "Updated in another window" }]
  await refresh.click()
  await expect(reply).toHaveValue("Updated in another window")
  await reply.fill("My unsaved revision")
  state.items = [{ ...replyItem, draft: "Another remote revision" }]
  await refresh.click()
  await expect(refresh).toBeEnabled()
  await expect(reply).toHaveValue("My unsaved revision")

  const failure = { active: true }
  await page.route((url) => url.pathname === "/api/inbox/draft", (route) => {
    if (route.request().method() !== "POST" || !failure.active) return route.fallback()
    return route.fulfill({ status: 503, json: { message: "Draft storage unavailable" } })
  })
  await page.getByRole("button", { name: "Save draft", exact: true }).click()
  await expect(page.getByRole("alert")).toContainText("Your text is still here")
  await expect(reply).toHaveValue("My unsaved revision")
  state.items = [{ ...replyItem, draft: "Remote revision after failure" }]
  await refresh.click()
  await expect(refresh).toBeEnabled()
  await expect(reply).toHaveValue("My unsaved revision")

  failure.active = false
  await page.getByRole("button", { name: "Save draft", exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: "Draft saved on this Orchestra server" })).toBeVisible()
  await expect(refresh).toBeEnabled()
  await page.getByRole("button", { name: "Continue draft", exact: true }).click()
  await expect(reply).toHaveValue("My unsaved revision")
  state.items = [{ ...replyItem, draft: "New saved version after acknowledgement" }]
  await refresh.click()
  await expect(reply).toHaveValue("New saved version after acknowledgement")
  await page.getByRole("combobox", { name: "Attention filter" }).selectOption("all")
  state.items = [{ ...replyItem }]
  await refresh.click()
  await expect(reply).toHaveValue("")
  expect(state.writes).toEqual([{ path: "/api/inbox/draft", body: { id: replyItem.id, text: "My unsaved revision" } }])
})

test("audit: Inbox opens the exact Board decision, survives reload and restores its return context", async ({ page }) => {
  await setupInboxRecovery(page, [{
    ...replyItem, id: "in_board", source: "board", actor: "LCH", snippet: "Target decision",
    externalId: "question:ask_target", threadId: "ask_target", reply: false,
    deepLink: "/orchestra/board?project=LCH&question=ask_target",
  }])
  const state = await setupBoardRecovery(page)
  await page.goto("/orchestra/inbox")
  const search = page.getByRole("searchbox", { name: "Search people or messages" })
  await search.fill("Target")
  await page.locator(".inbox-row").click()
  await page.getByRole("link", { name: "Open decision", exact: true }).last().click()
  await expect(page).toHaveURL(/project=LCH&question=ask_target/)
  const target = page.locator('[data-question="ask_target"]')
  await expect(target).toHaveAttribute("data-open", "true")
  await expect(page.locator('[data-question="ask_first"]')).toHaveAttribute("data-open", "false")
  await page.reload()
  await expect(target).toHaveAttribute("data-open", "true")
  await page.getByRole("link", { name: "Back to Inbox", exact: true }).click()
  // Reload resets window memory, so establish the return context once more before checking browser Back.
  await search.fill("Target")
  await page.locator(".inbox-row").click()
  await page.getByRole("link", { name: "Open decision", exact: true }).last().click()
  await expect(target).toHaveAttribute("data-open", "true")
  await page.goBack()
  await expect(search).toHaveValue("Target")
  await expect(page.locator(".inbox-row")).toHaveAttribute("aria-current", "true")
  state.snapshot.questions = state.snapshot.questions.filter((question) => question.id !== "ask_target")
  await page.goto("/orchestra/board?project=LCH&question=ask_target")
  await expect(page.getByRole("alert")).toContainText("This decision or delivery is no longer available")
  await expect(page.getByRole("button", { name: "Open board", exact: true })).toBeVisible()
})

test("audit: Inbox approval opens its delivery even when another repository is selected", async ({ page }) => {
  await setupInboxRecovery(page, [{
    ...replyItem, id: "in_delivery", source: "board", actor: "LCH-5", snippet: "Review delivery five",
    externalId: "approval:iss_5", threadId: "iss_5", reply: false,
    deepLink: "/orchestra/board?project=LCH&issue=iss_5",
  }])
  const state = await setupBoardRecovery(page)
  await page.goto("/orchestra/inbox")
  await page.getByRole("link", { name: "Review deliverable", exact: true }).last().click()
  await expect(page).toHaveURL(/project=LCH&issue=iss_5/)
  await expect(page.locator(".board-full")).toContainText("LCH-5")
  await expect(page.locator(".board-full")).toContainText("Issue 5")
  await page.reload()
  await expect(page.locator(".board-full")).toContainText("LCH-5")
  for (const variant of [
    { stage: "review", hold: false, auto: false, archived: false },
    { stage: "intake", hold: false, auto: true, archived: false },
    { stage: "review", hold: true, auto: false, archived: true },
  ]) {
    state.snapshot.issues = state.snapshot.issues.map((issue) => issue.id === "iss_5" ? {
      ...issue, stage: variant.stage, holdBeforeMerge: variant.hold,
    } : issue)
    state.snapshot.project = {
      ...state.snapshot.project, autoAcceptIntake: variant.auto, status: variant.archived ? "archived" : "active",
    }
    await page.reload()
    await expect(page.locator(".board-link-context").getByRole("status")).toContainText("This item is no longer awaiting your decision")
    await expect(page.locator(".board-full")).toContainText("LCH-5")
  }
})

test("audit: retrying an unavailable Inbox target reopens that exact decision", async ({ page }) => {
  await setupInboxRecovery(page)
  const state = await setupBoardRecovery(page)
  state.failedProject = "LCH"
  await page.goto("/orchestra/board?project=LCH&question=ask_target")
  const context = page.locator(".board-link-context")
  await expect(context.getByRole("alert")).toContainText("Could not open this item")
  state.failedProject = ""
  await context.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(page.locator('[data-question="ask_target"]')).toHaveAttribute("data-open", "true")
  await expect(page.locator('[data-question="ask_first"]')).toHaveAttribute("data-open", "false")
  await expect(context.getByRole("alert")).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath("restored-board-target.png"), animations: "disabled" })
})

test("audit: Needs you does not announce zero during loading or a partial project failure", async ({ page }) => {
  await setupInboxRecovery(page)
  const state = await setupBoardRecovery(page)
  const gate = Promise.withResolvers<void>()
  state.snapshotGate = gate.promise
  state.failedProject = "ALT"
  await page.goto("/orchestra/board")
  await page.getByRole("button", { name: /^Needs you/ }).click()
  const inbox = page.locator(".board-inbox")
  await expect(inbox.locator(".board-sub")).toHaveText("Checking questions across projects…")
  await expect(inbox).not.toContainText("0 open")
  await expect(inbox).not.toContainText("Nothing waits on you")
  gate.resolve()
  await expect(inbox.locator(".board-ask-count")).toHaveText("Incomplete count")
  await expect(inbox.locator('[data-question="ask_target"]')).toBeVisible()
  await expect(inbox).not.toContainText("You are caught up")
  state.failedProject = ""
  await inbox.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(inbox.locator(".board-ask-count")).toHaveText("2 open")
})

test("audit: Needs you preserves answered history and offers retry when activity refresh fails", async ({ page }) => {
  await setupInboxRecovery(page)
  const state = await setupBoardRecovery(page)
  await page.goto("/orchestra/board")
  await page.getByRole("button", { name: /^Needs you/ }).click()
  const history = page.locator(".board-inbox-done")
  await expect(history).toContainText("Answered 1 this week")
  await history.locator("summary").click()
  await expect(history).toContainText("Previous decision?")
  state.failedHistory = "LCH"
  await page.locator('[data-question="ask_first"]').getByRole("button", { name: /Proceed/ }).click()
  const error = page.locator(".board-inbox").getByRole("alert")
  await expect(error).toContainText("Could not refresh all answered questions")
  await expect(history).toContainText("Previous decision?")
  state.failedHistory = ""
  const gate = Promise.withResolvers<void>()
  state.historyGate = gate.promise
  state.reads.length = 0
  await error.getByRole("button", { name: "Retry", exact: true }).click()
  await expect.poll(() => state.reads).toEqual(["/api/board/LCH/activity"])
  await expect(page.locator(".board-ask-count")).toHaveText("2 open")
  await expect(history).toContainText("Previous decision?")
  gate.resolve()
  await expect(error).toHaveCount(0)
  expect(state.reads).toEqual(["/api/board/LCH/activity"])
  await expect(history).toContainText("Previous decision?")
})

test("audit: reordering projects cannot erase a retained question when its snapshot fails", async ({ page }) => {
  await setupInboxRecovery(page)
  const state = await setupBoardRecovery(page)
  await page.goto("/orchestra/board")
  await page.getByRole("button", { name: /^Needs you/ }).click()
  const inbox = page.locator(".board-inbox")
  await expect(inbox.locator(".board-ask-count")).toHaveText("2 open")
  state.failedProject = "LCH"
  state.reverseList = true
  await inbox.locator('[data-question="ask_first"]').getByRole("button", { name: /Proceed/ }).click()
  await expect(inbox.locator(".board-ask-count")).toHaveText("Incomplete count")
  await expect(inbox.locator('[data-question="ask_target"]')).toContainText("Target decision")
  await expect(inbox.locator('[data-question="ask_first"]')).toContainText("First decision")
  state.failedProject = ""
  await inbox.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(inbox.locator(".board-ask-count")).toHaveText("2 open")
})

test("audit: a failed project list stays unknown until a successful read confirms zero questions", async ({ page }) => {
  await setupInboxRecovery(page)
  const state = await setupBoardRecovery(page)
  await page.goto("/orchestra/board")
  const open = page.getByRole("button", { name: /^Needs you/ })
  await expect(open).toBeVisible()
  state.failedList = true
  await open.click()
  const inbox = page.locator(".board-inbox")
  await expect(inbox.getByRole("alert")).toBeVisible()
  await expect(inbox.locator(".board-ask-count")).toHaveText("Incomplete count")
  await expect(inbox).not.toContainText("Nothing waits on you")
  await expect(inbox).not.toContainText("You are caught up")
  state.failedList = false
  state.snapshot.questions = []
  await inbox.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(inbox.getByRole("alert")).toHaveCount(0)
  await expect(inbox.locator(".board-ask-count")).toHaveText("0 open")
  await expect(inbox.locator(".board-sub")).toHaveText("Nothing waits on you")
  await expect(inbox).toContainText("You are caught up")
})

test("audit: an unread answered history remains explicit and retries only its failed project", async ({ page }) => {
  await setupInboxRecovery(page)
  const state = await setupBoardRecovery(page)
  state.failedHistory = "LCH"
  await page.goto("/orchestra/board")
  await page.getByRole("button", { name: /^Needs you/ }).click()
  const inbox = page.locator(".board-inbox")
  const error = inbox.getByRole("alert")
  await expect(error).toContainText("Could not refresh all answered questions")
  await expect(inbox.locator(".board-ask-count")).toHaveText("2 open")
  await expect(inbox.locator(".board-inbox-done")).toHaveCount(0)
  state.failedHistory = ""
  state.reads.length = 0
  await error.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(error).toHaveCount(0)
  await expect(inbox.locator(".board-inbox-done")).toContainText("Answered 1 this week")
  expect(state.reads).toEqual(["/api/board/LCH/activity"])
})

test("audit: failed answer labels retry only their issue without rereading acknowledged activity", async ({ page }) => {
  await setupInboxRecovery(page)
  const state = await setupBoardRecovery(page)
  state.historyIssue = 5
  state.failedIssue = 5
  await page.goto("/orchestra/board")
  await page.getByRole("button", { name: /^Needs you/ }).click()
  const inbox = page.locator(".board-inbox")
  const error = inbox.getByRole("alert")
  const history = inbox.locator(".board-inbox-done")
  await expect(error).toContainText("Could not refresh all answered questions")
  await expect(history).toContainText("Answered 1 this week")
  await history.locator("summary").click()
  await expect(history).toContainText("Previous decision?")
  state.failedIssue = 0
  state.reads.length = 0
  await error.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(error).toHaveCount(0)
  await expect(history).toContainText("Proceed")
  await expect(history.locator("summary")).toBeFocused()
  expect(state.reads).toEqual(["/api/board/LCH/issue/5"])
})

async function setupBoardRecovery(page: Page) {
  const base = boardFixture()
  const now = Date.now()
  const question = (id: string, text: string, time: number) => ({
    id, issue: null, epic: null, text,
    options: [{ id: "yes", label: "Proceed", consequence: "Continue the plan" }, { id: "no", label: "Wait", consequence: "Keep pending" }],
    recommended: "yes", costOfWaiting: null, blocking: true, status: "open", answerOption: null,
    answerText: null, answeredAt: null, timeCreated: time,
  })
  const state = {
    snapshot: {
      ...base.snapshot,
      issues: base.snapshot.issues.map((issue) => issue.number === 5 ? { ...issue, stage: "review", holdBeforeMerge: true } : issue),
      questions: [question("ask_first", "First decision", now - 60_000), question("ask_target", "Target decision", now)],
    },
    snapshotGate: undefined as Promise<void> | undefined,
    failedProject: "",
    failedList: false,
    reverseList: false,
    failedHistory: "",
    historyIssue: null as number | null,
    failedIssue: 0,
    historyGate: undefined as Promise<void> | undefined,
    reads: [] as string[],
  }
  const history = [
    { id: "activity_ask", issue: null, actor: "maestro", action: "question.ask", reason: null, before: null, after: { id: "ask_previous", text: "Previous decision?" }, undoes: null, undoneBy: null, timeCreated: now - 120_000 },
    { id: "activity_answer", issue: null, actor: "owner", action: "question.answer", reason: null, before: null, after: { id: "ask_previous", answer_option: "yes" }, undoes: null, undoneBy: null, timeCreated: now - 90_000 },
  ]
  await page.route("**/api/board**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === "GET") state.reads.push(path)
    if (path === "/api/board" && state.failedList) return json(route, { message: "Projects unavailable" }, 500)
    if (path === "/api/board") {
      const listed = [
        { ...base.listed[0], openQuestions: 2 },
        { ...base.listed[0], project: { ...base.snapshot.project, id: "prj_ALT", key: "ALT", name: "Other project" }, openQuestions: 0 },
      ]
      return json(route, state.reverseList ? listed.reverse() : listed)
    }
    if (/\/question\/[^/]+\/answer$/.test(path)) return json(route, {})
    if (path.endsWith("/activity")) {
      await state.historyGate
      return path === `/api/board/${state.failedHistory}/activity`
        ? json(route, { message: "History unavailable" }, 500)
        : json(route, path.includes("/LCH/") ? history.map((entry) => ({ ...entry, issue: state.historyIssue })) : [])
    }
    if (path.endsWith("/spend")) return json(route, base.report)
    if (path.endsWith("/decisions")) return json(route, [])
    if (/\/issue\/\d+$/.test(path)) {
      const number = Number(path.split("/").at(-1))
      if (number === state.failedIssue) return json(route, { message: "Answer labels unavailable" }, 500)
      const issue = state.snapshot.issues.find((item) => item.number === number)
      return json(route, { issue, questions: state.historyIssue === number ? [question("ask_previous", "Previous decision?", now - 120_000)] : [], notes: [], attachments: [], activity: [], dependencies: { dependsOn: [], blocks: [] }, trail: { state: "none", branch: null } })
    }
    if (/^\/api\/board\/[^/]+$/.test(path)) {
      await state.snapshotGate
      const key = path.split("/").at(-1)
      if (key === state.failedProject) return json(route, { message: "Project unavailable" }, 500)
      return json(route, key === "LCH" ? state.snapshot : { ...state.snapshot, project: { ...state.snapshot.project, key: "ALT" }, questions: [] })
    }
    return json(route, { message: "Optional data unavailable" }, 404)
  })
  return state
}

import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test } from "@playwright/test"
import { build, config, created, maestro, server, sessionID, setupGovernance, title, workMessages } from "./governance.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })
test.describe.configure({ retries: 0 })

const href = `/server/${base64Encode(server)}/session/${sessionID}?view=maestro`

test("Maestro exposes the first transcript read failure and an actionable retry", async ({ page }) => {
  const failures: { url: string; status: number }[] = []
  const response = { fail: true }
  await setupGovernance(page, {
    agents: [build, maestro],
    config,
    messages: workMessages(),
  })
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (!response.fail || url.origin !== server || url.pathname !== `/api/session/${sessionID}/message`)
      return route.fallback()
    failures.push({ url: url.toString(), status: 500 })
    return route.fulfill({
      status: 500,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ name: "UnknownError", data: { message: "Adversarial transcript read failure" } }),
    })
  })
  await page.goto(href)
  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  await expect(workspace.getByRole("heading", { name: title, exact: true })).toBeVisible()
  await expect(workspace.getByText("This session could not be loaded", { exact: true })).toBeVisible()
  const observation = {
    failures,
    workspaceText: await workspace.innerText(),
    visibleRetryButtons: await page.getByRole("button", { name: "Retry", exact: true }).count(),
    totalRetryButtons: await page.getByRole("button", { name: "Retry", exact: true, includeHidden: true }).count(),
    chatHidden: await page.locator('[data-session-layout="panel-row"]').getAttribute("aria-hidden"),
  }
  await test.info().attach("maestro-initial-load-failure-observation", {
    body: JSON.stringify(observation, null, 2),
    contentType: "application/json",
  })
  await page.screenshot({ path: test.info().outputPath("maestro-initial-load-failure.png") })
  const retry = workspace.getByRole("button", { name: "Retry", exact: true })
  await expect(retry).toBeVisible()
  response.fail = false
  await retry.click()
  await expect(workspace.getByRole("navigation", { name: "Work in this conversation", exact: true })).toBeVisible()
  await expect(workspace.getByRole("button", { name: /^Map the decision sources/ })).toBeVisible()
  await expect(retry).toHaveCount(0)
  await workspace.getByRole("button", { name: "Back to chat", exact: true }).click()
  await expect(workspace).toHaveCount(0)
  await expect(page.getByText("This session could not be loaded", { exact: true })).toHaveCount(0)
})

test("Maestro retains the selected record and open reading details across view tabs", async ({ page }) => {
  await setupGovernance(page, {
    agents: [build, maestro, { ...build, name: "backend", mode: "subagent" }],
    config,
    messages: workMessages(),
    sessionStatus: { ses_work_running: { type: "busy" } },
  })
  await page.goto(href)
  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  const work = workspace.getByRole("tab", { name: "Work", exact: true })
  const list = workspace.getByRole("navigation", { name: "Work in this conversation", exact: true })
  await expect(work).toHaveAttribute("aria-selected", "true")
  await expect(workspace.getByRole("heading", { name: "Review approval binding", exact: true })).toBeVisible()
  const selected = list.getByRole("button", { name: /^Map the decision sources/ })
  await selected.click()
  await expect(selected).toHaveAttribute("aria-pressed", "true")
  await expect(workspace.getByRole("heading", { name: "Map the decision sources", exact: true })).toBeVisible()
  await workspace.getByText("Record details", { exact: true }).click()
  await expect(workspace.getByText("ses_work_done", { exact: true })).toBeVisible()
  const before = {
    selected: await list.locator('[aria-pressed="true"]').innerText(),
    visibleChild: await workspace.getByText("ses_work_done", { exact: true }).isVisible(),
  }
  await workspace.getByRole("tab", { name: "Reviews", exact: true }).click()
  await expect(workspace.getByRole("tabpanel", { name: "Reviews", exact: true })).toBeVisible()
  await expect(workspace.getByRole("tabpanel", { name: "Reviews", exact: true }).locator(".orchestra-governance-record")).toHaveCount(1)
  await work.click()
  await expect(work).toHaveAttribute("aria-selected", "true")
  await expect(list.getByRole("button", { name: /^Map the decision sources/ })).toBeVisible()
  const after = {
    selected: await list.locator('[aria-pressed="true"]').innerText(),
    visibleChild: await workspace.getByText("ses_work_done", { exact: true }).isVisible(),
    reader: await workspace.getByRole("tabpanel", { name: "Work", exact: true }).innerText(),
  }
  await test.info().attach("maestro-tab-retention-observation", {
    body: JSON.stringify({ before, after }, null, 2),
    contentType: "application/json",
  })
  await page.screenshot({ path: test.info().outputPath("maestro-tab-retention.png") })
  await expect(selected).toHaveAttribute("aria-pressed", "true")
  await expect(workspace.getByText("ses_work_done", { exact: true })).toBeVisible()
})

test("retained output keeps supported links actionable and unsupported targets readable", async ({ page }) => {
  const output = "[Source file](src/main.ts)\n\n[Details section](#details)\n\n[External reference](https://example.org/reference)\n\n## Details\n\nRetained evidence."
  const messages = workMessages().map((item) => ({
    ...item,
    parts: item.parts.map((part) => part.id === "prt_work_done" && "state" in part
      ? {
          ...part,
          state: {
            ...part.state,
            output,
            metadata: {
              sessionID: "ses_work_done",
              sessionId: "ses_work_done",
              parentSessionId: sessionID,
              agent: "backend",
              agentId: "backend",
              title: "Map the decision sources",
              text: output,
            },
          },
        }
      : part),
  }))
  await setupGovernance(page, { agents: [build, maestro], config, messages })
  await page.goto(href)
  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  await workspace.getByRole("button", { name: /^Map the decision sources/ }).click()
  await expect(workspace.getByRole("heading", { name: "Map the decision sources", exact: true })).toBeVisible()
  await expect(workspace.getByText("Source file", { exact: true })).toBeVisible()
  await expect(workspace.getByText("Details section", { exact: true })).toBeVisible()
  await expect(workspace.getByRole("link", { name: "Source file", exact: true })).toHaveCount(0)
  await expect(workspace.getByRole("link", { name: "Details section", exact: true })).toHaveCount(0)
  await expect(workspace.getByRole("link", { name: "External reference", exact: true })).toHaveAttribute("href", "https://example.org/reference")
  await expect(page).toHaveURL(href)
})

test("an interrupted shell is not presented as running after the session becomes idle", async ({ page }) => {
  const messages = workMessages().map((item, index) => index === 1
    ? {
        ...item,
        parts: [
          ...item.parts,
          {
            id: "prt_interrupted_shell",
            sessionID,
            messageID: "msg_maestro_1",
            type: "tool",
            callID: "call_interrupted_shell",
            tool: "bash",
            state: {
              status: "running",
              input: { command: "git status", description: "Recover interrupted command" },
              metadata: {},
              time: { start: created + 10_000 },
            },
          },
        ],
      }
    : item)
  await setupGovernance(page, {
    agents: [build, maestro],
    config,
    messages,
    sessionStatus: { [sessionID]: { type: "idle" } },
  })
  await page.goto(href)
  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  const work = workspace.getByRole("navigation", { name: "Work in this conversation", exact: true })
  // V2 running calls retain their tool name; they do not expose a separate title.
  const command = work.getByRole("button", { name: /^bash\b/ })
  await expect(command).toHaveCount(1)
  await expect(command).toContainText("Interrupted")
  await expect(command).not.toContainText("Running")
  await command.click()
  const result = workspace.getByRole("region", { name: "bash", exact: true })
  await expect(result.getByRole("heading", { name: "bash", exact: true })).toBeVisible()
  await expect(result.getByText("Interrupted", { exact: true })).toBeVisible()
  await expect(result.getByText("Running", { exact: true })).toHaveCount(0)
})

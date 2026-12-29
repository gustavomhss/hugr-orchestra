import { expect, test, type Page } from "@playwright/test"
import { setupCompactNavigation } from "./compact-navigation.fixture"

const start = (page: Page) => page.locator('[data-component="home-start"][data-step="session"]')
const directory = "/work/compact-navigation"
const provider = {
  all: [{ id: "openai", name: "OpenAI", models: { example: { id: "example", name: "Example" } } }],
  connected: ["openai"],
  default: { openai: "example" },
}

test("Home offers provider setup above the metrics for a project without models", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await setupCompactNavigation(page, { selected: true })
  await page.goto("/")
  const card = start(page)
  await expect(card.getByRole("status")).toHaveText("No connected models are available in this project.")
  const providers = card.getByRole("button", { name: "Open Providers", exact: true })
  await expect(providers).toBeInViewport({ ratio: 1 })
  await expect(providers).toHaveClass(/\bprimary\b/)
  await expect(card.getByRole("button", { name: "Start a session" })).toBeEnabled()
  await providers.click()
  await expect(page).toHaveURL(/\/orchestra\/providers$/)
  await expect(page.locator('[data-component="orchestra-chapter"][data-chapter="providers"]')).toBeVisible()
})

test("Home checks Maestro in the selected folder and opens a draft there without sending a prompt", async ({ page }) => {
  await setupCompactNavigation(page, { selected: true, provider })
  const writes: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (request.method() === "POST" && path.startsWith("/api/session")) writes.push(path)
  })
  const assessment = page.waitForRequest((request) =>
    request.method() === "POST" && new URL(request.url()).pathname === "/api/model/execution" &&
    request.postDataJSON().context.agentID === "maestro",
  )
  await page.goto("/")
  const request = await assessment
  expect(new URL(request.url()).searchParams.get("location[directory]")).toBe(directory)
  expect(request.postDataJSON()).toEqual({ context: { type: "draft", agentID: "maestro" } })
  const session = start(page).getByRole("button", { name: "Start a session", exact: true })
  await expect(session).toHaveClass(/\bprimary\b/)
  await session.click()
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  await expect(page.getByRole("textbox", { name: "Prompt", exact: true })).toBeEditable()
  const draftID = new URL(page.url()).searchParams.get("draftId")
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("orchestra.window.browser.dat:tabs") ?? "[]")))
    .toContainEqual(expect.objectContaining({ type: "draft", draftID, server: "http://127.0.0.1:4096", directory }))
  expect(writes).toEqual([])
})

test("Home rejects another project's model assessment and retries in the selected project", async ({ page }) => {
  await setupCompactNavigation(page, { selected: true, provider })
  // A concurrent background assessment must not turn the fixture green before Retry is actually clicked.
  await page.addInitScript(() => {
    document.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return
      const button = event.target.closest('[data-component="home-start"][data-step="session"] button')
      if (button?.textContent?.trim() === "Retry") document.documentElement.dataset.homeRetryClicked = "true"
    }, true)
  })
  const accepted: { directory: string | null; body: unknown }[] = []
  await page.route((url) => url.pathname === "/api/model/execution", async (route) => {
    const request = route.request()
    if (request.method() !== "POST") return route.fallback()
    const clicked = await request.frame().evaluate(() => document.documentElement.dataset.homeRetryClicked === "true")
    if (clicked) {
      accepted.push({ directory: new URL(request.url()).searchParams.get("location[directory]"), body: request.postDataJSON() })
      return route.fallback()
    }
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { location: { directory: "/other", project: { id: "other", directory: "/other" } }, data: { models: [] } },
    })
  })
  await page.goto("/")
  const card = start(page)
  await expect(card.getByRole("status")).toHaveText("Connected models could not be loaded. Try again.")
  await expect(card.getByRole("button", { name: "Start a session" })).toBeEnabled()
  await card.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(page.locator("html")).toHaveAttribute("data-home-retry-clicked", "true")
  await expect(card.getByRole("button", { name: "Start a session" })).toHaveClass(/\bprimary\b/)
  expect(accepted).toContainEqual({ directory, body: { context: { type: "draft", agentID: "maestro" } } })
  await expect(card.getByRole("button", { name: "Retry" })).toHaveCount(0)
})

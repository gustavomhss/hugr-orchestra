import { expect, test } from "@playwright/test"
import { project } from "../performance/timeline-stability/fixture"
import { setupInteraction, todos } from "./interaction-polish.fixture"

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" })
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
})

for (const direction of ["ltr", "rtl"] as const) {
  test(`review and file-tree separators keep their panels and reset reachable in ${direction}`, async ({ page }) => {
    const { directory } = await setupInteraction(page, { fileTree: true })
    // Review intentionally hides its file list when there are no changes. Supply one before opening it.
    await page.route(
      (url) => url.pathname === "/api/vcs/diff",
      (route) =>
        route.fulfill({
          json: {
            location: { directory, project: { id: project().id, directory } },
            data: [
              {
                file: "review-resize.ts",
                additions: 1,
                deletions: 1,
                status: "modified",
                patch: "diff --git a/review-resize.ts b/review-resize.ts\n--- a/review-resize.ts\n+++ b/review-resize.ts\n@@ -1 +1 @@\n-export const value = 'before'\n+export const value = 'after'\n",
              },
            ],
          },
        }),
    )
    await page.getByRole("button", { name: "Toggle review", exact: true }).click()
    await page.locator("html").evaluate((element, value) => element.setAttribute("dir", value), direction)
    const panel = page.locator("#review-panel")
    await panel.getByRole("tab", { name: "Review 1", exact: true }).click()
    // The compact rail stacks its file list and has no horizontal resize handle.
    await page.getByRole("separator", { name: "Session", exact: true }).press("Home")
    await expect(panel.locator('[data-component="orchestra-review"]')).not.toHaveAttribute("data-compact")
    await expect(panel.getByRole("button", { name: "review-resize.ts", exact: true })).toBeVisible()
    const review = panel.locator('[data-slot="session-review-v2-sidebar-resize"]').getByRole("separator")
    await expect(review).toBeVisible()
    await expect(review).toHaveAccessibleName(/.+/)
    await expect(review).toHaveAttribute("aria-orientation", "vertical")
    const sidebar = page.locator(`[id="${await review.getAttribute("aria-controls")}"]`)
    await review.focus()
    await review.press("Home")
    await expect(review).toHaveAttribute("aria-valuenow", "200")
    await expect(sidebar).toHaveCSS("width", "200px")
    await review.press(direction === "ltr" ? "Shift+ArrowRight" : "Shift+ArrowLeft")
    await expect(review).toHaveAttribute("aria-valuenow", "248")
    await expect(sidebar).toHaveCSS("width", "248px")
    await review.press("End")
    await expect(review).toHaveAttribute("aria-valuenow", "480")
    await review.press("Enter")
    await expect(review).toHaveAttribute("aria-valuenow", "240")
    await expect(sidebar).toHaveCSS("width", "240px")
    await expect(review).toBeFocused()

    await page.keyboard.press("Control+\\")
    const files = page.getByRole("separator", { name: "All files", exact: true })
    await expect(files).toHaveAttribute("aria-orientation", "vertical")
    const tree = page.locator(`[id="${await files.getAttribute("aria-controls")}"]`)
    await files.focus()
    await files.press("Home")
    await expect(files).toHaveAttribute("aria-valuenow", "240")
    await expect(tree).toHaveCSS("width", "240px")
    await files.press(direction === "ltr" ? "ArrowLeft" : "ArrowRight")
    await expect(files).toHaveAttribute("aria-valuenow", "256")
    await expect(tree).toHaveCSS("width", "256px")
    await files.press("End")
    await expect(files).toHaveAttribute("aria-valuenow", "480")
    await expect(tree).toHaveCSS("width", "480px")
  })

  test(`session separator supports keyboard limits and pointer cancellation in ${direction}`, async ({ page }) => {
    await setupInteraction(page)
    await page.getByRole("button", { name: "Toggle review", exact: true }).click()
    await page.locator("html").evaluate((element, value) => element.setAttribute("dir", value), direction)
    const separator = page.getByRole("separator", { name: "Session", exact: true })
    await expect(separator).toBeVisible()
    await separator.focus()
    await expect(separator).toBeFocused()
    await expect(separator).toHaveAttribute("aria-orientation", "vertical")
    const min = Number(await separator.getAttribute("aria-valuemin"))
    const max = Number(await separator.getAttribute("aria-valuemax"))
    await separator.press("Home")
    await expect(separator).toHaveAttribute("aria-valuenow", String(min))
    await expect(separator).toHaveCSS("outline-style", "solid")
    await separator.press(direction === "ltr" ? "ArrowRight" : "ArrowLeft")
    await expect.poll(async () => Number(await separator.getAttribute("aria-valuenow"))).toBeGreaterThan(min)
    await separator.press("End")
    await expect(separator).toHaveAttribute("aria-valuenow", String(max))
    await separator.press("ArrowRight")
    expect(Number(await separator.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(max)
    await separator.press("Home")
    await separator.press(direction === "ltr" ? "ArrowRight" : "ArrowLeft")
    const before = await page.evaluate(() => {
      document.body.style.userSelect = "text"
      document.body.style.overflow = "clip"
      return { select: document.body.style.userSelect, overflow: document.body.style.overflow }
    })
    const box = await separator.boundingBox()
    if (!box) throw new Error("Session separator has no bounds")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await expect(page.locator("body")).toHaveCSS("user-select", "none")
    await separator.dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse", isPrimary: true })
    await expect(page.locator("body")).toHaveCSS("user-select", before.select)
    await expect(page.locator("body")).toHaveCSS("overflow", before.overflow)
    const cancelled = await separator.getAttribute("aria-valuenow")
    await page.mouse.move(box.x + 70, box.y + box.height / 2)
    await page.mouse.up()
    await expect(separator).toHaveAttribute("aria-valuenow", cancelled!)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await expect(page.locator("body")).toHaveCSS("user-select", "none")
    await page.evaluate(() => window.dispatchEvent(new Event("blur")))
    await expect(page.locator("body")).toHaveCSS("user-select", before.select)
    await expect(page.locator("body")).toHaveCSS("overflow", before.overflow)
    await page.mouse.up()
    await page.mouse.down()
    await expect(page.locator("body")).toHaveCSS("user-select", "none")
    await page.getByRole("button", { name: "Toggle review", exact: true }).press("Enter")
    await expect(separator).toHaveCount(0)
    await expect(page.locator("body")).toHaveCSS("user-select", before.select)
    await expect(page.locator("body")).toHaveCSS("overflow", before.overflow)
    await page.mouse.up()
  })
}

test("hidden jump control leaves the focus and hit-test order, then returns focus to the timeline", async ({
  page,
}) => {
  await setupInteraction(page, { history: true })
  const viewport = page.locator(".scroll-view__viewport", { has: page.locator("[data-timeline-row]") })
  const jump = page.getByRole("button", { name: "Jump to latest", exact: true })
  const control = page.locator('button[aria-label="Jump to latest"]')
  await viewport.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(jump).toHaveCount(0)
  await expect(control.locator("..")).toHaveCSS("transition-property", "none")
  expect(
    await control.evaluate((button) => {
      const box = button.getBoundingClientRect()
      const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return { target: target !== null, intercepted: button.parentElement!.contains(target) }
    }),
  ).toEqual({ target: true, intercepted: false })
  // The hidden control precedes the timeline in DOM order; reverse Tab and forward Tab must skip it.
  await viewport.focus()
  await viewport.press("Shift+Tab")
  await expect(control).not.toBeFocused()
  await expect(viewport).not.toBeFocused()
  await page.keyboard.press("Tab")
  await expect(viewport).toBeFocused()
  await expect(jump).toHaveCount(0)
  await viewport.press("Home")
  await expect(jump).toBeVisible()
  await expect(control.locator("..")).toHaveCSS("transition-property", "none")
  expect(
    await control.evaluate((button) => {
      const box = button.getBoundingClientRect()
      const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return target !== null && button.contains(target)
    }),
  ).toBe(true)
  expect(
    await control.evaluate((button) =>
      button.parentElement!
        .getAnimations()
        .flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes())
        .filter((frame) => "transform" in frame || "translate" in frame || "scale" in frame),
    ),
  ).toEqual([])
  await jump.focus()
  await expect(jump).toBeFocused()
  await jump.press("Enter")
  await expect(jump).toHaveCount(0)
  await expect(viewport).toBeFocused()
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
    .toBeLessThanOrEqual(1)
})

test("all ScrollView keyboard paths use the live motion preference", async ({ page }) => {
  await setupInteraction(page, { history: true })
  const viewport = page.locator(".scroll-view__viewport", { has: page.locator("[data-timeline-row]") })
  const calls = await viewport.evaluateHandle((element) => {
    const calls: string[] = []
    let keyboardEvent: Event | undefined
    element.addEventListener(
      "keydown",
      (event) => {
        keyboardEvent = event
      },
      { capture: true },
    )
    // Observe each synchronous key command, excluding later virtualizer measurement corrections.
    element.scrollBy = ((options: ScrollToOptions) => {
      if (keyboardEvent?.eventPhase) calls.push(String(options.behavior))
    }) as typeof element.scrollBy
    element.scrollTo = ((options: ScrollToOptions) => {
      if (keyboardEvent?.eventPhase) calls.push(String(options.behavior))
    }) as typeof element.scrollTo
    return calls
  })
  await viewport.focus()
  for (const preference of ["reduce", "no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion: preference })
    await calls.evaluate((values) => values.splice(0))
    for (const key of ["PageDown", "PageUp", "Home", "End", "ArrowUp", "ArrowDown", "Space", "Shift+Space"]) {
      await viewport.press(key)
    }
    expect(await calls.evaluate((values) => [...values])).toEqual(
      Array(8).fill(preference === "reduce" ? "auto" : "smooth"),
    )
  }
})

test("composer context and command menus expose the active option without moving the editing cursor", async ({
  page,
}) => {
  const { composer, input } = await setupInteraction(page)
  await input.fill("Read @notes/")
  const context = page.getByRole("listbox", { name: "Context", exact: true })
  await expect(context.getByRole("option")).toHaveCount(2)
  await expect(input).toBeFocused()
  const first = context.getByRole("option", { name: /notes\/alpha\.md/ })
  const second = context.getByRole("option", { name: /notes\/beta\.md/ })
  await expect(first).toHaveAttribute("aria-selected", "true")
  await input.press("ArrowDown")
  await expect(second).toHaveAttribute("aria-selected", "true")
  await expect(input).toHaveAttribute("aria-activedescendant", (await second.getAttribute("id"))!)
  await input.press("Enter")
  await expect(context).toHaveCount(0)
  await expect(input).not.toHaveAttribute("aria-activedescendant")
  await expect(input).toContainText("notes/beta.md")
  await composer.getByRole("button", { name: "Add images and files", exact: true }).click()
  await page
    .getByRole("menu", { name: "Add images and files", exact: true })
    .getByRole("menuitem", { name: "Commands /", exact: true })
    .click()
  const search = page.getByRole("combobox", { name: "Commands", exact: true })
  const commands = page.getByRole("listbox", { name: "Commands", exact: true })
  await expect(search).toBeFocused()
  await expect(search).toHaveAttribute("aria-controls", (await commands.getAttribute("id"))!)
  await search.fill("no-command-with-this-name")
  await expect(page.getByRole("status").filter({ hasText: "No matching items" })).toBeVisible()
  await expect(search).not.toHaveAttribute("aria-activedescendant")
  await search.press("Escape")
  await expect(commands).toHaveCount(0)
  await expect(input).toBeFocused()
})

test("readonly todo focus is visible and its progress stops pulsing with reduced motion", async ({ page }) => {
  const { events, directory, sessionID } = await setupInteraction(page, { busy: true })
  await events.waitForConnection()
  await events.send({ directory, payload: { type: "todo.updated", properties: { sessionID, todos } } })
  const dock = page.locator('[data-component="session-todo-dock"]')
  await expect(dock).toBeVisible()
  const expand = dock.getByRole("button", { name: "Expand", exact: true })
  if (await expand.count()) await expand.click()
  const task = dock.getByRole("checkbox", { name: "Keep keyboard focus visible", exact: true })
  await expect(task).toHaveAttribute("aria-readonly", "true")
  // Establish real keyboard modality: programmatic focus after clicking Expand need not match :focus-visible.
  await dock.getByRole("button", { name: "Collapse", exact: true }).focus()
  await page.keyboard.press("Tab")
  const completed = dock.getByRole("checkbox", { name: "Review the existing interaction", exact: true })
  await expect(completed).toBeFocused()
  await completed.press("Tab")
  await expect(task).toBeFocused()
  const control = task.locator("+ [data-slot='checkbox-checkbox-control']")
  await expect.poll(() => control.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe("none")
  const indicator = control.locator('[data-slot="checkbox-checkbox-indicator"]')
  await expect(control).toHaveCSS("transition-duration", "0s")
  await expect(indicator).toHaveCSS("transition-duration", "0s")
  await expect(task).toBeChecked({ indeterminate: true })
  await task.press("Space")
  await expect(task).toBeChecked({ indeterminate: true })
  await completed.press("Space")
  await expect(completed).toBeChecked()
  const dot = dock.locator('[data-state="in_progress"] circle')
  await expect(dot).toHaveCSS("animation-name", "none")
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await expect(dot).toHaveCSS("animation-name", "pulse-scale")
  await expect(control).not.toHaveCSS("transition-duration", "0s")
  await expect(indicator).not.toHaveCSS("transition-duration", "0s")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(dot).toHaveCSS("animation-name", "none")
  await expect(control).toHaveCSS("transition-duration", "0s")
  await expect(indicator).toHaveCSS("transition-duration", "0s")
})

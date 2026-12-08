import { expect, test } from "@playwright/test"
import { assistantMessage, setupTimeline, shell, textPart, userMessage } from "../performance/timeline-stability/fixture"

test("space activates a focused timeline button instead of scrolling", async ({ page }) => {
  const shellID = "prt_space_button_shell"
  await setupTimeline(page, {
    messages: [userMessage(), assistantMessage([shell(shellID, "completed", lines(5))])],
    settings: { shellToolPartsExpanded: false },
    reducedMotion: true,
  })
  const scroller = page.locator(".scroll-view__viewport", { has: page.locator("[data-timeline-row]") })
  const trigger = page.locator(`[data-timeline-part-id="${shellID}"] [data-slot="collapsible-trigger"]`)
  await trigger.focus()
  const before = await scroller.evaluate((element) => element.scrollTop)
  await trigger.press("Space")
  await expect(trigger).toHaveAttribute("aria-expanded", "true")
  expect(await scroller.evaluate((element) => element.scrollTop)).toBe(before)
})

function lines(count: number) {
  return Array.from({ length: count }, (_, index) => `line ${index + 1}`).join("\n")
}

test.describe("touch reading controls", () => {
  test.use({ hasTouch: true })

  test("copy controls are visible without hover or a focused message", async ({ page }, info) => {
    await setupTimeline(page, {
      messages: [
        userMessage(),
        assistantMessage([textPart("prt_touch_reading", "## Review notes\n\nA code sample:\n\n```js\nconst ready = true\n```")]),
      ],
      viewport: { width: 1000, height: 900 },
      reducedMotion: true,
    })
    expect(await page.evaluate(() => matchMedia("(hover: none)").matches)).toBe(true)
    const userActions = page.locator('[data-slot="user-message-copy-wrapper"]')
    const replyActions = page.locator('[data-slot="text-part-copy-wrapper"]')
    const codeActions = page.locator('[data-slot="markdown-copy-button"]')
    for (const actions of [userActions, replyActions, codeActions]) {
      await expect(actions).toHaveCount(1)
      await expect(actions).toBeVisible()
      await expect(actions).toHaveCSS("opacity", "1")
      await expect(actions).toHaveCSS("pointer-events", "auto")
    }
    await page.screenshot({ path: info.outputPath("touch-copy-controls.png"), animations: "disabled" })
  })
})

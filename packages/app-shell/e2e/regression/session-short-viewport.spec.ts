import { expect, test } from "@playwright/test"
import {
  assistantID,
  assistantMessage,
  loadedPartID,
  setupTimeline,
  shell,
  textPart,
  userMessage,
} from "../performance/timeline-stability/fixture"

for (const reducedMotion of [true, false]) {
  test(`a short session stays readable across height changes with ${reducedMotion ? "reduced" : "smooth"} motion`, async ({
    page,
  }, testInfo) => {
    await setupTimeline(page, {
      messages: [
        userMessage(),
        assistantMessage(
          [
            shell(
              "prt_short_shell",
              "completed",
              Array.from({ length: 100 }, (_, index) => `line ${index + 1}`).join("\n"),
            ),
            textPart("prt_short_following", "Latest reply remains readable"),
          ],
          { completed: false },
        ),
      ],
      settings: { shellToolPartsExpanded: true },
      viewport: { width: 900, height: 360 },
      reducedMotion,
      seedHistory: true,
    })
    const scroller = page.locator(".scroll-view__viewport", { has: page.locator("[data-timeline-row]") })
    const latest = page.locator(`[data-timeline-part-id="${loadedPartID(assistantID, "text")}"]`)
    await expect(latest).toContainText("Latest reply remains readable")
    for (const height of [360, 640, 360]) {
      await page.setViewportSize({ width: 900, height })
      await expect(latest).toBeInViewport()
      await expect
        .poll(() => scroller.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
        .toBeLessThanOrEqual(1)
    }
    await testInfo.attach("short-session-viewport", { body: await page.screenshot(), contentType: "image/png" })
    await scroller.focus()
    await scroller.press("Home")
    await expect(page.getByRole("heading", { name: "Timeline visual stability", exact: true })).toBeInViewport()
    await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeLessThanOrEqual(1)
    await scroller.press("End")
    await expect(latest).toBeInViewport()
    await expect
      .poll(() => scroller.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
      .toBeLessThanOrEqual(1)
  })
}

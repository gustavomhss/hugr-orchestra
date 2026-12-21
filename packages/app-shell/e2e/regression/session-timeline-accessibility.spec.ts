import { expect, test } from "@playwright/test"
import {
  assistantMessage, partUpdated, setupTimeline, shell, textPart, toolPart, userMessage, userText,
} from "../performance/timeline-stability/fixture"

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

test("rapid live tool counts retain visible digits in reduced-motion RTL", async ({ page }, info) => {
  const read = (count: number) => toolPart(`prt_count_read_${count}`, "read", "completed", { filePath: `src/file-${count}.ts` })
  const timeline = await setupTimeline(page, {
    messages: [userMessage(), assistantMessage([read(1)], { completed: false })],
    locale: "ar",
    reducedMotion: true,
  })
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
  const brief = page.locator('[data-slot="session-title-brief"]')
  await expect(brief).toHaveText("Build the timeline stability matrix.")
  await expect(brief).toHaveCSS("direction", "ltr")
  await expect(brief).toHaveCSS("text-align", "right")
  const placeholder = page.locator('[data-slot="prompt-input-v2-placeholder"]')
  await expect(placeholder).toBeVisible()
  await expect(placeholder).toHaveAttribute("dir", "auto")
  const count = page.locator('[data-slot="tool-count-summary-item"][data-active="true"] [data-component="animated-number"]')
  for (let value = 1; value <= 32; value++) {
    if (value > 1) await timeline.send(partUpdated(read(value)))
    await expect(count).toHaveAttribute("aria-label", String(value))
    await expect.poll(() => count.evaluate((element) => {
      const digits = [...element.querySelectorAll<HTMLElement>('[data-slot="animated-number-digit"]')]
      return digits.map((digit) => {
        const bounds = digit.getBoundingClientRect()
        const center = bounds.top + bounds.height / 2
        const cell = [...digit.querySelectorAll<HTMLElement>('[data-slot="animated-number-cell"]')].find((candidate) => {
          const box = candidate.getBoundingClientRect()
          return box.top <= center && box.bottom > center
        })
        return { x: bounds.left, value: cell?.textContent ?? "?" }
      }).sort((a, b) => a.x - b.x).map((digit) => digit.value).join("")
    })).toBe(String(value))
  }
  await expect(count.locator('[data-slot="animated-number-value"]')).toHaveAttribute("aria-hidden", "true")
  await expect(count.locator('[data-slot="animated-number-text"]')).toHaveText("32")
  await page.screenshot({ path: info.outputPath("rapid-rtl-tool-count.png"), animations: "disabled" })
})

test("mixed-direction session brief aligns with the LTR conversation surface", async ({ page }) => {
  const text = "مراجعة نتائج الاختبار"
  await setupTimeline(page, {
    messages: [userMessage([userText(text)]), assistantMessage()],
    locale: "en",
    reducedMotion: true,
  })
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr")
  const brief = page.locator('[data-slot="session-title-brief"]')
  await expect(brief).toHaveText(text)
  await expect(brief).toHaveCSS("direction", "rtl")
  await expect(brief).toHaveCSS("text-align", "left")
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
    const codeButton = codeActions.getByRole("button")
    await expect(codeButton.locator('[data-slot="icon-svg"]')).toHaveCount(1)
    await expect(codeButton.locator("[data-copy-icon]")).toBeVisible()
    await expect(codeButton.locator("[data-check-icon], [data-fail-icon]")).toHaveCount(0)
    await page.screenshot({ path: info.outputPath("touch-copy-controls.png"), animations: "disabled" })
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
    await codeButton.tap()
    await expect(codeActions).toHaveAttribute("data-copied", "true")
    await expect(codeButton.locator('[data-slot="icon-svg"]')).toHaveCount(1)
    await expect(codeButton.locator("[data-check-icon]")).toBeVisible()
    await expect(codeButton.locator("[data-copy-icon], [data-fail-icon]")).toHaveCount(0)
    expect((await page.evaluate(() => navigator.clipboard.readText())).trimEnd()).toBe("const ready = true")
  })

  test("composer attachment removal remains visible and usable on touch", async ({ page }, info) => {
    await setupTimeline(page, { messages: [userMessage(), assistantMessage()], reducedMotion: true })
    const composer = page.locator('[data-component="prompt-input-v2"]')
    const editor = composer.locator('[data-component="prompt-input"]')
    await expect(editor).toBeVisible()
    await editor.fill("Keep this draft")
    await page.locator('[data-component="session-prompt-dock"] input[type="file"]').setInputFiles({
      name: "review.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Review attachment"),
    })
    const attachments = composer.locator('[data-component="prompt-input-v2-attachments"]')
    await expect(attachments.getByText("review.txt", { exact: true })).toBeVisible()
    const remove = attachments.locator('[data-slot="prompt-attachment-remove"]')
    await expect(remove).toBeVisible()
    await expect(remove).toHaveCSS("opacity", "1")
    await page.screenshot({ path: info.outputPath("touch-attachment-remove.png"), animations: "disabled" })
    await remove.tap()
    await expect(attachments).toHaveCount(0)
    await expect(editor).toHaveText("Keep this draft")
  })
})

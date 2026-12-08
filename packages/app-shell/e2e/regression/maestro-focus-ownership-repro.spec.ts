import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test } from "@playwright/test"
import { expandAdvanced } from "../orchestra/compact-navigation.fixture"
import { build, config, directory, governedMessages, maestro, sessionID, setupGovernance, title } from "../orchestra/governance.fixture"
import { expectSessionTitle } from "../utils/waits"

test.use({ viewport: { width: 1672, height: 941 }, serviceWorkers: "block" })
test.setTimeout(120_000)

test("Back to chat restores focus only while no newer focus intent exists", async ({ page }) => {
  await setupGovernance(page, { locale: "ar", agents: [build, maestro], config, messages: governedMessages() })
  await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
  await expandAdvanced(page)
  const entry = page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Maestro", exact: true })
  const governance = page.getByRole("region", { name: "Maestro", exact: true })
  const work = governance.getByRole("tab", { name: "Work", exact: true })
  const back = governance.getByRole("button", { name: "Back to chat", exact: true })
  const composer = page.locator('[contenteditable="true"][data-component="prompt-input"]')
  await entry.focus()
  await page.keyboard.press("Enter")
  await expect(work).toHaveAttribute("aria-selected", "true")
  await back.press("Enter")
  await expect(governance).toHaveCount(0)
  // Positive control: normal Back-to-chat still restores the composer.
  await expect(composer).toBeFocused()
  await entry.focus()
  await page.keyboard.press("Enter")
  await expect(work).toHaveAttribute("aria-selected", "true")
  // Schedule an explicit new focus intent as soon as the outgoing workspace is removed.
  // A mutation observer runs before the next animation frame, without a wall-clock sleep.
  await entry.evaluate((button) => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-session-layout="maestro-workspace"]')) return
      observer.disconnect()
      button.focus()
      button.setAttribute("data-probe-focus", document.activeElement === button ? "owned" : "not-owned")
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  await back.press("Enter")
  await expect(governance).toHaveCount(0)
  await expect(entry).toHaveAttribute("data-probe-focus", "owned")
  // Allow the pending production focus restoration frame to execute before inspecting ownership.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await expect(entry, "a stale chat-focus frame must not steal explicit newer sidebar focus").toBeFocused()
  await page.keyboard.press("Enter")
  await expect(work).toHaveAttribute("aria-selected", "true")
})

import { expect, test } from "@playwright/test"
import { relayState, setupRelay } from "./relay.fixture"

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", locale: "en-US" })

test("Hook condition typing keeps the same input, cursor and complete saved value", async ({ page }) => {
  const state = relayState()
  // The shared Ask hook deliberately has an explicit Allow fallback and belongs on the canvas.
  // Use a rule-shaped draft with the same two conditions so this regression exercises RuleView.
  const draft = state.documents.find((item) => item.id === "ask-shell")!
  draft.nodes = (draft.nodes as { id: string }[]).filter((node) => node.id !== "a")
  const connections = draft.connections as Record<string, { main: unknown[][] }>
  connections["Recursive delete"]!.main = [[{ node: "Ask", type: "main", index: 0 }]]
  await setupRelay(page, { state })
  await page.goto("/orchestra/hooks/ask-shell")
  const editor = page.locator('[data-component="relay-editor"]')
  await editor.getByRole("button", { name: "List", exact: true }).click()
  const rule = page.locator('[data-component="relay-rule"]')
  const pattern = rule.locator('[data-node="push"]').getByRole("textbox", { name: "Matches", exact: true })
  await expect(pattern).toBeEditable()
  await pattern.fill("")
  const other = rule.locator('[data-node="delete"]').getByRole("textbox", { name: "Matches", exact: true })
  await expect(other).toHaveValue("rm -rf *")
  const otherOriginal = await other.elementHandle()
  const original = await pattern.elementHandle()
  expect(original).not.toBeNull()
  await pattern.pressSequentially("git push --force-with-lease")
  await expect(pattern).toBeFocused()
  await expect(pattern).toHaveValue("git push --force-with-lease")
  expect(await pattern.evaluate((current, before) => current === before, original)).toBe(true)
  await pattern.press("Home")
  await pattern.press("ArrowRight")
  await pattern.press("Delete")
  await pattern.pressSequentially("i")
  await expect(pattern).toBeFocused()
  expect(
    await pattern.evaluate((input) => (input instanceof HTMLInputElement ? input.selectionStart : undefined)),
  ).toBe(2)
  await expect(pattern).toHaveValue("git push --force-with-lease")
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await page.evaluate(() => navigator.clipboard.writeText("git push --force-with-lease --verify"))
  await pattern.press("ControlOrMeta+A")
  await pattern.press("ControlOrMeta+V")
  await expect(pattern).toHaveValue("git push --force-with-lease --verify")
  await expect(pattern).toBeFocused()
  expect(await pattern.evaluate((current, before) => current === before, original)).toBe(true)

  await pattern.fill("")
  const composition = await pattern.evaluateHandle((element) => {
    const events = { started: 0, ended: 0, composing: 0 }
    element.addEventListener("compositionstart", () => events.started++)
    element.addEventListener("compositionend", () => events.ended++)
    element.addEventListener("input", (event) => {
      if (event instanceof InputEvent && event.isComposing) events.composing++
    })
    return events
  })
  const cdp = await page.context().newCDPSession(page)
  // Chromium's composition path exercises browser input events; a native OS IME still needs platform QA.
  for (const text of ["にほ", "日本語"]) {
    await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length })
    await expect(pattern).toHaveValue(text)
    await expect(pattern).toBeFocused()
    expect(await pattern.evaluate((current, before) => current === before, original)).toBe(true)
  }
  await cdp.send("Input.insertText", { text: "日本語" })
  await cdp.detach()
  await expect(pattern).toHaveValue("日本語")
  expect(await composition.evaluate((events) => events.started)).toBe(1)
  expect(await composition.evaluate((events) => events.ended)).toBe(1)
  expect(await composition.evaluate((events) => events.composing)).toBeGreaterThanOrEqual(2)
  await pattern.pressSequentially(" --verify")
  await expect(pattern).toHaveValue("日本語 --verify")
  await pattern.fill("git push --force-with-lease")

  const firstCase = rule.locator(".wf-rule-case").filter({ has: page.locator('[data-node="push"]') })
  const added = rule.locator('.wf-rule-cond:not([data-node="push"]):not([data-node="delete"])')
  for (const add of [
    firstCase.getByRole("button", { name: "And", exact: true }),
    rule.getByRole("button", { name: "Or another case", exact: true }),
  ]) {
    await add.click()
    await expect(added).toHaveCount(1)
    await added.getByRole("textbox", { name: "Matches", exact: true }).fill("git clean *")
    expect(await pattern.evaluate((current, before) => current === before, original)).toBe(true)
    expect(await other.evaluate((current, before) => current === before, otherOriginal)).toBe(true)
    await added.getByRole("button", { name: "Delete If it matches", exact: true }).click()
    await expect(added).toHaveCount(0)
    expect(await pattern.evaluate((current, before) => current === before, original)).toBe(true)
    expect(await other.evaluate((current, before) => current === before, otherOriginal)).toBe(true)
  }
  const savedStatus = editor.locator(".wf-head-right").getByRole("status")
  await expect(savedStatus).toHaveAttribute("data-save", "saved")
  await expect(savedStatus).toHaveText("Saved")
  await expect
    .poll(() => {
      const document = state.documents.find((item) => item.id === "ask-shell")
      const nodes = document?.nodes as { id: string; parameters: Record<string, unknown> }[] | undefined
      return nodes?.find((node) => node.id === "push")?.parameters.pattern
    })
    .toBe("git push --force-with-lease")
  expect(await pattern.evaluate((current, before) => current === before, original)).toBe(true)
  expect(await other.evaluate((current, before) => current === before, otherOriginal)).toBe(true)
  await expect(other).toHaveValue("rm -rf *")
  await page.reload()
  // setupRelay seeds the canvas on every document load, including reloads.
  await editor.getByRole("button", { name: "List", exact: true }).click()
  await expect(pattern).toHaveValue("git push --force-with-lease")
  await expect(rule.getByRole("textbox", { name: "Matches", exact: true })).toHaveCount(2)
  await expect(other).toHaveValue("rm -rf *")
})

test("workflow letter shortcuts belong to the focused plan and leave menus alone", async ({ page }) => {
  await setupRelay(page)
  await page.goto("/orchestra/workflows/relay-wp-execute")
  const editor = page.locator('[data-component="relay-editor"]')
  const list = editor.getByRole("button", { name: "List", exact: true })
  await list.click()
  const plan = page.locator('[data-component="relay-plan"]')
  await expect(plan).toBeVisible()
  const picker = plan.getByRole("group", { name: "What should this step do?" })
  // This view toggle belongs to the editor chrome, outside the plan itself.
  await list.press("n")
  await expect(list).toBeFocused()
  await expect(picker).toHaveCount(0)
  await editor.getByRole("button", { name: "More actions", exact: true }).click()
  const menu = page.getByRole("menu", { name: "More actions", exact: true })
  await expect(menu).toBeVisible()
  await page.keyboard.press("n")
  await expect(menu).toBeVisible()
  await expect(picker).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(menu).toHaveCount(0)
  const add = plan.getByRole("button", { name: "Add step", exact: true })
  await add.focus()
  await add.press("n")
  await expect(picker).toBeVisible()
  await expect(picker.getByRole("button", { name: /^Agent step / })).toBeFocused()
})

for (const direction of ["ltr", "rtl"] as const) {
  test(`Hooks tabs provide one tab stop and automatic keyboard activation in ${direction}`, async ({ page }) => {
    await setupRelay(page)
    await page.goto("/orchestra/hooks")
    await page.locator("html").evaluate((element, dir) => element.setAttribute("dir", dir), direction)
    const view = page.getByRole("tablist", { name: "Hooks views", exact: true })
    const list = view.getByRole("tab", { name: /^Hooks / })
    const activity = view.getByRole("tab", { name: /^Activity/ })
    await expect(list).toHaveAttribute("tabindex", "0")
    await expect(activity).toHaveAttribute("tabindex", "-1")
    const preceding = page.getByRole("button", { name: "Open Workflows", exact: true })
    // The first Hook row is the next focusable control after this tablist.
    const following = page.getByRole("list", { name: "Hooks", exact: true }).getByRole("listitem").nth(0)
    await expect(following).toBeVisible()
    await preceding.focus()
    await preceding.press("Tab")
    await expect(list).toBeFocused()
    await list.press("Tab")
    await expect(following).toBeFocused()
    await following.press("Shift+Tab")
    await expect(list).toBeFocused()
    await list.press(direction === "ltr" ? "ArrowRight" : "ArrowLeft")
    await expect(activity).toBeFocused()
    await expect(activity).toHaveAttribute("aria-selected", "true")
    await expect(activity).toHaveAttribute("tabindex", "0")
    await expect(list).toHaveAttribute("tabindex", "-1")
    await activity.press("Home")
    await expect(list).toBeFocused()
    await list.press("End")
    await expect(activity).toBeFocused()
    await activity.press(direction === "ltr" ? "ArrowRight" : "ArrowLeft")
    await expect(list).toBeFocused()
  })
}

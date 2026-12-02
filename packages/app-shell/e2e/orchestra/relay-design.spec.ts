import { expect, test, type Page } from "@playwright/test"
import { adopt, setupRelay } from "./relay.fixture"

// These captures exercise the shipped shell and Relay components. They are evidence for visual review, while the
// assertions protect the redesign's operating model: readable entry, independent views and unchanged stored graphs.
test.use({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", locale: "en-US" })

const editor = (page: Page) => page.locator('[data-component="relay-editor"]')
const canvas = (page: Page) => page.locator('[data-component="relay-canvas"]')
const details = (page: Page) => page.locator('[data-component="relay-node-details"]')
const tile = (page: Page, id: string) => canvas(page).locator(`.wf-node[data-id="${id}"] .wf-tile`)
const errors = new WeakMap<Page, string[]>()
test.beforeEach(({ page }) => {
  const failures: string[] = []
  errors.set(page, failures)
  page.on("pageerror", (error) => failures.push(error.stack ?? error.message))
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))

async function capture(page: Page, name: string) {
  const path = test.info().outputPath(`${name}.png`)
  await page.screenshot({ path })
  await test.info().attach(name, { path, contentType: "image/png" })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
}

async function expectCardInCanvas(page: Page, id: string) {
  // Chromium can report 0.99999976 for a fully contained transformed card. Measure clipping in pixels instead.
  await expect
    .poll(async () => {
      const [card, area] = await Promise.all([tile(page, id).boundingBox(), canvas(page).boundingBox()])
      if (!card || !area) return -Infinity
      return Math.min(
        card.x - area.x,
        card.y - area.y,
        area.x + area.width - card.x - card.width,
        area.y + area.height - card.y - card.height,
      )
    })
    .toBeGreaterThanOrEqual(-0.5)
}

async function expectCardBesideDetails(page: Page, id: string) {
  await expect(tile(page, id)).toHaveAttribute("aria-pressed", "true")
  await expectCardInCanvas(page, id)
  await expect
    .poll(async () => {
      const [card, panel] = await Promise.all([tile(page, id).boundingBox(), details(page).boundingBox()])
      return card && panel ? panel.x - (card.x + card.width) : -Infinity
    })
    .toBeGreaterThanOrEqual(0)
}

for (const scheme of ["dark", "light"] as const) {
  for (const width of [1280, 390]) {
    test(`relay design: ${scheme} at ${width}px keeps legacy graphs readable and opens details without editing`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      const state = await setupRelay(page, { scheme, views: {} })
      adopt(state, "relay-wp-execute")
      adopt(state, "relay-tdd_feature")
      const original = structuredClone(state.documents.find((document) => document.id === "relay-wp-execute")!)
      await page.goto("/orchestra/workflows", { waitUntil: "domcontentloaded" })
      const library = page.locator('[data-mx-page="orchestra-workflows"]')
      const row = library.getByRole("listitem").filter({ has: page.getByText("Relay · wp-execute", { exact: true }) })
      await expect(row).toBeVisible()
      const more = row.getByRole("button", { name: "More actions for Relay · wp-execute", exact: true })
      await expect.poll(async () => (await more.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(32)
      if (width === 390) {
        const search = library.getByRole("textbox", { name: "Search workflows", exact: true })
        await expect.poll(async () => (await search.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(250)
        await expect
          .poll(async () => (await row.locator(".mx-grow").boundingBox())?.width ?? 0)
          .toBeGreaterThanOrEqual(200)
        // The mobile card gives identity its own row; publication badges must start below its text region.
        await expect
          .poll(() =>
            row.evaluate((element) => {
              const identity = element.querySelector(".mx-grow")!.getBoundingClientRect()
              const badges = element.querySelector(".wf-badges")!.getBoundingClientRect()
              return badges.top - identity.bottom
            }),
          )
          .toBeGreaterThanOrEqual(0)
      }
      await expect(library.locator("details.wf-template-shelf")).not.toHaveAttribute("open")
      await capture(page, `${scheme}-${width}-workflows`)

      await row.click()
      await expect(canvas(page).locator(".wf-node")).toHaveCount(14)
      await expect(
        editor(page)
          .getByRole("group", { name: "View", exact: true })
          .getByRole("button", { name: "Canvas", exact: true }),
      ).toHaveAttribute("aria-pressed", "true")
      await expectCardInCanvas(page, "relay-start")
      // A readable initial card is a product requirement; Fit remains a separate overview action.
      await expect.poll(async () => (await tile(page, "relay-start").boundingBox())!.width).toBeGreaterThan(160)
      await expect
        .poll(() =>
          canvas(page).evaluate((host) => {
            const cards = Array.from(host.querySelectorAll<HTMLElement>(".wf-node")).map((node) => ({
              id: node.dataset.id,
              box: node.querySelector(".wf-tile")!.getBoundingClientRect(),
            }))
            return cards.flatMap((card, index) =>
              cards.slice(index + 1).flatMap((other) => {
                const width = Math.min(card.box.right, other.box.right) - Math.max(card.box.left, other.box.left)
                const height = Math.min(card.box.bottom, other.box.bottom) - Math.max(card.box.top, other.box.top)
                return width > 1 && height > 1 ? [`${card.id}/${other.id}`] : []
              }),
            )
          }),
        )
        .toEqual([])
      await expect(editor(page).locator('.wf-head [data-save="saved"]')).toHaveText("Saved")
      await capture(page, `${scheme}-${width}-workflow-canvas`)

      // Keyboard navigation reveals the next step without scrolling the canvas container or requiring pointer zoom.
      await canvas(page).focus()
      await page.keyboard.press("ArrowRight")
      await expect(tile(page, "relay-start")).toHaveAttribute("aria-pressed", "true")
      await page.keyboard.press("ArrowRight")
      await expect(tile(page, "bind.bind_scope")).toBeFocused()
      await expectCardInCanvas(page, "bind.bind_scope")
      await page.keyboard.press("Enter")
      await expect(details(page).getByRole("textbox", { name: "Instructions", exact: true })).toBeEditable()
      await expect
        .poll(() =>
          details(page).evaluate((modal) => {
            const box = modal.getBoundingClientRect()
            return (
              box.left >= 0 &&
              box.right <= window.innerWidth + 1 &&
              box.top >= 0 &&
              box.bottom <= window.innerHeight + 1
            )
          }),
        )
        .toBe(true)
      if (width === 1280) await expectCardBesideDetails(page, "bind.bind_scope")
      await capture(page, `${scheme}-${width}-step-details`)
      if (width === 1280) {
        await details(page).getByRole("button", { name: "Next: Bind gate", exact: true }).click()
        await expect(details(page).getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Bind gate")
        await expectCardBesideDetails(page, "bind.gate")
      }
      await details(page).getByRole("button", { name: "Done", exact: true }).click()
      await expect(details(page)).toHaveCount(0)

      await page.goto("/orchestra/hooks", { waitUntil: "domcontentloaded" })
      const hooks = page.locator('[data-mx-page="orchestra-hooks"]')
      const installed = hooks
        .getByRole("listitem")
        .filter({ has: page.getByText("Protect generated files", { exact: true }) })
      await expect(installed.getByRole("switch")).toHaveAttribute("aria-checked", "true")
      await expect(installed).toContainText(/Blocked · \d+ min ago/)
      await capture(page, `${scheme}-${width}-hooks`)
      await hooks.getByText("Read instructions first", { exact: true }).click()
      const rule = page.locator('[data-component="relay-rule"]')
      await expect(rule.getByRole("heading", { name: /^When/ })).toBeVisible()
      await expect(rule.getByRole("heading", { name: /^If/ })).toBeVisible()
      await expect(rule.getByRole("heading", { name: /^Then/ })).toBeVisible()
      await expect(
        editor(page)
          .getByRole("group", { name: "View", exact: true })
          .getByRole("button", { name: "List", exact: true }),
      ).toHaveAttribute("aria-pressed", "true")
      await capture(page, `${scheme}-${width}-hook-rule`)
      expect(state.writes).toEqual([])
      expect(state.documents.find((document) => document.id === original.id)).toEqual(original)
    })
  }
}

test("relay design: workflows and hooks remember their view independently through navigation", async ({ page }) => {
  const state = await setupRelay(page, { views: {} })
  const view = () => editor(page).getByRole("group", { name: "View", exact: true })
  await page.goto("/orchestra/workflows/relay-wp-execute", { waitUntil: "domcontentloaded" })
  await expect(view().getByRole("button", { name: "Canvas", exact: true })).toHaveAttribute("aria-pressed", "true")
  await view().getByRole("button", { name: "List", exact: true }).click()
  await expect(page.locator('[data-component="relay-plan"]')).toBeVisible()

  await page.goto("/orchestra/hooks/protect-generated", { waitUntil: "domcontentloaded" })
  await expect(view().getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true")
  const rule = page.locator('[data-component="relay-rule"]')
  await expect(rule).toContainText("This hook has its own wiring")
  await rule.getByRole("button", { name: "Open canvas", exact: true }).click()
  await expect(canvas(page)).toBeVisible()
  await expect(canvas(page).locator(".wf-node")).toHaveCount(4)
  await expect(view().getByRole("button", { name: "Canvas", exact: true })).toHaveAttribute("aria-pressed", "true")

  await page.goto("/orchestra/workflows/relay-wp-execute", { waitUntil: "domcontentloaded" })
  await expect(view().getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator('[data-component="relay-plan"]')).toBeVisible()
  await page.goto("/orchestra/hooks/protect-generated", { waitUntil: "domcontentloaded" })
  await expect(view().getByRole("button", { name: "Canvas", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(canvas(page)).toBeVisible()
  expect(state.writes).toEqual([])
})

test("relay design: dragging a projected card saves only its logical position and reload keeps its relative placement", async ({
  page,
}) => {
  const state = await setupRelay(page, { views: {} })
  const before = structuredClone(state.documents.find((document) => document.id === "relay-wp-execute")!.nodes) as {
    id: string
    position: [number, number]
  }[]
  await page.goto("/orchestra/workflows/relay-wp-execute", { waitUntil: "domcontentloaded" })
  await expectCardInCanvas(page, "relay-start")
  await expect(editor(page).locator('.wf-head [data-save="saved"]')).toHaveText("Saved")
  expect(state.writes).toEqual([])
  const start = (await tile(page, "relay-start").boundingBox())!
  const x = start.x + start.width / 2
  const y = start.y + start.height / 2
  const response = page.waitForResponse(
    (reply) =>
      reply.request().method() === "PATCH" && new URL(reply.url()).pathname === "/api/relay/document/relay-wp-execute",
  )
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 54, y + 40, { steps: 6 })
  await page.mouse.up()
  await response
  await expect(editor(page).locator('.wf-head [data-save="saved"]')).toHaveText("Saved")
  const changed = state.documents.find((document) => document.id === "relay-wp-execute")!.nodes as typeof before
  expect(changed.filter((node) => node.id !== "relay-start")).toEqual(
    before.filter((node) => node.id !== "relay-start"),
  )
  expect(changed.find((node) => node.id === "relay-start")!.position).not.toEqual(
    before.find((node) => node.id === "relay-start")!.position,
  )
  expect(changed.every((node) => node.position.every(Number.isInteger))).toBe(true)
  const shifted = (await tile(page, "relay-start").boundingBox())!
  expect(Math.abs(shifted.x - start.x - 54)).toBeLessThan(9)
  expect(Math.abs(shifted.y - start.y - 40)).toBeLessThan(7)
  const relative = async () => {
    const entry = (await tile(page, "relay-start").boundingBox())!
    const next = (await tile(page, "bind.bind_scope").boundingBox())!
    return { x: (next.x - entry.x) / entry.width, y: (next.y - entry.y) / entry.height }
  }
  const saved = await relative()
  const writes = state.writes.length
  await page.reload({ waitUntil: "domcontentloaded" })
  await expectCardInCanvas(page, "relay-start")
  await expect(editor(page).locator('.wf-head [data-save="saved"]')).toHaveText("Saved")
  await expect
    .poll(async () => {
      const loaded = await relative()
      return Math.max(Math.abs(loaded.x - saved.x), Math.abs(loaded.y - saved.y))
    })
    .toBeLessThan(0.005)
  expect(state.writes).toHaveLength(writes)
  expect(state.documents.find((document) => document.id === "relay-wp-execute")!.nodes).toEqual(changed)
})

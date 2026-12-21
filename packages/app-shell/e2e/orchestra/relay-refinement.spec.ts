import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test"
import { directory, fitRelayCanvas, setupRelay, type RelayState } from "./relay.fixture"

test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block", locale: "en-US" })

const editor = (page: Page) => page.locator('[data-component="relay-editor"]')
const canvas = (page: Page) => page.locator('[data-component="relay-canvas"]')
const details = (page: Page) => page.locator('[data-component="relay-node-details"]')
const plan = (page: Page) => page.locator('[data-component="relay-plan"]')
const rule = (page: Page) => page.locator('[data-component="relay-rule"]')
const tile = (page: Page, id: string) => canvas(page).locator(`.wf-node[data-id="${id}"] .wf-tile`)
const saved = (page: Page) => editor(page).locator('.wf-head [data-save="saved"]')
const errors = new WeakMap<Page, string[]>()

test.beforeEach(({ page }) => {
  const failures: string[] = []
  errors.set(page, failures)
  page.on("pageerror", (error) => failures.push(error.stack ?? error.message))
})

test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready)
  const path = info.outputPath(`${name}.png`)
  await page.screenshot({ path, animations: "disabled" })
  // Attach immediately: a later assertion must not hide an earlier reviewable state.
  await info.attach(name, { path, contentType: "image/png" })
}

async function insideViewport(page: Page, target: Locator) {
  const viewport = page.viewportSize()!
  await expect(target).toBeVisible()
  await expect
    .poll(async () => {
      const box = await target.boundingBox()
      if (!box) return Infinity
      return Math.max(0, -box.x, -box.y, box.x + box.width - viewport.width, box.y + box.height - viewport.height)
    })
    .toBeLessThanOrEqual(0.5)
}

async function noPageOverflow(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(1)
}

async function createAskHook(page: Page, name: string) {
  await page.goto("/orchestra/hooks")
  const createButton = page.getByRole("button", { name: "New hook", exact: true })
  await expect(createButton).toBeEnabled()
  await createButton.click()
  const create = page.getByRole("dialog", { name: "New hook", exact: true })
  await expect(create.getByRole("radio", { name: /Blank hook/ })).toHaveAttribute("aria-checked", "true")
  await create.getByRole("radio", { name: /Ask before risky commands/ }).click()
  await create.getByRole("textbox", { name: "Name", exact: true }).fill(name)
  await create.getByRole("button", { name: "Create and open", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/hooks\/doc-\d+$/)
  await expect(canvas(page).locator(".wf-node")).toHaveCount(4)
  return page.url().split("/").at(-1)!
}

async function loopingAnimations(target: Locator) {
  return target.evaluate(
    (element) =>
      element
        .getAnimations({ subtree: true })
        .filter(
          (animation) => animation.playState === "running" && animation.effect?.getTiming().iterations === Infinity,
        )
        .length,
  )
}

type StoredNode = { id: string; position: number[]; parameters: Record<string, unknown> }
type SavedDocument = { nodes: StoredNode[]; nodeGroups: { id: string; description: string }[] }

function positions(state: RelayState, id: string) {
  const document = state.documents.find((item) => item.id === id)!
  return Object.fromEntries((document.nodes as StoredNode[]).map((node) => [node.id, [...node.position]]))
}

for (const scheme of ["dark", "light"] as const) {
  for (const width of [1280, 390]) {
    test(`relay refinement: ${scheme} ${width} canvases, lists and keyboard inspectors remain usable`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 900 })
      const state = await setupRelay(page, { scheme, view: "defaults" })
      // A hook without recorded decisions needs only its editable parameters.
      state.installs = state.installs.filter((item) => item.document !== "ask-shell")
      const workflowPositions = positions(state, "relay-tdd_feature")
      const hookPositions = positions(state, "ask-shell")

      await page.goto("/orchestra/workflows")
      await expect(page.getByRole("button", { name: "New workflow", exact: true })).toBeEnabled()
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-workflow-library`)
      await page.goto("/orchestra/workflows/relay-tdd_feature")
      await expect(canvas(page).locator(".wf-node")).toHaveCount(6)
      await expect(editor(page).getByRole("button", { name: "Canvas", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      )
      await expect(canvas(page).locator(".wf-label")).toContainText([
        "Workflow start",
        "Inject context",
        "Write code (TDD)",
        "Implement gate",
        "Self review",
        "Review gate",
      ])
      await insideViewport(page, tile(page, "relay-start"))
      await expect
        .poll(async () => (await tile(page, "relay-start").boundingBox())?.width ?? 0)
        .toBeGreaterThanOrEqual(80)
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-workflow`)

      await tile(page, "relay-start").click()
      await canvas(page).press("Enter")
      await expect(details(page)).toHaveAccessibleName("Workflow start")
      await details(page).getByRole("button", { name: "Next: Inject context", exact: true }).click()
      await expect(details(page)).toHaveAccessibleName("Inject context")
      await expect(details(page).getByRole("textbox", { name: "Text", exact: true })).toBeVisible()
      await insideViewport(page, details(page))
      await insideViewport(page, details(page).getByRole("button", { name: "Done", exact: true }))
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-workflow-details`)
      await details(page).getByRole("button", { name: "Previous: Workflow start", exact: true }).click()
      await expect(details(page)).toHaveAccessibleName("Workflow start")
      await details(page).getByRole("button", { name: "Done", exact: true }).click()
      await expect(details(page)).toHaveCount(0)
      await expect(canvas(page)).toBeFocused()

      await editor(page).getByRole("button", { name: "List", exact: true }).click()
      await expect(plan(page).locator("[data-phase]")).toHaveCount(2)
      await expect(
        plan(page).locator('[data-step="implement.write"] [data-slot="step-context"]'),
      ).toContainText("Task: add a token-bucket rate limiter to the gateway.")
      await expect(plan(page).locator('[data-step="implement.checklist"] .wf-step-checks')).toHaveText("3 checks")
      if (width === 390) {
        await expect(plan(page).locator('[data-step="implement.write"] .wf-step-main')).toBeInViewport({ ratio: 0.9 })
      }
      if (width === 1280) {
        await expect(plan(page).locator(".wf-inspector .wf-recv").first()).toBeVisible()
      }
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-workflow-list`)

      await page.goto("/orchestra/hooks")
      await expect(page.getByRole("button", { name: "New hook", exact: true })).toBeVisible()
      await expect(
        page.locator('[data-document="ask-shell"]').getByText("Ask before risky commands", { exact: true }),
      ).toBeVisible()
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-hook-library`)
      await page.goto("/orchestra/hooks/ask-shell")
      await expect(canvas(page).locator(".wf-node")).toHaveCount(5)
      await expect(editor(page).getByRole("button", { name: "Canvas", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      )
      await expect(canvas(page).locator(".wf-port-label")).toHaveText(["Yes", "No", "Yes", "No"])
      await insideViewport(page, tile(page, "t"))
      await expect.poll(async () => (await tile(page, "t").boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(80)
      await expect(editor(page).getByRole("switch", { name: "Installed in this project", exact: true })).toBeVisible()
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-hooks`)

      await tile(page, "t").click()
      await canvas(page).press("Enter")
      await expect(details(page)).toHaveAccessibleName("Before shell command")
      await details(page).getByRole("button", { name: "Next: Push command", exact: true }).click()
      await expect(details(page)).toHaveAccessibleName("Push command")
      await expect(details(page).getByRole("region", { name: "Parameters", exact: true })).toBeVisible()
      await expect(details(page).getByRole("region", { name: "Input", exact: true })).toHaveCount(0)
      await expect(details(page).getByRole("region", { name: "Output", exact: true })).toHaveCount(0)
      await insideViewport(page, details(page))
      await insideViewport(page, details(page).getByRole("button", { name: "Done", exact: true }))
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-hook-details`)
      await details(page).getByRole("button", { name: "Previous: Before shell command", exact: true }).click()
      await expect(details(page)).toHaveAccessibleName("Before shell command")
      await page.keyboard.press("Escape")
      await expect(details(page)).toHaveCount(0)
      await expect(canvas(page)).toBeFocused()

      // Inspecting and navigating never turns a visual projection into an authoring change.
      expect(state.writes).toEqual([])
      expect(positions(state, "relay-tdd_feature")).toEqual(workflowPositions)
      expect(positions(state, "ask-shell")).toEqual(hookPositions)

      // The legacy hook has an alternate Allow branch. List must not silently discard that wiring.
      await editor(page).getByRole("button", { name: "List", exact: true }).click()
      await expect(rule(page).getByText("This hook has its own wiring", { exact: true })).toBeVisible()
      await rule(page).getByRole("button", { name: "Open canvas", exact: true }).click()
      await expect(canvas(page).locator(".wf-node")).toHaveCount(5)
      expect(state.writes).toEqual([])
      expect(positions(state, "ask-shell")).toEqual(hookPositions)

      // Capture the supported rule composition from the shipped template through the real create flow.
      await createAskHook(page, `List review ${scheme} ${width}`)
      await editor(page).getByRole("button", { name: "List", exact: true }).click()
      await expect(rule(page).locator('[data-slot="hook-rule-when"]')).toBeVisible()
      await expect(
        rule(page).locator('.wf-rule-cond[data-node="push"]').getByRole("textbox", { name: "Matches", exact: true }),
      ).toHaveValue("git push *")
      await expect(
        rule(page).locator('.wf-rule-cond[data-node="delete"]').getByRole("textbox", { name: "Matches", exact: true }),
      ).toHaveValue("rm -rf *")
      await expect(rule(page).locator('[data-slot="hook-rule-then"]')).toBeVisible()
      if (width === 390) {
        const condition = rule(page).locator('.wf-rule-cond[data-node="push"]')
        const remove = condition.locator("button.mx-btn.icon")
        await expect(remove).toHaveCSS("min-height", "36px")
        await expect(remove).toHaveCSS("width", "36px")
        await expect.poll(() => condition.evaluate((row) => {
          const bounds = row.getBoundingClientRect()
          const input = row.querySelector("input")!.getBoundingClientRect()
          const button = row.querySelector("button")!.getBoundingClientRect()
          return input.width > 0 && button.width >= 36 &&
            input.left >= bounds.left - 1 && button.right <= bounds.right + 1 &&
            Math.abs(input.top - button.top) <= 1
        })).toBe(true)
      }
      await noPageOverflow(page)
      await capture(page, info, `${scheme}-${width}-hook-list`)
    })
  }
}

test("relay refinement: compact hook order preserves names, states and reachable controls", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 740 })
  const state = await setupRelay(page, { view: "defaults" })
  const longName = "Review the complete integration and compatibility verification for maintained workspace hooks"
  state.documents.find((item) => item.id === "ask-shell")!.name = longName
  state.installs.find((item) => item.document === "ask-shell")!.enabled = false
  await page.goto("/orchestra/hooks")
  await page.getByRole("button", { name: "Order", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Hook order", exact: true })
  const row = dialog.locator('[data-install="inst-ask"]')
  const name = row.locator(".hk-order-name")
  await expect(name).toHaveText(longName)
  await expect(name).toHaveAttribute("title", longName)
  await expect(row.locator(".mx-badge")).toHaveText("Paused")
  await expect(row.locator('[data-move="up"]')).toHaveCSS("width", "36px")
  await expect(row.locator('[data-move="down"]')).toHaveCSS("width", "36px")
  await expect.poll(() => row.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const name = element.querySelector(".hk-order-name")!.getBoundingClientRect()
    const badge = element.querySelector(".mx-badge")!.getBoundingClientRect()
    const up = element.querySelector('[data-move="up"]')!.getBoundingClientRect()
    const down = element.querySelector('[data-move="down"]')!.getBoundingClientRect()
    return name.width > 0 && badge.width > 0 && up.width >= 36 && down.width >= 36 &&
      name.bottom <= badge.top + 1 && name.bottom <= up.top + 1 &&
      [name, badge, up, down].every((box) => box.left >= bounds.left - 1 && box.right <= bounds.right + 1)
  })).toBe(true)
  await noPageOverflow(page)
  await capture(page, info, "hook-order-compact")
  await dialog.getByRole("button", { name: "Done", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(state.writes).toEqual([])
})

test("relay refinement: a template's missing context leads to its field, then phases and a new step can be published", async ({
  page,
}, info) => {
  const state = await setupRelay(page, { view: "defaults" })
  await page.goto("/orchestra/workflows/new")
  const create = page.getByRole("dialog", { name: "New workflow", exact: true })
  await expect(create.getByRole("radio", { name: /Start from scratch/ })).toHaveAttribute("aria-checked", "true")
  await create.getByRole("radio", { name: /Test-driven feature/ }).click()
  await create.getByRole("textbox", { name: "Name", exact: true }).fill("TDD refinement")
  await create.getByRole("button", { name: "Create and open", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/workflows\/doc-\d+$/)
  await expect(canvas(page).locator(".wf-node")).toHaveCount(6)
  const id = page.url().split("/").at(-1)!
  const publish = editor(page).getByRole("button", { name: "Publish", exact: true })
  await expect(publish).toBeDisabled()
  await expect(publish).toHaveAccessibleDescription("Fix the issues before publishing")
  await capture(page, info, "workflow-created-from-approved-template")
  await editor(page).getByRole("button", { name: "1 issue", exact: true }).click()
  await page.getByRole("menuitem", { name: "Inject context needs text or a file to hand over.", exact: true }).click()
  await expect(details(page)).toHaveAccessibleName("Inject context")
  const context = details(page).getByRole("textbox", { name: "Text", exact: true })
  await expect(context).toHaveAttribute("aria-invalid", "true")
  await expect(context).toHaveAccessibleDescription("Inject context needs text or a file to hand over.")
  await expect(context).toBeFocused()
  await capture(page, info, "workflow-context-required")

  const contextSaved = page.waitForRequest(
    (request) => request.method() === "PATCH" && new URL(request.url()).pathname === `/api/relay/document/${id}`,
  )
  await context.fill("Implement session recovery and prove it with a failing test first.")
  await expect(context).toHaveAttribute("aria-invalid", "false")
  const contextBody = (await contextSaved).postDataJSON() as SavedDocument
  expect(contextBody.nodes.find((node) => node.id === "implement.inject_context")?.parameters.text).toBe(
    "Implement session recovery and prove it with a failing test first.",
  )
  await expect(saved(page)).toBeVisible()
  await details(page).getByRole("button", { name: "Done", exact: true }).click()
  await expect(publish).toBeEnabled()
  await expect(editor(page).locator(".wf-issues")).toHaveCount(0)

  await fitRelayCanvas(page)
  await capture(page, info, "workflow-approved-material-overview")
  await canvas(page).locator('[data-protocol="implement"]').click()
  await expect(details(page)).toHaveAccessibleName("Workflow start")
  const instructions = details(page).getByRole("textbox", { name: "Implement (TDD) instructions", exact: true })
  await expect(instructions).toBeVisible()
  await expect(instructions).toBeFocused()
  const phaseSaved = page.waitForRequest(
    (request) => request.method() === "PATCH" && new URL(request.url()).pathname === `/api/relay/document/${id}`,
  )
  await instructions.fill("Write the regression before implementation; keep every change scoped to recovery.")
  const phaseBody = (await phaseSaved).postDataJSON() as SavedDocument
  expect(phaseBody.nodeGroups.find((phase) => phase.id === "implement")?.description).toBe(
    "Write the regression before implementation; keep every change scoped to recovery.",
  )
  await expect(saved(page)).toBeVisible()
  await capture(page, info, "workflow-phase-instructions")
  await details(page).getByRole("button", { name: "Done", exact: true }).click()

  await fitRelayCanvas(page)
  await tile(page, "review.checklist").click()
  await canvas(page).press("n")
  const add = page.locator('[data-component="relay-add-panel"]')
  await expect(add).toBeVisible()
  await add.getByRole("option", { name: /Agent step/ }).click()
  await expect(details(page)).toHaveAccessibleName("Agent step")
  const stepInstructions = details(page).getByRole("textbox", { name: "Instructions", exact: true })
  await expect(stepInstructions).toHaveAccessibleDescription(
    "No instructions yet. The agent only has the phase instructions to go on.",
  )
  await stepInstructions.fill("Summarize the recovery behavior and evidence.")
  await expect(stepInstructions).toHaveAccessibleName("Instructions")
  await expect(stepInstructions).toHaveAccessibleDescription("")
  await expect(saved(page)).toBeVisible()
  await details(page).getByRole("button", { name: "Done", exact: true }).click()
  await expect(canvas(page).locator(".wf-node")).toHaveCount(7)
  await expect(publish).toBeEnabled()
  await publish.click()
  const confirmation = page.getByRole("dialog", { name: "Publish TDD refinement", exact: true })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole("button", { name: "Publish", exact: true }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(editor(page).getByText("Published", { exact: true })).toBeVisible()
  const published = state.documents.find((document) => document.id === id)!
  expect((published.nodes as StoredNode[]).find((node) => node.id === "execute")?.parameters.instructions).toBe(
    "Summarize the recovery behavior and evidence.",
  )
  expect(state.writes.filter((write) => write.path === `/api/relay/document/${id}/publish`)).toHaveLength(1)
  expect(state.writes.some((write) => write.path.startsWith("/api/relay/run"))).toBe(false)
})

test("relay refinement: a new hook invalidates an edited sample and only installs after publishing", async ({
  page,
}, info) => {
  const state = await setupRelay(page, { view: "defaults" })
  const id = await createAskHook(page, "Shell approval refinement")
  await fitRelayCanvas(page)
  await capture(page, info, "hook-created-from-approved-template")
  const install = editor(page).getByRole("switch", { name: "Installed in this project", exact: true })
  await expect(install).toBeDisabled()
  await expect(install).toHaveAttribute("aria-checked", "false")

  const editorTab = editor(page).getByRole("tab", { name: "Editor", exact: true })
  const activityTab = editor(page).getByRole("tab", { name: /^Activity/ })
  await editorTab.focus()
  await editorTab.press("ArrowRight")
  await expect(activityTab).toHaveAttribute("aria-selected", "true")
  await expect(activityTab).toBeFocused()
  await expect(canvas(page)).toHaveCount(0)
  await activityTab.press("ArrowLeft")
  await expect(editorTab).toHaveAttribute("aria-selected", "true")
  await expect(editorTab).toBeFocused()
  await expect(canvas(page).locator(".wf-node")).toHaveCount(4)

  await editor(page).getByRole("button", { name: "Test", exact: true }).click()
  const probe = page.getByRole("dialog", { name: "Test hook", exact: true })
  const result = probe.locator('[data-slot="hook-test-result"]')
  const path = probe.locator('[data-slot="hook-test-path"] [data-node]')
  const messages = probe.locator('[data-slot="hook-test-message"]')
  const writesBefore = state.writes.length
  await probe.getByRole("textbox", { name: "Command", exact: true }).fill("rm -rf build/")
  await probe.getByRole("button", { name: "Run test", exact: true }).click()
  await expect(result).toBeVisible()
  await expect(result).toContainText("Ask")
  await expect(
    probe
      .locator('[data-slot="hook-test-message"][data-node="ask"]')
      .getByText("This command changes shared state. Approve to continue.", { exact: true }),
  ).toBeVisible()
  expect(await path.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-node")))).toEqual([
    "event",
    "push",
    "delete",
    "ask",
  ])
  await capture(page, info, "hook-test-ask")

  await probe.getByRole("textbox", { name: "Command", exact: true }).fill("git status")
  await expect(result).toHaveCount(0)
  await expect(path).toHaveCount(0)
  await expect(messages).toHaveCount(0)
  await probe.getByRole("button", { name: "Run test", exact: true }).click()
  await expect(result).toContainText("No action reached")
  await expect(messages).toHaveCount(0)
  expect(await path.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-node")))).toEqual([
    "event",
    "push",
    "delete",
  ])
  expect(state.writes).toHaveLength(writesBefore)
  await capture(page, info, "hook-test-no-action")
  await probe.getByRole("button", { name: "Done", exact: true }).click()
  await expect(probe).toHaveCount(0)
  await expect(canvas(page).locator(".wf-banner")).toContainText("Draft test")

  // A closed simulation is still tied to its draft; editing the rule must clear the canvas's old result too.
  await fitRelayCanvas(page)
  await capture(page, info, "hook-simulated-path")
  await tile(page, "push").dblclick()
  await expect(details(page)).toHaveAccessibleName("Push command")
  const matches = details(page).getByRole("textbox", { name: "Matches", exact: true })
  await expect(matches).toHaveAccessibleDescription(/^The whole command must match:/)
  const changed = page.waitForRequest(
    (request) => request.method() === "PATCH" && new URL(request.url()).pathname === `/api/relay/document/${id}`,
  )
  await matches.fill("git push origin *")
  await expect(canvas(page).locator(".wf-banner")).toHaveCount(0)
  await expect(canvas(page).locator(".wf-node.dim")).toHaveCount(0)
  expect(
    ((await changed).postDataJSON() as SavedDocument).nodes.find((node) => node.id === "push")?.parameters.pattern,
  ).toBe("git push origin *")
  await expect(saved(page)).toBeVisible()
  await details(page).getByRole("button", { name: "Done", exact: true }).click()

  await editor(page).getByRole("button", { name: "Publish", exact: true }).click()
  const confirmation = page.getByRole("dialog", { name: "Publish Shell approval refinement", exact: true })
  await confirmation.getByRole("button", { name: "Publish", exact: true }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(install).toBeEnabled()
  const installed = page.waitForRequest(
    (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/relay/hook",
  )
  await install.click()
  expect((await installed).postDataJSON()).toEqual({ document: id })
  await expect(install).toHaveAttribute("aria-checked", "true")
  expect(state.installs.find((item) => item.document === id)).toMatchObject({ enabled: true })
})

test("relay refinement: independent view choices survive reload and a dragged node alone changes stored coordinates", async ({
  page,
}) => {
  const state = await setupRelay(page, { view: "defaults" })
  const before = positions(state, "protect-generated")
  await page.goto("/orchestra/workflows/relay-tdd_feature")
  await expect(canvas(page).locator(".wf-node")).toHaveCount(6)
  await editor(page).getByRole("button", { name: "List", exact: true }).click()
  await expect(page.locator('[data-component="relay-plan"]')).toBeVisible()
  await page.goto("/orchestra/hooks/protect-generated")
  await expect(canvas(page).locator(".wf-node")).toHaveCount(4)
  await editor(page).getByRole("button", { name: "List", exact: true }).click()
  await expect(page.locator('[data-component="relay-rule"]')).toBeVisible()

  await page.goto("/orchestra/workflows/relay-tdd_feature")
  await expect(editor(page).getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true")
  await page.reload()
  await expect(page.locator('[data-component="relay-plan"]')).toBeVisible()
  await editor(page).getByRole("button", { name: "Canvas", exact: true }).click()
  await page.goto("/orchestra/hooks/protect-generated")
  await expect(editor(page).getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true")
  await page.reload()
  await expect(page.locator('[data-component="relay-rule"]')).toBeVisible()
  await editor(page).getByRole("button", { name: "Canvas", exact: true }).click()
  await expect(canvas(page).locator(".wf-node")).toHaveCount(4)
  await fitRelayCanvas(page)
  expect(state.writes).toEqual([])
  expect(positions(state, "protect-generated")).toEqual(before)

  const target = (await tile(page, "c").boundingBox())!
  const trigger = (await tile(page, "t").boundingBox())!
  const block = (await tile(page, "b").boundingBox())!
  const allow = (await tile(page, "a").boundingBox())!
  // Derive displayed units from the actual graph, so this checks inverse drag at any zoom or projection.
  const unit = {
    x: Math.abs((target.x - trigger.x) / (before.c[0] - before.t[0])),
    y: Math.abs((allow.y - block.y) / (before.a[1] - before.b[1])),
  }
  const delta = { x: 83, y: 37 }
  const moved = page.waitForRequest(
    (request) =>
      request.method() === "PATCH" && new URL(request.url()).pathname === "/api/relay/document/protect-generated",
  )
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2 + delta.x, target.y + target.height / 2 + delta.y, { steps: 10 })
  await page.mouse.up()
  const body = (await moved).postDataJSON() as SavedDocument
  await expect(saved(page)).toBeVisible()
  const after = Object.fromEntries(body.nodes.map((node) => [node.id, node.position]))
  expect(after.c).not.toEqual(before.c)
  expect(after.c.every(Number.isInteger)).toBe(true)
  expect(Object.fromEntries(Object.entries(after).filter(([id]) => id !== "c"))).toEqual(
    Object.fromEntries(Object.entries(before).filter(([id]) => id !== "c")),
  )
  const rendered = (await tile(page, "c").boundingBox())!
  // Whole-number positions snap to the existing 8-unit grid: tolerate half a cell, plus subpixel rounding.
  expect(Math.abs(rendered.x - target.x - delta.x)).toBeLessThanOrEqual(unit.x * 4 + 0.5)
  expect(Math.abs(rendered.y - target.y - delta.y)).toBeLessThanOrEqual(unit.y * 4 + 0.5)

  await fitRelayCanvas(page)
  const placed = (await tile(page, "c").boundingBox())!
  const placedOrigin = (await tile(page, "t").boundingBox())!
  const writes = state.writes.length
  await page.reload()
  await expect(canvas(page).locator(".wf-node")).toHaveCount(4)
  await expect(editor(page).getByRole("button", { name: "Canvas", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await fitRelayCanvas(page)
  await expect
    .poll(async () => {
      const restored = (await tile(page, "c").boundingBox())!
      const origin = (await tile(page, "t").boundingBox())!
      return Math.max(
        Math.abs(restored.x - origin.x - (placed.x - placedOrigin.x)),
        Math.abs(restored.y - origin.y - (placed.y - placedOrigin.y)),
      )
    })
    .toBeLessThanOrEqual(0.5)
  expect(positions(state, "protect-generated")).toEqual(after)
  expect(state.writes).toHaveLength(writes)
})

test("relay refinement: List exposes attached context, real checks and phase instructions without changing topology", async ({
  page,
}, info) => {
  const state = await setupRelay(page, { view: "defaults" })
  const id = "relay-tdd_feature"
  const before = positions(state, id)
  const connections = structuredClone(state.documents.find((item) => item.id === id)!.connections)
  await page.goto("/orchestra/workflows/relay-tdd_feature")
  await expect(canvas(page).locator(".wf-node")).toHaveCount(6)
  await editor(page).getByRole("button", { name: "List", exact: true }).click()
  const writing = plan(page).locator('[data-step="implement.write"]')
  const attachment = writing.locator('[data-slot="step-context"]').getByRole("button")
  await expect(attachment).toContainText("Task: add a token-bucket rate limiter to the gateway.")
  await expect(writing.locator(".wf-context")).toHaveCount(0)
  await attachment.click()
  await expect(writing.locator(".wf-step-main")).toHaveAttribute("aria-expanded", "true")
  const text = writing.getByRole("textbox", { name: "Text", exact: true })
  await expect(text).toHaveValue("Task: add a token-bucket rate limiter to the gateway.")
  const contextSaved = page.waitForRequest(
    (request) => request.method() === "PATCH" && new URL(request.url()).pathname === `/api/relay/document/${id}`,
  )
  await text.fill("Context edited from the workflow list.")
  expect(
    ((await contextSaved).postDataJSON() as SavedDocument).nodes.find(
      (node) => node.id === "implement.inject_context",
    )?.parameters.text,
  ).toBe("Context edited from the workflow list.")
  await expect(saved(page)).toBeVisible()
  await capture(page, info, "workflow-list-context")
  await writing.locator(".wf-step-main").click()
  await expect(attachment).toContainText("Context edited from the workflow list.")

  const gate = plan(page).locator('[data-step="implement.checklist"]')
  await expect(gate.locator("[data-check]")).toHaveCount(0)
  await gate.locator(".wf-step-checks").click()
  await expect(gate.locator(".wf-step-main")).toHaveAttribute("aria-expanded", "true")
  await expect(gate.locator("[data-check]")).toHaveCount(3)
  expect(
    await gate.locator("[data-check]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-check"))),
  ).toEqual(["tests_written", "implementation_done", "suite_green"])
  const command = gate.locator('[data-check="suite_green"]').getByRole("combobox", { name: "Command", exact: true })
  await expect(command).toHaveValue("${test_cmd}")
  const checkSaved = page.waitForRequest(
    (request) => request.method() === "PATCH" && new URL(request.url()).pathname === `/api/relay/document/${id}`,
  )
  await command.fill("bun test")
  const checked = ((await checkSaved).postDataJSON() as SavedDocument).nodes.find(
    (node) => node.id === "implement.checklist",
  )!
  expect(JSON.parse(String(checked.parameters.checklist))).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: "suite_green", cmd: "bun test" })]),
  )
  await expect(saved(page)).toBeVisible()
  await capture(page, info, "workflow-list-checks")
  await gate.locator(".wf-step-main").click()

  const phase = plan(page).locator('[data-phase="implement"]')
  const protocol = phase.getByRole("button", { name: /^Instructions(?: |$)/ })
  await protocol.click()
  await expect(protocol).toHaveAttribute("aria-expanded", "true")
  const instructions = phase.getByRole("textbox", { name: /^Implement \(TDD\) instructions/ })
  const phaseSaved = page.waitForRequest(
    (request) => request.method() === "PATCH" && new URL(request.url()).pathname === `/api/relay/document/${id}`,
  )
  await instructions.fill("Keep the implementation small and run the declared checks.")
  expect(
    ((await phaseSaved).postDataJSON() as SavedDocument).nodeGroups.find((item) => item.id === "implement"),
  ).toMatchObject({ description: "Keep the implementation small and run the declared checks." })
  await expect(saved(page)).toBeVisible()
  await protocol.click()
  await expect(
    phase.getByRole("button", { name: "Keep the implementation small and run the declared checks.", exact: true }),
  ).toBeVisible()
  await capture(page, info, "workflow-list-phase")
  expect(positions(state, id)).toEqual(before)
  expect(state.documents.find((item) => item.id === id)!.connections).toEqual(connections)

  await page.reload()
  await expect(editor(page).getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(attachment).toContainText("Context edited from the workflow list.")
  await gate.locator(".wf-step-checks").click()
  await expect(command).toHaveValue("bun test")
  await expect(
    phase.getByRole("button", { name: "Keep the implementation small and run the declared checks.", exact: true }),
  ).toBeVisible()
})

test("relay refinement: Hook List edits the same conditions and approval message shown on Canvas", async ({
  page,
}, info) => {
  const state = await setupRelay(page, { view: "defaults" })
  const id = await createAskHook(page, "List approval refinement")
  const before = positions(state, id)
  const connections = structuredClone(state.documents.find((item) => item.id === id)!.connections)
  await editor(page).getByRole("button", { name: "List", exact: true }).click()
  const matches = rule(page)
    .locator('.wf-rule-cond[data-node="push"]')
    .getByRole("textbox", { name: "Matches", exact: true })
  await expect(matches).toHaveValue("git push *")
  const conditionSaved = page.waitForRequest((request) => {
    if (request.method() !== "PATCH" || new URL(request.url()).pathname !== `/api/relay/document/${id}`) return false
    return (
      (request.postDataJSON() as SavedDocument).nodes.find((node) => node.id === "push")?.parameters.pattern ===
      "git push origin *"
    )
  })
  // Typing must preserve the same focused field as each input updates the rule graph.
  await matches.focus()
  await matches.press("End")
  await matches.press("ArrowLeft")
  await matches.pressSequentially("origin ")
  await expect(matches).toBeFocused()
  await expect(matches).toHaveValue("git push origin *")
  expect(
    ((await conditionSaved).postDataJSON() as SavedDocument).nodes.find((node) => node.id === "push")?.parameters.pattern,
  ).toBe("git push origin *")
  await expect(saved(page)).toBeVisible()

  const action = rule(page).locator('article[data-node="ask"]')
  const message = action.getByRole("textbox", { name: /^Shown to the approver/ })
  const messageSaved = page.waitForRequest(
    (request) => request.method() === "PATCH" && new URL(request.url()).pathname === `/api/relay/document/${id}`,
  )
  await message.fill("Confirm this push with the project owner.")
  expect(
    ((await messageSaved).postDataJSON() as SavedDocument).nodes.find((node) => node.id === "ask")?.parameters.message,
  ).toBe("Confirm this push with the project owner.")
  await expect(saved(page)).toBeVisible()
  await action.locator(".wf-step-main").click()
  await expect(action.locator(".wf-step-main")).toHaveAttribute("aria-expanded", "false")
  await expect(action.locator(".wf-step-main")).toContainText("Confirm this push with the project owner.")
  await capture(page, info, "hook-list-edited")

  await editor(page).getByRole("button", { name: "Canvas", exact: true }).click()
  await expect(canvas(page).locator(".wf-node")).toHaveCount(4)
  await fitRelayCanvas(page)
  await tile(page, "push").dblclick()
  await expect(details(page).getByRole("textbox", { name: "Matches", exact: true })).toHaveValue("git push origin *")
  await details(page).getByRole("button", { name: "Done", exact: true }).click()
  await fitRelayCanvas(page)
  await tile(page, "ask").dblclick()
  await expect(details(page).getByRole("textbox", { name: /^Shown to the approver/ })).toHaveValue(
    "Confirm this push with the project owner.",
  )
  await details(page).getByRole("button", { name: "Done", exact: true }).click()
  expect(positions(state, id)).toEqual(before)
  expect(state.documents.find((item) => item.id === id)!.connections).toEqual(connections)
  expect(state.writes.some((write) => write.path.startsWith("/api/relay/run"))).toBe(false)
})

test("relay refinement: only an observed running step animates and reduced motion preserves its readable state", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const state = await setupRelay(page, { view: "defaults" })
  const before = positions(state, "relay-tdd_feature")
  let running = false
  await page.route(/\/api\/relay\/run(?:\?|$)/, async (route) => {
    const request = route.request()
    if (request.method() !== "GET") return route.fallback()
    const run = {
      runID: "run-relay-refinement",
      documentID: "relay-tdd_feature",
      status: "running",
      position: "implement.write",
      startedAt: 1_700_000_000_000,
      steps: [{ wp: "implement.write", status: "running", attempts: 1, checks: [] }],
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ location: { directory }, data: running ? [run] : [] }),
    })
  })
  await page.goto("/orchestra/workflows/relay-tdd_feature")
  await expect(canvas(page).locator(".wf-node")).toHaveCount(6)
  await expect(canvas(page).locator('[data-state="run"]')).toHaveCount(0)
  await expect.poll(() => loopingAnimations(canvas(page))).toBe(0)

  running = true
  await page.reload()
  const active = canvas(page).locator('.wf-node[data-id="implement.write"]')
  await expect(active).toHaveAttribute("data-state", "run")
  await expect(tile(page, "implement.write")).toHaveAccessibleDescription("running")
  await fitRelayCanvas(page)
  await expect.poll(() => loopingAnimations(active)).toBe(1)
  await expect.poll(() => loopingAnimations(canvas(page))).toBe(1)
  const plate = tile(page, "implement.write")
  const box = (await plate.boundingBox())!
  const glyph = active.locator(".wf-node-glyph")
  await plate.hover()
  await expect
    .poll(() =>
      glyph.evaluate((element) => {
        const transform = getComputedStyle(element).transform
        return transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42
      }),
    )
    .toBeLessThan(0)
  await expect.poll(() => glyph.evaluate((element) => element.getAnimations().length)).toBe(0)
  const hovered = (await plate.boundingBox())!
  expect(Math.max(Math.abs(hovered.x - box.x), Math.abs(hovered.y - box.y))).toBeLessThanOrEqual(0.5)

  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect.poll(() => loopingAnimations(canvas(page))).toBe(0)
  await expect(plate).toHaveAccessibleDescription("running")
  await expect(active).toHaveAttribute("data-state", "run")
  await expect(glyph).toHaveCSS("transform", "none")
  await plate.click()
  await canvas(page).press("Enter")
  await expect(details(page)).toHaveAccessibleName("Write code (TDD)")
  await details(page).getByRole("button", { name: "Done", exact: true }).click()
  await expect(canvas(page)).toBeFocused()
  expect(state.writes).toEqual([])
  expect(positions(state, "relay-tdd_feature")).toEqual(before)
})

import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { mockOrchestraServer } from "../utils/mock-server"
import { expectAppVisible } from "../utils/waits"

const draftID = "draft_new_session_panel_corner"
const directory = "C:/Orchestra/NewSessionPanelCorner"
const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`

test.use({ deviceScaleFactor: 1 })

test.describe("Orchestra layout", () => {
  test.use({ viewport: { width: 935, height: 522 } })

  for (const scheme of ["dark", "light"] as const) {
    test(`matches the rounded panel corners to the ${scheme} Orchestra backdrop`, async ({ page }, testInfo) => {
      const corners = await readPanelCorners(page, testInfo, scheme)
      // The glass panel is transparent outside its 10px radius: each corner must show the same workspace
      // backdrop as the gutter just outside it, never a differently coloured layer behind the panel.
      expect(
        corners.filter(
          (corner) =>
            corner.pixel[3] !== 255 ||
            corner.pixel.slice(0, 3).some((value, index) => Math.abs(value - corner.backdrop[index]) > 6),
        ),
      ).toEqual([])
    })
  }
})

test.describe("narrow viewport", () => {
  test.use({ viewport: { width: 760, height: 522 } })

  test("matches the rounded panel corners to the dark new-session background", async ({ page }, testInfo) => {
    const corners = await readPanelCorners(page, testInfo, "dark")
    // The Orchestra palette's near-black is #080c11.
    expect(
      corners.filter(
        ({ pixel: [red, green, blue, alpha] }) => !(red <= 8 && green <= 12 && blue <= 17 && alpha === 255),
      ),
    ).toEqual([])
  })
})

for (const scheme of ["dark", "light"] as const) {
  for (const scenario of [
    { width: 935, height: 522, locale: "en", zoom: 1 },
    { width: 480, height: 360, locale: "en", zoom: 1 },
    { width: 1280, height: 900, locale: "br", zoom: 2 },
    { width: 480, height: 360, locale: "ar", zoom: 1 },
    { width: 360, height: 250, locale: "br", zoom: 1 },
  ]) {
    test(`provider guidance stays below the composer at ${scenario.width}x${scenario.height} in ${scheme}/${scenario.locale}/zoom${scenario.zoom}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize(scenario)
      await page.emulateMedia({ reducedMotion: "reduce" })
      const panel = await openNewSession(page, scheme, scenario.locale)
      await page.locator("html").evaluate((element, zoom) => {
        element.style.zoom = String(zoom)
      }, scenario.zoom)
      await expect(page.locator("html")).toHaveAttribute("dir", scenario.locale === "ar" ? "rtl" : "ltr")
      const composer = panel.locator('[data-component="prompt-input-v2"]')
      const tip = panel.locator('[data-component="provider-tip"]')
      await expect(tip).toBeVisible()
      await expect
        .poll(async () => {
          const bounds = await Promise.all([composer.boundingBox(), tip.boundingBox()])
          if (!bounds[0] || !bounds[1]) return false
          return bounds[0].y + bounds[0].height + 8 <= bounds[1].y
        })
        .toBe(true)
      const names =
        scenario.locale === "br"
          ? ["Conecte um provedor para começar", "Usar sua assinatura do Claude (modo Claude)", "Descartar"]
          : [
              "Connect a provider to start",
              "Use your Claude subscription (Claude mode)",
              scenario.locale === "ar" ? "إهمال" : "Dismiss",
            ]
      const connect = tip.getByRole("button", { name: names[0], exact: true })
      // Reach the guidance through the actual sequential focus order, including the project controls.
      await composer.getByRole("textbox").focus()
      const count = await panel
        .locator('button:visible:not([disabled]):not([tabindex="-1"]), [href]:visible, [tabindex="0"]:visible')
        .count()
      for (let step = 0; step <= count; step++) {
        await page.keyboard.press("Tab")
        if (await connect.evaluate((element) => element === document.activeElement)) break
        expect(await panel.evaluate((element) => element.contains(document.activeElement))).toBe(true)
      }
      await expect(connect).toBeFocused()
      for (const [index, name] of names.entries()) {
        if (index > 0) await page.keyboard.press("Tab")
        const button = tip.getByRole("button", { name, exact: true })
        await expect(button).toBeFocused()
        await expect(button).toBeInViewport()
        expect(
          await button.evaluate((element) => {
            const box = element.getBoundingClientRect()
            return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
          }),
        ).toBe(true)
      }
      for (const name of names.slice(0, -1).reverse()) {
        await page.keyboard.press("Shift+Tab")
        await expect(tip.getByRole("button", { name, exact: true })).toBeFocused()
      }
      await page.screenshot({
        path: testInfo.outputPath(
          `provider-guidance-${scheme}-${scenario.width}-${scenario.locale}-${scenario.zoom}.png`,
        ),
        animations: "disabled",
      })
    })
  }
}

async function openNewSession(page: Page, scheme: "dark" | "light", locale = "en") {
  await mockOrchestraServer(page, {
    directory,
    project: {
      id: "proj_new_session_panel_corner",
      worktree: directory,
      vcs: "git",
      name: "new-session-panel-corner",
      time: { created: 1700000000000, updated: 1700000000000 },
      sandboxes: [],
    },
    provider: { all: [], connected: [], default: {} },
    sessions: [],
    pageMessages: () => ({ items: [] }),
  })
  await page.addInitScript(
    ({ directory, draftID, server, scheme, locale }) => {
      // The fixed tabs toast and its shadow sit next to the bottom-right panel corner.
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          projects: { local: [{ worktree: directory, expanded: true }] },
          lastProject: { local: directory },
        }),
      )
      localStorage.setItem(
        "orchestra.window.browser.dat:tabs",
        JSON.stringify([{ type: "draft", draftID, server, directory }]),
      )
    },
    { directory, draftID, server, scheme, locale },
  )

  await page.goto(`/new-session?draftId=${draftID}`)
  await expectAppVisible(page.locator('[data-component="prompt-input"]'))
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", scheme)
  const panel = page.locator('main [data-component="session-new-design"]')
  await expect(panel).toHaveCount(1)
  return panel
}

async function readPanelCorners(page: Page, testInfo: TestInfo, scheme: "dark" | "light") {
  const panel = await openNewSession(page, scheme)
  const box = await panel.boundingBox()
  if (!box) throw new Error("New-session panel bounds are unavailable")

  const left = Math.floor(box.x)
  const top = Math.floor(box.y)
  const right = Math.ceil(box.x + box.width) - 1
  const bottom = Math.ceil(box.y + box.height) - 1
  const screenshot = await page.screenshot({ path: testInfo.outputPath(`new-session-${scheme}.png`) })
  return page.evaluate(
    async ({ source, corners }) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement("canvas")
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext("2d")
      if (!context) throw new Error("2D canvas is unavailable")
      context.drawImage(image, 0, 0)
      const read = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data)
      return corners.map((corner) => ({
        at: [corner.x, corner.y],
        pixel: read(corner.x, corner.y),
        backdrop: read(corner.x + corner.dx, corner.y + corner.dy),
      }))
    },
    {
      source: `data:image/png;base64,${screenshot.toString("base64")}`,
      // Sample two pixels horizontally into the 6px gutter, at the same height. A diagonal step at
      // the bottom crosses the outer shell's rounded clip and samples its antialias/page background.
      corners: [
        { x: left, y: top, dx: -2, dy: 0 },
        { x: right, y: top, dx: 2, dy: 0 },
        { x: left, y: bottom, dx: -2, dy: 0 },
        { x: right, y: bottom, dx: 2, dy: 0 },
      ],
    },
  )
}

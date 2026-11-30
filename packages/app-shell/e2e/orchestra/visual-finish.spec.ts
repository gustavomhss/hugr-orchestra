import { expect, test, type Locator, type Page } from "@playwright/test"
import { contrast, over, parseColor } from "../../src/orchestra/palette/color"
import { setup, openSchedule } from "./chapter-schedule.fixture"
import { setupInboxRecovery } from "./inbox-recovery.fixture"
import { boardFixture, json, server, setupApp, setupAtlas } from "./visual-finish.fixture"

test.use({ viewport: { width: 1440, height: 960 }, serviceWorkers: "block", locale: "en-US", timezoneId: "UTC" })

async function filledText(label: Locator) {
  const measured = await label.evaluate((element) => {
    const css = getComputedStyle(element)
    const parent = element.parentElement
    return {
      text: element.textContent,
      color: css.color,
      background:
        css.backgroundColor === "rgba(0, 0, 0, 0)" && parent
          ? getComputedStyle(parent).backgroundColor
          : css.backgroundColor,
      fontSize: css.fontSize,
    }
  })
  const foreground = parseColor(measured.color)
  const background = parseColor(measured.background)
  expect(foreground, measured.text ?? "foreground").toBeDefined()
  expect(background?.a, "control uses its own opaque fill").toBe(1)
  const ratio = contrast(foreground!, background!)
  expect(ratio, `${measured.text}: ${measured.color} on ${measured.background}`).toBeGreaterThanOrEqual(4.5)
  return { ...measured, ratio }
}

async function capture(page: Page, name: string, measured?: unknown) {
  await page.evaluate(() => document.fonts.ready)
  await test.info().attach(name, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" })
  if (measured)
    await test
      .info()
      .attach(`${name}-computed`, { body: JSON.stringify(measured, null, 2), contentType: "application/json" })
}

async function dialogText(dialog: Locator) {
  const measured = await dialog.evaluate((element) => ({
    background: getComputedStyle(element).backgroundColor,
    samples: Array.from(
      element.querySelectorAll("h2, .mx-dialog-head p, .mx-field > span, input, textarea, select"),
    ).map((item) => {
      const css = getComputedStyle(item)
      return { element: item.tagName, text: item.textContent, color: css.color, background: css.backgroundColor }
    }),
  }))
  const surface = parseColor(measured.background)!
  expect(surface.a).toBe(1)
  expect(measured.samples.length).toBeGreaterThanOrEqual(6)
  return measured.samples.map((sample) => {
    const foreground = parseColor(sample.color)!
    const background = over(parseColor(sample.background)!, surface)
    const ratio = contrast(foreground, background)
    expect(ratio, `${sample.element} ${sample.text}: ${sample.color} on ${measured.background}`).toBeGreaterThanOrEqual(
      4.5,
    )
    return { ...sample, composed: background, ratio }
  })
}

async function textOnGlass(page: Page, labels: Locator[]) {
  await page.evaluate(() => document.fonts.ready)
  const samples = await Promise.all(
    labels.map((label) =>
      label.evaluate((element) => {
        const css = getComputedStyle(element)
        const box = element.getBoundingClientRect()
        let opacity = 1
        for (let parent: Element | null = element; parent; parent = parent.parentElement)
          opacity *= Number(getComputedStyle(parent).opacity)
        return {
          text: element.textContent,
          color: css.color,
          opacity,
          bounds: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
          left: box.left + (parseFloat(css.paddingLeft) > 1 ? 1 : -2),
          right: box.right + (parseFloat(css.paddingRight) > 1 ? -1 : 2),
          y: box.top + box.height / 2,
        }
      }),
    ),
  )
  // Read both the background and visible glyph pixels. CSS ink alone cannot detect glass painted over the text.
  const screenshot = await page.screenshot({ animations: "disabled", scale: "css" })
  const painted = await page.evaluate(
    async ({ source, samples }) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement("canvas")
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext("2d")!
      context.drawImage(image, 0, 0)
      return samples.map((sample) => {
        const backgrounds = [Math.floor(sample.left), Math.ceil(sample.right)].map((x) => {
          const pixel = context.getImageData(
            Math.max(0, Math.min(canvas.width - 1, x)),
            Math.floor(sample.y),
            1,
            1,
          ).data
          return `rgba(${pixel[0]}, ${pixel[1]}, ${pixel[2]}, ${pixel[3] / 255})`
        })
        const left = Math.max(0, Math.floor(sample.bounds.left))
        const top = Math.max(0, Math.floor(sample.bounds.top))
        const width = Math.min(canvas.width, Math.ceil(sample.bounds.right)) - left
        const height = Math.min(canvas.height, Math.ceil(sample.bounds.bottom)) - top
        const pixels = context.getImageData(left, top, width, height).data
        const colors = new Set<number>()
        for (let index = 0; index < pixels.length; index += 4)
          colors.add((pixels[index] << 16) | (pixels[index + 1] << 8) | pixels[index + 2])
        return {
          backgrounds,
          ink: [...colors].map((color) => `#${color.toString(16).padStart(6, "0")}`),
        }
      })
    },
    { source: `data:image/png;base64,${screenshot.toString("base64")}`, samples },
  )
  return samples.map((sample, index) => {
    const color = parseColor(sample.color)!
    const backgrounds = painted[index].backgrounds.map((value) => parseColor(value)!)
    const ratios = backgrounds.map((background) => {
      return contrast(over({ ...color, a: color.a * sample.opacity }, background), background)
    })
    for (const ratio of ratios) expect(ratio, `${sample.text}: readable on painted glass`).toBeGreaterThanOrEqual(4.5)
    const ink = painted[index].ink
      // Use the CSS parser to normalize screenshot bytes to the palette math's 0..1 channels.
      .map((value) => parseColor(value)!)
      .map((pixel) => ({ pixel, ratio: Math.min(...backgrounds.map((background) => contrast(pixel, background))) }))
      .reduce((strongest, current) => (current.ratio > strongest.ratio ? current : strongest))
    expect(ink.ratio, "normalized sRGB contrast cannot exceed 21:1").toBeLessThanOrEqual(21)
    expect(ink.ratio, `${sample.text}: actual painted ink stays above the glass`).toBeGreaterThanOrEqual(4.5)
    return { ...sample, backgrounds: painted[index].backgrounds, ratios, paintedInk: ink }
  })
}

for (const [palette, scheme] of [
  ["dark", "dark"],
  ["light", "light"],
  ["gruvbox", "dark"],
  ["nord", "dark"],
  ["amoled", "dark"],
  ["graphite", "dark"],
  ["github", "light"],
] as const) {
  test(`Atlas selected controls keep readable ink in ${palette}`, async ({ page }) => {
    await setupAtlas(page, scheme, palette)
    await page.goto("/orchestra/atlas/architecture?ch=read&step=0")
    const main = page.locator(".atlas-main")
    await expect(main.getByRole("heading", { level: 1 })).toHaveText("How Atlas keeps knowledge")
    const chapter = main.locator(".at-chapters a.on span")
    const step = main.locator(".at-steps2 li.on a span")
    await expect(step).toHaveText("1")
    const measured = [await filledText(chapter), await filledText(step)]
    expect(
      await main.evaluate((element) => {
        const css = getComputedStyle(element)
        return [
          "--at-ctx-bg",
          "--at-pane-bg",
          "--at-bad-card",
          "--at-tk-k",
          "--at-tk-s",
          "--at-tk-t",
          "--at-llm",
          "--at-on-hue",
          "--at-edge-shadow",
          "--at-edge-shadow-lg",
        ].filter((token) => !css.getPropertyValue(token).trim())
      }),
      "both schemes define all Atlas surface and syntax roles",
    ).toEqual([])
    expect(
      await main.evaluate((element) => {
        const css = getComputedStyle(element)
        return css.getPropertyValue("--mx-warm").trim() === css.getPropertyValue("--orchestra-warm").trim()
      }),
      "Atlas warning color follows the selected palette",
    ).toBe(true)
    await capture(page, `atlas-${palette}-read`, measured)
    await page.goto("/orchestra/atlas/how?pick=k1&step=0")
    await expect(main.locator(".at-how-fact")).toContainText("Writes are atomic.")
    await filledText(main.locator(".at-how-track a.on span"))
    await capture(page, `atlas-${palette}-follow-fact`)
    await page.goto("/orchestra/atlas/how?pick=k1&step=3")
    const briefing = main.locator(".at-brief")
    const segment = briefing.locator(".at-brief-fill i.adv")
    await expect(segment).toHaveCount(1)
    await expect(briefing.locator(".at-brief-chip.adv")).toContainText("Reads are cached per call.")
    await briefing.scrollIntoViewIfNeeded()
    const advisory = await briefing.evaluate((element) => ({
      segment: getComputedStyle(element.querySelector(".at-brief-fill i.adv")!).backgroundColor,
      legend: getComputedStyle(element.querySelector(".at-brief-legend i.adv")!).backgroundColor,
      chip: getComputedStyle(element.querySelector(".at-brief-chip.adv")!).boxShadow,
    }))
    expect(parseColor(advisory.segment)?.a, "advisory segments remain painted").toBe(1)
    expect(advisory.legend).toBe(advisory.segment)
    expect(advisory.chip).toContain(advisory.segment)
    await capture(page, `atlas-${palette}-briefing`, advisory)
  })
}

for (const [palette, scheme] of [
  ["GitHub", "light"],
  ["Nord", "dark"],
  ["Light", "light"],
  ["Dark", "dark"],
  ["Gruvbox", "dark"],
  ["AMOLED", "dark"],
  ["Graphite", "dark"],
] as const) {
  test(`primary action and modal text hold AA on ${palette}`, async ({ page }) => {
    await setup(page, { scheme })
    await page.goto("/orchestra/settings?section=general")
    const picker = page.locator('[data-mx-page="settings"]').getByRole("radiogroup", { name: "Theme", exact: true })
    const option = picker.getByRole("radio", { name: palette, exact: true })
    await option.click()
    await expect(option).toHaveAttribute("aria-checked", "true")
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", scheme)
    if (palette === "GitHub" || palette === "Nord")
      await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", palette.toLowerCase())
    await openSchedule(page)
    const view = page.locator('[data-mx-page="orchestra-schedule"]')
    await expect(view.getByRole("heading", { level: 1 })).toHaveText("Schedule")
    await view.getByRole("button", { name: "Schedule task", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Schedule task", exact: true })
    await dialog.getByLabel("Name", { exact: true }).fill("Release review")
    await dialog.getByLabel("What to run", { exact: true }).fill("Review release changes.")
    const primary = dialog.getByRole("button", { name: "Schedule", exact: true })
    await expect(primary).toBeEnabled()
    await test.info().attach(`primary-${palette.toLowerCase()}-modal-computed`, {
      body: JSON.stringify(await dialogText(dialog), null, 2),
      contentType: "application/json",
    })
    await capture(page, `primary-${palette.toLowerCase()}`, await filledText(primary))
    await primary.hover()
    await capture(page, `primary-${palette.toLowerCase()}-hover`, await filledText(primary))
    await page.mouse.down()
    await capture(page, `primary-${palette.toLowerCase()}-pressed`, await filledText(primary))
    await page.mouse.move(0, 0)
    await page.mouse.up()
    // The press is released outside to avoid submitting; clear the text selection made by that drag.
    await page.evaluate(() => getSelection()?.removeAllRanges())
    await page.keyboard.press("Tab")
    await primary.focus()
    await expect(primary).toHaveCSS("outline-style", "solid")
    await capture(page, `primary-${palette.toLowerCase()}-focus`, await filledText(primary))
  })
}

for (const [palette, scheme] of [
  ["dark", "dark"],
  ["light", "light"],
  ["amoled", "dark"],
  ["github", "light"],
] as const) {
  test(`Board shipped count holds AA in ${palette}`, async ({ page }) => {
    await setupApp(page, scheme, palette)
    const data = boardFixture()
    await page.route(
      (url) => url.origin === server && url.pathname.startsWith("/api/board"),
      (route) => {
        const path = new URL(route.request().url()).pathname
        if (path === "/api/board") return json(route, data.listed)
        if (path === "/api/board/LCH") return json(route, data.snapshot)
        if (path === "/api/board/LCH/spend") return json(route, data.report)
        if (path === "/api/board/LCH/activity" || path === "/api/board/LCH/decisions") return json(route, [])
        return json(route, { message: "No such fixture read" }, 404)
      },
    )
    await page.goto("/orchestra/board")
    const board = page.locator(".board-root")
    await board
      .locator('.board-overview-row[data-key="LCH"]')
      .getByRole("button", { name: "Open Launch", exact: true })
      .click()
    const timeline = board
      .locator(".board-head-end .board-segments")
      .getByRole("button", { name: "Timeline", exact: true })
    await timeline.click()
    await expect(timeline).toHaveAttribute("aria-pressed", "true")
    const counts = board.locator('.board-timeline-bar[data-tone="shipped"] > span')
    await expect(counts).toHaveText(["4 of 5", "1 of 1"])
    const measured = []
    for (const label of await counts.all()) measured.push(await filledText(label))
    const placement = await counts.evaluateAll((labels) =>
      labels.map((label) => {
        const ink = label.getBoundingClientRect()
        const bar = label.parentElement!.getBoundingClientRect()
        return {
          fits: ink.left >= bar.left && ink.right <= bar.right,
          below: ink.top >= bar.bottom - 0.5,
        }
      }),
    )
    // The fixture has a long in-progress bar and a four-pixel completed bar. Counts remain in the row label.
    expect(placement.some((value) => value.fits)).toBe(true)
    expect(placement.some((value) => !value.fits)).toBe(true)
    expect(
      placement.every((value) => value.fits || value.below),
      "short bars hide the whole count, never a clipped fragment",
    ).toBe(true)
    await expect(board.locator(".board-timeline-epic .board-quiet")).toHaveText(["LCH-E1 · 4 of 5", "LCH-E3 · 1 of 1"])
    await capture(page, `board-${palette}-timeline`, measured)
  })
}

for (const palette of ["GitHub", "Nord"]) {
  test(`Inbox primary preserves its contrast through hover in ${palette}`, async ({ page }) => {
    const state = await setupInboxRecovery(page)
    await page.goto("/orchestra/settings?section=general")
    const picker = page.getByRole("radiogroup", { name: "Theme", exact: true })
    await picker.getByRole("radio", { name: palette, exact: true }).click()
    await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", palette.toLowerCase())
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Inbox", exact: true })
      .click()
    await page.getByRole("button", { name: "Reply", exact: true }).click()
    await page.getByRole("textbox", { name: "Your reply", exact: true }).fill("Ready to review the plan.")
    const primary = page.getByRole("button", { name: "Review reply", exact: true })
    await expect(primary).toBeEnabled()
    await expect(primary).toHaveCSS("background-image", "none")
    await capture(page, `inbox-primary-${palette.toLowerCase()}`, await filledText(primary))
    await primary.hover()
    await expect(primary).toHaveCSS("filter", "none")
    await capture(page, `inbox-primary-${palette.toLowerCase()}-hover`, await filledText(primary))
    await primary.click()
    const send = page.getByRole("button", { name: "Send reply", exact: true })
    await expect(send).toBeEnabled()
    await send.hover()
    await expect(send).toHaveCSS("filter", "none")
    await capture(page, `inbox-confirm-${palette.toLowerCase()}-hover`, await filledText(send))
    expect(state.writes).toEqual([])
  })
}

async function canvasInk(canvas: Locator) {
  return canvas.evaluate((element) => {
    const target = element as HTMLCanvasElement
    const context = target.getContext("2d")!
    const probe = document.createElement("canvas").getContext("2d")!
    probe.fillStyle = getComputedStyle(target).getPropertyValue("--mx-strong").trim()
    probe.fillRect(0, 0, 1, 1)
    const wanted = probe.getImageData(0, 0, 1, 1).data
    const pixels = context.getImageData(0, 0, target.width, target.height).data
    const transform = context.getTransform()
    let labels = 0
    for (let at = 0; at < pixels.length; at += 4) {
      if (pixels[at + 3] < 240) continue
      if ([0, 1, 2].every((channel) => Math.abs(pixels[at + channel] - wanted[channel]) < 4)) labels++
    }
    return { labels, ink: Array.from(wanted), transform: [transform.a, transform.d, transform.e, transform.f] }
  })
}

test("Atlas canvas follows scheme and palette changes without losing its selected unit or view", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setupAtlas(page, "dark")
  await page.goto("/orchestra/atlas/explore?unit=packages%2Fa")
  const canvas = page.locator(".at-explore-graph .at-graph-host canvas")
  await expect(page.locator(".at-pick-head strong")).toHaveText("a")
  await expect.poll(async () => (await canvasInk(canvas)).labels).toBeGreaterThan(0)
  const unzoomed = await canvasInk(canvas)
  await page.getByRole("button", { name: "Zoom out", exact: true }).click()
  await expect.poll(async () => (await canvasInk(canvas)).transform).not.toEqual(unzoomed.transform)
  const original = await canvas.elementHandle()
  const before = await canvasInk(canvas)
  await page.locator('[data-slot="orchestra-theme-toggle"]').click()
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "light")
  await expect.poll(async () => (await canvasInk(canvas)).labels).toBeGreaterThan(0)
  const light = await canvasInk(canvas)
  expect(light.ink).not.toEqual(before.ink)
  expect(light.transform).toEqual(before.transform)
  expect(await canvas.evaluate((element, original) => element === original, original)).toBe(true)
  await expect(page.locator(".at-pick-head strong")).toHaveText("a")
  await capture(page, "atlas-canvas-light", light)
  await page.locator('[data-slot="orchestra-theme-toggle"]').click()
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark")
  await expect.poll(async () => (await canvasInk(canvas)).labels).toBeGreaterThan(0)
  expect((await canvasInk(canvas)).ink).toEqual(before.ink)
  expect((await canvasInk(canvas)).transform).toEqual(before.transform)

  // A second real app window switches two palettes of the same scheme. The first canvas stays mounted.
  const settings = await context.newPage()
  await setupApp(settings, "dark")
  await settings.goto("/orchestra/settings?section=general")
  const picker = settings.getByRole("radiogroup", { name: "Theme", exact: true })
  for (const name of ["Gruvbox", "Nord"]) {
    await settings.bringToFront()
    await picker.getByRole("radio", { name, exact: true }).click()
    await page.bringToFront()
    await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", name.toLowerCase())
    await expect.poll(async () => (await canvasInk(canvas)).labels).toBeGreaterThan(0)
    expect(await canvas.evaluate((element, original) => element === original, original)).toBe(true)
    expect((await canvasInk(canvas)).transform).toEqual(before.transform)
    await expect(page.locator(".at-pick-head strong")).toHaveText("a")
    await capture(page, `atlas-canvas-${name.toLowerCase()}`, await canvasInk(canvas))
  }
  await settings.close()
})

test("Atlas unit file graph repaints its labels without resetting its zoom", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-30T12:00:00Z") })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setupAtlas(page, "dark")
  await page.goto("/orchestra/atlas/unit/packages%2Fa")
  const map = page
    .locator("details.at-acc")
    .filter({ has: page.locator("summary strong").filter({ hasText: /^Map$/ }) })
  await expect(map.locator(":scope > summary")).toBeVisible()
  await page.clock.pauseAt(new Date("2026-11-30T12:01:00Z"))
  await map.locator(":scope > summary").click()
  const canvas = map.locator(".at-graph-host canvas")
  await expect(canvas).toBeVisible()
  // The wheel must arrive before the first automatic fit at 60ms, even on a slow runner.
  await page.clock.runFor(50)
  await expect.poll(async () => (await canvasInk(canvas)).labels).toBeGreaterThan(0)
  const initial = await canvasInk(canvas)
  await canvas.hover()
  await page.mouse.wheel(0, 120)
  await expect.poll(async () => (await canvasInk(canvas)).transform).not.toEqual(initial.transform)
  await page.mouse.move(0, 0)
  const before = await canvasInk(canvas)
  const original = await canvas.elementHandle()
  // Time is the input: all fits at 60/700/1600ms must preserve the viewer's chosen view.
  await page.clock.runFor(2_000)
  expect((await canvasInk(canvas)).transform).toEqual(before.transform)
  expect(await canvas.evaluate((element, original) => element === original, original)).toBe(true)
  await page.clock.resume()
  await page.locator('[data-slot="orchestra-theme-toggle"]').click()
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "light")
  await expect.poll(async () => (await canvasInk(canvas)).labels).toBeGreaterThan(0)
  expect((await canvasInk(canvas)).ink).not.toEqual(before.ink)
  expect((await canvasInk(canvas)).transform).toEqual(before.transform)
  expect(await canvas.evaluate((element, original) => element === original, original)).toBe(true)
  await map.scrollIntoViewIfNeeded()
  await capture(page, "atlas-unit-map-live-theme", await canvasInk(canvas))
})

for (const copy of [
  {
    locale: "en",
    summary: "3 units · 4 facts · 1 dependency link",
    map: "Map",
    files: "1 file",
    ratified: "1 ratified",
    changed: "1 changed",
  },
  {
    locale: "br",
    summary: "3 unidades · 4 fatos · 1 link de dependência",
    map: "Mapa",
    files: "1 arquivo",
    ratified: "1 ratificado",
    changed: "1 alterado",
  },
]) {
  test(`Atlas count labels use the singular in ${copy.locale}`, async ({ page }) => {
    await setupAtlas(page, "light", "light", copy.locale)
    await page.goto("/orchestra/atlas/explore")
    await expect(page.locator(".atlas-main").getByText(copy.summary, { exact: true })).toBeVisible()
    await capture(page, `atlas-counts-${copy.locale}`)
    await page.goto("/orchestra/atlas/unit/packages%2Fa")
    const kpis = page.locator(".at-kpis")
    await expect(kpis.getByText(copy.ratified, { exact: true })).toBeVisible()
    await expect(kpis.getByText(copy.changed, { exact: true })).toBeVisible()
    const map = page
      .locator("details.at-acc")
      .filter({ has: page.locator("summary strong").filter({ hasText: new RegExp(`^${copy.map}$`) }) })
    await expect(map.locator(":scope > summary")).toContainText(copy.files)
    await map.scrollIntoViewIfNeeded()
    await capture(page, `atlas-file-count-${copy.locale}`)
  })
}

for (const scheme of ["dark", "light"] as const) {
  test(`tracking tokens remain valid and the live session title does not clip in ${scheme}`, async ({ page }) => {
    await setupApp(page, scheme)
    await page.goto("/")
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Chat", exact: true })
      .click()
    await expect(page).toHaveURL(/\/new-session\?draftId=/)
    const draft = page.locator('[data-component="session-new-design"]')
    await expect(draft.getByRole("textbox", { name: "Prompt", exact: true })).toBeEditable()
    // text-20-medium's sole legacy consumer is behind SessionPage's id-only panel guard. The current
    // draft uses V2 typography; validate the unused token as CSS, without fabricating a rendered title.
    const tokens = await draft.evaluate((element) => {
      const css = getComputedStyle(element)
      return Object.fromEntries(
        ["--letter-spacing-tight", "--letter-spacing-tightest"].map((name) => {
          const value = css.getPropertyValue(name).trim()
          return [name, { value, accepted: CSS.supports("letter-spacing", value) }]
        }),
      )
    })
    for (const [name, expected] of [
      ["--letter-spacing-tight", -0.16],
      ["--letter-spacing-tightest", -0.32],
    ] as const) {
      expect(tokens[name].accepted).toBe(true)
      // Custom properties retain authored/minified spelling; -.16px and -0.16px are the same length.
      expect(tokens[name].value).toMatch(/^-?(?:\d+(?:\.\d+)?|\.\d+)px$/)
      expect(parseFloat(tokens[name].value)).toBe(expected)
    }
    const project = draft.locator('[data-action="prompt-project"]')
    await expect(project).toBeEnabled()
    const context = await textOnGlass(page, [
      project.getByText("Atlas project", { exact: true }),
      draft.getByText("main", { exact: true }),
    ])
    await capture(page, `current-new-session-typography-${scheme}`, { tokens, context })
    await page.route(
      (url) => url.origin === server && url.pathname === "/api/session/ses_missing_visual",
      (route) =>
        route.request().method() === "GET"
          ? json(
              route,
              {
                _tag: "SessionNotFoundError",
                sessionID: "ses_missing_visual",
                message: "Session not found: ses_missing_visual",
              },
              404,
            )
          : route.fallback(),
    )
    await page.goto(`/server/${Buffer.from(server).toString("base64url")}/session/ses_missing_visual`)
    const missing = page.locator(".text-16-medium").filter({ hasText: /^This session cannot be found$/ })
    await expect(missing).toBeVisible()
    await expect(missing).toHaveCSS("letter-spacing", "-0.16px")
    expect(await missing.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    const recovery = page.locator('[data-session-fallback="not-found"]')
    const copy = [
      missing,
      recovery.getByText("This tab points to a session that no longer exists on this server.", { exact: true }),
      recovery.getByText(new URL(server).host, { exact: true }),
      recovery.getByText("ses_missing_visual", { exact: true }),
    ]
    await capture(page, `session-fallback-tracking-${scheme}`, await textOnGlass(page, copy))
  })
}

async function changeReducedMotion(page: Page, reducedMotion: "reduce" | "no-preference") {
  // Called after the graph mounts: CSSOM delivers change events to older media queries first.
  // Observe native event delivery before advancing the virtual animation clock.
  const change = await page.evaluateHandle(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)")
    const state = {
      matches: undefined as boolean | undefined,
      dispose: () => query.removeEventListener("change", changed),
    }
    const changed = (event: MediaQueryListEvent) => {
      state.matches = event.matches
    }
    query.addEventListener("change", changed, { once: true })
    return state
  })
  try {
    await page.emulateMedia({ reducedMotion })
    await expect.poll(() => change.evaluate((state) => state.matches)).toBe(reducedMotion === "reduce")
  } finally {
    await change.evaluate((state) => state.dispose())
    await change.dispose()
  }
}

test("Atlas respects live Reduce Motion changes, including particles and zoom", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-30T12:00:00Z") })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setupAtlas(page, "dark")
  await page.goto("/orchestra/atlas/explore")
  const canvas = page.locator(".at-explore-graph .at-graph-host canvas")
  await expect.poll(async () => (await canvasInk(canvas)).labels).toBeGreaterThan(0)
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.fonts.ready)
  await page.clock.pauseAt(new Date("2026-11-30T12:01:00Z"))
  await page.clock.runFor(1_000)
  // Virtual time is the input under test: after a settled reduced-motion graph, pixels must stay still.
  const pixels = () => canvas.evaluate((element) => (element as HTMLCanvasElement).toDataURL())
  const still = await pixels()
  await page.clock.runFor(1_000)
  expect(await pixels()).toBe(still)
  const before = await canvasInk(canvas)
  await page.getByRole("button", { name: "Zoom out", exact: true }).click()
  await page.clock.runFor(1_000)
  const zoomed = await pixels()
  expect((await canvasInk(canvas)).transform).not.toEqual(before.transform)
  await page.clock.runFor(1_000)
  expect(await pixels()).toBe(zoomed)

  // Positive control: the same mounted graph animates when the preference allows it.
  await changeReducedMotion(page, "no-preference")
  await page.clock.runFor(2_000)
  const moving = await pixels()
  await page.clock.runFor(200)
  expect(await pixels()).not.toBe(moving)
  await changeReducedMotion(page, "reduce")
  await page.clock.runFor(1_000)
  const reduced = await pixels()
  await page.clock.runFor(1_000)
  expect(await pixels()).toBe(reduced)
  await capture(page, "atlas-reduced-motion")
})

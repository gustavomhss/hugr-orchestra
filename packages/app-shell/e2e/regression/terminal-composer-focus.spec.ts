import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Page } from "@playwright/test"
import { mockOrchestraServer } from "../utils/mock-server"
import { installSseTransport } from "../utils/sse-transport"
import { expectSessionTitle } from "../utils/waits"

const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
const directory = "C:/Orchestra/TerminalComposerFocus"
const projectID = "proj_terminal_composer_focus"
const sessionID = "ses_terminal_composer_focus"
const ptyID = "pty_terminal_composer_focus"
const newPtyID = "pty_terminal_composer_focus_new"

test.use({ viewport: { width: 1440, height: 900 } })

// The terminal opens its socket only after it mounted and ran its focus handling, so a connected socket is the
// condition "the mount is done" that the focus assertions below wait on instead of a fixed delay.
const sockets: { sent: string[]; send: (message: string) => void; disconnect: () => Promise<void>; url: string }[] = []

test.beforeEach(async ({ page }) => {
  sockets.length = 0
  await installSseTransport(page, { server })
  await mockOrchestraServer(page, {
    directory,
    project: {
      id: projectID,
      worktree: directory,
      vcs: "git",
      name: "terminal-composer-focus",
      time: { created: 1700000000000, updated: 1700000000000 },
      sandboxes: [],
    },
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: { test: { id: "test", name: "Test", limit: { context: 200_000 } } },
        },
      ],
      connected: ["opencode"],
      default: { providerID: "opencode", modelID: "test" },
    },
    sessions: [
      {
        id: sessionID,
        slug: "terminal-composer-focus",
        projectID,
        directory,
        title: "Terminal composer focus",
        version: "dev",
        time: { created: 1700000000000, updated: 1700000000000 },
      },
    ],
    pageMessages: () => ({ items: [] }),
  })
  await page.route("**/api/pty*", (route) => {
    expect(new URL(route.request().url()).searchParams.get("location[directory]")).toBe(directory)
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ location: ptyLocation(), data: ptyInfo(ptyID, "Terminal 1") }),
    })
  })
  await page.route(`**/api/pty/${ptyID}*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ location: ptyLocation(), data: ptyInfo(ptyID, "Terminal 1") }),
    }),
  )
  await page.route(`**/api/pty/${ptyID}/connect-token*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ location: ptyLocation(), data: { ticket: "e2e-ticket", expires_in: 60 } }),
    }),
  )
  await page.routeWebSocket(new RegExp(`/api/pty/${ptyID}/connect`), (ws) => {
    const socket = {
      sent: [] as string[],
      send: (message: string) => ws.send(message),
      disconnect: () => ws.close({ code: 1012, reason: "Service restart" }),
      url: ws.url(),
    }
    ws.onMessage((message) => socket.sent.push(String(message)))
    sockets.push(socket)
  })
  await page.addInitScript(() => {
    localStorage.setItem("settings.v3", JSON.stringify({ general: {} }))
  })
})

test("routes typing to the composer unless the open terminal is focused", async ({ page }) => {
  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, "Terminal composer focus")

  const composer = page.locator('[data-component="prompt-input"]')
  const terminal = page.locator('[data-component="terminal"]')
  await page.keyboard.press("Control+Backquote")
  await expect(terminal).toBeVisible()
  await expect.poll(() => terminal.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  await expect.poll(() => sockets.length).toBe(1)

  await page.keyboard.type("x")
  // The keystroke reaching the terminal's socket proves it was routed there and not to the composer.
  await expect.poll(() => sockets[0]!.sent.join("")).toBe("x")
  await expect(composer).toHaveText("")

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.type("a")

  await expect(composer).toBeFocused()
  await expect(composer).toHaveText("a")
})

test("keeps composer focus when a cached terminal finishes mounting", async ({ page }) => {
  const ghostty = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const created = { count: 0 }
  await page.route("**/api/pty*", (route) => {
    created.count += 1
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ location: ptyLocation(), data: ptyInfo(ptyID, "Terminal 1") }),
    })
  })
  await page.route(/ghostty-web/, async (route) => {
    ghostty.resolve()
    await release.promise
    await route.continue()
  })
  await seedCachedTerminal(page)

  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`, { waitUntil: "commit" })
  await expectSessionTitle(page, "Terminal composer focus")

  const composer = page.locator('[data-component="prompt-input"]')
  const terminal = page.locator('[data-component="terminal"]')
  await expect(terminal).toBeVisible()
  expect(created.count).toBe(0)
  await ghostty.promise
  await composer.click()
  await expect(composer).toBeFocused()

  release.resolve()
  await expect(terminal.locator("textarea")).toHaveCount(1)
  await expect.poll(() => sockets.length).toBe(1)
  await expect(composer).toBeFocused()
})

test("keeps newer composer focus while an explicit terminal open finishes", async ({ page }) => {
  const ghostty = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  await page.route(/ghostty-web/, async (route) => {
    ghostty.resolve()
    await release.promise
    await route.continue()
  })

  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, "Terminal composer focus")

  const composer = page.locator('[data-component="prompt-input"]')
  const terminal = page.locator('[data-component="terminal"]')
  await page.keyboard.press("Control+Backquote")
  await expect(terminal).toBeVisible()
  await ghostty.promise
  await composer.click()
  await expect(composer).toBeFocused()

  release.resolve()
  await expect(terminal.locator("textarea")).toHaveCount(1)
  await expect.poll(() => sockets.length).toBe(1)
  await expect(composer).toBeFocused()
})

test("focuses a terminal created from the new-terminal button", async ({ page }) => {
  const created = { count: 0 }
  await page.route("**/api/pty*", (route) => {
    created.count += 1
    const next = created.count === 1 ? ptyInfo(ptyID, "Terminal 1") : ptyInfo(newPtyID, "Terminal 2")
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ location: ptyLocation(), data: next }),
    })
  })
  await page.route(`**/api/pty/${newPtyID}*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ location: ptyLocation(), data: ptyInfo(newPtyID, "Terminal 2") }),
    }),
  )
  await page.route(`**/api/pty/${newPtyID}/connect-token*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ location: ptyLocation(), data: { ticket: "e2e-ticket", expires_in: 60 } }),
    }),
  )
  await page.routeWebSocket(new RegExp(`/api/pty/${newPtyID}/connect`), () => undefined)

  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, "Terminal composer focus")

  const composer = page.locator('[data-component="prompt-input"]')
  const terminal = page.locator('[data-component="terminal"]')
  await page.keyboard.press("Control+Backquote")
  await expect(terminal.locator("textarea")).toHaveCount(1)
  await composer.click()
  await expect(composer).toBeFocused()

  await page.getByRole("button", { name: "New terminal" }).click()
  await expect(page.getByRole("tab", { name: "Terminal 2" })).toHaveAttribute("aria-selected", "true")
  await expect.poll(() => terminal.evaluate((element) => element.contains(document.activeElement))).toBe(true)
})

for (const { width, touch } of [
  { width: 1440, touch: false },
  { width: 1440, touch: true },
  { width: 760, touch: true },
]) {
  test.describe(`terminal separator at ${width}px with ${touch ? "coarse" : "fine"} input`, () => {
    test.use({ contextOptions: { hasTouch: touch } })

    test("supports a usable hit area, keyboard sizing and collapse", async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
      await expectSessionTitle(page, "Terminal composer focus")
      if (width >= 768) await page.getByRole("button", { name: "Toggle review", exact: true }).click()
      await page.keyboard.press("Control+Backquote")
      await expect.poll(() => sockets.length).toBe(1)
      const panel = page.locator("#terminal-panel")
      const separator = page.getByRole("separator", { name: "Terminal", exact: true })
      await expect(separator).toHaveAttribute("aria-orientation", "horizontal")
      await expect(separator).toHaveAttribute("aria-controls", "terminal-panel")
      expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(touch)
      const bounds = await separator.boundingBox()
      if (!bounds) throw new Error("Terminal separator has no bounds")
      expect(bounds.height).toBeGreaterThanOrEqual(touch ? 24 : 12)
      await separator.focus()
      await separator.press("Home")
      await expect(separator).toHaveAttribute("aria-valuenow", "100")
      await expect(panel).toHaveCSS("height", "100px")
      await separator.press("ArrowUp")
      await expect(separator).toHaveAttribute("aria-valuenow", "116")
      await expect(panel).toHaveCSS("height", "116px")
      await separator.press("Shift+ArrowUp")
      await expect(separator).toHaveAttribute("aria-valuenow", "164")
      await separator.press("End")
      await expect(separator).toHaveAttribute("aria-valuenow", "540")
      await expect(panel).toHaveCSS("height", "540px")
      await separator.press("Enter")
      await expect(panel).toHaveCount(0)
      await expect(page.getByRole("separator", { name: "Terminal", exact: true })).toHaveCount(0)
    })
  })
}

for (const locale of ["en", "br"] as const) {
  test(`terminal exposes rendered output and a keyboard exit in ${locale}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.addInitScript((locale) => {
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
    }, locale)
    await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
    await expectSessionTitle(page, "Terminal composer focus")
    await page.keyboard.press("Control+Backquote")
    const terminal = page.locator('[data-component="terminal"]')
    const inputName = locale === "br" ? "Entrada do terminal" : "Terminal input"
    const outputName = locale === "br" ? "Saída do terminal" : "Terminal output"
    const readName = locale === "br" ? "Ler saída" : "Read output"
    const input = terminal.getByRole("textbox", { name: inputName, exact: true })
    await expect(input).toBeFocused()
    await expect.poll(() => sockets.length).toBe(1)
    await terminal.locator("canvas").click({ position: { x: 12, y: 12 } })
    await expect(input).toBeFocused()
    await expect(terminal.getByRole("textbox")).toHaveCount(1)
    await expect(input).toHaveAccessibleDescription(/Ctrl\+Shift\+F6/)
    await input.press("Tab")
    await input.press("Shift+Tab")
    await expect(input).toBeFocused()
    await expect.poll(() => sockets[0]!.sent.join("")).toBe("\t\x1b[Z")
    // The device-status reply proves Ghostty consumed the output before we request its rendered buffer.
    const initial = "\x1b[31mBuild passed\x1b[0m\r\nOlá, 世界\r\n\x1b[6n"
    sockets[0]!.send(initial)
    await expect.poll(() => sockets[0]!.sent.some((data) => /\x1b\[\d+;\d+R/.test(data))).toBe(true)
    const sentBeforeExit = sockets[0]!.sent.join("")
    await input.press("Control+Shift+F6")
    const read = page.getByRole("button", { name: readName, exact: true })
    await expect(read).toBeFocused()
    expect(sockets[0]!.sent.join("")).toBe(sentBeforeExit)
    await read.press("Enter")
    const dialog = page.getByRole("dialog", { name: outputName, exact: true })
    const output = dialog.getByRole("textbox", { name: outputName, exact: true })
    await expect(output).toBeFocused()
    await expect(output).toHaveAttribute("readonly", "")
    await expect(output).toHaveValue("Build passed\nOlá, 世界")
    const cdp = await page.context().newCDPSession(page)
    const ax = await cdp.send("Accessibility.getFullAXTree")
    expect(
      ax.nodes.some(
        (node) =>
          !node.ignored &&
          node.role?.value === "textbox" &&
          node.name?.value === outputName &&
          String(node.value?.value).includes("Olá, 世界"),
      ),
    ).toBe(true)
    await cdp.detach()
    // A transport recovery keeps the reader and its focus alive; refresh reads the same native buffer.
    await sockets[0]!.disconnect()
    await expect.poll(() => sockets.length).toBe(2)
    expect(new URL(sockets[1]!.url).searchParams.get("cursor")).toBe(String(initial.length))
    await expect(output).toBeFocused()
    sockets[1]!.send("Reconnected\r\n\x1b[6n")
    await expect.poll(() => sockets[1]!.sent.some((data) => /\x1b\[\d+;\d+R/.test(data))).toBe(true)
    await output.press("Tab")
    const refresh = dialog.getByRole("button", {
      name: locale === "br" ? "Atualizar saída" : "Refresh output",
      exact: true,
    })
    await expect(refresh).toBeFocused()
    await refresh.press("Enter")
    await expect(output).toHaveValue("Build passed\nOlá, 世界\nReconnected")
    await expect(refresh).toBeFocused()
    await refresh.press("Escape")
    await expect(dialog).toHaveCount(0)
    await expect(read).toBeFocused()
    await read.press("Tab")
    await expect(input).toBeFocused()
  })
}

function seedCachedTerminal(page: Page) {
  return page.addInitScript(
    ({ terminalKey, ptyID }) => {
      localStorage.setItem("orchestra.global.dat:layout", JSON.stringify({ terminal: { height: 320, opened: true } }))
      localStorage.setItem(
        terminalKey,
        JSON.stringify({
          active: ptyID,
          all: [{ id: ptyID, title: "Terminal 1", titleNumber: 1 }],
        }),
      )
    },
    { terminalKey: `${base64Encode(directory)}/terminal.v1`, ptyID },
  )
}

function ptyLocation() {
  return { directory, project: { id: projectID, directory } }
}

function ptyInfo(id: string, title: string) {
  return { id, title, command: "cmd.exe", args: [], cwd: directory, status: "running", pid: 1 }
}

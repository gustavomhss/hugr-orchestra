import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"

const renderer = resolve(import.meta.dirname, "../../../../apps/desktop/src/renderer/boot.tsx")
// Vite's /@fs/ prefix needs forward slashes and a leading slash before Windows drive letters.
const rendererURL = `/@fs/${renderer.replaceAll("\\", "/").replace(/^\//, "")}`

test.setTimeout(120_000)

for (const scheme of ["light", "dark"] as const) {
  for (const stage of ["window", "initialization", "intro", "error"] as const) {
    test(`${scheme}: Orchestra branding during ${stage}`, { tag: "@source-fixture" }, async ({ page }) => {
      const startupPages = new Set<string>()
      if (stage === "initialization") {
        page.on("request", (request) => {
          const pageModule = /\/pages\/(home|session|new-session)\.tsx$/.exec(new URL(request.url()).pathname)?.[1]
          if (pageModule) startupPages.add(pageModule)
        })
      }
      await page.addInitScript(
        ({ scheme, stage }) => {
          localStorage.setItem("orchestra-color-scheme", scheme)
          // Electron's bridge is unavailable in Chromium. Hold only the startup boundary under test.
          Object.assign(window, {
            api: {
              updater: { subscribe: () => undefined },
              onMenuCommand: () => undefined,
              consumeInitialDeepLinks: async () => [],
              onDeepLink: () => undefined,
              getZoomFactor: async () => 1,
              onZoomFactorChanged: () => undefined,
              getPinchZoomEnabled: async () => false,
              onPinchZoomEnabledChanged: () => undefined,
              onWindowFullscreenChanged: () => undefined,
              getWindowFullscreen: async () => false,
              getWindowID: () => (stage === "window" ? new Promise(() => {}) : Promise.resolve("branding")),
              awaitInitialization: () => {
                document.documentElement.dataset.initializationRequested = "true"
                return stage === "error" ? Promise.reject(new Error("branding startup failure")) : new Promise(() => {})
              },
              getDefaultServerUrl: async () => undefined,
              storeGet: async () => undefined,
              storeSet: async () => undefined,
              setNativeTranslations: async () => undefined,
              recordFatalRendererError: async () => undefined,
              getCaffeinate: async () => false,
              setCaffeinate: async () => undefined,
              onCaffeinateChanged: () => () => undefined,
            },
          })
        },
        { scheme, stage },
      )
      await page.route(/\/startup-branding(?:\?.*)?$/, async (route) => {
        await route.fulfill({
          contentType: "text/html",
          body: (await readFile(resolve(renderer, "../index.html"), "utf8")).replace(
            'src="./boot.tsx"',
            `src="${rendererURL}"`,
          ),
        })
      })
      if (stage === "intro") await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto(stage === "intro" ? "/startup-branding?splash" : "/startup-branding")
      if (stage !== "window") {
        await expect(page.locator("html")).toHaveAttribute("data-initialization-requested", "true", { timeout: 60_000 })
      }
      if (stage === "initialization") {
        await expect.poll(() => startupPages.has("home"), { timeout: 30_000 }).toBe(true)
        expect([...startupPages]).toEqual(["home"])
      }
      if (stage === "error") {
        await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible()
        await expect(page.getByRole("button", { name: "Restart", exact: true })).toBeVisible()
        await expect(page.getByRole("textbox")).toHaveValue(/branding startup failure/)
      }
      await expect(page.locator("html")).toHaveAttribute("data-color-scheme", scheme)
      await expect(page.locator('[data-component="logo-splash"]')).toHaveCount(0)
      await expect(page.locator("#root svg[viewBox='0 0 234 42']")).toHaveCount(0)
      if (stage !== "error") {
        const loading = page.locator("#root [data-app-loading]")
        await expect(loading).toBeVisible({ timeout: 60_000 })
        await expect(loading.getByRole("status")).toHaveText("Starting Orchestra…")
        await expect(page.locator("#desktop-startup-status")).toHaveCount(0)
        await expect(page.locator(".comet-splash")).toHaveCount(0)
        await expect(page.getByRole("img", { name: "HuGR", exact: true })).toHaveCount(0)
        return
      }
      const mark = page.getByRole("img", { name: "HuGR", exact: true })
      await expect(mark).toBeVisible({ timeout: 60_000 })
      await expect(mark).toHaveAttribute(
        "src",
        `/orchestra/hugr-horizontal-compact-${scheme === "light" ? "primary" : "inverse"}.svg`,
      )
      await expect
        .poll(() => mark.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0))
        .toBe(true)
      await expect(mark).toHaveCSS("width", "121px")
      await expect(mark).toHaveCSS("height", "32px")
    })
  }
}


test("startup status is visible before the Desktop renderer module executes", { tag: "@source-fixture" }, async ({ page }) => {
  await page.route("**/desktop-first-paint", async (route) => {
    await route.fulfill({
      contentType: "text/html",
      body: (await readFile(resolve(renderer, "../index.html"), "utf8")).replace(
        'src="./boot.tsx"',
        'src="/desktop-paused-module.js"',
      ),
    })
  })
  await page.route("**/desktop-paused-module.js", (route) => route.fulfill({ contentType: "text/javascript", body: "" }))
  await page.goto("/desktop-first-paint")
  const status = page.getByRole("status")
  await expect(status).toBeVisible()
  await expect(status).toHaveText("Starting Orchestra…")
  await expect(status).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
})

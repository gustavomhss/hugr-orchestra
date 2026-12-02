import { expect, test } from "@playwright/test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { createServer } from "vite"
import solid from "vite-plugin-solid"

// Like the native-frame suite, this serves real components independently of the app preview.
// Nothing in this harness is added to the shipped bundle or to the CI transport's config allowlist.
const lifetime = test.extend<{}, { fixtureURL: string }>({
  fixtureURL: [
    async ({}, use) => {
      const cache = await mkdtemp(join(tmpdir(), "governance-lifetime-"))
      try {
        const server = await createServer({
          configFile: false,
          root: fileURLToPath(new URL("../..", import.meta.url)),
          cacheDir: cache,
          publicDir: false,
          appType: "mpa",
          plugins: [solid({ hot: false })],
          optimizeDeps: {
            include: ["solid-js", "solid-js/web", "solid-js/store", "@kobalte/core/dialog"],
            noDiscovery: true,
          },
          server: { host: "127.0.0.1", port: 0, hmr: false },
        })
        try {
          const http = server.httpServer
          if (!http) throw new Error("Governance lifetime fixture has no HTTP listener")
          // Vite's listen(0) falls back to 5173; the HTTP listener accepts an OS-assigned port.
          await new Promise<void>((resolve, reject) => {
            const onError = (error: Error) => reject(error)
            http.once("error", onError)
            http.listen(0, "127.0.0.1", () => {
              http.removeListener("error", onError)
              resolve()
            })
          })
          const address = http.address()
          if (!address || typeof address === "string") throw new Error("Governance lifetime fixture has no TCP address")
          await use(`http://127.0.0.1:${address.port}/e2e/orchestra/governance-lifetime.fixture.html`)
        } finally {
          await server.close()
        }
      } finally {
        await rm(cache, { recursive: true, force: true })
      }
    },
    { scope: "worker" },
  ],
})

lifetime.use({ serviceWorkers: "block" })

lifetime.afterEach(async ({ page }) => {
  expect(await page.pageErrors(), "fixture must not hide renderer failures").toEqual([])
})

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  lifetime.describe(`owned dialog lifetime with motion ${reducedMotion}`, () => {
    lifetime.beforeEach(async ({ page, fixtureURL }) => {
      await page.emulateMedia({ reducedMotion })
      const response = await page.goto(fixtureURL)
      expect(response, "fixture navigation must return a response").not.toBeNull()
      expect(response!.ok(), "fixture response must succeed").toBe(true)
      await expect(page.getByLabel("Owning route")).toHaveText("server-a")
      await page.getByRole("button", { name: "Open governance", exact: true }).click()
      await expect(page.getByRole("dialog", { name: "Governance server-a", exact: true })).toBeVisible()
    })

    lifetime(
      "owned dialog cleanup preserves a replacement owned by another scope",
      { tag: "@component-fixture" },
      async ({ page }) => {
        await page.getByText("Replace dialog", { exact: true }).dispatchEvent("click")
        const replacement = page.getByRole("dialog", { name: "Replacement", exact: true })
        await expect(replacement).toBeVisible()
        await page.getByText("Home", { exact: true }).dispatchEvent("click")
        await expect(page.getByLabel("Owning route")).toHaveText("home")
        await expect(replacement).toBeVisible()
        await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(1)
        await page.getByText("Open from disposed owner", { exact: true }).dispatchEvent("click")
        await expect(replacement).toBeVisible()
        await expect(page.locator(".governance-owned-dialog")).toHaveCount(0)
      },
    )

    lifetime(
      "owned dialog cleanup removes its hidden root without closing a newer stacked dialog",
      { tag: "@component-fixture" },
      async ({ page }) => {
        await page.getByText("Push dialog", { exact: true }).dispatchEvent("click")
        const newer = page.getByRole("dialog", { name: "Newer", exact: true })
        await expect(newer).toBeVisible()
        // CSS locator deliberately includes the hidden lower root, so the negative check cannot pass on aria-hidden alone.
        await expect(page.locator(".governance-owned-dialog")).toHaveCount(1)
        await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(2)
        await page.getByText("Home", { exact: true }).dispatchEvent("click")
        await expect(page.getByLabel("Owning route")).toHaveText("home")
        await expect(page.locator(".governance-owned-dialog")).toHaveCount(0)
        await expect(newer).toBeVisible()
        await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(1)
        await page.keyboard.press("Escape")
        await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(0)
      },
    )

    lifetime(
      "owned dialog cleanup works while the newer dialog is already closing",
      { tag: "@component-fixture" },
      async ({ page }) => {
        await page.getByText("Push dialog", { exact: true }).dispatchEvent("click")
        await expect(page.getByRole("dialog", { name: "Newer", exact: true })).toBeVisible()
        await expect(page.locator(".governance-owned-dialog")).toHaveCount(1)
        await page.getByText("Close latest and leave", { exact: true }).dispatchEvent("click")
        await expect(page.getByLabel("Owning route")).toHaveText("home")
        await expect(page.locator(".governance-owned-dialog")).toHaveCount(0)
        await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(0)
      },
    )

    lifetime(
      "owned dialog disposer cannot close a newer server owner's dialog",
      { tag: "@component-fixture" },
      async ({ page }) => {
        await page.getByText("Server B", { exact: true }).dispatchEvent("click")
        await expect(page.getByLabel("Owning route")).toHaveText("server-b")
        await expect(page.locator(".governance-owned-dialog")).toHaveCount(0)
        await page.getByRole("button", { name: "Open governance", exact: true }).click()
        const current = page.getByRole("dialog", { name: "Governance server-b", exact: true })
        await expect(current).toBeVisible()
        await page.getByText("Dispose first dialog", { exact: true }).dispatchEvent("click")
        await expect(current).toBeVisible()
        await expect(page.locator('[data-component="dialog-overlay"]')).toHaveCount(1)
      },
    )
  })
}

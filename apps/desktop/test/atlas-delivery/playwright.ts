import { createRequire } from "node:module"

// Use the existing, locked app-shell dependency. This directory is not a new workspace,
// and attaching CDP must not install or launch a second browser.
const playwright = createRequire(new URL("../../../../packages/app-shell/package.json", import.meta.url))(
  "@playwright/test",
) as typeof import("@playwright/test")

export const chromium = playwright.chromium
export const expect = playwright.expect.configure({ timeout: 30_000 })
export type { Browser, BrowserContext, Locator, Page, Response } from "@playwright/test"

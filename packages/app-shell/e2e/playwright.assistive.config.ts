import { defineConfig } from "@playwright/test"
import config from "./playwright.production.config"

export default defineConfig({
  ...config,
  testMatch: ["orchestra/atlas-v2-assistive-*.spec.ts"],
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    ...config.use,
    headless: false,
    launchOptions: { args: ["--force-renderer-accessibility"] },
    trace: "retain-on-failure",
    video: "off",
  },
})

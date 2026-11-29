import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  reporter: [["line"]],
  outputDir: "../test-results",
  use: { browserName: "chromium" },
})

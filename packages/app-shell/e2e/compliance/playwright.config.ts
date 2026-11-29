import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: ".",
  metadata: { lucyCompliance: true },
  timeout: 60_000,
  reporter: [["line"]],
  outputDir: "../test-results",
  use: { browserName: "chromium" },
})

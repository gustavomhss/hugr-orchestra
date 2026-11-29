import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: ".",
  reporter: [["line"]],
  outputDir: "../test-results",
  use: { browserName: "chromium" },
})

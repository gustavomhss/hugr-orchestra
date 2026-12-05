import { defineConfig } from "@playwright/test"
import production from "./playwright.production.config"

const server = production.webServer
if (!server || Array.isArray(server)) throw new Error("Usability requires the single production web server")

// The web server starts before the test body. Empty overrides prevent the bridge
// credential from reaching the build/preview process through its inherited env.
export default defineConfig({
  ...production,
  testMatch: "**/atlas-agent-usability.session.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  repeatEach: 1,
  timeout: 2_400_000,
  // The harness owns one manual trace per context. Playwright Test otherwise
  // starts tracing even for contexts created directly with browser.newContext.
  use: { ...production.use, trace: "off" },
  webServer: {
    ...server,
    env: { ...server.env, GITHUB_TOKEN: "", ATLAS_USAGE_TOKEN: "" },
  },
})

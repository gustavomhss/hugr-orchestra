import { defineConfig } from "@playwright/test"
import production from "./playwright.production.config"

const server = production.webServer
if (!server || Array.isArray(server)) throw new Error("Knowledge usability requires the single production web server")

export default defineConfig({
  ...production,
  testMatch: "**/atlas-knowledge-usability.session.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  repeatEach: 1,
  timeout: 2_400_000,
  // Manual context traces are the only owner, including the early lifecycle preflight.
  use: { ...production.use, trace: "off" },
  webServer: {
    ...server,
    // This process starts before the test can capture and scrub its private inputs.
    env: { ...server.env, GITHUB_TOKEN: "", GH_TOKEN: "", ATLAS_USAGE_TOKEN: "", ATLAS_RATIFY_TOKEN: "",
      ATLAS_KNOWLEDGE_CORPUS_PATH: "", ATLAS_KNOWLEDGE_CORPUS_SHA256: "" },
  },
})

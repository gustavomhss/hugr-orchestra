import path from "node:path"
import config from "../../playwright.config"

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000)
process.env.PLAYWRIGHT_SERVER_PORT = String(port)
process.env.ORCHESTRA_PERFORMANCE_RUN_ID ??= `${new Date().toISOString().replace(/[:.]/g, "-")}-${process.pid}`

export default {
  ...config,
  testDir: ".",
  testIgnore: "unit/**",
  outputDir: "../test-results/performance",
  fullyParallel: false,
  workers: 1,
  // A failed repeat cannot qualify the run; stop before another repeat consumes the evidence-upload window.
  maxFailures: 1,
  metadata: { ...config.metadata, bundle: "production" },
  reporter: [["html", { outputFolder: "../playwright-report/performance", open: "never" }], ["line"]],
  webServer: {
    ...config.webServer,
    cwd: path.resolve(import.meta.dirname, "../../../../apps/web"),
    // Production defaults to the page origin. Existing mocks still live at the preview origin/port above;
    // a native benchmark may serve this same bundle beside its actual HttpApi without a second phantom server.
    env: {
      VITE_ORCHESTRA_SERVER_HOST: "",
      VITE_ORCHESTRA_SERVER_PORT: "",
    },
    command: `bun run build && bun run serve -- --host 0.0.0.0 --port ${port} --strictPort`,
    reuseExistingServer: false,
  },
}

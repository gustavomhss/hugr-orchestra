import { defineConfig } from "@playwright/test"
import base from "./playwright.config"

/** Explicit native CLI host qualification; ordinary UI suite does not start a product host. */
export default defineConfig({
  ...base,
  testMatch: "**/native-board-stage.fixture.ts",
})

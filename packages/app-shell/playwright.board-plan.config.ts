import { defineConfig } from "@playwright/test"
import base from "./playwright.config"

/** Explicit historical native CLI fixture; no ordinary suite dependency. */
export default defineConfig({...base,testMatch:"**/native-board-plan.fixture.ts"})

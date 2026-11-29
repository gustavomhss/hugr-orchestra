import { defineConfig } from "vite"
import solid from "vite-plugin-solid"
import path from "node:path"

export default defineConfig({
  plugins: [solid()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "../src") } },
  build: {
    outDir: process.env.ACTIVITY_MOVE_UI_DIR,
    emptyOutDir: false,
    lib: { entry: path.resolve(import.meta.dirname, "activity-move-hosted.tsx"), formats: ["iife"], name: "MoveFixture", fileName: () => "move-ui.js" },
  },
})

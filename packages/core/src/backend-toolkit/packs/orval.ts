import type { Pack } from "../manifest"
import { readPackageLock } from "../npm-lock"
import lock from "./orval.package-lock.json" with { type: "file" }

// The lock keeps every platform's optional packages (esbuild's among them), so one lock installs on all five targets.
const VERSION = "8.39.0"

export default {
  id: "orval",
  version: VERSION,
  license: "MIT",
  upstream: "orval-labs/orval",
  // Measured with script/toolkit-floors.ts (F5.4): esbuild's per-target binary, the only native file in the install.
  floor: {
    "darwin-arm64": { macos: "12.0" },
    "darwin-x64": { macos: "12.0" },
    "linux-arm64": {},
    "linux-x64": {},
    "win32-x64": {},
  },
  runtime: "node",
  install: {
    kind: "npm",
    // The package.json text the lock was written from, in npm's own formatting.
    packageJson:
      JSON.stringify({ name: "backend-toolkit-orval", private: true, dependencies: { orval: VERSION } }, null, 2) +
      "\n",
    get lock() {
      return readPackageLock(lock, import.meta.url)
    },
  },
  launch: ["{install}/node_modules/orval/dist/bin/orval.mjs"],
  fit: { role: "generator", input: "an OpenAPI description", skills: ["backend-api"] },
} as const satisfies Pack

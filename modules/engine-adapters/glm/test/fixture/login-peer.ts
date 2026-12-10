// Synthetic stand-in for the upstream official CLI. No network, credentials or model invocation.
import { appendFileSync, writeFileSync } from "node:fs"

const args = process.argv.slice(2)
if (args.join(" ") === "doctor --json") {
  appendFileSync(process.env.FIXTURE_DOCTORS!, String(process.pid) + "\n")
  if (process.env.FIXTURE_MODE === "doctor-unavailable") process.exit(1)
  process.stdout.write(JSON.stringify({
    cli: { name: "zcode", processName: "zcode-cli", version: "1.2.3" },
    runtime: { sea: true, cwd: "/private-fixture" },
    packaging: { default: "node-bundle", sea: "optional" },
  }) + "\n")
  process.exit(0)
}
if (args.join(" ") !== "login zai --no-browser --json") process.exit(97)
writeFileSync(process.env.FIXTURE_PID!, String(process.pid))
appendFileSync(process.env.FIXTURE_SPAWNS!, String(process.pid) + "\n")
writeFileSync(process.env.FIXTURE_REQUESTS!, JSON.stringify(args))
const mode = process.env.FIXTURE_MODE
const url = "https://zcode.z.ai/fixture-only?state=not-a-real-authorization"
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
if (mode === "early-exit") {
  process.stderr.write("private fixture diagnostic\n")
  process.exit(1)
}
if (mode === "stall-before-url") {
  await new Promise<void>(() => { setInterval(() => {}, 1000) })
}
const line = mode === "unsafe-url" ? "http://zcode.z.ai/fixture" :
  mode === "foreign-url" ? "https://zcode.z.ai.example.test/fixture" :
  mode === "userinfo-url" ? "https://fixture@zcode.z.ai/fixture" : url
process.stderr.write("Open this URL to sign in:\n" + line.slice(0, 17))
await pause(25)
process.stderr.write(line.slice(17) + "\n")
if (mode === "stall") {
  await new Promise<void>(() => { setInterval(() => {}, 1000) })
}
if (mode === "duplicate-url") process.stderr.write("Open this URL to sign in:\n" + url + "\n")
if (mode === "stderr-overflow") process.stderr.write("x".repeat(17 * 1024))
if (mode === "failed") {
  process.stderr.write("private fixture diagnostic\n")
  process.exit(1)
}
if (mode === "stdout-overflow") {
  process.stdout.write("x".repeat(65 * 1024))
} else {
  process.stdout.write(JSON.stringify({
    status: mode === "false-ready" ? "pending" : "ready",
    provider: mode === "foreign-provider" ? "bigmodel" : "zai",
    model: "fixture-model",
    user: { user_id: "fixture-identity", email: "private-fixture@example.test" },
    credentialsPath: "/private-fixture/credentials", configPath: "/private-fixture/config",
    browserOpened: mode === "browser-opened",
  }) + "\n")
}
